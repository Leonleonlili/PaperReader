import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';
import { resolveReaderPaperPdfFileUrl } from '../../../../src/main/protocol/registerReaderPdfProtocol';
import { createReaderPaperDocumentUrl } from '../../../../src/shared/reader';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-protocol-'));
};

test('resolveReaderPaperPdfFileUrl maps a reader paper URL to the managed PDF file URL', () => {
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

    const fileUrl = resolveReaderPaperPdfFileUrl(
      database,
      createReaderPaperDocumentUrl('paper-1'),
    );

    assert.equal(fileUrl, pathToFileURL(managedPdfPath).toString());

  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
