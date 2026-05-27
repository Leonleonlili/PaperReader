import type { DatabaseSync } from 'node:sqlite';

export interface AssistantPaperContextChunk {
  chunkIndex: number | null;
  pageNumber: number | null;
  sourceRefId: string;
  textContent: string;
}

export interface AssistantPaperContext {
  abstractText: string;
  chunks: AssistantPaperContextChunk[];
  introductionText: string | null;
  paperId: string;
  parseErrorMessage?: string | null;
  parseStatus?: 'pending' | 'done' | 'failed';
  title: string;
}

const normalizeChunkLimit = (limit: number | null): number | null => {
  if (
    limit === null ||
    !Number.isFinite(limit) ||
    !Number.isInteger(limit) ||
    limit <= 0
  ) {
    return null;
  }

  return limit;
};

const listPaperContextChunks = ({
  database,
  limit,
  paperId,
}: {
  database: DatabaseSync;
  limit: number | null;
  paperId: string;
}): AssistantPaperContextChunk[] => {
  const normalizedLimit = normalizeChunkLimit(limit);
  const limitClause = normalizedLimit === null ? '' : 'LIMIT ?';
  const params =
    normalizedLimit === null ? [paperId] : [paperId, normalizedLimit];
  const projectedChunks = database
    .prepare(
      `
        SELECT
          source_ref_id AS sourceRefId,
          page_number AS pageNumber,
          chunk_index AS chunkIndex,
          text_content AS textContent
        FROM search_documents
        WHERE paper_id = ?
          AND source_kind = 'chunk'
        ORDER BY page_number ASC, chunk_index ASC, source_ref_id ASC
        ${limitClause}
      `,
    )
    .all(...params) as unknown as AssistantPaperContextChunk[];

  if (projectedChunks.length > 0) {
    return projectedChunks;
  }

  return database
    .prepare(
      `
        SELECT
          id AS sourceRefId,
          page_number AS pageNumber,
          chunk_index AS chunkIndex,
          text_content AS textContent
        FROM paper_chunks
        WHERE paper_id = ?
        ORDER BY page_number ASC, chunk_index ASC, id ASC
        ${limitClause}
      `,
    )
    .all(...params) as unknown as AssistantPaperContextChunk[];
};

export const getAssistantPaperContext = ({
  database,
  limit = null,
  paperId,
}: {
  database: DatabaseSync;
  limit?: number | null;
  paperId: string;
  question: string;
}): AssistantPaperContext => {
  const paper = database
    .prepare(
      `
        SELECT
          id AS paperId,
          title AS title,
          abstract_text AS abstractText,
          introduction_text AS introductionText,
          parse_status AS parseStatus,
          parse_error_message AS parseErrorMessage
        FROM papers
        WHERE id = ?
      `,
    )
    .get(paperId) as
    | {
        abstractText: string;
        introductionText: string | null;
        paperId: string;
        parseErrorMessage: string | null;
        parseStatus: 'pending' | 'done' | 'failed';
        title: string;
      }
    | undefined;

  if (paper === undefined) {
    throw new Error('Paper not found.');
  }

  const chunks = listPaperContextChunks({
    database,
    limit,
    paperId,
  });

  return {
    abstractText: paper.abstractText,
    chunks,
    introductionText: paper.introductionText,
    paperId: paper.paperId,
    parseErrorMessage: paper.parseErrorMessage,
    parseStatus: paper.parseStatus,
    title: paper.title,
  };
};
