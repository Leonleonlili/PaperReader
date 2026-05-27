import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  createFolder,
  deletePaper,
  deleteFolder,
  renameFolder,
} from '../../../../src/main/db/manageFolders';
import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-folders-'));
};

test('createFolder adds a trimmed folder and returns the refreshed library snapshot', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database } = initializeDatabase({ userDataPath });

    const snapshot = createFolder(database, {
      name: '  Computer Vision  ',
    });

    assert.deepEqual(snapshot.folders, [
      {
        id: snapshot.folders[0]?.id,
        name: 'Computer Vision',
        color: null,
        paperCount: 0,
      },
    ]);

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('renameFolder updates the folder name and returns the refreshed library snapshot', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database } = initializeDatabase({ userDataPath });
    const created = createFolder(database, { name: 'Robotics' });
    const folderId = created.folders[0]?.id;

    assert.ok(folderId);

    const snapshot = renameFolder(database, {
      id: folderId,
      name: 'Embodied AI',
    });

    assert.deepEqual(snapshot.folders, [
      {
        id: folderId,
        name: 'Embodied AI',
        color: null,
        paperCount: 0,
      },
    ]);

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('deleteFolder removes an empty folder and returns the refreshed library snapshot', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database } = initializeDatabase({ userDataPath });
    const created = createFolder(database, { name: 'Multimodal LLMs' });
    const folderId = created.folders[0]?.id;

    assert.ok(folderId);

    const snapshot = deleteFolder(database, { id: folderId });

    assert.deepEqual(snapshot.folders, []);

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('deleteFolder removes a non-empty folder, deletes its papers, and cleans up managed PDFs', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database } = initializeDatabase({ userDataPath });
    const created = createFolder(database, { name: 'Vision' });
    const folderId = created.folders[0]?.id;
    const managedPdfPath = join(userDataPath, 'managed-vision-paper.pdf');

    assert.ok(folderId);
    writeFileSync(managedPdfPath, '%PDF-1.7 managed vision paper');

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
        'paper-vision-1',
        folderId,
        'imported',
        'Visual Grounding',
        '["A. Author"]',
        '',
        null,
        managedPdfPath,
        'visual-grounding.pdf',
        'hash-vision-1',
        1024,
        null,
        null,
        2026,
        'CVPR',
        'ready',
        'pending',
        '2026-04-20T01:00:00.000Z',
        '2026-04-20T01:00:00.000Z',
      );

    const snapshot = deleteFolder(database, { id: folderId });
    const remainingPaperCount = database
      .prepare('SELECT COUNT(*) AS count FROM papers WHERE folder_id = ?')
      .get(folderId) as { count: number };

    assert.deepEqual(snapshot.folders, []);
    assert.equal(remainingPaperCount.count, 0);
    assert.equal(existsSync(managedPdfPath), false);

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('deletePaper removes only the selected paper, keeps its folder, and cleans up the managed PDF', () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const created = createFolder(database, { name: 'Vision' });
    const folderId = created.folders[0]?.id;
    const removedPdfPath = join(userDataPath, 'paper-to-remove.pdf');
    const keptPdfPath = join(userDataPath, 'paper-to-keep.pdf');

    assert.ok(folderId);
    writeFileSync(removedPdfPath, '%PDF-1.7 remove me');
    writeFileSync(keptPdfPath, '%PDF-1.7 keep me');

    const insertPaper = database.prepare(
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
    );

    insertPaper.run(
      'paper-remove',
      folderId,
      'imported',
      'Paper To Remove',
      '["A. Author"]',
      '',
      null,
      removedPdfPath,
      'paper-to-remove.pdf',
      'hash-remove',
      1024,
      null,
      null,
      2026,
      'CVPR',
      'ready',
      'done',
      '2026-04-20T01:00:00.000Z',
      '2026-04-20T01:00:00.000Z',
    );
    insertPaper.run(
      'paper-keep',
      folderId,
      'imported',
      'Paper To Keep',
      '["B. Author"]',
      '',
      null,
      keptPdfPath,
      'paper-to-keep.pdf',
      'hash-keep',
      2048,
      null,
      null,
      2026,
      'ECCV',
      'ready',
      'pending',
      '2026-04-20T02:00:00.000Z',
      '2026-04-20T02:00:00.000Z',
    );

    const snapshot = deletePaper(database, { id: 'paper-remove' });

    assert.deepEqual(snapshot.folders, [
      {
        id: folderId,
        name: 'Vision',
        color: null,
        paperCount: 1,
      },
    ]);
    assert.deepEqual(snapshot.papers, [
      {
        id: 'paper-keep',
        title: 'Paper To Keep',
        folderId,
        folderName: 'Vision',
        parseErrorMessage: null,
        parseStatus: 'pending',
        sourceType: 'imported',
      },
    ]);
    assert.equal(existsSync(removedPdfPath), false);
    assert.equal(existsSync(keptPdfPath), true);
  } finally {
    if (database !== null) {
      database.close();
    }

    rmSync(userDataPath, { force: true, recursive: true });
  }
});
