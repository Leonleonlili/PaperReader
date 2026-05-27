import assert from 'node:assert/strict';
import test from 'node:test';

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import type { LibrarySnapshot } from '../../../src/shared/library';
import type { SearchQueryResult } from '../../../src/shared/search';
import { LibrarySidebar } from '../../../src/renderer/features/library/LibrarySidebar';

test('LibrarySidebar renders real folder and paper data from the library snapshot', () => {
  const snapshot: LibrarySnapshot = {
    folders: [
      {
        id: 'folder-1',
        name: 'Computer Vision',
        color: '#4f83ff',
        paperCount: 2,
      },
    ],
    papers: [
      {
        id: 'paper-1',
        title: 'Dense Scene Tokens',
        folderId: 'folder-1',
        folderName: 'Computer Vision',
        parseErrorMessage: null,
        parseStatus: 'done',
        sourceType: 'imported',
      },
      {
        id: 'paper-2',
        title: 'Retrieval Agents',
        folderId: null,
        folderName: null,
        parseErrorMessage: null,
        parseStatus: 'pending',
        sourceType: 'arxiv',
      },
    ],
  };

  const markup = renderToStaticMarkup(
    <LibrarySidebar
      onCreateFolder={() => undefined}
      onDeleteFolder={() => undefined}
      onDeletePaper={() => undefined}
      errorMessage={null}
      importResult={null}
      isDropTargetActive={false}
      isImporting={false}
      isLoading={false}
      onImportPdfs={() => undefined}
      onSelectFolder={() => undefined}
      onSelectPaper={() => undefined}
      onRetryFailedImports={() => undefined}
      onRenameFolder={() => undefined}
      selectedFolderId="folder-1"
      selectedPaperId="paper-1"
      snapshot={snapshot}
    />,
  );

  assert.match(markup, /All Papers/i);
  assert.match(markup, /New Folder/i);
  assert.match(markup, /Import PDFs/i);
  assert.match(markup, /Computer Vision/i);
  assert.match(markup, /2 papers/i);
  assert.match(markup, /Dense Scene Tokens/i);
  assert.doesNotMatch(markup, /Retrieval Agents/i);
  assert.match(markup, /library-badge--parse-done/i);
  assert.match(markup, /解析成功/i);
  assert.doesNotMatch(markup, /Delete PDF/i);
  assert.match(markup, /Rename/i);
  assert.match(markup, /Delete/i);
  assert.match(markup, /Collapse Library panel/i);
  assert.doesNotMatch(markup, /Selected Paper/i);
});

test('LibrarySidebar renders the library search field and open result panel', () => {
  const searchResult: SearchQueryResult = {
    effectiveScope: 'current-folder',
    paperGroups: [
      {
        folderId: 'folder-1',
        folderName: 'Systems',
        groupScore: 5,
        hits: [
          {
            anchorText: null,
            chunkIndex: null,
            matchLabel: 'Title match',
            pageNumber: null,
            searchDocumentId: 'doc-1',
            snippetText: '<mark>Scheduler</mark> Systems',
            sourceKind: 'title',
            sourceRefId: 'paper-1',
          },
        ],
        paperId: 'paper-1',
        paperTitle: 'Scheduler Systems',
        titleMatched: true,
      },
    ],
    query: 'scheduler',
    status: 'ok',
  };

  const markup = renderToStaticMarkup(
    <LibrarySidebar
      errorMessage={null}
      importResult={null}
      isDropTargetActive={false}
      isImporting={false}
      isLoading={false}
      isSearchOpen={true}
      isSearching={false}
      onCloseSearch={() => undefined}
      onCreateFolder={() => undefined}
      onDeleteFolder={() => undefined}
      onDeletePaper={() => undefined}
      onImportPdfs={() => undefined}
      onSearchQueryChange={() => undefined}
      onSearchScopeChange={() => undefined}
      onSelectFolder={() => undefined}
      onSelectPaper={() => undefined}
      onSelectSearchHit={() => undefined}
      onSelectSearchPaperGroup={() => undefined}
      onRetryFailedImports={() => undefined}
      onRenameFolder={() => undefined}
      searchQuery="scheduler"
      searchResult={searchResult}
      searchScope="current-folder"
      selectedFolderId="folder-1"
      selectedPaperId="paper-1"
      snapshot={{
        folders: [
          {
            color: null,
            id: 'folder-1',
            name: 'Systems',
            paperCount: 1,
          },
        ],
        papers: [
          {
            folderId: 'folder-1',
            folderName: 'Systems',
            id: 'paper-1',
            parseErrorMessage: null,
            parseStatus: 'done',
            sourceType: 'imported',
            title: 'Scheduler Systems',
          },
        ],
      }}
    />,
  );

  assert.match(markup, /Search Library/i);
  assert.match(markup, /Current Folder/i);
  assert.match(markup, /Scheduler Systems/i);
  assert.match(markup, /Title match/i);
});

test('LibrarySidebar renders empty-state copy when the database has no folders or papers yet', () => {
  const markup = renderToStaticMarkup(
    <LibrarySidebar
      onCreateFolder={() => undefined}
      onDeleteFolder={() => undefined}
      onDeletePaper={() => undefined}
      errorMessage={null}
      importResult={null}
      isDropTargetActive={false}
      isImporting={false}
      isLoading={false}
      onImportPdfs={() => undefined}
      onSelectFolder={() => undefined}
      onSelectPaper={() => undefined}
      onRetryFailedImports={() => undefined}
      onRenameFolder={() => undefined}
      selectedFolderId={null}
      selectedPaperId={null}
      snapshot={{ folders: [], papers: [] }}
    />,
  );

  assert.match(markup, /New Folder/i);
  assert.match(markup, /Import PDFs/i);
  assert.match(markup, /No folders yet/i);
  assert.match(markup, /No papers imported yet/i);
});

test('LibrarySidebar keeps the paper list compact while showing parse status badges', () => {
  const markup = renderToStaticMarkup(
    <LibrarySidebar
      errorMessage={null}
      importResult={null}
      isDropTargetActive={false}
      isImporting={false}
      isLoading={false}
      onCreateFolder={() => undefined}
      onDeleteFolder={() => undefined}
      onDeletePaper={() => undefined}
      onImportPdfs={() => undefined}
      onSelectFolder={() => undefined}
      onSelectPaper={() => undefined}
      onRenameFolder={() => undefined}
      onRetryFailedImports={() => undefined}
      selectedFolderId="folder-1"
      selectedPaperId="paper-1"
      snapshot={{
        folders: [
          {
            color: null,
            id: 'folder-1',
            name: 'Vision',
            paperCount: 1,
          },
        ],
        papers: [
          {
            folderId: 'folder-1',
            folderName: 'Vision',
            id: 'paper-1',
            parseErrorMessage: 'Managed PDF file is missing.',
            parseStatus: 'failed',
            sourceType: 'imported',
            title: 'Paper One',
          },
        ],
      }}
    />,
  );

  assert.match(markup, /Paper One/i);
  assert.match(markup, /library-badge--parse-failed/i);
  assert.match(markup, /解析失败/i);
  assert.doesNotMatch(markup, /Managed PDF file is missing\./i);
  assert.doesNotMatch(markup, /imported/i);
});

test('LibrarySidebar renders drop-target copy and expandable import summary details', () => {
  const markup = renderToStaticMarkup(
    <LibrarySidebar
      errorMessage={null}
      importResult={{
        canceled: false,
        destinationFolderId: 'folder-1',
        destinationFolderName: 'Computer Vision',
        duplicates: [
          {
            destinationFolderId: 'folder-1',
            originalFileName: 'duplicate.pdf',
            reason: 'A paper with this filename already exists in this folder.',
            sourceFilePath: 'C:\\Users\\tester\\Downloads\\duplicate.pdf',
          },
        ],
        failed: [
          {
            destinationFolderId: 'folder-1',
            errorMessage: 'Permission denied.',
            originalFileName: 'blocked.pdf',
            sourceFilePath: 'C:\\Users\\tester\\Downloads\\blocked.pdf',
          },
        ],
        imported: [
          {
            destinationFolderId: 'folder-1',
            originalFileName: 'paper.pdf',
            paperId: 'paper-1',
            sourceFilePath: 'C:\\Users\\tester\\Downloads\\paper.pdf',
          },
        ],
        snapshot: { folders: [], papers: [] },
      }}
      isDropTargetActive={true}
      isImporting={false}
      isLoading={false}
      onCreateFolder={() => undefined}
      onDeleteFolder={() => undefined}
      onDeletePaper={() => undefined}
      onImportPdfs={() => undefined}
      onSelectFolder={() => undefined}
      onSelectPaper={() => undefined}
      onRenameFolder={() => undefined}
      onRetryFailedImports={() => undefined}
      selectedFolderId={null}
      selectedPaperId={null}
      snapshot={{ folders: [], papers: [] }}
    />,
  );

  assert.match(markup, /Drop PDFs here to import them/i);
  assert.match(markup, /Imported 1 PDF/i);
  assert.match(markup, /1 duplicate/i);
  assert.match(markup, /1 failed/i);
  assert.match(markup, /Review Details/i);
  assert.match(markup, /paper\.pdf/i);
  assert.match(markup, /duplicate\.pdf/i);
  assert.match(markup, /Retry Failed/i);
  assert.match(markup, /Permission denied\./i);
});
