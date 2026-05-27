import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { getLibrarySnapshot } from '../../../../src/main/db/getLibrarySnapshot';
import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-library-'));
};

test('getLibrarySnapshot returns folders with paper counts and papers with folder labels', () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    database
      .prepare(
        `
          INSERT INTO folders (id, name, color, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        'folder-vision',
        'Computer Vision',
        '#4f83ff',
        2,
        '2026-04-19T10:00:00.000Z',
        '2026-04-19T10:00:00.000Z',
      );
    database
      .prepare(
        `
          INSERT INTO folders (id, name, color, sort_order, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        'folder-llm',
        'Multimodal LLMs',
        null,
        1,
        '2026-04-19T09:00:00.000Z',
        '2026-04-19T09:00:00.000Z',
      );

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
          parse_error_message,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    );

    insertPaper.run(
      'paper-1',
      'folder-llm',
      'imported',
      'Vision-Language Planning',
      '["A. Author"]',
      '',
      null,
      'papers/paper-1.pdf',
      'paper-1.pdf',
      'hash-1',
      1024,
      null,
      null,
      2026,
      'CVPR',
      'ready',
      'pending',
      null,
      '2026-04-19T10:10:00.000Z',
      '2026-04-19T10:10:00.000Z',
    );
    insertPaper.run(
      'paper-2',
      null,
      'arxiv',
      'Robust Retrieval Agents',
      '["B. Author"]',
      '',
      null,
      'papers/paper-2.pdf',
      'paper-2.pdf',
      'hash-2',
      2048,
      null,
      '2604.00001',
      2026,
      null,
      'pending',
      'pending',
      'Managed PDF file is missing.',
      '2026-04-19T10:20:00.000Z',
      '2026-04-19T10:20:00.000Z',
    );
    insertPaper.run(
      'paper-3',
      'folder-vision',
      'imported',
      'Dense Scene Tokens',
      '["C. Author"]',
      '',
      null,
      'papers/paper-3.pdf',
      'paper-3.pdf',
      'hash-3',
      4096,
      null,
      null,
      2025,
      'NeurIPS',
      'ready',
      'done',
      null,
      '2026-04-19T10:30:00.000Z',
      '2026-04-19T10:30:00.000Z',
    );

    const snapshot = getLibrarySnapshot(database);

    assert.deepEqual(snapshot.folders, [
      {
        color: null,
        id: 'folder-llm',
        name: 'Multimodal LLMs',
        paperCount: 1,
      },
      {
        color: '#4f83ff',
        id: 'folder-vision',
        name: 'Computer Vision',
        paperCount: 1,
      },
    ]);
    assert.deepEqual(snapshot.papers, [
      {
        folderId: 'folder-vision',
        folderName: 'Computer Vision',
        id: 'paper-3',
        parseErrorMessage: null,
        parseStatus: 'done',
        sourceType: 'imported',
        title: 'Dense Scene Tokens',
      },
      {
        folderId: null,
        folderName: null,
        id: 'paper-2',
        parseErrorMessage: 'Managed PDF file is missing.',
        parseStatus: 'pending',
        sourceType: 'arxiv',
        title: 'Robust Retrieval Agents',
      },
      {
        folderId: 'folder-llm',
        folderName: 'Multimodal LLMs',
        id: 'paper-1',
        parseErrorMessage: null,
        parseStatus: 'pending',
        sourceType: 'imported',
        title: 'Vision-Language Planning',
      },
    ]);

  } finally {
    if (database !== null) {
      database.close();
    }

    rmSync(userDataPath, { force: true, recursive: true });
  }
});
