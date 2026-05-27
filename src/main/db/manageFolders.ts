import { randomUUID } from 'node:crypto';
import { existsSync, rmSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import type {
  CreateLibraryFolderInput,
  DeleteLibraryFolderInput,
  DeleteLibraryPaperInput,
  LibrarySnapshot,
  RenameLibraryFolderInput,
} from '../../shared/library';
import { getLibrarySnapshot } from './getLibrarySnapshot';

const normalizeFolderName = (name: string): string => {
  const trimmedName = name.trim();

  if (trimmedName.length === 0) {
    throw new Error('Folder name cannot be empty.');
  }

  return trimmedName;
};

const mapFolderMutationError = (error: unknown): never => {
  if (
    error instanceof Error &&
    error.message.includes('UNIQUE constraint failed: folders.name')
  ) {
    throw new Error('A folder with this name already exists.');
  }

  throw error;
};

const getFolderSortOrder = (database: DatabaseSync): number => {
  const result = database
    .prepare(
      `
        SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_sort_order
        FROM folders
      `,
    )
    .get() as { next_sort_order: number };

  return Number(result.next_sort_order);
};

const ensureFolderExists = (database: DatabaseSync, folderId: string): void => {
  const folder = database
    .prepare(
      `
        SELECT id
        FROM folders
        WHERE id = ?
      `,
    )
    .get(folderId) as { id: string } | undefined;

  if (folder === undefined) {
    throw new Error('Folder not found.');
  }
};

const getPaperDeletionRecord = (
  database: DatabaseSync,
  paperId: string,
): { id: string; pdfPath: string } => {
  const paper = database
    .prepare(
      `
        SELECT id, pdf_path AS pdfPath
        FROM papers
        WHERE id = ?
      `,
    )
    .get(paperId) as { id: string; pdfPath: string } | undefined;

  if (paper === undefined) {
    throw new Error('Paper not found.');
  }

  return paper;
};

const removeManagedPdfCopy = (pdfPath: string): void => {
  if (!isAbsolute(pdfPath) || !existsSync(pdfPath)) {
    return;
  }

  try {
    if (statSync(pdfPath).isFile()) {
      rmSync(pdfPath, { force: true });
    }
  } catch (error) {
    console.warn(`[library] unable to remove managed pdf copy at ${pdfPath}`, error);
  }
};

export const createFolder = (
  database: DatabaseSync,
  input: CreateLibraryFolderInput,
): LibrarySnapshot => {
  try {
    const now = new Date().toISOString();
    const name = normalizeFolderName(input.name);

    database
      .prepare(
        `
          INSERT INTO folders (id, name, color, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
      )
      .run(randomUUID(), name, null, getFolderSortOrder(database), now, now);

    return getLibrarySnapshot(database);
  } catch (error) {
    mapFolderMutationError(error);
  }
};

export const renameFolder = (
  database: DatabaseSync,
  input: RenameLibraryFolderInput,
): LibrarySnapshot => {
  try {
    ensureFolderExists(database, input.id);

    database
      .prepare(
        `
          UPDATE folders
          SET name = ?, updated_at = ?
          WHERE id = ?
        `,
      )
      .run(normalizeFolderName(input.name), new Date().toISOString(), input.id);

    return getLibrarySnapshot(database);
  } catch (error) {
    mapFolderMutationError(error);
  }
};

export const deleteFolder = (
  database: DatabaseSync,
  input: DeleteLibraryFolderInput,
): LibrarySnapshot => {
  ensureFolderExists(database, input.id);

  const papersInFolder = database
    .prepare(
      `
        SELECT id, pdf_path
        FROM papers
        WHERE folder_id = ?
      `,
    )
    .all(input.id) as Array<{ id: string; pdf_path: string }>;

  database.exec('BEGIN');

  try {
    database
      .prepare(
        `
          DELETE FROM papers
          WHERE folder_id = ?
        `,
      )
      .run(input.id);

    database
      .prepare(
        `
          DELETE FROM folders
          WHERE id = ?
        `,
      )
      .run(input.id);

    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }

  papersInFolder.forEach((paper) => {
    removeManagedPdfCopy(paper.pdf_path);
  });

  return getLibrarySnapshot(database);
};

export const deletePaper = (
  database: DatabaseSync,
  input: DeleteLibraryPaperInput,
): LibrarySnapshot => {
  const paper = getPaperDeletionRecord(database, input.id);

  database.exec('BEGIN');

  try {
    database
      .prepare(
        `
          DELETE FROM papers
          WHERE id = ?
        `,
      )
      .run(input.id);

    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }

  removeManagedPdfCopy(paper.pdfPath);

  return getLibrarySnapshot(database);
};
