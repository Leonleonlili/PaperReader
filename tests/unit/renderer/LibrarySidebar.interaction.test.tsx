import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

import {
  handleLibrarySearchInputKeyDown,
  LibrarySidebar,
} from '../../../src/renderer/features/library/LibrarySidebar';

test('LibrarySidebar requests reopening search results when the search input is clicked', async () => {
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
  let interactionCount = 0;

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
        <LibrarySidebar
          errorMessage={null}
          importResult={null}
          isDropTargetActive={false}
          isImporting={false}
          isLoading={false}
          onCloseSearch={() => undefined}
          onCreateFolder={() => undefined}
          onDeleteFolder={() => undefined}
          onDeletePaper={() => undefined}
          onImportPdfs={() => undefined}
          onRetryFailedImports={() => undefined}
          onRenameFolder={() => undefined}
          onSearchInputInteract={() => {
            interactionCount += 1;
          }}
          onSearchQueryChange={() => undefined}
          onSearchScopeChange={() => undefined}
          onSelectFolder={() => undefined}
          onSelectPaper={() => undefined}
          onSelectSearchHit={() => undefined}
          onSelectSearchPaperGroup={() => undefined}
          searchQuery="cim"
          selectedFolderId={null}
          selectedPaperId={null}
          snapshot={{ folders: [], papers: [] }}
        />,
      );
    });

    const searchInput = rootElement.querySelector<HTMLInputElement>('#library-search-input');

    assert.ok(searchInput);

    await act(async () => {
      searchInput.dispatchEvent(
        new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }),
      );
    });

    assert.equal(interactionCount, 1);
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

test('LibrarySidebar calls onDeletePaper when a paper title is right-clicked', async () => {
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
  const deletedPaperIds: string[] = [];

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
        <LibrarySidebar
          errorMessage={null}
          importResult={null}
          isDropTargetActive={false}
          isImporting={false}
          isLoading={false}
          onCreateFolder={() => undefined}
          onDeleteFolder={() => undefined}
          onDeletePaper={(paper) => {
            deletedPaperIds.push(paper.id);
          }}
          onImportPdfs={() => undefined}
          onRetryFailedImports={() => undefined}
          onRenameFolder={() => undefined}
          onSelectFolder={() => undefined}
          onSelectPaper={() => undefined}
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
                parseErrorMessage: null,
                parseStatus: 'done',
                sourceType: 'imported',
                title: 'Dense Scene Tokens',
              },
            ],
          }}
        />,
      );
    });

    const paperButton = Array.from(rootElement.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Dense Scene Tokens',
    );

    assert.ok(paperButton);

    await act(async () => {
      paperButton.dispatchEvent(
        new dom.window.MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    assert.deepEqual(deletedPaperIds, ['paper-1']);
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

test('handleLibrarySearchInputKeyDown routes arrow keys and enter to search callbacks', () => {
  const navigationDirections: number[] = [];
  let submitCount = 0;
  let preventedCount = 0;

  handleLibrarySearchInputKeyDown({
    key: 'ArrowDown',
    onNavigateResults: (direction) => {
      navigationDirections.push(direction);
    },
    onSubmitSelection: () => {
      submitCount += 1;
    },
    preventDefault: () => {
      preventedCount += 1;
    },
  });

  handleLibrarySearchInputKeyDown({
    key: 'ArrowUp',
    onNavigateResults: (direction) => {
      navigationDirections.push(direction);
    },
    onSubmitSelection: () => {
      submitCount += 1;
    },
    preventDefault: () => {
      preventedCount += 1;
    },
  });

  handleLibrarySearchInputKeyDown({
    key: 'Enter',
    onNavigateResults: (direction) => {
      navigationDirections.push(direction);
    },
    onSubmitSelection: () => {
      submitCount += 1;
    },
    preventDefault: () => {
      preventedCount += 1;
    },
  });

  handleLibrarySearchInputKeyDown({
    key: 'Escape',
    onNavigateResults: (direction) => {
      navigationDirections.push(direction);
    },
    onSubmitSelection: () => {
      submitCount += 1;
    },
    preventDefault: () => {
      preventedCount += 1;
    },
  });

  assert.deepEqual(navigationDirections, [1, -1]);
  assert.equal(submitCount, 1);
  assert.equal(preventedCount, 3);
});
