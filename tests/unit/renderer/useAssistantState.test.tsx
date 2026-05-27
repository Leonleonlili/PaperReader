import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

import { useAssistantState } from '../../../src/renderer/features/assistant/useAssistantState';

test('useAssistantState deletes and exports single or all conversation records for the current paper', async () => {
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
  const exportCalls: Array<{
    defaultFileName: string;
    markdownContent: string;
  }> = [];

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

  Object.defineProperty(dom.window, 'paperReader', {
    configurable: true,
    value: {
      assistant: {
        askCurrentPaper: async () => ({
          answerText: 'unused',
          citations: [],
          isMock: false,
          providerLabel: 'App API',
          status: 'ok' as const,
          warnings: [],
        }),
        exportConversationMarkdown: async (input: {
          defaultFileName: string;
          markdownContent: string;
        }) => {
          exportCalls.push(input);
          return {
            canceled: false,
            filePath: `C:\\Users\\tester\\Documents\\${input.defaultFileName}`,
          };
        },
        translateSelection: async () => ({
          isMock: false,
          providerLabel: 'App API',
          status: 'ok' as const,
          translatedText: 'Built-in translation: compact vision-language architecture',
          warnings: [],
        }),
      },
    },
  });

  const Harness = () => {
    const state = useAssistantState({
      currentSelection: null,
      onRequireSettings: () => undefined,
      paperId: 'paper-1',
      paperTitle: 'Dense Scene Tokens',
      selectedFolder: {
        id: 'folder-1',
        name: 'Dense Scene Folder',
      },
      selectedFolderPapers: [],
      settings: {
        appApi: {
          displayName: 'PaperReader App API',
          isAvailable: true,
          mockMode: false,
        },
        enabledSource: 'app-api',
        hasCompletedOnboarding: true,
        myApi: {
          baseUrl: '',
          model: '',
          timeoutMs: 30000,
        },
        secretStatus: {
          hasApiKey: false,
          storageKind: 'safe-storage',
        },
      },
    });

    return (
      <div>
        <button
          onClick={() => {
            state.appendThreadItems('paper-1', [
              {
                id: 'user-1',
                kind: 'user',
                text: 'What is the motivation?',
              },
              {
                citations: [
                  {
                    chunkIndex: 0,
                    excerpt: 'The model targets memory-bandwidth bottlenecks.',
                    pageNumber: 2,
                    sourceRefId: 'chunk-1',
                  },
                ],
                id: 'assistant-1',
                kind: 'assistant',
                providerLabel: 'My API',
                text: 'The motivation is to reduce memory-bandwidth bottlenecks.',
              },
              {
                id: 'user-2',
                kind: 'user',
                text: 'What is the contribution?',
              },
              {
                citations: [
                  {
                    chunkIndex: 1,
                    excerpt: 'The paper introduces a compact architecture.',
                    pageNumber: 3,
                    sourceRefId: 'chunk-2',
                  },
                ],
                id: 'assistant-2',
                kind: 'assistant',
                providerLabel: 'My API',
                text: 'The contribution is a compact architecture.',
              },
            ]);
          }}
          type="button"
        >
          Seed
        </button>
        <button
          onClick={() => void state.exportConversationExchange('user-1')}
          type="button"
        >
          Export First
        </button>
        <button
          onClick={() => {
            state.deleteConversationExchange('user-1');
          }}
          type="button"
        >
          Delete First
        </button>
        <button
          onClick={() => void state.exportConversationThread()}
          type="button"
        >
          Export All
        </button>
        <button
          onClick={() => {
            state.deleteConversationThread();
          }}
          type="button"
        >
          Delete All
        </button>
        <span data-testid="exchange-count">
          {String(state.conversationExchanges.length)}
        </span>
        <span data-testid="exchange-text">
          {state.conversationExchanges
            .map((exchange) => exchange.question?.text ?? exchange.answer?.text ?? '')
            .join(' | ')}
        </span>
      </div>
    );
  };

  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(<Harness />);
    });

    const buttons = dom.window.document.querySelectorAll<HTMLButtonElement>('button');
    const [seedButton, exportFirstButton, deleteFirstButton, exportAllButton, deleteAllButton] =
      buttons;
    assert.ok(seedButton);
    assert.ok(exportFirstButton);
    assert.ok(deleteFirstButton);
    assert.ok(exportAllButton);
    assert.ok(deleteAllButton);

    await act(async () => {
      seedButton.click();
    });

    assert.equal(
      dom.window.document.querySelector('[data-testid="exchange-count"]')?.textContent,
      '2',
    );

    await act(async () => {
      exportFirstButton.click();
      await Promise.resolve();
    });

    assert.equal(exportCalls.length, 1);
    assert.match(exportCalls[0]?.markdownContent ?? '', /What is the motivation\?/i);
    assert.doesNotMatch(exportCalls[0]?.markdownContent ?? '', /What is the contribution\?/i);

    await act(async () => {
      deleteFirstButton.click();
    });

    assert.equal(
      dom.window.document.querySelector('[data-testid="exchange-count"]')?.textContent,
      '1',
    );
    assert.match(
      dom.window.document.querySelector('[data-testid="exchange-text"]')?.textContent ?? '',
      /What is the contribution\?/i,
    );
    assert.doesNotMatch(
      dom.window.document.querySelector('[data-testid="exchange-text"]')?.textContent ?? '',
      /What is the motivation\?/i,
    );

    await act(async () => {
      exportAllButton.click();
      await Promise.resolve();
    });

    assert.equal(exportCalls.length, 2);
    assert.match(exportCalls[1]?.markdownContent ?? '', /What is the contribution\?/i);
    assert.doesNotMatch(exportCalls[1]?.markdownContent ?? '', /What is the motivation\?/i);

    await act(async () => {
      deleteAllButton.click();
    });

    assert.equal(
      dom.window.document.querySelector('[data-testid="exchange-count"]')?.textContent,
      '0',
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

test('useAssistantState ignores duplicate ask-current-paper submissions while a question is already in flight', async () => {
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
  let resolveAskRequest: (() => void) | null = null;
  let askCallCount = 0;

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

  Object.defineProperty(dom.window, 'paperReader', {
    configurable: true,
    value: {
      assistant: {
        askCurrentPaper: async () => {
          askCallCount += 1;

          await new Promise<void>((resolve) => {
            resolveAskRequest = resolve;
          });

          return {
            answerText: 'The paper targets the decoding bottleneck.',
            citations: [],
            isMock: false,
            providerLabel: 'App API',
            status: 'ok' as const,
            warnings: [],
          };
        },
        exportConversationMarkdown: async () => ({
          canceled: false,
          filePath: 'C:\\Users\\tester\\Documents\\unused.md',
        }),
        translateSelection: async () => ({
          isMock: false,
          providerLabel: 'App API',
          status: 'ok' as const,
          translatedText: 'unused',
          warnings: [],
        }),
      },
    },
  });

  const Harness = () => {
    const state = useAssistantState({
      currentSelection: null,
      onRequireSettings: () => undefined,
      paperId: 'paper-1',
      paperTitle: 'Dense Scene Tokens',
      selectedFolder: {
        id: 'folder-1',
        name: 'Dense Scene Folder',
      },
      selectedFolderPapers: [],
      settings: {
        appApi: {
          displayName: 'PaperReader App API',
          isAvailable: true,
          mockMode: false,
        },
        enabledSource: 'app-api',
        hasCompletedOnboarding: true,
        myApi: {
          baseUrl: '',
          model: '',
          timeoutMs: 30000,
        },
        secretStatus: {
          hasApiKey: false,
          storageKind: 'safe-storage',
        },
      },
    });

    return (
      <div>
        <button
          onClick={() => {
            state.setQuestionDraft(
              '阅读一下这篇文章，给我详细地介绍一下他的motivation以及提出的瓶颈和挑战。',
            );
          }}
          type="button"
        >
          Set Draft
        </button>
        <button
          onClick={() => {
            void state.runAskCurrentPaper();
          }}
          type="button"
        >
          Ask
        </button>
        <span data-testid="is-asking">{String(state.isAskingCurrentPaper)}</span>
        <span data-testid="exchange-count">
          {String(state.conversationExchanges.length)}
        </span>
      </div>
    );
  };

  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(<Harness />);
    });

    const buttons = dom.window.document.querySelectorAll<HTMLButtonElement>('button');
    const [setDraftButton, askButton] = buttons;
    assert.ok(setDraftButton);
    assert.ok(askButton);

    await act(async () => {
      setDraftButton.click();
    });

    await act(async () => {
      askButton.click();
      askButton.click();
      await Promise.resolve();
    });

    assert.equal(askCallCount, 1);
    assert.equal(
      dom.window.document.querySelector('[data-testid="is-asking"]')?.textContent,
      'true',
    );
    assert.equal(
      dom.window.document.querySelector('[data-testid="exchange-count"]')?.textContent,
      '1',
    );

    await act(async () => {
      resolveAskRequest?.();
      await Promise.resolve();
      await Promise.resolve();
    });

    assert.equal(
      dom.window.document.querySelector('[data-testid="is-asking"]')?.textContent,
      'false',
    );
    assert.equal(
      dom.window.document.querySelector('[data-testid="exchange-count"]')?.textContent,
      '1',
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

test('useAssistantState summarizes the selected folder, skips unsupported papers, and exports all summary records together', async () => {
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
  const askCalls: string[] = [];
  const exportCalls: Array<{
    defaultFileName: string;
    markdownContent: string;
  }> = [];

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

  Object.defineProperty(dom.window, 'paperReader', {
    configurable: true,
    value: {
      assistant: {
        askCurrentPaper: async ({
          paperId,
        }: {
          paperId: string;
          question: string;
        }) => {
          askCalls.push(paperId);

          if (paperId === 'paper-4') {
            return {
              code: 'upstream_error' as const,
              message: 'Failed to summarize this paper.',
              status: 'error' as const,
            };
          }

          return {
            answerText: `Summary for ${paperId}`,
            citations: [],
            isMock: false,
            providerLabel: 'App API',
            status: 'ok' as const,
            warnings: [],
          };
        },
        exportConversationMarkdown: async (input: {
          defaultFileName: string;
          markdownContent: string;
        }) => {
          exportCalls.push(input);
          return {
            canceled: false,
            filePath: `C:\\Users\\tester\\Documents\\${input.defaultFileName}`,
          };
        },
        translateSelection: async () => ({
          isMock: false,
          providerLabel: 'App API',
          status: 'ok' as const,
          translatedText: 'unused',
          warnings: [],
        }),
      },
    },
  });

  const Harness = () => {
    const state = useAssistantState({
      currentSelection: null,
      onRequireSettings: () => undefined,
      paperId: 'paper-1',
      paperTitle: 'Dense Scene Tokens',
      selectedFolder: {
        id: 'folder-1',
        name: 'Edge Folder',
      },
      selectedFolderPapers: [
        {
          folderId: 'folder-1',
          folderName: 'Edge Folder',
          id: 'paper-1',
          parseErrorMessage: null,
          parseStatus: 'done',
          sourceType: 'imported',
          title: 'Paper One',
        },
        {
          folderId: 'folder-1',
          folderName: 'Edge Folder',
          id: 'paper-2',
          parseErrorMessage: 'Parser crashed.',
          parseStatus: 'failed',
          sourceType: 'imported',
          title: 'Paper Two',
        },
        {
          folderId: 'folder-1',
          folderName: 'Edge Folder',
          id: 'paper-3',
          parseErrorMessage: null,
          parseStatus: 'pending',
          sourceType: 'imported',
          title: 'Paper Three',
        },
        {
          folderId: 'folder-1',
          folderName: 'Edge Folder',
          id: 'paper-4',
          parseErrorMessage: null,
          parseStatus: 'done',
          sourceType: 'imported',
          title: 'Paper Four',
        },
      ],
      settings: {
        appApi: {
          displayName: 'PaperReader App API',
          isAvailable: true,
          mockMode: false,
        },
        enabledSource: 'app-api',
        hasCompletedOnboarding: true,
        myApi: {
          baseUrl: '',
          model: '',
          timeoutMs: 30000,
        },
        secretStatus: {
          hasApiKey: false,
          storageKind: 'safe-storage',
        },
      },
    });

    return (
      <div>
        <button
          onClick={() => {
            void state.runFolderSummary();
          }}
          type="button"
        >
          Summarize
        </button>
        <button
          onClick={() => {
            void state.exportFolderSummary();
          }}
          type="button"
        >
          Export
        </button>
        <span data-testid="summary-count">
          {String(state.folderSummaryEntries.length)}
        </span>
        <span data-testid="summary-progress">{state.folderSummaryProgressLabel ?? ''}</span>
        <span data-testid="summary-text">
          {state.folderSummaryEntries
            .map((entry) =>
              entry.status === 'completed'
                ? `${entry.paperTitle}:${entry.summaryText}`
                : `${entry.paperTitle}:SKIPPED:${entry.skippedReason}`,
            )
            .join(' | ')}
        </span>
      </div>
    );
  };

  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(<Harness />);
    });

    const buttons = dom.window.document.querySelectorAll<HTMLButtonElement>('button');
    const [summarizeButton, exportButton] = buttons;
    assert.ok(summarizeButton);
    assert.ok(exportButton);

    await act(async () => {
      summarizeButton.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    assert.deepEqual(askCalls, ['paper-1', 'paper-4']);
    assert.equal(
      dom.window.document.querySelector('[data-testid="summary-count"]')?.textContent,
      '4',
    );
    assert.match(
      dom.window.document.querySelector('[data-testid="summary-progress"]')?.textContent ?? '',
      /4 \/ 4/i,
    );
    assert.match(
      dom.window.document.querySelector('[data-testid="summary-text"]')?.textContent ?? '',
      /Paper One:Summary for paper-1/i,
    );
    assert.match(
      dom.window.document.querySelector('[data-testid="summary-text"]')?.textContent ?? '',
      /Paper Two:SKIPPED:Parser crashed\./i,
    );
    assert.match(
      dom.window.document.querySelector('[data-testid="summary-text"]')?.textContent ?? '',
      /Paper Three:SKIPPED:Paper parsing is still pending\./i,
    );
    assert.match(
      dom.window.document.querySelector('[data-testid="summary-text"]')?.textContent ?? '',
      /Paper Four:SKIPPED:Failed to summarize this paper\./i,
    );

    await act(async () => {
      exportButton.click();
      await Promise.resolve();
    });

    assert.equal(exportCalls.length, 1);
    assert.match(exportCalls[0]?.defaultFileName ?? '', /edge-folder-assistant-summary/i);
    assert.match(exportCalls[0]?.markdownContent ?? '', /# Edge Folder Summary/i);
    assert.match(exportCalls[0]?.markdownContent ?? '', /## Paper One/i);
    assert.match(exportCalls[0]?.markdownContent ?? '', /Summary for paper-1/i);
    assert.match(exportCalls[0]?.markdownContent ?? '', /## Paper Two/i);
    assert.match(exportCalls[0]?.markdownContent ?? '', /Skipped: Parser crashed\./i);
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
