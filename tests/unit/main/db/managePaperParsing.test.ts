import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';
import {
  getPaperParseSource,
  listPendingPaperIds,
  markPaperParseFailed,
  persistPaperParseSuccess,
  requeuePaperParseFailuresForPdfJsAssetRepair,
  requeueParsedPapersForChunkOrderRepair,
  requeueRecoverablePaperParseFailures,
} from '../../../../src/main/db/managePaperParsing';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-parse-db-'));
};

const insertPaper = (
  database: ReturnType<typeof initializeDatabase>['database'],
  {
    id,
    parseErrorMessage = null,
    parseStatus,
    pdfPath,
  }: {
    id: string;
    parseErrorMessage?: string | null;
    parseStatus: 'pending' | 'done' | 'failed';
    pdfPath: string;
  },
) => {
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
          parse_error_message,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      id,
      null,
      'imported',
      `Title ${id}`,
      '[]',
      '',
      null,
      pdfPath,
      `${id}.pdf`,
      null,
      1024,
      null,
      null,
      null,
      null,
      'ready',
      parseStatus,
      parseErrorMessage,
      '2026-04-20T00:00:00.000Z',
      '2026-04-20T00:00:00.000Z',
    );
};

test('listPendingPaperIds returns only pending papers in created order', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-pending-1',
      parseStatus: 'pending',
      pdfPath: 'C:\\papers\\paper-pending-1.pdf',
    });
    insertPaper(database, {
      id: 'paper-done',
      parseStatus: 'done',
      pdfPath: 'C:\\papers\\paper-done.pdf',
    });
    insertPaper(database, {
      id: 'paper-pending-2',
      parseStatus: 'pending',
      pdfPath: 'C:\\papers\\paper-pending-2.pdf',
    });

    assert.deepEqual(listPendingPaperIds(database), [
      'paper-pending-1',
      'paper-pending-2',
    ]);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('getPaperParseSource returns the managed PDF path for a paper', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-source',
      parseStatus: 'pending',
      pdfPath: 'C:\\managed\\paper-source.pdf',
    });

    assert.deepEqual(getPaperParseSource(database, 'paper-source'), {
      paperId: 'paper-source',
      pdfPath: 'C:\\managed\\paper-source.pdf',
    });
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('persistPaperParseSuccess replaces old rows, backfills fields, and marks the paper done', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-1',
      parseStatus: 'pending',
      pdfPath: 'C:\\managed\\paper-1.pdf',
    });

    database.exec(`
      INSERT INTO paper_sections (
        id, paper_id, section_type, section_title, page_start, page_end,
        content, extraction_method, created_at, updated_at
      ) VALUES (
        'old-section', 'paper-1', 'abstract', 'Abstract', 1, 1,
        'Old abstract', 'pdfjs-main', '2026-04-20T00:00:00.000Z', '2026-04-20T00:00:00.000Z'
      );

      INSERT INTO paper_chunks (
        id, paper_id, page_number, chunk_index, section_type,
        text_content, char_start, char_end, bbox_json, created_at
      ) VALUES (
        'old-chunk', 'paper-1', 1, 0, 'abstract',
        'Old chunk', NULL, NULL, NULL, '2026-04-20T00:00:00.000Z'
      );
    `);

    persistPaperParseSuccess(database, {
      paperId: 'paper-1',
      abstractText: 'Abstract body',
      introductionText: 'Introduction body',
      sections: [
        {
          sectionType: 'abstract',
          sectionTitle: 'Abstract',
          pageStart: 1,
          pageEnd: 1,
          content: 'Abstract body',
          extractionMethod: 'pdfjs-main',
        },
        {
          sectionType: 'introduction',
          sectionTitle: '1 Introduction',
          pageStart: 1,
          pageEnd: 2,
          content: 'Introduction body',
          extractionMethod: 'pdfjs-main',
        },
      ],
      chunks: [
        {
          pageNumber: 1,
          chunkIndex: 0,
          sectionType: 'abstract',
          textContent: 'Abstract body',
          charStart: null,
          charEnd: null,
          bboxJson: null,
        },
        {
          pageNumber: 2,
          chunkIndex: 0,
          sectionType: 'introduction',
          textContent: 'Introduction body',
          charStart: null,
          charEnd: null,
          bboxJson: null,
        },
      ],
    });

    const paper = database
      .prepare(
        `
          SELECT
            parse_status AS parseStatus,
            parse_error_message AS parseErrorMessage,
            abstract_text AS abstractText,
            introduction_text AS introductionText
          FROM papers
          WHERE id = 'paper-1'
        `,
      )
      .get() as {
      abstractText: string;
      introductionText: string | null;
      parseErrorMessage: string | null;
      parseStatus: string;
    };

    const sectionRows = database
      .prepare(
        `
          SELECT section_type AS sectionType, content
          FROM paper_sections
          WHERE paper_id = 'paper-1'
          ORDER BY section_type ASC
        `,
      )
      .all() as Array<{
      content: string;
      sectionType: string;
    }>;
    const normalizedSectionRows = sectionRows.map((row) => ({
      content: row.content,
      sectionType: row.sectionType,
    }));

    const chunkRows = database
      .prepare(
        `
          SELECT text_content AS textContent
          FROM paper_chunks
          WHERE paper_id = 'paper-1'
          ORDER BY page_number ASC, chunk_index ASC
        `,
      )
      .all() as Array<{
      textContent: string;
    }>;
    const normalizedChunkRows = chunkRows.map((row) => ({
      textContent: row.textContent,
    }));

    assert.equal(paper.parseStatus, 'done');
    assert.equal(paper.parseErrorMessage, null);
    assert.equal(paper.abstractText, 'Abstract body');
    assert.equal(paper.introductionText, 'Introduction body');
    assert.deepEqual(normalizedSectionRows, [
      {
        content: 'Abstract body',
        sectionType: 'abstract',
      },
      {
        content: 'Introduction body',
        sectionType: 'introduction',
      },
    ]);
    assert.deepEqual(normalizedChunkRows, [
      {
        textContent: 'Abstract body',
      },
      {
        textContent: 'Introduction body',
      },
    ]);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('requeueParsedPapersForChunkOrderRepair moves parsed papers back to pending and clears stale search projections', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-done',
      parseStatus: 'done',
      pdfPath: 'C:\\managed\\paper-done.pdf',
    });
    insertPaper(database, {
      id: 'paper-pending',
      parseStatus: 'pending',
      pdfPath: 'C:\\managed\\paper-pending.pdf',
    });

    database.exec(`
      INSERT INTO paper_chunks (
        id, paper_id, page_number, chunk_index, section_type,
        text_content, char_start, char_end, bbox_json, created_at
      ) VALUES (
        'paper-done-chunk', 'paper-done', 2, 0, NULL,
        'Chunk body', NULL, NULL, NULL, '2026-04-20T00:00:00.000Z'
      );

      INSERT INTO search_documents (
        id, paper_id, source_kind, source_ref_id, page_number, chunk_index,
        text_content, created_at, updated_at
      ) VALUES
      (
        'paper-done-title-doc', 'paper-done', 'title', 'paper-done', NULL, NULL,
        'Title paper-done', '2026-04-20T00:00:00.000Z', '2026-04-20T00:00:00.000Z'
      ),
      (
        'paper-done-chunk-doc', 'paper-done', 'chunk', 'paper-done-chunk', 2, 0,
        'Chunk body', '2026-04-20T00:00:00.000Z', '2026-04-20T00:00:00.000Z'
      );

      INSERT INTO search_documents_fts (search_document_id, search_text) VALUES
      ('paper-done-title-doc', 'Title paper-done'),
      ('paper-done-chunk-doc', 'Chunk body');
    `);

    assert.deepEqual(requeueParsedPapersForChunkOrderRepair(database), ['paper-done']);

    const paperRows = database
      .prepare(
        `
          SELECT
            id,
            parse_status AS parseStatus,
            parse_error_message AS parseErrorMessage
          FROM papers
          ORDER BY id ASC
        `,
      )
      .all() as Array<{
      id: string;
      parseErrorMessage: string | null;
      parseStatus: string;
    }>;
    const searchDocumentRows = database
      .prepare(
        `
          SELECT
            paper_id AS paperId,
            source_kind AS sourceKind
          FROM search_documents
          ORDER BY paper_id ASC, source_kind ASC
        `,
      )
      .all() as Array<{
      paperId: string;
      sourceKind: string;
    }>;
    const normalizedPaperRows = paperRows.map((row) => ({
      id: row.id,
      parseErrorMessage: row.parseErrorMessage,
      parseStatus: row.parseStatus,
    }));
    const normalizedSearchDocumentRows = searchDocumentRows.map((row) => ({
      paperId: row.paperId,
      sourceKind: row.sourceKind,
    }));

    assert.deepEqual(normalizedPaperRows, [
      {
        id: 'paper-done',
        parseErrorMessage: null,
        parseStatus: 'pending',
      },
      {
        id: 'paper-pending',
        parseErrorMessage: null,
        parseStatus: 'pending',
      },
    ]);
    assert.deepEqual(normalizedSearchDocumentRows, []);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('markPaperParseFailed stores the latest parse error message', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-failed',
      parseStatus: 'pending',
      pdfPath: 'C:\\managed\\paper-failed.pdf',
    });

    markPaperParseFailed(database, {
      paperId: 'paper-failed',
      message: 'Managed PDF file is missing.',
    });

    const paper = database
      .prepare(
        `
          SELECT
            parse_status AS parseStatus,
            parse_error_message AS parseErrorMessage
          FROM papers
          WHERE id = 'paper-failed'
        `,
      )
      .get() as {
      parseErrorMessage: string | null;
      parseStatus: string;
    };

    assert.equal(paper.parseStatus, 'failed');
    assert.equal(paper.parseErrorMessage, 'Managed PDF file is missing.');
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('requeueRecoverablePaperParseFailures moves fake-worker failures back to pending', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-recoverable',
      parseErrorMessage:
        `Setting up fake worker failed: "Cannot find module '.\\\\pdf.worker.mjs'".`,
      parseStatus: 'failed',
      pdfPath: 'C:\\managed\\paper-recoverable.pdf',
    });
    insertPaper(database, {
      id: 'paper-real-failure',
      parseErrorMessage: 'Managed PDF file is missing.',
      parseStatus: 'failed',
      pdfPath: 'C:\\managed\\paper-real-failure.pdf',
    });

    assert.deepEqual(requeueRecoverablePaperParseFailures(database), [
      'paper-recoverable',
    ]);

    const paperRows = database
      .prepare(
        `
          SELECT
            id,
            parse_status AS parseStatus,
            parse_error_message AS parseErrorMessage
          FROM papers
          ORDER BY id ASC
        `,
      )
      .all() as Array<{
      id: string;
      parseErrorMessage: string | null;
      parseStatus: string;
    }>;

    assert.deepEqual(
      paperRows.map((row) => ({
        id: row.id,
        parseErrorMessage: row.parseErrorMessage,
        parseStatus: row.parseStatus,
      })),
      [
        {
          id: 'paper-real-failure',
          parseErrorMessage: 'Managed PDF file is missing.',
          parseStatus: 'failed',
        },
        {
          id: 'paper-recoverable',
          parseErrorMessage: null,
          parseStatus: 'pending',
        },
      ],
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('requeuePaperParseFailuresForPdfJsAssetRepair retries PDF.js asset-related failures once', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      id: 'paper-no-text',
      parseErrorMessage: 'No readable text content was extracted from the PDF.',
      parseStatus: 'failed',
      pdfPath: 'C:\\managed\\paper-no-text.pdf',
    });
    insertPaper(database, {
      id: 'paper-cmap',
      parseErrorMessage: 'Unable to load CMap data for this PDF.',
      parseStatus: 'failed',
      pdfPath: 'C:\\managed\\paper-cmap.pdf',
    });
    insertPaper(database, {
      id: 'paper-missing',
      parseErrorMessage: 'Managed PDF file is missing.',
      parseStatus: 'failed',
      pdfPath: 'C:\\managed\\paper-missing.pdf',
    });

    assert.deepEqual(requeuePaperParseFailuresForPdfJsAssetRepair(database), [
      'paper-cmap',
      'paper-no-text',
    ]);

    const paperRows = database
      .prepare(
        `
          SELECT
            id,
            parse_status AS parseStatus,
            parse_error_message AS parseErrorMessage
          FROM papers
          ORDER BY id ASC
        `,
      )
      .all() as Array<{
      id: string;
      parseErrorMessage: string | null;
      parseStatus: string;
    }>;

    assert.deepEqual(
      paperRows.map((row) => ({
        id: row.id,
        parseErrorMessage: row.parseErrorMessage,
        parseStatus: row.parseStatus,
      })),
      [
        {
          id: 'paper-cmap',
          parseErrorMessage: null,
          parseStatus: 'pending',
        },
        {
          id: 'paper-missing',
          parseErrorMessage: 'Managed PDF file is missing.',
          parseStatus: 'failed',
        },
        {
          id: 'paper-no-text',
          parseErrorMessage: null,
          parseStatus: 'pending',
        },
      ],
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
