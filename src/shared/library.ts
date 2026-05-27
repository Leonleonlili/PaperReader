export const LIBRARY_GET_SNAPSHOT_CHANNEL = 'library:getSnapshot';
export const LIBRARY_CREATE_FOLDER_CHANNEL = 'library:createFolder';
export const LIBRARY_RENAME_FOLDER_CHANNEL = 'library:renameFolder';
export const LIBRARY_DELETE_FOLDER_CHANNEL = 'library:deleteFolder';
export const LIBRARY_DELETE_PAPER_CHANNEL = 'library:deletePaper';
export const LIBRARY_IMPORT_PDFS_CHANNEL = 'library:importPdfs';
export const LIBRARY_IMPORT_DROPPED_PDFS_CHANNEL = 'library:importDroppedPdfs';
export const LIBRARY_RETRY_PDF_IMPORT_CHANNEL = 'library:retryPdfImport';

export interface CreateLibraryFolderInput {
  name: string;
}

export interface RenameLibraryFolderInput {
  id: string;
  name: string;
}

export interface DeleteLibraryFolderInput {
  id: string;
}

export interface DeleteLibraryPaperInput {
  id: string;
}

export interface ImportLibraryPdfsInput {
  folderId: string;
}

export interface ImportDroppedLibraryPdfsInput {
  folderId: string;
  filePaths: string[];
}

export interface RetryLibraryPdfImportInput {
  folderId: string;
  filePaths: string[];
}

export interface LibraryFolderSummary {
  id: string;
  name: string;
  color: string | null;
  paperCount: number;
}

export interface LibraryPaperSummary {
  id: string;
  title: string;
  folderId: string | null;
  folderName: string | null;
  sourceType: 'imported' | 'arxiv';
  parseStatus: 'pending' | 'done' | 'failed';
  parseErrorMessage: string | null;
}

export interface LibrarySnapshot {
  folders: LibraryFolderSummary[];
  papers: LibraryPaperSummary[];
}

export interface ImportedPdfRecord {
  sourceFilePath: string;
  originalFileName: string;
  paperId: string;
  destinationFolderId: string;
}

export interface DuplicatePdfRecord {
  sourceFilePath: string;
  originalFileName: string;
  destinationFolderId: string;
  reason: string;
}

export interface FailedPdfRecord {
  sourceFilePath: string;
  originalFileName: string;
  destinationFolderId: string;
  errorMessage: string;
}

export interface PdfImportResult {
  destinationFolderId: string;
  destinationFolderName: string;
  imported: ImportedPdfRecord[];
  duplicates: DuplicatePdfRecord[];
  failed: FailedPdfRecord[];
  canceled: boolean;
  snapshot: LibrarySnapshot;
}
