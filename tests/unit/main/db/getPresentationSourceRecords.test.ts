import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';
import { getPresentationSourceRecords } from '../../../../src/main/db/getPresentationSourceRecords';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-presentation-sources-'));
};

const insertPaper = (
  database: ReturnType<typeof initializeDatabase>['database'],
  input: {
    abstractText: string;
    id: string;
    introductionText: string | null;
    parseStatus?: 'pending' | 'done' | 'failed';
    title: string;
  },
): string => {
  const now = new Date().toISOString();
  const pdfPath = join(tmpdir(), `${input.id}.pdf`);

  writeFileSync(pdfPath, '%PDF-1.7 presentation source');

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
        VALUES (?, NULL, 'imported', ?, ?, ?, ?, ?, ?, NULL, 1, NULL, NULL, ?, ?, 'ready', ?, ?, ?)
      `,
    )
    .run(
      input.id,
      input.title,
      JSON.stringify(['A. Author']),
      input.abstractText,
      input.introductionText,
      pdfPath,
      `${input.id}.pdf`,
      2025,
      'ISCA',
      input.parseStatus ?? 'done',
      now,
      now,
    );

  return pdfPath;
};

const insertPaperChunk = (
  database: ReturnType<typeof initializeDatabase>['database'],
  input: {
    chunkIndex: number;
    id: string;
    pageNumber: number;
    paperId: string;
    textContent: string;
  },
): void => {
  database
    .prepare(
      `
        INSERT INTO paper_chunks (
          id,
          paper_id,
          page_number,
          chunk_index,
          section_type,
          text_content,
          char_start,
          char_end,
          bbox_json,
          created_at
        )
        VALUES (?, ?, ?, ?, NULL, ?, NULL, NULL, NULL, ?)
      `,
    )
    .run(
      input.id,
      input.paperId,
      input.pageNumber,
      input.chunkIndex,
      input.textContent,
      new Date().toISOString(),
    );
};

test('getPresentationSourceRecords returns paper metadata with ordered parsed chunks', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database } = initializeDatabase({ userDataPath });

    const insertedPdfPath = insertPaper(database, {
      abstractText: 'This paper studies near-memory acceleration.',
      id: 'paper-1',
      introductionText: 'We motivate the problem from bandwidth pressure.',
      title: 'Near-Memory Serving',
    });
    insertPaperChunk(database, {
      chunkIndex: 0,
      id: 'chunk-1',
      pageNumber: 2,
      paperId: 'paper-1',
      textContent: 'The accelerator reduces memory traffic.',
    });

    const records = getPresentationSourceRecords(database, {
      chunkLimitPerPaper: 12,
      paperIds: ['paper-1'],
    });

    assert.equal(records[0]?.paperId, 'paper-1');
    assert.equal(records[0]?.pdfPath, insertedPdfPath);
    assert.equal(
      records[0]?.abstractText,
      'This paper studies near-memory acceleration.',
    );
    assert.deepEqual(records[0]?.relevantChunks, [
      {
        chunkId: 'chunk-1',
        pageNumber: 2,
        score: 1,
        sectionLabel: null,
        text: 'The accelerator reduces memory traffic.',
      },
    ]);

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('getPresentationSourceRecords detects figure and table captions and balances later evidence chunks', () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      abstractText: 'This paper studies LLM inference acceleration.',
      id: 'paper-1',
      introductionText: 'The introduction frames the memory bottleneck.',
      title: 'Fast Attention Serving',
    });
    insertPaperChunk(database, {
      chunkIndex: 0,
      id: 'chunk-1',
      pageNumber: 1,
      paperId: 'paper-1',
      textContent: 'The introduction explains the serving setting.',
    });
    insertPaperChunk(database, {
      chunkIndex: 1,
      id: 'chunk-2',
      pageNumber: 2,
      paperId: 'paper-1',
      textContent: 'Related work discusses prior cache approaches.',
    });
    insertPaperChunk(database, {
      chunkIndex: 2,
      id: 'chunk-3',
      pageNumber: 4,
      paperId: 'paper-1',
      textContent:
        'Figure 2: Overview of the Flash-MLA decoding pipeline and cache layout.',
    });
    insertPaperChunk(database, {
      chunkIndex: 3,
      id: 'chunk-4',
      pageNumber: 7,
      paperId: 'paper-1',
      textContent:
        'Table 1: End-to-end latency and memory traffic compared with the baseline.',
    });
    insertPaperChunk(database, {
      chunkIndex: 4,
      id: 'chunk-5',
      pageNumber: 8,
      paperId: 'paper-1',
      textContent:
        'The evaluation shows lower latency, higher throughput, and better memory reuse.',
    });

    const records = getPresentationSourceRecords(database, {
      chunkLimitPerPaper: 3,
      paperIds: ['paper-1'],
    });

    assert.deepEqual(records[0]?.availableFigures, [
      {
        caption:
          'Figure 2: Overview of the Flash-MLA decoding pipeline and cache layout.',
        figureId: 'figure-2',
        pageNumber: 4,
      },
    ]);
    assert.deepEqual(records[0]?.availableTables, [
      {
        caption:
          'Table 1: End-to-end latency and memory traffic compared with the baseline.',
        pageNumber: 7,
        tableId: 'table-1',
      },
    ]);
    assert.equal(
      records[0]?.relevantChunks.some((chunk) =>
        /evaluation shows lower latency/i.test(chunk.text),
      ),
      true,
    );

  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('getPresentationSourceRecords detects roman-numeral table captions', () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      abstractText: 'This paper studies heterogeneous memory systems.',
      id: 'paper-1',
      introductionText: 'The introduction frames protocol translation.',
      title: 'CXL Coherence Controllers',
    });
    insertPaperChunk(database, {
      chunkIndex: 0,
      id: 'chunk-1',
      pageNumber: 3,
      paperId: 'paper-1',
      textContent:
        'TABLE I: Most relevant CXL.mem coherence messages and their MESI equivalents.',
    });
    insertPaperChunk(database, {
      chunkIndex: 1,
      id: 'chunk-2',
      pageNumber: 8,
      paperId: 'paper-1',
      textContent:
        'Tab. II shows a fragment of the translation table for incoming CXL directory messages.',
    });

    const records = getPresentationSourceRecords(database, {
      chunkLimitPerPaper: 12,
      paperIds: ['paper-1'],
    });

    assert.deepEqual(records[0]?.availableTables, [
      {
        caption:
          'TABLE I: Most relevant CXL.mem coherence messages and their MESI equivalents.',
        pageNumber: 3,
        tableId: 'table-i',
      },
      {
        caption:
          'Tab. II shows a fragment of the translation table for incoming CXL directory messages.',
        pageNumber: 8,
        tableId: 'table-ii',
      },
    ]);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('getPresentationSourceRecords does not treat prose mentions of a table as captions', () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertPaper(database, {
      abstractText: 'This paper reports accelerator measurements.',
      id: 'paper-1',
      introductionText: 'The introduction frames the decoding workload.',
      title: 'D2CIM Accelerator',
    });
    insertPaperChunk(database, {
      chunkIndex: 0,
      id: 'chunk-1',
      pageNumber: 4,
      paperId: 'paper-1',
      textContent:
        'Fig. 10. presents the chip die breakdown and summary table. Macro performance under LoRA and dynamic KV workloads are also measured.',
    });
    insertPaperChunk(database, {
      chunkIndex: 1,
      id: 'chunk-2',
      pageNumber: 4,
      paperId: 'paper-1',
      textContent:
        'The summary table. Latency and memory results are discussed in the text.',
    });

    const records = getPresentationSourceRecords(database, {
      chunkLimitPerPaper: 12,
      paperIds: ['paper-1'],
    });

    assert.deepEqual(records[0]?.availableFigures, [
      {
        caption:
          'Fig. 10. presents the chip die breakdown and summary table. Macro performance under LoRA and dynamic KV workloads are also measured.',
        figureId: 'figure-10',
        pageNumber: 4,
      },
    ]);
    assert.deepEqual(records[0]?.availableTables, []);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
