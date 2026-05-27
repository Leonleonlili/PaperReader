import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

interface PaperSearchProjectionSource {
  id: string;
  title: string;
}

interface PaperChunkSearchProjectionSource {
  chunkIndex: number;
  id: string;
  pageNumber: number;
  textContent: string;
}

export interface RecoverMissingSearchProjectionsResult {
  rebuiltPaperIds: string[];
  upsertedTitlePaperIds: string[];
}

const normalizeRequiredText = (value: string, fieldName: string): string => {
  const normalizedValue = value.trim();

  if (normalizedValue.length === 0) {
    throw new Error(`${fieldName} cannot be empty.`);
  }

  return normalizedValue;
};

const getPaperSearchProjectionSource = (
  database: DatabaseSync,
  paperId: string,
): PaperSearchProjectionSource => {
  const paper = database
    .prepare(
      `
        SELECT
          id,
          title
        FROM papers
        WHERE id = ?
      `,
    )
    .get(paperId) as unknown as PaperSearchProjectionSource | undefined;

  if (paper === undefined) {
    throw new Error('Paper not found.');
  }

  return {
    id: paper.id,
    title: normalizeRequiredText(paper.title, 'Paper title'),
  };
};

const listPaperChunksForSearchProjection = (
  database: DatabaseSync,
  paperId: string,
): PaperChunkSearchProjectionSource[] => {
  const chunkRows = database
    .prepare(
      `
        SELECT
          id,
          page_number AS pageNumber,
          chunk_index AS chunkIndex,
          text_content AS textContent
        FROM paper_chunks
        WHERE paper_id = ?
        ORDER BY page_number ASC, chunk_index ASC, id ASC
      `,
    )
    .all(paperId) as Array<{
    chunkIndex: number;
    id: string;
    pageNumber: number;
    textContent: string;
  }>;

  return chunkRows.map((chunkRow) => ({
    chunkIndex: chunkRow.chunkIndex,
    id: chunkRow.id,
    pageNumber: chunkRow.pageNumber,
    textContent: normalizeRequiredText(chunkRow.textContent, 'Chunk text content'),
  }));
};

const insertSearchDocument = (
  database: DatabaseSync,
  input: {
    chunkIndex: number | null;
    pageNumber: number | null;
    paperId: string;
    sourceKind: 'title' | 'chunk';
    sourceRefId: string;
    textContent: string;
    timestamp: string;
  },
): string => {
  const documentId = randomUUID();

  database
    .prepare(
      `
        INSERT INTO search_documents (
          id,
          paper_id,
          source_kind,
          source_ref_id,
          page_number,
          chunk_index,
          text_content,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      documentId,
      input.paperId,
      input.sourceKind,
      input.sourceRefId,
      input.pageNumber,
      input.chunkIndex,
      normalizeRequiredText(input.textContent, 'Search text content'),
      input.timestamp,
      input.timestamp,
    );
  database
    .prepare(
      `
        INSERT INTO search_documents_fts (search_document_id, search_text)
        VALUES (?, ?)
      `,
    )
    .run(documentId, input.textContent);

  return documentId;
};

const deleteSearchDocumentsForPaper = (
  database: DatabaseSync,
  input: {
    paperId: string;
    sourceKind?: 'title' | 'chunk';
  },
): void => {
  const sourceKindClause =
    input.sourceKind === undefined ? '' : ` AND source_kind = '${input.sourceKind}'`;

  database
    .prepare(
      `
        DELETE FROM search_documents_fts
        WHERE search_document_id IN (
          SELECT id
          FROM search_documents
          WHERE paper_id = ?${sourceKindClause}
        )
      `,
    )
    .run(input.paperId);
  database
    .prepare(
      `
        DELETE FROM search_documents
        WHERE paper_id = ?${sourceKindClause}
      `,
    )
    .run(input.paperId);
};

const listParsedPaperIdsNeedingProjectionRebuild = (
  database: DatabaseSync,
): string[] => {
  const rows = database
    .prepare(
      `
        SELECT papers.id AS id
        FROM papers
        LEFT JOIN (
          SELECT
            search_documents.paper_id AS paperId,
            COUNT(search_documents.id) AS documentCount,
            SUM(
              CASE search_documents.source_kind
                WHEN 'title' THEN 1
                ELSE 0
              END
            ) AS titleDocumentCount,
            SUM(
              CASE search_documents.source_kind
                WHEN 'chunk' THEN 1
                ELSE 0
              END
            ) AS chunkDocumentCount,
            COUNT(search_documents_fts.search_document_id) AS ftsDocumentCount
          FROM search_documents
          LEFT JOIN search_documents_fts
            ON search_documents_fts.search_document_id = search_documents.id
          GROUP BY search_documents.paper_id
        ) AS projections
          ON projections.paperId = papers.id
        LEFT JOIN (
          SELECT
            paper_id AS paperId,
            COUNT(id) AS chunkCount
          FROM paper_chunks
          GROUP BY paper_id
        ) AS chunks
          ON chunks.paperId = papers.id
        WHERE papers.parse_status = 'done'
          AND (
            COALESCE(projections.titleDocumentCount, 0) <> 1
            OR COALESCE(projections.chunkDocumentCount, 0) <> COALESCE(chunks.chunkCount, 0)
            OR COALESCE(projections.ftsDocumentCount, 0) <> COALESCE(projections.documentCount, 0)
          )
        ORDER BY papers.created_at ASC, papers.id ASC
      `,
    )
    .all() as Array<{ id: string }>;

  return rows.map((row) => row.id);
};

const listPaperIdsMissingTitleProjection = (
  database: DatabaseSync,
): string[] => {
  const rows = database
    .prepare(
      `
        SELECT papers.id AS id
        FROM papers
        LEFT JOIN (
          SELECT
            search_documents.paper_id AS paperId,
            COUNT(search_documents.id) AS titleDocumentCount,
            COUNT(search_documents_fts.search_document_id) AS titleFtsDocumentCount
          FROM search_documents
          LEFT JOIN search_documents_fts
            ON search_documents_fts.search_document_id = search_documents.id
          WHERE search_documents.source_kind = 'title'
          GROUP BY search_documents.paper_id
        ) AS titleProjections
          ON titleProjections.paperId = papers.id
        WHERE papers.parse_status IN ('pending', 'failed')
          AND (
            COALESCE(titleProjections.titleDocumentCount, 0) <> 1
            OR COALESCE(titleProjections.titleFtsDocumentCount, 0) <> COALESCE(titleProjections.titleDocumentCount, 0)
          )
        ORDER BY papers.created_at ASC, papers.id ASC
      `,
    )
    .all() as Array<{ id: string }>;

  return rows.map((row) => row.id);
};

export const upsertPaperTitleSearchDocument = (
  database: DatabaseSync,
  input: { paperId: string },
): void => {
  const paper = getPaperSearchProjectionSource(database, input.paperId);
  const timestamp = new Date().toISOString();

  database.exec('BEGIN');

  try {
    deleteSearchDocumentsForPaper(database, {
      paperId: paper.id,
      sourceKind: 'title',
    });
    insertSearchDocument(database, {
      chunkIndex: null,
      pageNumber: null,
      paperId: paper.id,
      sourceKind: 'title',
      sourceRefId: paper.id,
      textContent: paper.title,
      timestamp,
    });

    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
};

export const rebuildPaperSearchProjection = (
  database: DatabaseSync,
  input: { paperId: string },
): void => {
  const paper = getPaperSearchProjectionSource(database, input.paperId);
  const chunks = listPaperChunksForSearchProjection(database, input.paperId);
  const timestamp = new Date().toISOString();

  database.exec('BEGIN');

  try {
    deleteSearchDocumentsForPaper(database, { paperId: paper.id });
    insertSearchDocument(database, {
      chunkIndex: null,
      pageNumber: null,
      paperId: paper.id,
      sourceKind: 'title',
      sourceRefId: paper.id,
      textContent: paper.title,
      timestamp,
    });

    chunks.forEach((chunk) => {
      insertSearchDocument(database, {
        chunkIndex: chunk.chunkIndex,
        pageNumber: chunk.pageNumber,
        paperId: paper.id,
        sourceKind: 'chunk',
        sourceRefId: chunk.id,
        textContent: chunk.textContent,
        timestamp,
      });
    });

    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
};

export const recoverMissingSearchProjections = (
  database: DatabaseSync,
): RecoverMissingSearchProjectionsResult => {
  const rebuiltPaperIds: string[] = [];
  const upsertedTitlePaperIds: string[] = [];

  listParsedPaperIdsNeedingProjectionRebuild(database).forEach((paperId) => {
    rebuildPaperSearchProjection(database, { paperId });
    rebuiltPaperIds.push(paperId);
  });

  listPaperIdsMissingTitleProjection(database).forEach((paperId) => {
    upsertPaperTitleSearchDocument(database, { paperId });
    upsertedTitlePaperIds.push(paperId);
  });

  return {
    rebuiltPaperIds,
    upsertedTitlePaperIds,
  };
};
