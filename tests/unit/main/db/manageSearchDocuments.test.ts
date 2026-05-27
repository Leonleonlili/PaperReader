import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';
import {
  recoverMissingSearchProjections,
  rebuildPaperSearchProjection,
  upsertPaperTitleSearchDocument,
} from '../../../../src/main/db/manageSearchDocuments';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-search-db-'));
};

const insertPaper = (
  database: ReturnType<typeof initializeDatabase>['database'],
  {
    folderId = null,
    id,
    parseErrorMessage = null,
    parseStatus = 'done',
    title,
  }: {
    folderId?: string | null;
    id: string;
    parseErrorMessage?: string | null;
    parseStatus?: 'pending' | 'done' | 'failed';
    title: string;
  },
): void => {
  const now = '2026-04-20T00:00:00.000Z';

  database
    .prepare(
      `
        INSERT INTO papers (
          id,
          folder_id,
          source_type,
          title,
          authors_json,
          abstract_text,
          introduction_text,
          pdf_path,
          original_file_name,
          file_hash,
          file_size_bytes,
          doi,
          arxiv_id,
          publication_year,
          venue,
          import_status,
          parse_status,
          parse_error_message,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      id,
      folderId,
      'imported',
      title,
      '[]',
      '',
      null,
      `C:\\managed\\${id}.pdf`,
      `${id}.pdf`,
      null,
      1024,
      null,
      null,
      null,
      null,
      'ready',
      parseStatus,
      parseErrorMessage,
      now,
      now,
    );
};

const insertPaperChunk = (
  database: ReturnType<typeof initializeDatabase>['database'],
  {
    chunkIndex,
    id,
    pageNumber,
    paperId,
    textContent,
  }: {
    chunkIndex: number;
    id: string;
    pageNumber: number;
    paperId: string;
    textContent: string;
  },
): void => {
  database
    .prepare(
      `
        INSERT INTO paper_chunks (
          id,
          paper_id,
          page_number,
          chunk_index,
          section_type,
          text_content,
          char_start,
          char_end,
          bbox_json,
          created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      id,
      paperId,
      pageNumber,
      chunkIndex,
      null,
      textContent,
      null,
      null,
      null,
      '2026-04-20T00:00:00.000Z',
    );
};

const insertSearchDocument = (
  database: ReturnType<typeof initializeDatabase>['database'],
  {
    chunkIndex,
    id,
    pageNumber,
    paperId,
    sourceKind,
    sourceRefId,
    textContent,
  }: {
    chunkIndex: number | null;
    id: string;
    pageNumber: number | null;
    paperId: string;
    sourceKind: 'title' | 'chunk';
    sourceRefId: string;
    textContent: string;
  },
): void => {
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
      id,
      paperId,
      sourceKind,
      sourceRefId,
      pageNumber,
      chunkIndex,
      textContent,
      '2026-04-20T00:00:00.000Z',
      '2026-04-20T00:00:00.000Z',
    );
  database
    .prepare(
      `
        INSERT INTO search_documents_fts (search_document_id, search_text)
        VALUES (?, ?)
      `,
    )
    .run(id, textContent);
};

test('upsertPaperTitleSearchDocument writes one title projection row for the paper title', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-1',
      title: 'LEGO Supporting LLM-enhanced Games',
    });

    upsertPaperTitleSearchDocument(database, { paperId: 'paper-1' });

    const rows = database
      .prepare(
        `
          SELECT
            source_kind AS sourceKind,
            source_ref_id AS sourceRefId,
            page_number AS pageNumber,
            chunk_index AS chunkIndex,
            text_content AS textContent
          FROM search_documents
          WHERE paper_id = 'paper-1'
        `,
      )
      .all() as Array<{
      chunkIndex: number | null;
      pageNumber: number | null;
      sourceKind: string;
      sourceRefId: string;
      textContent: string;
    }>;
    const ftsRows = database
      .prepare(
        `
          SELECT search_text AS searchText
          FROM search_documents_fts
        `,
      )
      .all() as Array<{ searchText: string }>;
    const normalizedRows = rows.map((row) => ({
      chunkIndex: row.chunkIndex,
      pageNumber: row.pageNumber,
      sourceKind: row.sourceKind,
      sourceRefId: row.sourceRefId,
      textContent: row.textContent,
    }));
    const normalizedFtsRows = ftsRows.map((row) => ({
      searchText: row.searchText,
    }));

    assert.deepEqual(normalizedRows, [
      {
        chunkIndex: null,
        pageNumber: null,
        sourceKind: 'title',
        sourceRefId: 'paper-1',
        textContent: 'LEGO Supporting LLM-enhanced Games',
      },
    ]);
    assert.deepEqual(normalizedFtsRows, [
      {
        searchText: 'LEGO Supporting LLM-enhanced Games',
      },
    ]);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('rebuildPaperSearchProjection replaces stale rows with title and chunk projections', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-1',
      title: 'Paper One',
    });
    insertPaperChunk(database, {
      chunkIndex: 0,
      id: 'chunk-1',
      pageNumber: 2,
      paperId: 'paper-1',
      textContent: 'Memory controller overview',
    });
    insertPaperChunk(database, {
      chunkIndex: 1,
      id: 'chunk-2',
      pageNumber: 3,
      paperId: 'paper-1',
      textContent: 'Coherence scheduler details',
    });
    insertSearchDocument(database, {
      chunkIndex: 0,
      id: 'old-doc',
      pageNumber: 1,
      paperId: 'paper-1',
      sourceKind: 'chunk',
      sourceRefId: 'old-chunk',
      textContent: 'Old row',
    });

    rebuildPaperSearchProjection(database, { paperId: 'paper-1' });

    const rows = database
      .prepare(
        `
          SELECT
            source_kind AS sourceKind,
            source_ref_id AS sourceRefId,
            page_number AS pageNumber,
            chunk_index AS chunkIndex,
            text_content AS textContent
          FROM search_documents
          WHERE paper_id = 'paper-1'
          ORDER BY
            CASE source_kind
              WHEN 'title' THEN 0
              ELSE 1
            END ASC,
            page_number ASC,
            chunk_index ASC
        `,
      )
      .all() as Array<{
      chunkIndex: number | null;
      pageNumber: number | null;
      sourceKind: string;
      sourceRefId: string;
      textContent: string;
    }>;
    const ftsRows = database
      .prepare(
        `
          SELECT search_text AS searchText
          FROM search_documents_fts
          ORDER BY search_text ASC
        `,
      )
      .all() as Array<{ searchText: string }>;
    const normalizedRows = rows.map((row) => ({
      chunkIndex: row.chunkIndex,
      pageNumber: row.pageNumber,
      sourceKind: row.sourceKind,
      sourceRefId: row.sourceRefId,
      textContent: row.textContent,
    }));
    const normalizedFtsRows = ftsRows.map((row) => ({
      searchText: row.searchText,
    }));

    assert.deepEqual(normalizedRows, [
      {
        chunkIndex: null,
        pageNumber: null,
        sourceKind: 'title',
        sourceRefId: 'paper-1',
        textContent: 'Paper One',
      },
      {
        chunkIndex: 0,
        pageNumber: 2,
        sourceKind: 'chunk',
        sourceRefId: 'chunk-1',
        textContent: 'Memory controller overview',
      },
      {
        chunkIndex: 1,
        pageNumber: 3,
        sourceKind: 'chunk',
        sourceRefId: 'chunk-2',
        textContent: 'Coherence scheduler details',
      },
    ]);
    assert.deepEqual(normalizedFtsRows, [
      {
        searchText: 'Coherence scheduler details',
      },
      {
        searchText: 'Memory controller overview',
      },
      {
        searchText: 'Paper One',
      },
    ]);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('recoverMissingSearchProjections backfills parsed projections and title-only pending projections', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-done-missing',
      title: 'Cache Coherence Deep Dive',
    });
    insertPaperChunk(database, {
      chunkIndex: 0,
      id: 'chunk-done-1',
      pageNumber: 5,
      paperId: 'paper-done-missing',
      textContent: 'CIM support is explained in the coherence controller.',
    });
    insertPaperChunk(database, {
      chunkIndex: 1,
      id: 'chunk-done-2',
      pageNumber: 6,
      paperId: 'paper-done-missing',
      textContent: 'The scheduler coordinates memory and compute.',
    });

    insertPaper(database, {
      id: 'paper-done-ready',
      title: 'Indexed Paper',
    });
    insertPaperChunk(database, {
      chunkIndex: 0,
      id: 'chunk-ready-1',
      pageNumber: 2,
      paperId: 'paper-done-ready',
      textContent: 'Already indexed content.',
    });
    rebuildPaperSearchProjection(database, { paperId: 'paper-done-ready' });

    insertPaper(database, {
      id: 'paper-pending-missing-title',
      parseStatus: 'pending',
      title: 'Pending Search Title',
    });

    const recovery = recoverMissingSearchProjections(database);

    assert.deepEqual(recovery, {
      rebuiltPaperIds: ['paper-done-missing'],
      upsertedTitlePaperIds: ['paper-pending-missing-title'],
    });

    const recoveredDoneRows = database
      .prepare(
        `
          SELECT
            source_kind AS sourceKind,
            source_ref_id AS sourceRefId,
            page_number AS pageNumber,
            chunk_index AS chunkIndex,
            text_content AS textContent
          FROM search_documents
          WHERE paper_id = 'paper-done-missing'
          ORDER BY
            CASE source_kind
              WHEN 'title' THEN 0
              ELSE 1
            END ASC,
            page_number ASC,
            chunk_index ASC
        `,
      )
      .all() as Array<{
      chunkIndex: number | null;
      pageNumber: number | null;
      sourceKind: string;
      sourceRefId: string;
      textContent: string;
    }>;
    const pendingTitleRows = database
      .prepare(
        `
          SELECT
            source_kind AS sourceKind,
            source_ref_id AS sourceRefId,
            text_content AS textContent
          FROM search_documents
          WHERE paper_id = 'paper-pending-missing-title'
        `,
      )
      .all() as Array<{
      sourceKind: string;
      sourceRefId: string;
      textContent: string;
    }>;
    const normalizedRecoveredDoneRows = recoveredDoneRows.map((row) => ({
      chunkIndex: row.chunkIndex,
      pageNumber: row.pageNumber,
      sourceKind: row.sourceKind,
      sourceRefId: row.sourceRefId,
      textContent: row.textContent,
    }));
    const normalizedPendingTitleRows = pendingTitleRows.map((row) => ({
      sourceKind: row.sourceKind,
      sourceRefId: row.sourceRefId,
      textContent: row.textContent,
    }));

    assert.deepEqual(normalizedRecoveredDoneRows, [
      {
        chunkIndex: null,
        pageNumber: null,
        sourceKind: 'title',
        sourceRefId: 'paper-done-missing',
        textContent: 'Cache Coherence Deep Dive',
      },
      {
        chunkIndex: 0,
        pageNumber: 5,
        sourceKind: 'chunk',
        sourceRefId: 'chunk-done-1',
        textContent: 'CIM support is explained in the coherence controller.',
      },
      {
        chunkIndex: 1,
        pageNumber: 6,
        sourceKind: 'chunk',
        sourceRefId: 'chunk-done-2',
        textContent: 'The scheduler coordinates memory and compute.',
      },
    ]);
    assert.deepEqual(normalizedPendingTitleRows, [
      {
        sourceKind: 'title',
        sourceRefId: 'paper-pending-missing-title',
        textContent: 'Pending Search Title',
      },
    ]);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('recoverMissingSearchProjections rebuilds parsed papers when FTS rows are missing', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-fts-gap',
      title: 'Projection With Missing FTS',
    });
    insertPaperChunk(database, {
      chunkIndex: 0,
      id: 'chunk-fts-gap',
      pageNumber: 4,
      paperId: 'paper-fts-gap',
      textContent: 'CIM appears in this paragraph.',
    });
    rebuildPaperSearchProjection(database, { paperId: 'paper-fts-gap' });

    database
      .prepare(
        `
          DELETE FROM search_documents_fts
          WHERE search_document_id IN (
            SELECT id
            FROM search_documents
            WHERE paper_id = 'paper-fts-gap'
              AND source_kind = 'chunk'
          )
        `,
      )
      .run();

    const recovery = recoverMissingSearchProjections(database);
    const ftsRows = database
      .prepare(
        `
          SELECT search_text AS searchText
          FROM search_documents_fts
          ORDER BY search_text ASC
        `,
      )
      .all() as Array<{ searchText: string }>;
    const normalizedFtsRows = ftsRows.map((row) => ({
      searchText: row.searchText,
    }));

    assert.deepEqual(recovery, {
      rebuiltPaperIds: ['paper-fts-gap'],
      upsertedTitlePaperIds: [],
    });
    assert.deepEqual(normalizedFtsRows, [
      {
        searchText: 'CIM appears in this paragraph.',
      },
      {
        searchText: 'Projection With Missing FTS',
      },
    ]);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
