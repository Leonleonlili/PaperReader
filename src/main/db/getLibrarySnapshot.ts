import type { DatabaseSync } from 'node:sqlite';

import type {
  LibraryFolderSummary,
  LibraryPaperSummary,
  LibrarySnapshot,
} from '../../shared/library';

interface LibraryFolderRow {
  id: string;
  name: string;
  color: string | null;
  paperCount: number;
}

interface LibraryPaperRow {
  id: string;
  title: string;
  folderId: string | null;
  folderName: string | null;
  sourceType: 'imported' | 'arxiv';
  parseStatus: 'pending' | 'done' | 'failed';
  parseErrorMessage: string | null;
}

export const getLibrarySnapshot = (
  database: DatabaseSync,
): LibrarySnapshot => {
  const folders = database
    .prepare(
      `
        SELECT
          folders.id AS id,
          folders.name AS name,
          folders.color AS color,
          COUNT(papers.id) AS paperCount
        FROM folders
        LEFT JOIN papers ON papers.folder_id = folders.id
        GROUP BY folders.id
        ORDER BY folders.sort_order ASC, folders.created_at ASC, folders.name COLLATE NOCASE ASC
      `,
    )
    .all() as unknown as LibraryFolderRow[];

  const papers = database
    .prepare(
      `
        SELECT
          papers.id AS id,
          papers.title AS title,
          papers.folder_id AS folderId,
          folders.name AS folderName,
          papers.source_type AS sourceType,
          papers.parse_status AS parseStatus,
          papers.parse_error_message AS parseErrorMessage
        FROM papers
        LEFT JOIN folders ON folders.id = papers.folder_id
        ORDER BY papers.updated_at DESC, papers.created_at DESC, papers.title COLLATE NOCASE ASC
      `,
    )
    .all() as unknown as LibraryPaperRow[];

  return {
    folders: folders.map((folder): LibraryFolderSummary => ({
      id: folder.id,
      name: folder.name,
      color: folder.color,
      paperCount: Number(folder.paperCount),
    })),
    papers: papers.map((paper): LibraryPaperSummary => ({
      id: paper.id,
      title: paper.title,
      folderId: paper.folderId,
      folderName: paper.folderName,
      sourceType: paper.sourceType,
      parseStatus: paper.parseStatus,
      parseErrorMessage: paper.parseErrorMessage,
    })),
  };
};
