import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';

import { createFolder } from '../../../../src/main/db/manageFolders';
import { importPdfFiles } from '../../../../src/main/db/importPdfs';
import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-import-'));
};

const createPdfFile = (directoryPath: string, fileName: string, contents: string): string => {
  const filePath = join(directoryPath, fileName);
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, contents);
  return filePath;
};

test('importPdfFiles copies PDFs into managed storage and inserts papers into the chosen folder', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database, paths } = initializeDatabase({ userDataPath });
    const snapshot = createFolder(database, { name: 'Computer Vision' });
    const folderId = snapshot.folders[0]?.id;
    const sourceFilePath = createPdfFile(
      userDataPath,
      'dense-scene-tokens.pdf',
      '%PDF-1.7 dense scene tokens',
    );

    assert.ok(folderId);

    const result = importPdfFiles({
      database,
      filePaths: [sourceFilePath],
      folderId,
      papersPath: paths.papersPath,
    });

    assert.equal(result.canceled, false);
    assert.equal(result.imported.length, 1);
    assert.equal(result.duplicates.length, 0);
    assert.equal(result.failed.length, 0);
    assert.equal(result.snapshot.papers.length, 1);
    assert.equal(result.snapshot.papers[0]?.title, 'dense-scene-tokens');

    const insertedPaper = database
      .prepare(
        `
          SELECT folder_id, original_file_name, pdf_path, file_size_bytes
          FROM papers
          WHERE id = ?
        `,
      )
      .get(result.imported[0]?.paperId) as {
      file_size_bytes: number;
      folder_id: string;
      original_file_name: string;
      pdf_path: string;
    };

    assert.equal(insertedPaper.folder_id, folderId);
    assert.equal(insertedPaper.original_file_name, 'dense-scene-tokens.pdf');
    assert.equal(insertedPaper.file_size_bytes > 0, true);
    assert.equal(existsSync(insertedPaper.pdf_path), true);
    assert.equal(readFileSync(insertedPaper.pdf_path, 'utf8'), '%PDF-1.7 dense scene tokens');

    const searchProjectionRows = database
      .prepare(
        `
          SELECT
            source_kind AS sourceKind,
            source_ref_id AS sourceRefId,
            text_content AS textContent
          FROM search_documents
          WHERE paper_id = ?
        `,
      )
      .all(result.imported[0]?.paperId) as Array<{
      sourceKind: string;
      sourceRefId: string;
      textContent: string;
    }>;

    assert.deepEqual(
      searchProjectionRows.map((row) => ({
        sourceKind: row.sourceKind,
        sourceRefId: row.sourceRefId,
        textContent: row.textContent,
      })),
      [
        {
          sourceKind: 'title',
          sourceRefId: result.imported[0]?.paperId ?? '',
          textContent: 'dense-scene-tokens',
        },
      ],
    );

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('importPdfFiles skips duplicate filenames inside the same folder', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database, paths } = initializeDatabase({ userDataPath });
    const snapshot = createFolder(database, { name: 'Vision' });
    const folderId = snapshot.folders[0]?.id;
    const firstPath = createPdfFile(userDataPath, 'vision-transformer.pdf', '%PDF-1.7 v1');
    const secondPath = createPdfFile(join(userDataPath, 'nested'), 'vision-transformer.pdf', '%PDF-1.7 v2');

    assert.ok(folderId);

    const firstResult = importPdfFiles({
      database,
      filePaths: [firstPath],
      folderId,
      papersPath: paths.papersPath,
    });
    const secondResult = importPdfFiles({
      database,
      filePaths: [secondPath],
      folderId,
      papersPath: paths.papersPath,
    });

    assert.equal(firstResult.imported.length, 1);
    assert.equal(secondResult.imported.length, 0);
    assert.equal(secondResult.duplicates.length, 1);
    assert.match(
      secondResult.duplicates[0]?.reason ?? '',
      /already exists in this folder/i,
    );

    const count = database
      .prepare('SELECT COUNT(*) AS count FROM papers WHERE folder_id = ?')
      .get(folderId) as { count: number };

    assert.equal(count.count, 1);

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('importPdfFiles allows the same filename in different folders', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database, paths } = initializeDatabase({ userDataPath });
    const firstFolderId = createFolder(database, { name: 'Vision' }).folders[0]?.id;
    const secondFolderId = createFolder(database, { name: 'Robotics' }).folders[1]?.id;
    const sourceFilePath = createPdfFile(
      userDataPath,
      'shared-name.pdf',
      '%PDF-1.7 shared name',
    );

    assert.ok(firstFolderId);
    assert.ok(secondFolderId);

    const firstResult = importPdfFiles({
      database,
      filePaths: [sourceFilePath],
      folderId: firstFolderId,
      papersPath: paths.papersPath,
    });
    const secondResult = importPdfFiles({
      database,
      filePaths: [sourceFilePath],
      folderId: secondFolderId,
      papersPath: paths.papersPath,
    });

    assert.equal(firstResult.imported.length, 1);
    assert.equal(secondResult.imported.length, 1);
    assert.equal(secondResult.duplicates.length, 0);

    const rows = database
      .prepare(
        `
          SELECT folder_id, original_file_name
          FROM papers
          WHERE original_file_name = ?
          ORDER BY folder_id
        `,
      )
      .all('shared-name.pdf') as Array<{
      folder_id: string;
      original_file_name: string;
    }>;

    assert.deepEqual(
      rows.map((row) => row.folder_id),
      [firstFolderId, secondFolderId].sort(),
    );

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('importPdfFiles ignores non-PDF file paths and reports missing PDFs as failures', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database, paths } = initializeDatabase({ userDataPath });
    const folderId = createFolder(database, { name: 'Agents' }).folders[0]?.id;
    const textFilePath = createPdfFile(userDataPath, 'notes.txt', 'not a pdf');
    const missingPdfPath = join(userDataPath, 'missing-paper.pdf');

    assert.ok(folderId);

    const result = importPdfFiles({
      database,
      filePaths: [textFilePath, missingPdfPath],
      folderId,
      papersPath: paths.papersPath,
    });

    assert.equal(result.imported.length, 0);
    assert.equal(result.duplicates.length, 0);
    assert.equal(result.failed.length, 1);
    assert.equal(
      basename(result.failed[0]?.sourceFilePath ?? ''),
      'missing-paper.pdf',
    );
    assert.equal(result.snapshot.papers.length, 0);

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('importPdfFiles can retry only the previously failed source paths', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database, paths } = initializeDatabase({ userDataPath });
    const folderId = createFolder(database, { name: 'LLM Systems' }).folders[0]?.id;
    const existingPath = createPdfFile(
      userDataPath,
      'survived.pdf',
      '%PDF-1.7 survived retry',
    );
    const missingPath = join(userDataPath, 'missing.pdf');

    assert.ok(folderId);

    const firstResult = importPdfFiles({
      database,
      filePaths: [existingPath, missingPath],
      folderId,
      papersPath: paths.papersPath,
    });

    assert.equal(firstResult.imported.length, 1);
    assert.equal(firstResult.failed.length, 1);

    const restoredPath = createPdfFile(
      userDataPath,
      'missing.pdf',
      '%PDF-1.7 restored for retry',
    );

    const retryResult = importPdfFiles({
      database,
      filePaths: firstResult.failed.map((file) => file.sourceFilePath),
      folderId,
      papersPath: paths.papersPath,
    });

    assert.equal(retryResult.imported.length, 1);
    assert.equal(retryResult.failed.length, 0);
    assert.equal(
      retryResult.imported[0]?.sourceFilePath,
      restoredPath,
    );

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
