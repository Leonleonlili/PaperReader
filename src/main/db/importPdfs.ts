import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import type {
  DuplicatePdfRecord,
  FailedPdfRecord,
  ImportedPdfRecord,
  PdfImportResult,
} from '../../shared/library';
import { getLibrarySnapshot } from './getLibrarySnapshot';
import { upsertPaperTitleSearchDocument } from './manageSearchDocuments';

interface ImportDestinationFolder {
  id: string;
  name: string;
}

export interface ImportPdfFilesOptions {
  database: DatabaseSync;
  folderId: string;
  filePaths: string[];
  papersPath: string;
}

const getImportDestinationFolder = (
  database: DatabaseSync,
  folderId: string,
): ImportDestinationFolder => {
  const folder = database
    .prepare(
      `
        SELECT id, name
        FROM folders
        WHERE id = ?
      `,
    )
    .get(folderId) as unknown as ImportDestinationFolder | undefined;

  if (folder === undefined) {
    throw new Error('Folder not found.');
  }

  return folder;
};

const isPdfFilePath = (filePath: string): boolean => {
  return extname(filePath).toLowerCase() === '.pdf';
};

const hasDuplicateFileNameInFolder = (
  database: DatabaseSync,
  folderId: string,
  originalFileName: string,
): boolean => {
  const result = database
    .prepare(
      `
        SELECT id
        FROM papers
        WHERE folder_id = ?
          AND original_file_name = ?
      `,
    )
    .get(folderId, originalFileName) as { id: string } | undefined;

  return result !== undefined;
};

const createManagedPdfPath = (papersPath: string): string => {
  return join(papersPath, `${randomUUID()}.pdf`);
};

const createCanceledResult = (
  database: DatabaseSync,
  destinationFolder: ImportDestinationFolder,
): PdfImportResult => {
  return {
    canceled: true,
    destinationFolderId: destinationFolder.id,
    destinationFolderName: destinationFolder.name,
    duplicates: [],
    failed: [],
    imported: [],
    snapshot: getLibrarySnapshot(database),
  };
};

export const createCanceledPdfImportResult = (
  database: DatabaseSync,
  folderId: string,
): PdfImportResult => {
  return createCanceledResult(database, getImportDestinationFolder(database, folderId));
};

export const importPdfFiles = ({
  database,
  folderId,
  filePaths,
  papersPath,
}: ImportPdfFilesOptions): PdfImportResult => {
  const destinationFolder = getImportDestinationFolder(database, folderId);
  const imported: ImportedPdfRecord[] = [];
  const duplicates: DuplicatePdfRecord[] = [];
  const failed: FailedPdfRecord[] = [];

  filePaths.filter(isPdfFilePath).forEach((sourceFilePath) => {
    const originalFileName = basename(sourceFilePath);

    if (
      hasDuplicateFileNameInFolder(database, destinationFolder.id, originalFileName)
    ) {
      duplicates.push({
        destinationFolderId: destinationFolder.id,
        originalFileName,
        reason: 'A paper with this filename already exists in this folder.',
        sourceFilePath,
      });
      return;
    }

    try {
      const fileBuffer = readFileSync(sourceFilePath);
      const managedPdfPath = createManagedPdfPath(papersPath);
      const now = new Date().toISOString();
      const paperId = randomUUID();
      const title = originalFileName.replace(/\.pdf$/i, '');
      const fileHash = createHash('sha256').update(fileBuffer).digest('hex');
      const fileSizeBytes = statSync(sourceFilePath).size;

      copyFileSync(sourceFilePath, managedPdfPath);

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
              created_at,
              updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
        )
        .run(
          paperId,
          destinationFolder.id,
          'imported',
          title,
          '[]',
          '',
          null,
          managedPdfPath,
          originalFileName,
          fileHash,
          fileSizeBytes,
          null,
          null,
          null,
          null,
          'ready',
          'pending',
          now,
          now,
        );
      upsertPaperTitleSearchDocument(database, { paperId });

      imported.push({
        destinationFolderId: destinationFolder.id,
        originalFileName,
        paperId,
        sourceFilePath,
      });
    } catch (error) {
      failed.push({
        destinationFolderId: destinationFolder.id,
        errorMessage: error instanceof Error ? error.message : String(error),
        originalFileName,
        sourceFilePath,
      });
    }
  });

  return {
    canceled: false,
    destinationFolderId: destinationFolder.id,
    destinationFolderName: destinationFolder.name,
    duplicates,
    failed,
    imported,
    snapshot: getLibrarySnapshot(database),
  };
};
