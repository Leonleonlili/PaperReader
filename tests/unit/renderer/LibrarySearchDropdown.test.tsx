import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';

import type { SearchQueryResult } from '../../../src/shared/search';
import { LibrarySearchDropdown } from '../../../src/renderer/features/library/LibrarySearchDropdown';

test('LibrarySearchDropdown renders grouped paper results', () => {
  const result: SearchQueryResult = {
    effectiveScope: 'current-folder',
    paperGroups: [
      {
        folderId: 'folder-1',
        folderName: 'HPCA',
        groupScore: 5,
        hits: [
          {
            anchorText: null,
            chunkIndex: null,
            matchLabel: 'Title match',
            pageNumber: null,
            searchDocumentId: 'doc-title',
            snippetText: '<mark>Coherence</mark> for Heterogeneous Controllers',
            sourceKind: 'title',
            sourceRefId: 'paper-1',
          },
          {
            anchorText: 'The coherence controller reduces stalls.',
            chunkIndex: 0,
            matchLabel: 'p.4',
            pageNumber: 4,
            searchDocumentId: 'doc-chunk',
            snippetText: 'The <mark>coherence</mark> controller reduces stalls.',
            sourceKind: 'chunk',
            sourceRefId: 'chunk-1',
          },
        ],
        paperId: 'paper-1',
        paperTitle: 'C3 CXL Coherence',
        titleMatched: true,
      },
    ],
    query: 'coherence',
    status: 'ok',
  };

  const markup = renderToStaticMarkup(
    <LibrarySearchDropdown
      isOpen={true}
      isSearching={false}
      onClose={() => undefined}
      onSelectPaperGroup={() => undefined}
      onSelectSearchHit={() => undefined}
      result={result}
      scope="current-folder"
    />,
  );

  assert.match(markup, /C3 CXL Coherence/i);
  assert.match(markup, /HPCA/i);
  assert.match(markup, /Title match/i);
  assert.match(markup, /p\.4/i);
  assert.match(markup, /<mark>Coherence<\/mark>/i);
});

test('LibrarySearchDropdown renders syntax and empty-result states', () => {
  const syntaxMarkup = renderToStaticMarkup(
    <LibrarySearchDropdown
      isOpen={true}
      isSearching={false}
      onClose={() => undefined}
      onSelectPaperGroup={() => undefined}
      onSelectSearchHit={() => undefined}
      result={{
        effectiveScope: 'all-papers',
        errorMessage: 'Invalid search syntax',
        paperGroups: [],
        query: '(llm OR',
        status: 'syntax_error',
      }}
      scope="all-papers"
    />,
  );
  const emptyMarkup = renderToStaticMarkup(
    <LibrarySearchDropdown
      isOpen={true}
      isSearching={false}
      onClose={() => undefined}
      onSelectPaperGroup={() => undefined}
      onSelectSearchHit={() => undefined}
      result={{
        effectiveScope: 'all-papers',
        paperGroups: [],
        query: 'missing-term',
        status: 'ok',
      }}
      scope="all-papers"
    />,
  );

  assert.match(syntaxMarkup, /Invalid search syntax/i);
  assert.match(emptyMarkup, /No matches found/i);
});

test('LibrarySearchDropdown restores the previous scroll position and marks the active item', async () => {
  const result: SearchQueryResult = {
    effectiveScope: 'current-folder',
    paperGroups: [
      {
        folderId: 'folder-1',
        folderName: 'HPCA',
        groupScore: 5,
        hits: [
          {
            anchorText: null,
            chunkIndex: null,
            matchLabel: 'Title match',
            pageNumber: null,
            searchDocumentId: 'doc-title',
            snippetText: '<mark>Coherence</mark> for Heterogeneous Controllers',
            sourceKind: 'title',
            sourceRefId: 'paper-1',
          },
          {
            anchorText: 'The coherence controller reduces stalls.',
            chunkIndex: 0,
            matchLabel: 'p.4',
            pageNumber: 4,
            searchDocumentId: 'doc-chunk',
            snippetText: 'The <mark>coherence</mark> controller reduces stalls.',
            sourceKind: 'chunk',
            sourceRefId: 'chunk-1',
          },
        ],
        paperId: 'paper-1',
        paperTitle: 'C3 CXL Coherence',
        titleMatched: true,
      },
    ],
    query: 'coherence',
    status: 'ok',
  };

  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const scrollPositions: number[] = [];

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <LibrarySearchDropdown
          isOpen={true}
          isSearching={false}
          onClose={() => undefined}
          onScrollPositionChange={(scrollTop) => {
            scrollPositions.push(scrollTop);
          }}
          onSelectPaperGroup={() => undefined}
          onSelectSearchHit={() => undefined}
          result={result}
          restoreScrollTop={144}
          scope="current-folder"
          selectedItemId="hit:doc-chunk"
        />,
      );
    });

    const groups = rootElement.querySelector<HTMLElement>('.library-search-dropdown__groups');
    const activeButton = rootElement.querySelector<HTMLElement>(
      '.library-search-dropdown__hit-button--active',
    );

    assert.ok(groups);
    assert.equal(groups.scrollTop, 144);
    assert.ok(activeButton);

    groups.scrollTop = 216;

    await act(async () => {
      groups.dispatchEvent(new dom.window.Event('scroll', { bubbles: true }));
    });

    assert.deepEqual(scrollPositions, [216]);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});
