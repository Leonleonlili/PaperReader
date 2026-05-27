import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';
import { getAssistantPaperContext } from '../../../../src/main/db/getAssistantPaperContext';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-assistant-context-'));
};

test('getAssistantPaperContext returns current-paper metadata and all ordered paper chunks', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    const now = new Date().toISOString();
    const pdfPath = join(userDataPath, 'paper-1.pdf');
    writeFileSync(pdfPath, '%PDF-1.7 assistant context');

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
          VALUES (?, NULL, 'imported', ?, '[]', ?, ?, ?, 'paper-1.pdf', NULL, 1, NULL, NULL, NULL, NULL, 'ready', 'done', ?, ?)
        `,
      )
      .run(
        'paper-1',
        'Compact Vision-Language Models',
        'Abstract text',
        'Introduction text',
        pdfPath,
        now,
        now,
      );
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
          VALUES (?, NULL, 'imported', ?, '[]', ?, ?, ?, 'paper-2.pdf', NULL, 1, NULL, NULL, NULL, NULL, 'ready', 'done', ?, ?)
        `,
      )
      .run(
        'paper-2',
        'Another Paper',
        'Another abstract',
        'Another introduction',
        pdfPath,
        now,
        now,
      );
    database
      .prepare(
        `
          INSERT INTO search_documents (
            id,
            paper_id,
            source_kind,
            source_ref_id,
            page_number,
            chunk_index,
            text_content,
            created_at,
            updated_at
          )
          VALUES (?, ?, 'chunk', ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        'search-1',
        'paper-1',
        'chunk-1',
        1,
        0,
        'The model fuses image tokens with instruction tokens.',
        now,
        now,
      );
    database
      .prepare(
        `
          INSERT INTO search_documents (
            id,
            paper_id,
            source_kind,
            source_ref_id,
            page_number,
            chunk_index,
            text_content,
            created_at,
            updated_at
          )
          VALUES (?, ?, 'chunk', ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        'search-3',
        'paper-1',
        'chunk-3',
        7,
        6,
        'Later in the paper, Figure 4 maps each challenge to a mitigation pipeline.',
        now,
        now,
      );
    database
      .prepare(
        `
          INSERT INTO search_documents (
            id,
            paper_id,
            source_kind,
            source_ref_id,
            page_number,
            chunk_index,
            text_content,
            created_at,
            updated_at
          )
          VALUES (?, ?, 'chunk', ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        'search-2',
        'paper-2',
        'chunk-2',
        2,
        0,
        'This unrelated paper discusses a completely different method.',
        now,
        now,
      );
    database
      .prepare(
        `
          INSERT INTO search_documents_fts (search_document_id, search_text)
          VALUES (?, ?)
        `,
      )
      .run('search-1', 'The model fuses image tokens with instruction tokens.');
    database
      .prepare(
        `
          INSERT INTO search_documents_fts (search_document_id, search_text)
          VALUES (?, ?)
        `,
      )
      .run(
        'search-3',
        'Later in the paper, Figure 4 maps each challenge to a mitigation pipeline.',
      );
    database
      .prepare(
        `
          INSERT INTO search_documents_fts (search_document_id, search_text)
          VALUES (?, ?)
        `,
      )
      .run(
        'search-2',
        'This unrelated paper discusses a completely different method.',
      );

    const context = getAssistantPaperContext({
      database,
      paperId: 'paper-1',
      question: 'How does the model fuse tokens?',
    });

    assert.equal(context.title, 'Compact Vision-Language Models');
    assert.equal(context.abstractText, 'Abstract text');
    assert.equal(context.introductionText, 'Introduction text');
    assert.equal(context.chunks.length, 2);
    assert.equal(context.chunks[0]?.sourceRefId, 'chunk-1');
    assert.equal(
      context.chunks[0]?.textContent,
      'The model fuses image tokens with instruction tokens.',
    );
    assert.equal(context.chunks[1]?.sourceRefId, 'chunk-3');
    assert.equal(context.chunks[1]?.pageNumber, 7);
    assert.equal(
      context.chunks[1]?.textContent,
      'Later in the paper, Figure 4 maps each challenge to a mitigation pipeline.',
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
