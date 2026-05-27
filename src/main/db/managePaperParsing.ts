import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

type PaperSectionType = 'abstract' | 'introduction';

export interface PaperParseSource {
  paperId: string;
  pdfPath: string;
}

export interface PaperSectionRecordInput {
  content: string;
  extractionMethod: string;
  pageEnd: number;
  pageStart: number;
  sectionTitle: string;
  sectionType: PaperSectionType;
}

export interface PaperChunkRecordInput {
  bboxJson: string | null;
  charEnd: number | null;
  charStart: number | null;
  chunkIndex: number;
  pageNumber: number;
  sectionType: PaperSectionType | null;
  textContent: string;
}

export interface PersistPaperParseSuccessInput {
  abstractText: string;
  chunks: PaperChunkRecordInput[];
  introductionText: string | null;
  paperId: string;
  sections: PaperSectionRecordInput[];
}

export interface MarkPaperParseFailedInput {
  message: string;
  paperId: string;
}

const FAKE_WORKER_FAILURE_PREFIX = 'Setting up fake worker failed:';

const ensurePaperExists = (database: DatabaseSync, paperId: string): void => {
  const paper = database
    .prepare(
      `
        SELECT id
        FROM papers
        WHERE id = ?
      `,
    )
    .get(paperId) as { id: string } | undefined;

  if (paper === undefined) {
    throw new Error('Paper not found.');
  }
};

const normalizeRequiredText = (value: string, fieldName: string): string => {
  const normalizedValue = value.trim();

  if (normalizedValue.length === 0) {
    throw new Error(`${fieldName} cannot be empty.`);
  }

  return normalizedValue;
};

const normalizeOptionalText = (value: string | null): string | null => {
  if (value === null) {
    return null;
  }

  const normalizedValue = value.trim();
  return normalizedValue.length === 0 ? null : normalizedValue;
};

const normalizePageNumber = (value: number, fieldName: string): number => {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive integer.`);
  }

  return value;
};

const normalizeChunkIndex = (value: number): number => {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error('Chunk index must be a non-negative integer.');
  }

  return value;
};

const normalizeOptionalInteger = (
  value: number | null,
  fieldName: string,
): number | null => {
  if (value === null) {
    return null;
  }

  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative integer when present.`);
  }

  return value;
};

const normalizeSectionInput = (
  input: PaperSectionRecordInput,
): PaperSectionRecordInput => {
  const pageStart = normalizePageNumber(input.pageStart, 'Section page start');
  const pageEnd = normalizePageNumber(input.pageEnd, 'Section page end');

  if (pageEnd < pageStart) {
    throw new Error('Section page end cannot be before page start.');
  }

  return {
    content: normalizeRequiredText(input.content, 'Section content'),
    extractionMethod: normalizeRequiredText(
      input.extractionMethod,
      'Section extraction method',
    ),
    pageEnd,
    pageStart,
    sectionTitle: normalizeRequiredText(input.sectionTitle, 'Section title'),
    sectionType: input.sectionType,
  };
};

const normalizeChunkInput = (input: PaperChunkRecordInput): PaperChunkRecordInput => {
  const charStart = normalizeOptionalInteger(input.charStart, 'Chunk char start');
  const charEnd = normalizeOptionalInteger(input.charEnd, 'Chunk char end');

  if (charStart !== null && charEnd !== null && charEnd < charStart) {
    throw new Error('Chunk char end cannot be before char start.');
  }

  return {
    bboxJson: normalizeOptionalText(input.bboxJson),
    charEnd,
    charStart,
    chunkIndex: normalizeChunkIndex(input.chunkIndex),
    pageNumber: normalizePageNumber(input.pageNumber, 'Chunk page number'),
    sectionType: input.sectionType,
    textContent: normalizeRequiredText(input.textContent, 'Chunk text content'),
  };
};

export const listPendingPaperIds = (database: DatabaseSync): string[] => {
  const rows = database
    .prepare(
      `
        SELECT id
        FROM papers
        WHERE parse_status = 'pending'
        ORDER BY created_at ASC, id ASC
      `,
    )
    .all() as Array<{ id: string }>;

  return rows.map((row) => row.id);
};

export const getPaperParseSource = (
  database: DatabaseSync,
  paperId: string,
): PaperParseSource => {
  const paper = database
    .prepare(
      `
        SELECT
          id AS paperId,
          pdf_path AS pdfPath
        FROM papers
        WHERE id = ?
      `,
    )
    .get(paperId) as unknown as PaperParseSource | undefined;

  if (paper === undefined) {
    throw new Error('Paper not found.');
  }

  return {
    paperId: paper.paperId,
    pdfPath: paper.pdfPath,
  };
};

export const persistPaperParseSuccess = (
  database: DatabaseSync,
  input: PersistPaperParseSuccessInput,
): void => {
  ensurePaperExists(database, input.paperId);

  const sections = input.sections.map(normalizeSectionInput);
  const chunks = input.chunks.map(normalizeChunkInput);
  const abstractText = input.abstractText.trim();
  const introductionText = normalizeOptionalText(input.introductionText);
  const now = new Date().toISOString();

  database.exec('BEGIN');

  try {
    database
      .prepare(
        `
          DELETE FROM paper_sections
          WHERE paper_id = ?
        `,
      )
      .run(input.paperId);
    database
      .prepare(
        `
          DELETE FROM paper_chunks
          WHERE paper_id = ?
        `,
      )
      .run(input.paperId);

    const insertSectionStatement = database.prepare(
      `
        INSERT INTO paper_sections (
          id,
          paper_id,
          section_type,
          section_title,
          page_start,
          page_end,
          content,
          extraction_method,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    );
    const insertChunkStatement = database.prepare(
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
    );

    sections.forEach((section) => {
      insertSectionStatement.run(
        randomUUID(),
        input.paperId,
        section.sectionType,
        section.sectionTitle,
        section.pageStart,
        section.pageEnd,
        section.content,
        section.extractionMethod,
        now,
        now,
      );
    });
    chunks.forEach((chunk) => {
      insertChunkStatement.run(
        randomUUID(),
        input.paperId,
        chunk.pageNumber,
        chunk.chunkIndex,
        chunk.sectionType,
        chunk.textContent,
        chunk.charStart,
        chunk.charEnd,
        chunk.bboxJson,
        now,
      );
    });

    database
      .prepare(
        `
          UPDATE papers
          SET
            abstract_text = ?,
            introduction_text = ?,
            parse_status = 'done',
            parse_error_message = NULL,
            updated_at = ?
          WHERE id = ?
        `,
      )
      .run(abstractText, introductionText, now, input.paperId);

    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
};

export const markPaperParseFailed = (
  database: DatabaseSync,
  input: MarkPaperParseFailedInput,
): void => {
  ensurePaperExists(database, input.paperId);

  database
    .prepare(
      `
        UPDATE papers
        SET
          parse_status = 'failed',
          parse_error_message = ?,
          updated_at = ?
        WHERE id = ?
      `,
    )
    .run(
      normalizeRequiredText(input.message, 'Parse error message'),
      new Date().toISOString(),
      input.paperId,
    );
};

export const requeueParsedPapersForChunkOrderRepair = (
  database: DatabaseSync,
): string[] => {
  const paperRows = database
    .prepare(
      `
        SELECT papers.id AS id
        FROM papers
        WHERE papers.parse_status = 'done'
          AND EXISTS (
            SELECT 1
            FROM paper_chunks
            WHERE paper_chunks.paper_id = papers.id
          )
        ORDER BY papers.created_at ASC, papers.id ASC
      `,
    )
    .all() as Array<{ id: string }>;

  if (paperRows.length === 0) {
    return [];
  }

  const now = new Date().toISOString();
  const updateStatement = database.prepare(
    `
      UPDATE papers
      SET
        parse_status = 'pending',
        parse_error_message = NULL,
        updated_at = ?
      WHERE id = ?
    `,
  );
  const deleteSearchFtsStatement = database.prepare(
    `
      DELETE FROM search_documents_fts
      WHERE search_document_id IN (
        SELECT id
        FROM search_documents
        WHERE paper_id = ?
      )
    `,
  );
  const deleteSearchDocumentsStatement = database.prepare(
    `
      DELETE FROM search_documents
      WHERE paper_id = ?
    `,
  );

  paperRows.forEach((paperRow) => {
    updateStatement.run(now, paperRow.id);
    deleteSearchFtsStatement.run(paperRow.id);
    deleteSearchDocumentsStatement.run(paperRow.id);
  });

  return paperRows.map((paperRow) => paperRow.id);
};

export const requeueRecoverablePaperParseFailures = (
  database: DatabaseSync,
): string[] => {
  const paperRows = database
    .prepare(
      `
        SELECT id
        FROM papers
        WHERE parse_status = 'failed'
          AND parse_error_message LIKE ?
        ORDER BY updated_at ASC, id ASC
      `,
    )
    .all(`${FAKE_WORKER_FAILURE_PREFIX}%`) as Array<{ id: string }>;

  if (paperRows.length === 0) {
    return [];
  }

  const now = new Date().toISOString();
  const updateStatement = database.prepare(
    `
      UPDATE papers
      SET
        parse_status = 'pending',
        parse_error_message = NULL,
        updated_at = ?
      WHERE id = ?
    `,
  );

  paperRows.forEach((paperRow) => {
    updateStatement.run(now, paperRow.id);
  });

  return paperRows.map((paperRow) => paperRow.id);
};

export const requeuePaperParseFailuresForPdfJsAssetRepair = (
  database: DatabaseSync,
): string[] => {
  const paperRows = database
    .prepare(
      `
        SELECT id
        FROM papers
        WHERE parse_status = 'failed'
          AND (
            parse_error_message LIKE ?
            OR parse_error_message LIKE ?
            OR parse_error_message LIKE ?
            OR parse_error_message LIKE ?
          )
        ORDER BY updated_at ASC, id ASC
      `,
    )
    .all(
      `${FAKE_WORKER_FAILURE_PREFIX}%`,
      'No readable text content was extracted from the PDF.%',
      '%CMap%',
      '%standardFontDataUrl%',
    ) as Array<{ id: string }>;

  if (paperRows.length === 0) {
    return [];
  }

  const now = new Date().toISOString();
  const updateStatement = database.prepare(
    `
      UPDATE papers
      SET
        parse_status = 'pending',
        parse_error_message = NULL,
        updated_at = ?
      WHERE id = ?
    `,
  );

  paperRows.forEach((paperRow) => {
    updateStatement.run(now, paperRow.id);
  });

  return paperRows.map((paperRow) => paperRow.id);
};
