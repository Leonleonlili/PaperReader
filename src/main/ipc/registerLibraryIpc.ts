import type { DatabaseSync } from 'node:sqlite';

import { BrowserWindow, dialog, ipcMain } from 'electron';

import {
  createCanceledPdfImportResult,
  importPdfFiles,
} from '../db/importPdfs';
import { getLibrarySnapshot } from '../db/getLibrarySnapshot';
import {
  createFolder,
  deletePaper,
  deleteFolder,
  renameFolder,
} from '../db/manageFolders';
import type { PaperReaderDataPaths } from '../db/initializeDatabase';
import {
  LIBRARY_CREATE_FOLDER_CHANNEL,
  LIBRARY_DELETE_FOLDER_CHANNEL,
  LIBRARY_DELETE_PAPER_CHANNEL,
  LIBRARY_GET_SNAPSHOT_CHANNEL,
  LIBRARY_IMPORT_DROPPED_PDFS_CHANNEL,
  LIBRARY_IMPORT_PDFS_CHANNEL,
  LIBRARY_RENAME_FOLDER_CHANNEL,
  LIBRARY_RETRY_PDF_IMPORT_CHANNEL,
  type CreateLibraryFolderInput,
  type DeleteLibraryFolderInput,
  type DeleteLibraryPaperInput,
  type ImportDroppedLibraryPdfsInput,
  type ImportLibraryPdfsInput,
  type RenameLibraryFolderInput,
  type RetryLibraryPdfImportInput,
} from '../../shared/library';

export const registerLibraryIpc = ({
  database,
  paths,
  onImportedPapers,
}: {
  database: DatabaseSync;
  onImportedPapers?: (paperIds: string[]) => void;
  paths: PaperReaderDataPaths;
}): void => {
  const notifyImportedPapers = (paperIds: string[]) => {
    if (paperIds.length === 0) {
      return;
    }

    onImportedPapers?.(paperIds);
  };

  ipcMain.removeHandler(LIBRARY_GET_SNAPSHOT_CHANNEL);
  ipcMain.removeHandler(LIBRARY_CREATE_FOLDER_CHANNEL);
  ipcMain.removeHandler(LIBRARY_RENAME_FOLDER_CHANNEL);
  ipcMain.removeHandler(LIBRARY_DELETE_FOLDER_CHANNEL);
  ipcMain.removeHandler(LIBRARY_DELETE_PAPER_CHANNEL);
  ipcMain.removeHandler(LIBRARY_IMPORT_PDFS_CHANNEL);
  ipcMain.removeHandler(LIBRARY_IMPORT_DROPPED_PDFS_CHANNEL);
  ipcMain.removeHandler(LIBRARY_RETRY_PDF_IMPORT_CHANNEL);

  ipcMain.handle(LIBRARY_GET_SNAPSHOT_CHANNEL, async () =>
    getLibrarySnapshot(database),
  );
  ipcMain.handle(
    LIBRARY_CREATE_FOLDER_CHANNEL,
    async (_, input: CreateLibraryFolderInput) => createFolder(database, input),
  );
  ipcMain.handle(
    LIBRARY_RENAME_FOLDER_CHANNEL,
    async (_, input: RenameLibraryFolderInput) => renameFolder(database, input),
  );
  ipcMain.handle(
    LIBRARY_DELETE_FOLDER_CHANNEL,
    async (_, input: DeleteLibraryFolderInput) => deleteFolder(database, input),
  );
  ipcMain.handle(
    LIBRARY_DELETE_PAPER_CHANNEL,
    async (_, input: DeleteLibraryPaperInput) => deletePaper(database, input),
  );
  ipcMain.handle(
    LIBRARY_IMPORT_PDFS_CHANNEL,
    async (event, input: ImportLibraryPdfsInput) => {
      const ownerWindow = BrowserWindow.fromWebContents(event.sender);
      const pickerResult = await dialog.showOpenDialog(ownerWindow ?? undefined, {
        filters: [
          {
            extensions: ['pdf'],
            name: 'PDF Files',
          },
        ],
        properties: ['openFile', 'multiSelections'],
      });

      if (pickerResult.canceled) {
        return createCanceledPdfImportResult(database, input.folderId);
      }

      const importResult = importPdfFiles({
        database,
        filePaths: pickerResult.filePaths,
        folderId: input.folderId,
        papersPath: paths.papersPath,
      });

      notifyImportedPapers(importResult.imported.map((paper) => paper.paperId));
      return importResult;
    },
  );
  ipcMain.handle(
    LIBRARY_IMPORT_DROPPED_PDFS_CHANNEL,
    async (_, input: ImportDroppedLibraryPdfsInput) => {
      const importResult = importPdfFiles({
        database,
        filePaths: input.filePaths,
        folderId: input.folderId,
        papersPath: paths.papersPath,
      });

      notifyImportedPapers(importResult.imported.map((paper) => paper.paperId));
      return importResult;
    },
  );
  ipcMain.handle(
    LIBRARY_RETRY_PDF_IMPORT_CHANNEL,
    async (_, input: RetryLibraryPdfImportInput) => {
      const importResult = importPdfFiles({
        database,
        filePaths: input.filePaths,
        folderId: input.folderId,
        papersPath: paths.papersPath,
      });

      notifyImportedPapers(importResult.imported.map((paper) => paper.paperId));
      return importResult;
    },
  );
};
