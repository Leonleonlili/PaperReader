import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  createReaderPaperDocumentUrl,
} from '../../../../src/shared/reader';
import { getReaderPaperDocument } from '../../../../src/main/db/getReaderPaperDocument';
import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-reader-'));
};

test('getReaderPaperDocument returns the selected paper metadata and protocol URL', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const managedPdfPath = join(userDataPath, 'dense-scene-tokens.pdf');
    writeFileSync(managedPdfPath, '%PDF-1.7 dense scene tokens');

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
        'paper-1',
        null,
        'imported',
        'Dense Scene Tokens',
        '[]',
        '',
        null,
        managedPdfPath,
        'dense-scene-tokens.pdf',
        'hash-paper-1',
        4096,
        null,
        null,
        2026,
        'CVPR',
        'ready',
        'pending',
        '2026-04-20T01:00:00.000Z',
        '2026-04-20T01:00:00.000Z',
      );

    const document = getReaderPaperDocument(database, {
      paperId: 'paper-1',
    });

    assert.equal(document.paperId, 'paper-1');
    assert.equal(document.title, 'Dense Scene Tokens');
    assert.equal(document.originalFileName, 'dense-scene-tokens.pdf');
    assert.equal(document.documentUrl, createReaderPaperDocumentUrl('paper-1'));

  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('getReaderPaperDocument rejects when the selected paper record does not exist', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    assert.throws(
      () => getReaderPaperDocument(database, { paperId: 'missing-paper' }),
      /Paper not found\./i,
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('getReaderPaperDocument rejects when the managed PDF copy is missing', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const missingPdfPath = join(userDataPath, 'missing-paper.pdf');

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
        'paper-2',
        null,
        'imported',
        'Missing PDF',
        '[]',
        '',
        null,
        missingPdfPath,
        'missing-paper.pdf',
        'hash-paper-2',
        1024,
        null,
        null,
        2026,
        'NeurIPS',
        'ready',
        'pending',
        '2026-04-20T01:00:00.000Z',
        '2026-04-20T01:00:00.000Z',
      );

    assert.throws(
      () => getReaderPaperDocument(database, { paperId: 'paper-2' }),
      /ENOENT/i,
    );

  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
