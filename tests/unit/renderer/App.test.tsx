import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

import App from '../../../src/renderer/App';
import { useAssistantState } from '../../../src/renderer/features/assistant/useAssistantState';
import type { PaperReaderApi } from '../../../src/shared/paperReaderApi';
import type {
  CreatePresentationJobInput,
  PresentationJobSnapshot,
} from '../../../src/shared/presentation';
import type { AppSettingsSnapshot } from '../../../src/shared/settings';

const createPresentationJobSnapshot = ({
  deck = null,
  paperIds = ['paper-1'],
  plan = null,
  stage = 'idle',
  status = 'active',
}: {
  deck?: PresentationJobSnapshot['deck'];
  paperIds?: string[];
  plan?: PresentationJobSnapshot['plan'];
  stage?: PresentationJobSnapshot['stage'];
  status?: PresentationJobSnapshot['status'];
} = {}): PresentationJobSnapshot => ({
  createdAt: '2026-04-23T10:00:00.000Z',
  deck,
  errorMessage: null,
  exportedFiles: [],
  jobId: 'job-1',
  plan,
  request: {
    allowModelSupplement: true,
    assetPolicy: 'extract-or-fallback',
    citationPolicy: 'page-level-when-possible',
    createdAt: '2026-04-23T10:00:00.000Z',
    deckLength: 'standard',
    jobId: 'job-1',
    language: 'zh',
    mode: paperIds.length > 1 ? 'multi-paper-review' : 'single-paper',
    paperIds,
    template: 'ppt-master-academic',
    updatedAt: '2026-04-23T10:00:00.000Z',
  },
  researchBrief: null,
  stage,
  status,
  updatedAt: '2026-04-23T10:00:00.000Z',
});

test('App deletes the selected paper and falls back to the next visible paper', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost',
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const deletePaperCalls: Array<{ id: string }> = [];
  const initialSnapshot = {
    folders: [
      {
        color: null,
        id: 'folder-1',
        name: 'Vision',
        paperCount: 2,
      },
    ],
    papers: [
      {
        folderId: 'folder-1',
        folderName: 'Vision',
        id: 'paper-1',
        parseErrorMessage: null,
        parseStatus: 'done' as const,
        sourceType: 'imported' as const,
        title: 'Dense Scene Tokens',
      },
      {
        folderId: 'folder-1',
        folderName: 'Vision',
        id: 'paper-2',
        parseErrorMessage: null,
        parseStatus: 'pending' as const,
        sourceType: 'imported' as const,
        title: 'Retrieval Agents',
      },
    ],
  };
  const snapshotAfterDelete = {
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
        id: 'paper-2',
        parseErrorMessage: null,
        parseStatus: 'pending' as const,
        sourceType: 'imported' as const,
        title: 'Retrieval Agents',
      },
    ],
  };
  const settingsSnapshot: AppSettingsSnapshot = {
    assistant: {
      appApi: {
        displayName: 'PaperReader App API',
        isAvailable: true,
        mockMode: false,
      },
      enabledSource: 'unset',
      hasCompletedOnboarding: false,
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

  const paperReaderApi: PaperReaderApi = {
    system: {
      ping: async () => ({
        appName: 'PaperReader',
        message: 'pong',
      }),
    },
    library: {
      createFolder: async () => initialSnapshot,
      deleteFolder: async () => initialSnapshot,
      deletePaper: async (input) => {
        deletePaperCalls.push(input);
        return snapshotAfterDelete;
      },
      getSnapshot: async () => initialSnapshot,
      importDroppedPdfs: async () => ({
        canceled: true,
        destinationFolderId: 'folder-1',
        destinationFolderName: 'Vision',
        duplicates: [],
        failed: [],
        imported: [],
        snapshot: initialSnapshot,
      }),
      importPdfs: async () => ({
        canceled: true,
        destinationFolderId: 'folder-1',
        destinationFolderName: 'Vision',
        duplicates: [],
        failed: [],
        imported: [],
        snapshot: initialSnapshot,
      }),
      renameFolder: async () => initialSnapshot,
      retryPdfImport: async () => ({
        canceled: false,
        destinationFolderId: 'folder-1',
        destinationFolderName: 'Vision',
        duplicates: [],
        failed: [],
        imported: [],
        snapshot: initialSnapshot,
      }),
    },
    reader: {
      getPaperDocument: async () => {
        throw new Error('Reader loading is not part of this test.');
      },
    },
    readerAnnotations: {
      createInkAnnotation: async () => {
        throw new Error('Not implemented in test.');
      },
      createTextAnnotation: async () => {
        throw new Error('Not implemented in test.');
      },
      deleteInkAnnotation: async () => undefined,
      deleteTextAnnotation: async () => undefined,
      exportAnnotatedPdf: async () => ({
        canceled: true,
        filePath: null,
        mode: 'note-column',
        skippedAnnotationCount: 0,
      }),
      listForPaper: async () => ({
        pages: [],
        paperId: 'paper-1',
      }),
      updateInkAnnotationNote: async () => {
        throw new Error('Not implemented in test.');
      },
      updateTextAnnotationNote: async () => {
        throw new Error('Not implemented in test.');
      },
    },
    settings: {
      getSnapshot: async () => settingsSnapshot,
      updateAssistantApiKey: async () => settingsSnapshot,
      updateAssistantSettings: async () => settingsSnapshot,
    },
    assistant: {
      askCurrentPaper: async () => {
        throw new Error('Not implemented in test.');
      },
      exportConversationMarkdown: async () => ({
        canceled: false,
        filePath: 'C:\\Users\\tester\\Documents\\assistant.md',
      }),
      translateSelection: async () => {
        throw new Error('Not implemented in test.');
      },
    },
    search: {
      query: async () => ({
        effectiveScope: 'all-papers',
        paperGroups: [],
        query: '',
        status: 'empty',
      }),
    },
    presentation: {
      approvePlan: async () => createPresentationJobSnapshot(),
      buildDeck: async () => createPresentationJobSnapshot(),
      buildPlan: async () => createPresentationJobSnapshot(),
      buildResearchBrief: async () => createPresentationJobSnapshot(),
      createJob: async () => createPresentationJobSnapshot(),
      exportDeck: async () => ({
        canceled: true,
        filePath: null,
        format: 'pptx',
        warnings: [],
      }),
      getJobSnapshot: async () => createPresentationJobSnapshot(),
      readSvgPreview: async ({ jobId, svgPath }) => ({
        content: '<svg/>',
        jobId,
        svgPath,
      }),
      revisePlan: async () => createPresentationJobSnapshot(),
    },
  };

  Object.defineProperty(dom.window, 'paperReader', {
    configurable: true,
    value: paperReaderApi,
  });
  Object.defineProperty(dom.window, 'confirm', {
    configurable: true,
    value: () => true,
  });

  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(<App />);
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const paperTitleButton = Array.from(rootElement.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Dense Scene Tokens',
    );

    assert.ok(paperTitleButton);
    assert.match(rootElement.textContent ?? '', /Dense Scene Tokens/i);

    await act(async () => {
      paperTitleButton.dispatchEvent(
        new dom.window.MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    assert.deepEqual(deletePaperCalls, [{ id: 'paper-1' }]);
    assert.match(rootElement.textContent ?? '', /Retrieval Agents/i);
    assert.doesNotMatch(rootElement.textContent ?? '', /Dense Scene Tokens/);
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

test('App opens PresentationDialog and builds a plan through the presentation workflow', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost',
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createJobCalls: CreatePresentationJobInput[] = [];
  let buildResearchBriefCalls = 0;
  let buildPlanCalls = 0;
  const initialSnapshot = {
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
        parseStatus: 'done' as const,
        sourceType: 'imported' as const,
        title: 'Bandwidth-Aware Routing',
      },
    ],
  };
  const settingsSnapshot: AppSettingsSnapshot = {
    assistant: {
      appApi: {
        displayName: 'PaperReader App API',
        isAvailable: true,
        mockMode: false,
      },
      enabledSource: 'my-api',
      hasCompletedOnboarding: true,
      myApi: {
        baseUrl: 'https://api.example.com/v1',
        model: 'gpt-5.4',
        timeoutMs: 30000,
      },
      secretStatus: {
        hasApiKey: true,
        storageKind: 'safe-storage',
      },
    },
  };
  const draftSnapshot = createPresentationJobSnapshot({
    paperIds: ['paper-1'],
    stage: 'building-design-confirmation',
  });
  const planSnapshot = createPresentationJobSnapshot({
    paperIds: ['paper-1'],
    plan: {
      canvasFormat: 'ppt169',
      colorScheme: 'white and blue',
      iconUsage: 'minimal',
      imageUsage: 'paper figures',
      pageCountRange: '8-10',
      reviewStatus: 'draft',
      slideOutline: [
        {
          goal: 'Explain why the paper matters.',
          rhythm: 'anchor',
          slideId: 'P01',
          sourceHints: ['abstract'],
          title: 'Motivation',
        },
      ],
      styleObjective: 'academic report',
      targetAudience: 'lab meeting',
      typographyPlan: 'Microsoft YaHei',
    },
    stage: 'awaiting-design-confirmation',
  });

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

  const paperReaderApi: PaperReaderApi = {
    system: {
      ping: async () => ({
        appName: 'PaperReader',
        message: 'pong',
      }),
    },
    library: {
      createFolder: async () => initialSnapshot,
      deleteFolder: async () => initialSnapshot,
      deletePaper: async () => initialSnapshot,
      getSnapshot: async () => initialSnapshot,
      importDroppedPdfs: async () => ({
        canceled: true,
        destinationFolderId: 'folder-1',
        destinationFolderName: 'Systems',
        duplicates: [],
        failed: [],
        imported: [],
        snapshot: initialSnapshot,
      }),
      importPdfs: async () => ({
        canceled: true,
        destinationFolderId: 'folder-1',
        destinationFolderName: 'Systems',
        duplicates: [],
        failed: [],
        imported: [],
        snapshot: initialSnapshot,
      }),
      renameFolder: async () => initialSnapshot,
      retryPdfImport: async () => ({
        canceled: false,
        destinationFolderId: 'folder-1',
        destinationFolderName: 'Systems',
        duplicates: [],
        failed: [],
        imported: [],
        snapshot: initialSnapshot,
      }),
    },
    reader: {
      getPaperDocument: async () => {
        throw new Error('Reader loading is not part of this test.');
      },
    },
    readerAnnotations: {
      createInkAnnotation: async () => {
        throw new Error('Not implemented in test.');
      },
      createTextAnnotation: async () => {
        throw new Error('Not implemented in test.');
      },
      deleteInkAnnotation: async () => undefined,
      deleteTextAnnotation: async () => undefined,
      exportAnnotatedPdf: async () => ({
        canceled: true,
        filePath: null,
        mode: 'note-column',
        skippedAnnotationCount: 0,
      }),
      listForPaper: async () => ({
        pages: [],
        paperId: 'paper-1',
      }),
      updateInkAnnotationNote: async () => {
        throw new Error('Not implemented in test.');
      },
      updateTextAnnotationNote: async () => {
        throw new Error('Not implemented in test.');
      },
    },
    settings: {
      getSnapshot: async () => settingsSnapshot,
      updateAssistantApiKey: async () => settingsSnapshot,
      updateAssistantSettings: async () => settingsSnapshot,
    },
    assistant: {
      askCurrentPaper: async () => {
        throw new Error('Not implemented in test.');
      },
      exportConversationMarkdown: async () => ({
        canceled: false,
        filePath: 'C:\\Users\\tester\\Documents\\assistant.md',
      }),
      translateSelection: async () => {
        throw new Error('Not implemented in test.');
      },
    },
    search: {
      query: async () => ({
        effectiveScope: 'all-papers',
        paperGroups: [],
        query: '',
        status: 'empty',
      }),
    },
    presentation: {
      approvePlan: async () => planSnapshot,
      buildDeck: async () => planSnapshot,
      buildPlan: async () => {
        buildPlanCalls += 1;
        return planSnapshot;
      },
      buildResearchBrief: async () => {
        buildResearchBriefCalls += 1;
        return draftSnapshot;
      },
      createJob: async (input) => {
        createJobCalls.push(input);

        return createPresentationJobSnapshot({
          paperIds: input.paperIds,
          stage: 'creating-ppt-master-project',
        });
      },
      exportDeck: async () => ({
        canceled: true,
        filePath: null,
        format: 'pptx',
        warnings: [],
      }),
      getJobSnapshot: async () => planSnapshot,
      readSvgPreview: async ({ jobId, svgPath }) => ({
        content: '<svg/>',
        jobId,
        svgPath,
      }),
      revisePlan: async () => planSnapshot,
    },
  };

  Object.defineProperty(dom.window, 'paperReader', {
    configurable: true,
    value: paperReaderApi,
  });
  Object.defineProperty(dom.window, 'confirm', {
    configurable: true,
    value: () => true,
  });

  const findButtonByText = (text: string): HTMLButtonElement | undefined =>
    Array.from(rootElement.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === text,
    );

  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(<App />);
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const openPresentationButton =
      rootElement.querySelector<HTMLButtonElement>('button[aria-label="Open Presentation"]');
    assert.ok(openPresentationButton);

    await act(async () => {
      openPresentationButton.click();
      await Promise.resolve();
    });

    assert.match(rootElement.textContent ?? '', /Generate PPT/i);
    assert.match(rootElement.textContent ?? '', /No design yet/i);

    const initialBuildPlanButton = findButtonByText('Prepare Design');
    const initialApproveButton = findButtonByText('Confirm Design And Generate');
    assert.ok(initialBuildPlanButton);
    assert.ok(initialApproveButton);
    assert.equal(initialBuildPlanButton.disabled, true);
    assert.equal(initialApproveButton.disabled, true);

    const paperSelector =
      rootElement.querySelector<HTMLInputElement>('input[name="presentation-paper"]');
    assert.ok(paperSelector);

    await act(async () => {
      paperSelector.click();
      await Promise.resolve();
    });

    const enabledBuildPlanButton = findButtonByText('Prepare Design');
    const stillDisabledApproveButton = findButtonByText(
      'Confirm Design And Generate',
    );
    assert.ok(enabledBuildPlanButton);
    assert.ok(stillDisabledApproveButton);
    assert.equal(enabledBuildPlanButton.disabled, false);
    assert.equal(stillDisabledApproveButton.disabled, true);

    await act(async () => {
      enabledBuildPlanButton.click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    assert.deepEqual(createJobCalls, [
      {
        deckLength: 'standard',
        language: 'zh',
        mode: 'single-paper',
        paperIds: ['paper-1'],
        template: 'ppt-master-academic',
      },
    ]);
    assert.equal(buildResearchBriefCalls, 1);
    assert.equal(buildPlanCalls, 1);
    assert.match(rootElement.textContent ?? '', /Motivation/i);

    const approveButton = findButtonByText('Confirm Design And Generate');
    assert.ok(approveButton);
    assert.equal(approveButton.disabled, false);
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

test('useAssistantState resumes a blocked translation after setup completes', async () => {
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
  let requireSettingsCalls = 0;
  let translateCalls = 0;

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
        exportConversationMarkdown: async () => ({
          canceled: false,
          filePath: 'C:\\Users\\tester\\Documents\\assistant.md',
        }),
        translateSelection: async () => {
          translateCalls += 1;
          return {
            isMock: false,
            providerLabel: 'App API',
            status: 'ok' as const,
            translatedText: 'Built-in translation: compact vision-language architecture',
            warnings: [],
          };
        },
      },
    },
  });

  const Harness = ({
    enabledSource,
    hasCompletedOnboarding,
  }: {
    enabledSource: 'unset' | 'app-api';
    hasCompletedOnboarding: boolean;
  }) => {
    const state = useAssistantState({
      currentSelection: {
        pageNumber: 2,
        selectedText: 'compact vision-language architecture',
      },
      onRequireSettings: () => {
        requireSettingsCalls += 1;
      },
      paperId: 'paper-1',
      paperTitle: 'Dense Scene Tokens',
      settings: {
        appApi: {
          displayName: 'PaperReader App API',
          isAvailable: true,
          mockMode: false,
        },
        enabledSource,
        hasCompletedOnboarding,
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
        <button onClick={() => void state.runSelectionTranslation()} type="button">
          Translate
        </button>
        <button onClick={() => void state.resumePendingIntent()} type="button">
          Resume
        </button>
        <span>{state.selectionTranslationState.translatedText ?? 'empty'}</span>
      </div>
    );
  };

  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <Harness
          enabledSource="unset"
          hasCompletedOnboarding={false}
        />,
      );
    });

    const [translateButton, resumeButton] =
      dom.window.document.querySelectorAll<HTMLButtonElement>('button');
    assert.ok(translateButton);
    assert.ok(resumeButton);

    await act(async () => {
      translateButton.click();
    });

    assert.equal(requireSettingsCalls, 1);
    assert.equal(translateCalls, 0);

    await act(async () => {
      root.render(
        <Harness
          enabledSource="app-api"
          hasCompletedOnboarding={true}
        />,
      );
    });

    const refreshedResumeButton =
      dom.window.document.querySelectorAll<HTMLButtonElement>('button')[1];
    assert.ok(refreshedResumeButton);

    await act(async () => {
      refreshedResumeButton.click();
      await Promise.resolve();
    });

    assert.equal(translateCalls, 1);
    assert.match(
      dom.window.document.body.textContent ?? '',
      /Built-in translation: compact vision-language architecture/i,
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
