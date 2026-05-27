import assert from 'node:assert/strict';
import test from 'node:test';

import type { SearchQueryResult } from '../../../src/shared/search';
import {
  buildLibrarySearchDropdownItems,
  collapseLibrarySearch,
  findAdjacentLibrarySearchDropdownItemId,
  getLibrarySearchChunkHitItemsForPaper,
  reopenLibrarySearch,
} from '../../../src/renderer/features/library/librarySearchState';

const SEARCH_RESULT: SearchQueryResult = {
  effectiveScope: 'all-papers',
  paperGroups: [
    {
      folderId: 'folder-1',
      folderName: 'HPCA',
      groupScore: 10,
      hits: [
        {
          anchorText: null,
          chunkIndex: null,
          matchLabel: 'Title match',
          pageNumber: null,
          searchDocumentId: 'doc-title',
          snippetText: '<mark>CIM</mark> Macro',
          sourceKind: 'title',
          sourceRefId: 'paper-1',
        },
        {
          anchorText: 'CIM support is explained in the coherence controller.',
          chunkIndex: 0,
          matchLabel: 'p.2',
          pageNumber: 2,
          searchDocumentId: 'doc-hit-1',
          snippetText: '<mark>CIM</mark> support is explained in the coherence controller.',
          sourceKind: 'chunk',
          sourceRefId: 'chunk-1',
        },
        {
          anchorText: 'The scheduler coordinates memory and compute.',
          chunkIndex: 1,
          matchLabel: 'p.4',
          pageNumber: 4,
          searchDocumentId: 'doc-hit-2',
          snippetText: 'The scheduler coordinates memory and <mark>compute</mark>.',
          sourceKind: 'chunk',
          sourceRefId: 'chunk-2',
        },
      ],
      paperId: 'paper-1',
      paperTitle: 'CIM Macro',
      titleMatched: true,
    },
  ],
  query: 'cim',
  status: 'ok',
};

test('collapseLibrarySearch closes the dropdown but preserves the query and latest results', () => {
  const nextState = collapseLibrarySearch({
    isSearchOpen: true,
    isSearching: true,
    searchQuery: 'cim',
    searchResult: SEARCH_RESULT,
  });

  assert.deepEqual(nextState, {
    isSearchOpen: false,
    isSearching: false,
    searchQuery: 'cim',
    searchResult: SEARCH_RESULT,
  });
});

test('reopenLibrarySearch only opens the dropdown when a non-empty query still exists', () => {
  assert.deepEqual(
    reopenLibrarySearch({
      isSearchOpen: false,
      isSearching: false,
      searchQuery: 'cim',
      searchResult: SEARCH_RESULT,
    }),
    {
      isSearchOpen: true,
      isSearching: false,
      searchQuery: 'cim',
      searchResult: SEARCH_RESULT,
    },
  );

  assert.deepEqual(
    reopenLibrarySearch({
      isSearchOpen: false,
      isSearching: false,
      searchQuery: '   ',
      searchResult: SEARCH_RESULT,
    }),
    {
      isSearchOpen: false,
      isSearching: false,
      searchQuery: '   ',
      searchResult: SEARCH_RESULT,
    },
  );
});

test('buildLibrarySearchDropdownItems returns paper buttons followed by hit buttons', () => {
  assert.deepEqual(
    buildLibrarySearchDropdownItems(SEARCH_RESULT).map((item) => item.id),
    ['paper:paper-1', 'hit:doc-title', 'hit:doc-hit-1', 'hit:doc-hit-2'],
  );
});

test('findAdjacentLibrarySearchDropdownItemId wraps through the available results', () => {
  assert.equal(
    findAdjacentLibrarySearchDropdownItemId({
      direction: 1,
      result: SEARCH_RESULT,
      selectedItemId: null,
    }),
    'paper:paper-1',
  );

  assert.equal(
    findAdjacentLibrarySearchDropdownItemId({
      direction: 1,
      result: SEARCH_RESULT,
      selectedItemId: 'hit:doc-hit-2',
    }),
    'paper:paper-1',
  );

  assert.equal(
    findAdjacentLibrarySearchDropdownItemId({
      direction: -1,
      result: SEARCH_RESULT,
      selectedItemId: 'paper:paper-1',
    }),
    'hit:doc-hit-2',
  );
});

test('getLibrarySearchChunkHitItemsForPaper returns only in-reader chunk hits', () => {
  assert.deepEqual(
    getLibrarySearchChunkHitItemsForPaper({
      paperId: 'paper-1',
      result: SEARCH_RESULT,
    }).map((hit) => hit.searchDocumentId),
    ['doc-hit-1', 'doc-hit-2'],
  );
});
