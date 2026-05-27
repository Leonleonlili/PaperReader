import { accessSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';

import type {
  GetReaderPaperDocumentInput,
  ReaderPaperDocument,
} from '../../shared/reader';
import { createReaderPaperDocumentUrl } from '../../shared/reader';

export interface ReaderPaperRow {
  id: string;
  title: string;
  originalFileName: string;
  pdfPath: string;
}

export const getReaderPaperRow = (
  database: DatabaseSync,
  paperId: string,
): ReaderPaperRow => {
  const paper = database
    .prepare(
      `
        SELECT
          id AS id,
          title AS title,
          original_file_name AS originalFileName,
          pdf_path AS pdfPath
        FROM papers
        WHERE id = ?
      `,
    )
    .get(paperId) as unknown as ReaderPaperRow | undefined;

  if (paper === undefined) {
    throw new Error('Paper not found.');
  }

  accessSync(paper.pdfPath);

  return paper;
};

export const getReaderPaperDocument = (
  database: DatabaseSync,
  input: GetReaderPaperDocumentInput,
): ReaderPaperDocument => {
  const paper = getReaderPaperRow(database, input.paperId);

  return {
    paperId: paper.id,
    title: paper.title,
    originalFileName: paper.originalFileName,
    documentUrl: createReaderPaperDocumentUrl(paper.id),
  };
};
