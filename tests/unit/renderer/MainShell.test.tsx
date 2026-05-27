import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';

import type { LibrarySnapshot } from '../../../src/shared/library';
import { MainShell } from '../../../src/renderer/app/layouts/MainShell';

const createMainShellProps = (snapshot: LibrarySnapshot) => {
  return {
    assistantConversationActionErrorMessage: null,
    assistantConversationExchanges: [],
    assistantCurrentSelection: null,
    assistantFolderName: null,
    assistantFolderSummaryEntries: [],
    assistantFolderSummaryErrorMessage: null,
    assistantFolderSummaryProgressLabel: null,
    assistantIsAskingCurrentPaper: false,
    assistantIsSummarizingFolder: false,
    assistantQuestionDraft: '',
    assistantSelectionTranslationState: {
      errorMessage: null,
      isLoading: false,
      providerLabel: null,
      translatedText: null,
    },
    assistantWorkflowState: 'locked' as const,
    isImporting: false,
    isLibraryDropTargetActive: false,
    isLibraryLoading: false,
    isReaderLoading: false,
    latestImportResult: null,
    libraryErrorMessage: null,
    librarySnapshot: snapshot,
    onAskAssistantQuestion: () => undefined,
    onAssistantQuestionDraftChange: () => undefined,
    onAssistantTranslateSelection: () => undefined,
    onDeleteAssistantConversationExchange: () => undefined,
    onDeleteAssistantConversationThread: () => undefined,
    onExportAssistantConversationExchange: () => undefined,
    onExportAssistantConversationThread: () => undefined,
    onExportAssistantFolderSummary: () => undefined,
    onCreateFolder: () => undefined,
    onDeleteFolder: () => undefined,
    onDeletePaper: () => undefined,
    onImportPdfs: () => undefined,
    onOpenPresentationDialog: () => undefined,
    onOpenSettings: () => undefined,
    onReaderSelectionChange: () => undefined,
    onRenameFolder: () => undefined,
    onRetryFailedImports: () => undefined,
    onRunAssistantFolderSummary: () => undefined,
    onSelectFolder: () => undefined,
    onSelectPaper: () => undefined,
    readerErrorMessage: null,
    readerPaperId: null,
    readerPaperTitle: null,
    readerPdfUrl: null,
    selectedFolderId: null,
    selectedPaperId: null,
    systemStatus: 'pong from main process (PaperReader)',
  };
};

test('MainShell renders the PaperReader workspace shell with Reader-mounted Assistant tools', () => {
  const snapshot: LibrarySnapshot = {
    folders: [],
    papers: [],
  };
  const markup = renderToStaticMarkup(
    <MainShell {...createMainShellProps(snapshot)} />,
  );

  assert.doesNotMatch(markup, /Three-column research reading workspace/i);
  assert.match(markup, /Library/i);
  assert.match(markup, /Import PDFs/i);
  assert.match(markup, /Generate PPT/i);
  assert.match(markup, /Open Settings/i);
  assert.match(markup, /Reader/i);
  assert.match(markup, /Select a paper from the Library to open its PDF/i);
  assert.match(markup, /Translate/i);
  assert.match(markup, /Ask/i);
  assert.match(markup, /Summary/i);
  assert.doesNotMatch(markup, /This placeholder version is focused on structure, not features yet/i);
  assert.doesNotMatch(markup, /Selected Text/i);
  assert.doesNotMatch(markup, /Ask This Paper/i);
});

test('MainShell collapses and re-expands only the Library sidebar', async () => {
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
  const snapshot: LibrarySnapshot = {
    folders: [],
    papers: [],
  };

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
      root.render(<MainShell {...createMainShellProps(snapshot)} />);
    });

    const collapseLibraryButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Collapse Library panel"]',
    );
    assert.ok(collapseLibraryButton);

    const openSettingsButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Settings"]',
    );
    assert.ok(openSettingsButton);

    const openPresentationButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Presentation"]',
    );
    assert.ok(openPresentationButton);

    await act(async () => {
      collapseLibraryButton.click();
    });

    assert.ok(rootElement.querySelector('[data-collapsed-panel="library"]'));

    const expandLibraryButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Expand Library panel"]',
    );
    assert.ok(expandLibraryButton);

    await act(async () => {
      expandLibraryButton.click();
    });

    assert.ok(
      rootElement.querySelector('button[aria-label="Collapse Library panel"]'),
    );

    assert.equal(
      rootElement.querySelector('button[aria-label="Collapse Assistant panel"]'),
      null,
    );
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
