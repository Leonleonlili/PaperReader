import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { initializeDatabase } from '../../../../../src/main/db/initializeDatabase';
import { createLibrarySearchService } from '../../../../../src/main/services/search/LibrarySearchService';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-search-service-'));
};

const insertFolder = (
  database: ReturnType<typeof initializeDatabase>['database'],
  {
    id,
    name,
  }: {
    id: string;
    name: string;
  },
): void => {
  database
    .prepare(
      `
        INSERT INTO folders (
          id,
          name,
          color,
          sort_order,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      id,
      name,
      null,
      0,
      '2026-04-20T00:00:00.000Z',
      '2026-04-20T00:00:00.000Z',
    );
};

const insertPaper = (
  database: ReturnType<typeof initializeDatabase>['database'],
  {
    folderId,
    id,
    title,
  }: {
    folderId: string | null;
    id: string;
    title: string;
  },
): void => {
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
      folderId,
      'imported',
      title,
      '[]',
      '',
      null,
      `C:\\managed\\${id}.pdf`,
      `${id}.pdf`,
      null,
      1024,
      null,
      null,
      null,
      null,
      'ready',
      'done',
      null,
      '2026-04-20T00:00:00.000Z',
      '2026-04-20T00:00:00.000Z',
    );
};

const insertSearchDocument = (
  database: ReturnType<typeof initializeDatabase>['database'],
  {
    chunkIndex,
    id,
    pageNumber,
    paperId,
    searchText,
    sourceKind,
    sourceRefId,
    textContent = searchText,
  }: {
    chunkIndex: number | null;
    id: string;
    pageNumber: number | null;
    paperId: string;
    searchText: string;
    sourceKind: 'title' | 'chunk';
    sourceRefId: string;
    textContent?: string;
  },
): void => {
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
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      id,
      paperId,
      sourceKind,
      sourceRefId,
      pageNumber,
      chunkIndex,
      textContent,
      '2026-04-20T00:00:00.000Z',
      '2026-04-20T00:00:00.000Z',
    );
  database
    .prepare(
      `
        INSERT INTO search_documents_fts (search_document_id, search_text)
        VALUES (?, ?)
      `,
    )
    .run(id, searchText);
};

test('LibrarySearchService returns empty for blank queries', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    const service = createLibrarySearchService({ database });
    const result = service.query({
      currentFolderId: null,
      currentPaperId: null,
      folderId: null,
      limitHitsPerPaper: 3,
      limitPaperGroups: 10,
      query: '   ',
      scope: 'all-papers',
    });

    assert.deepEqual(result, {
      effectiveScope: 'all-papers',
      paperGroups: [],
      query: '',
      status: 'empty',
    });
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('LibrarySearchService maps invalid FTS syntax to syntax_error', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    const service = createLibrarySearchService({ database });
    const result = service.query({
      currentFolderId: null,
      currentPaperId: null,
      folderId: null,
      limitHitsPerPaper: 3,
      limitPaperGroups: 10,
      query: '(llm OR',
      scope: 'all-papers',
    });

    assert.equal(result.status, 'syntax_error');
    assert.equal(result.query, '(llm OR');
    assert.deepEqual(result.paperGroups, []);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('LibrarySearchService groups title hits and chunk hits under one paper', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertFolder(database, {
      id: 'folder-a',
      name: 'HPCA',
    });
    insertPaper(database, {
      folderId: 'folder-a',
      id: 'paper-1',
      title: 'C3 CXL Coherence',
    });
    insertSearchDocument(database, {
      chunkIndex: null,
      id: 'doc-title',
      pageNumber: null,
      paperId: 'paper-1',
      searchText: 'C3 CXL Coherence',
      sourceKind: 'title',
      sourceRefId: 'paper-1',
    });
    insertSearchDocument(database, {
      chunkIndex: 0,
      id: 'doc-chunk',
      pageNumber: 4,
      paperId: 'paper-1',
      searchText: 'The coherence controller improves GPU scheduling.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-1',
    });

    const service = createLibrarySearchService({ database });
    const result = service.query({
      currentFolderId: 'folder-a',
      currentPaperId: null,
      folderId: 'folder-a',
      limitHitsPerPaper: 3,
      limitPaperGroups: 10,
      query: 'coherence',
      scope: 'current-folder',
    });

    assert.equal(result.status, 'ok');
    assert.equal(result.effectiveScope, 'current-folder');
    assert.equal(result.paperGroups.length, 1);
    assert.equal(result.paperGroups[0]?.paperId, 'paper-1');
    assert.equal(result.paperGroups[0]?.folderName, 'HPCA');
    assert.equal(result.paperGroups[0]?.titleMatched, true);
    assert.equal(result.paperGroups[0]?.hits.length, 2);
    assert.equal(result.paperGroups[0]?.hits[0]?.sourceKind, 'title');
    assert.equal(result.paperGroups[0]?.hits[0]?.matchLabel, 'Title match');
    assert.equal(result.paperGroups[0]?.hits[0]?.anchorText, null);
    assert.equal(result.paperGroups[0]?.hits[1]?.sourceKind, 'chunk');
    assert.equal(result.paperGroups[0]?.hits[1]?.matchLabel, 'p.4');
    assert.equal(
      result.paperGroups[0]?.hits[1]?.anchorText,
      'The coherence controller improves GPU scheduling.',
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('LibrarySearchService gives soft priority to the current paper and current folder', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertFolder(database, {
      id: 'folder-current',
      name: 'HPCA',
    });
    insertFolder(database, {
      id: 'folder-other',
      name: 'ISCA',
    });
    insertPaper(database, {
      folderId: 'folder-current',
      id: 'paper-current',
      title: 'Adaptive Runtime Paper',
    });
    insertPaper(database, {
      folderId: 'folder-other',
      id: 'paper-other',
      title: 'Scheduler Systems',
    });
    insertSearchDocument(database, {
      chunkIndex: 0,
      id: 'doc-current',
      pageNumber: 2,
      paperId: 'paper-current',
      searchText: 'A scheduler coordinates memory and cache traffic.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-current',
    });
    insertSearchDocument(database, {
      chunkIndex: null,
      id: 'doc-other-title',
      pageNumber: null,
      paperId: 'paper-other',
      searchText: 'Scheduler Systems',
      sourceKind: 'title',
      sourceRefId: 'paper-other',
    });

    const service = createLibrarySearchService({ database });
    const result = service.query({
      currentFolderId: 'folder-current',
      currentPaperId: 'paper-current',
      folderId: null,
      limitHitsPerPaper: 3,
      limitPaperGroups: 10,
      query: 'scheduler',
      scope: 'all-papers',
    });

    assert.equal(result.status, 'ok');
    assert.deepEqual(
      result.paperGroups.map((paperGroup) => paperGroup.paperId),
      ['paper-current', 'paper-other'],
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('LibrarySearchService returns every matching hit when limits are disabled', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertFolder(database, {
      id: 'folder-a',
      name: 'Systems',
    });
    insertFolder(database, {
      id: 'folder-b',
      name: 'Architecture',
    });
    insertPaper(database, {
      folderId: 'folder-a',
      id: 'paper-1',
      title: 'Composable CIM Controllers',
    });
    insertPaper(database, {
      folderId: 'folder-b',
      id: 'paper-2',
      title: 'CIM Scheduling Study',
    });

    insertSearchDocument(database, {
      chunkIndex: 0,
      id: 'paper-1-hit-1',
      pageNumber: 2,
      paperId: 'paper-1',
      searchText: 'CIM support improves throughput in the coherence controller.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-1',
    });
    insertSearchDocument(database, {
      chunkIndex: 1,
      id: 'paper-1-hit-2',
      pageNumber: 3,
      paperId: 'paper-1',
      searchText: 'The CIM fabric reduces stalls during projection updates.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-2',
    });
    insertSearchDocument(database, {
      chunkIndex: 2,
      id: 'paper-1-hit-3',
      pageNumber: 4,
      paperId: 'paper-1',
      searchText: 'We evaluate CIM bandwidth under mixed workloads.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-3',
    });
    insertSearchDocument(database, {
      chunkIndex: 3,
      id: 'paper-1-hit-4',
      pageNumber: 5,
      paperId: 'paper-1',
      searchText: 'A CIM-aware scheduler coordinates memory traffic.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-4',
    });
    insertSearchDocument(database, {
      chunkIndex: 0,
      id: 'paper-2-hit-1',
      pageNumber: 6,
      paperId: 'paper-2',
      searchText: 'CIM placement can also improve energy efficiency.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-5',
    });

    const service = createLibrarySearchService({ database });
    const result = service.query({
      currentFolderId: null,
      currentPaperId: null,
      folderId: null,
      limitHitsPerPaper: 0,
      limitPaperGroups: 0,
      query: 'cim',
      scope: 'all-papers',
    });

    assert.equal(result.status, 'ok');
    assert.equal(result.paperGroups.length, 2);
    assert.equal(result.paperGroups[0]?.paperId, 'paper-1');
    assert.equal(result.paperGroups[0]?.hits.length, 4);
    assert.equal(result.paperGroups[1]?.paperId, 'paper-2');
    assert.equal(result.paperGroups[1]?.hits.length, 1);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('LibrarySearchService orders hits within each paper by reading order instead of rank score', () => {
  const userDataPath = createTempUserDataPath();
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    insertFolder(database, {
      id: 'folder-a',
      name: 'Systems',
    });
    insertPaper(database, {
      folderId: 'folder-a',
      id: 'paper-1',
      title: 'Composable CIM Controllers',
    });

    insertSearchDocument(database, {
      chunkIndex: null,
      id: 'paper-1-title',
      pageNumber: null,
      paperId: 'paper-1',
      searchText: 'Composable CIM Controllers',
      sourceKind: 'title',
      sourceRefId: 'paper-1',
    });
    insertSearchDocument(database, {
      chunkIndex: 2,
      id: 'paper-1-hit-late',
      pageNumber: 6,
      paperId: 'paper-1',
      searchText: 'CIM CIM CIM controllers keep CIM throughput high.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-6',
    });
    insertSearchDocument(database, {
      chunkIndex: 0,
      id: 'paper-1-hit-early',
      pageNumber: 2,
      paperId: 'paper-1',
      searchText: 'CIM controllers reduce memory stalls.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-2',
    });
    insertSearchDocument(database, {
      chunkIndex: 1,
      id: 'paper-1-hit-middle',
      pageNumber: 4,
      paperId: 'paper-1',
      searchText: 'The CIM scheduler coordinates memory traffic.',
      sourceKind: 'chunk',
      sourceRefId: 'chunk-4',
    });

    const service = createLibrarySearchService({ database });
    const result = service.query({
      currentFolderId: null,
      currentPaperId: null,
      folderId: null,
      limitHitsPerPaper: 0,
      limitPaperGroups: 10,
      query: 'cim',
      scope: 'all-papers',
    });

    assert.equal(result.status, 'ok');
    assert.deepEqual(
      result.paperGroups[0]?.hits.map((hit) => hit.searchDocumentId),
      ['paper-1-title', 'paper-1-hit-early', 'paper-1-hit-middle', 'paper-1-hit-late'],
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
