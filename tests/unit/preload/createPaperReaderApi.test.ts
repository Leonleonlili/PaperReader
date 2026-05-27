import assert from 'node:assert/strict';
import test from 'node:test';

import { createPaperReaderApi } from '../../../src/preload/createPaperReaderApi';
import {
  LIBRARY_CREATE_FOLDER_CHANNEL,
  LIBRARY_DELETE_FOLDER_CHANNEL,
  LIBRARY_DELETE_PAPER_CHANNEL,
  LIBRARY_GET_SNAPSHOT_CHANNEL,
  LIBRARY_IMPORT_DROPPED_PDFS_CHANNEL,
  LIBRARY_IMPORT_PDFS_CHANNEL,
  LIBRARY_RENAME_FOLDER_CHANNEL,
  LIBRARY_RETRY_PDF_IMPORT_CHANNEL,
  type PdfImportResult,
  type LibrarySnapshot,
} from '../../../src/shared/library';
import {
  READER_GET_PAPER_DOCUMENT_CHANNEL,
  type ReaderPaperDocument,
} from '../../../src/shared/reader';
import {
  ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
  ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
  ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
  type AssistantAskCurrentPaperResponse,
  type ExportAssistantConversationMarkdownResult,
  type AssistantTranslateSelectionResponse,
} from '../../../src/shared/assistant';
import { SEARCH_QUERY_CHANNEL } from '../../../src/shared/search';
import {
  SETTINGS_GET_SNAPSHOT_CHANNEL,
  SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
  SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
  type AppSettingsSnapshot,
} from '../../../src/shared/settings';
import {
  PAPER_READER_APP_NAME,
  SYSTEM_PING_CHANNEL,
} from '../../../src/shared/system';
import {
  PRESENTATION_APPROVE_PLAN_CHANNEL,
  PRESENTATION_BUILD_DECK_CHANNEL,
  PRESENTATION_BUILD_PLAN_CHANNEL,
  PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL,
  PRESENTATION_CREATE_JOB_CHANNEL,
  PRESENTATION_EXPORT_DECK_CHANNEL,
  PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL,
  PRESENTATION_READ_SVG_PREVIEW_CHANNEL,
  PRESENTATION_REVISE_PLAN_CHANNEL,
} from '../../../src/shared/presentation';

test('createPaperReaderApi routes system ping through the shared IPC channel', async () => {
  const invokedChannels: string[] = [];
  const api = createPaperReaderApi(async (channel) => {
    invokedChannels.push(channel);

    return {
      appName: PAPER_READER_APP_NAME,
      message: 'pong from main process',
    };
  });

  const response = await api.system.ping();

  assert.deepEqual(invokedChannels, [SYSTEM_PING_CHANNEL]);
  assert.deepEqual(response, {
    appName: PAPER_READER_APP_NAME,
    message: 'pong from main process',
  });
});

test('createPaperReaderApi routes library snapshot requests through the shared IPC channel', async () => {
  const invokedChannels: string[] = [];
  const snapshot: LibrarySnapshot = {
    folders: [
      {
        id: 'folder-1',
        name: 'Computer Vision',
        color: null,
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
    ],
  };
  const api = createPaperReaderApi(async (channel) => {
    invokedChannels.push(channel);
    return snapshot;
  });

  const response = await api.library.getSnapshot();

  assert.deepEqual(invokedChannels, [LIBRARY_GET_SNAPSHOT_CHANNEL]);
  assert.deepEqual(response, snapshot);
});

test('createPaperReaderApi routes folder creation through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const snapshot: LibrarySnapshot = {
    folders: [],
    papers: [],
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return snapshot;
  });

  const response = await api.library.createFolder({
    name: 'Computer Vision',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: LIBRARY_CREATE_FOLDER_CHANNEL,
      args: [{ name: 'Computer Vision' }],
    },
  ]);
  assert.deepEqual(response, snapshot);
});

test('createPaperReaderApi routes folder renaming through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const snapshot: LibrarySnapshot = {
    folders: [],
    papers: [],
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return snapshot;
  });

  const response = await api.library.renameFolder({
    id: 'folder-1',
    name: 'Embodied AI',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: LIBRARY_RENAME_FOLDER_CHANNEL,
      args: [{ id: 'folder-1', name: 'Embodied AI' }],
    },
  ]);
  assert.deepEqual(response, snapshot);
});

test('createPaperReaderApi routes empty-folder deletion through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const snapshot: LibrarySnapshot = {
    folders: [],
    papers: [],
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return snapshot;
  });

  const response = await api.library.deleteFolder({
    id: 'folder-1',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: LIBRARY_DELETE_FOLDER_CHANNEL,
      args: [{ id: 'folder-1' }],
    },
  ]);
  assert.deepEqual(response, snapshot);
});

test('createPaperReaderApi routes single-paper deletion through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const snapshot: LibrarySnapshot = {
    folders: [],
    papers: [],
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return snapshot;
  });

  const response = await api.library.deletePaper({
    id: 'paper-1',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: LIBRARY_DELETE_PAPER_CHANNEL,
      args: [{ id: 'paper-1' }],
    },
  ]);
  assert.deepEqual(response, snapshot);
});

test('createPaperReaderApi routes picker-based PDF import through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const result: PdfImportResult = {
    canceled: false,
    destinationFolderId: 'folder-1',
    destinationFolderName: 'Computer Vision',
    duplicates: [],
    failed: [],
    imported: [
      {
        destinationFolderId: 'folder-1',
        originalFileName: 'dense-scene-tokens.pdf',
        paperId: 'paper-1',
        sourceFilePath: 'C:\\Users\\tester\\Downloads\\dense-scene-tokens.pdf',
      },
    ],
    snapshot: {
      folders: [],
      papers: [],
    },
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return result;
  });

  const response = await api.library.importPdfs({
    folderId: 'folder-1',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: LIBRARY_IMPORT_PDFS_CHANNEL,
      args: [{ folderId: 'folder-1' }],
    },
  ]);
  assert.deepEqual(response, result);
});

test('createPaperReaderApi routes dropped-file PDF import through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const result: PdfImportResult = {
    canceled: false,
    destinationFolderId: 'folder-1',
    destinationFolderName: 'Computer Vision',
    duplicates: [],
    failed: [],
    imported: [],
    snapshot: {
      folders: [],
      papers: [],
    },
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return result;
  });

  const response = await api.library.importDroppedPdfs({
    filePaths: [
      'C:\\Users\\tester\\Downloads\\dense-scene-tokens.pdf',
      'C:\\Users\\tester\\Downloads\\notes.txt',
    ],
    folderId: 'folder-1',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: LIBRARY_IMPORT_DROPPED_PDFS_CHANNEL,
      args: [
        {
          filePaths: [
            'C:\\Users\\tester\\Downloads\\dense-scene-tokens.pdf',
            'C:\\Users\\tester\\Downloads\\notes.txt',
          ],
          folderId: 'folder-1',
        },
      ],
    },
  ]);
  assert.deepEqual(response, result);
});

test('createPaperReaderApi routes failed-item retry through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const result: PdfImportResult = {
    canceled: false,
    destinationFolderId: 'folder-1',
    destinationFolderName: 'Computer Vision',
    duplicates: [],
    failed: [
      {
        destinationFolderId: 'folder-1',
        errorMessage: 'ENOENT: no such file or directory',
        originalFileName: 'missing-paper.pdf',
        sourceFilePath: 'C:\\Users\\tester\\Downloads\\missing-paper.pdf',
      },
    ],
    imported: [],
    snapshot: {
      folders: [],
      papers: [],
    },
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return result;
  });

  const response = await api.library.retryPdfImport({
    filePaths: ['C:\\Users\\tester\\Downloads\\missing-paper.pdf'],
    folderId: 'folder-1',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: LIBRARY_RETRY_PDF_IMPORT_CHANNEL,
      args: [
        {
          filePaths: ['C:\\Users\\tester\\Downloads\\missing-paper.pdf'],
          folderId: 'folder-1',
        },
      ],
    },
  ]);
  assert.deepEqual(response, result);
});

test('createPaperReaderApi routes selected-paper document loading through the reader IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const document: ReaderPaperDocument = {
    documentUrl: 'paperreader://pdf/paper-1',
    originalFileName: 'dense-scene-tokens.pdf',
    paperId: 'paper-1',
    title: 'Dense Scene Tokens',
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return document;
  });

  const response = await api.reader.getPaperDocument({
    paperId: 'paper-1',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: READER_GET_PAPER_DOCUMENT_CHANNEL,
      args: [{ paperId: 'paper-1' }],
    },
  ]);
  assert.deepEqual(response, document);
});

test('createPaperReaderApi routes library search through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return {
      effectiveScope: 'current-folder',
      paperGroups: [],
      query: 'llm',
      status: 'ok',
    };
  });

  const response = await api.search.query({
    currentFolderId: 'folder-1',
    currentPaperId: 'paper-1',
    folderId: 'folder-1',
    limitHitsPerPaper: 3,
    limitPaperGroups: 10,
    query: 'llm',
    scope: 'current-folder',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: SEARCH_QUERY_CHANNEL,
      args: [
        {
          currentFolderId: 'folder-1',
          currentPaperId: 'paper-1',
          folderId: 'folder-1',
          limitHitsPerPaper: 3,
          limitPaperGroups: 10,
          query: 'llm',
          scope: 'current-folder',
        },
      ],
    },
  ]);
  assert.deepEqual(response, {
    effectiveScope: 'current-folder',
    paperGroups: [],
    query: 'llm',
    status: 'ok',
  });
});

test('createPaperReaderApi routes settings snapshot and update calls through shared IPC channels', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const snapshot: AppSettingsSnapshot = {
    assistant: {
      appApi: {
        displayName: 'PaperReader App API',
        isAvailable: true,
        mockMode: false,
      },
      enabledSource: 'app-api',
      hasCompletedOnboarding: true,
      myApi: {
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4.1-mini',
        timeoutMs: 30000,
      },
      secretStatus: {
        hasApiKey: false,
        storageKind: 'safe-storage',
      },
    },
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return snapshot;
  });

  await api.settings.getSnapshot();
  await api.settings.updateAssistantSettings({
    enabledSource: 'my-api',
    hasCompletedOnboarding: true,
    myApi: {
      baseUrl: 'https://example.invalid/v1',
      model: 'gpt-4.1-mini',
      timeoutMs: 45000,
    },
  });
  await api.settings.updateAssistantApiKey({
    apiKey: 'sk-example',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: SETTINGS_GET_SNAPSHOT_CHANNEL,
      args: [],
    },
    {
      channel: SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
      args: [
        {
          enabledSource: 'my-api',
          hasCompletedOnboarding: true,
          myApi: {
            baseUrl: 'https://example.invalid/v1',
            model: 'gpt-4.1-mini',
            timeoutMs: 45000,
          },
        },
      ],
    },
    {
      channel: SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
      args: [{ apiKey: 'sk-example' }],
    },
  ]);
});

test('createPaperReaderApi routes Assistant translation and current-paper Q&A through shared IPC channels', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return channel === ASSISTANT_TRANSLATE_SELECTION_CHANNEL
      ? ({
          status: 'ok',
          isMock: false,
          providerLabel: 'App API',
          translatedText: '这是一个示例翻译。',
          warnings: [],
        } satisfies AssistantTranslateSelectionResponse)
      : ({
          status: 'ok',
          answerText:
            'The paper states the main idea in the abstract and introduction.',
          citations: [
            {
              chunkIndex: 0,
              excerpt:
                'We introduce a compact vision-language architecture...',
              pageNumber: 1,
              sourceRefId: 'chunk-1',
            },
          ],
          isMock: false,
          providerLabel: 'App API',
          warnings: [],
        } satisfies AssistantAskCurrentPaperResponse);
  });

  await api.assistant.translateSelection({
    paperId: 'paper-1',
    pageNumber: 2,
    selectedText: 'compact vision-language architecture',
  });
  await api.assistant.askCurrentPaper({
    paperId: 'paper-1',
    question: 'What is the main contribution?',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
      args: [
        {
          paperId: 'paper-1',
          pageNumber: 2,
          selectedText: 'compact vision-language architecture',
        },
      ],
    },
    {
      channel: ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
      args: [
        {
          paperId: 'paper-1',
          question: 'What is the main contribution?',
        },
      ],
    },
  ]);
});

test('createPaperReaderApi routes Assistant markdown export through the shared IPC channel', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const exportResult: ExportAssistantConversationMarkdownResult = {
    canceled: false,
    filePath: 'C:\\Users\\tester\\Documents\\dense-scene-tokens-assistant.md',
  };
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return exportResult;
  });

  const response = await api.assistant.exportConversationMarkdown({
    defaultFileName: 'dense-scene-tokens-assistant.md',
    markdownContent: '# Dense Scene Tokens\n\n## Record 1\n',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
      args: [
        {
          defaultFileName: 'dense-scene-tokens-assistant.md',
          markdownContent: '# Dense Scene Tokens\n\n## Record 1\n',
        },
      ],
    },
  ]);
  assert.deepEqual(response, exportResult);
});

test('createPaperReaderApi routes presentation workflow calls through shared IPC channels', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });

    if (channel === PRESENTATION_EXPORT_DECK_CHANNEL) {
      return {
        canceled: false,
        filePath: 'C:\\Exports\\paper-report.pptx',
        format: 'pptx',
        warnings: [],
      };
    }

    return {
      createdAt: '2026-04-23T10:00:00.000Z',
      deck: null,
      errorMessage: null,
      exportedFiles: [],
      jobId: 'job-1',
      plan: null,
      request: {
        allowModelSupplement: true,
        assetPolicy: 'extract-or-fallback',
        citationPolicy: 'page-level-when-possible',
        createdAt: '2026-04-23T10:00:00.000Z',
        deckLength: 'standard',
        jobId: 'job-1',
        language: 'zh',
        mode: 'single-paper',
        paperIds: ['paper-1'],
        template: 'lab-meeting',
        updatedAt: '2026-04-23T10:00:00.000Z',
      },
      researchBrief: null,
      stage: 'idle',
      status: 'active',
      updatedAt: '2026-04-23T10:00:00.000Z',
    };
  });

  await api.presentation.createJob({
    deckLength: 'standard',
    language: 'zh',
    mode: 'single-paper',
    paperIds: ['paper-1'],
    template: 'lab-meeting',
  });
  await api.presentation.getJobSnapshot({ jobId: 'job-1' });
  await api.presentation.buildResearchBrief({ jobId: 'job-1' });
  await api.presentation.buildPlan({ jobId: 'job-1' });
  await api.presentation.revisePlan({
    instruction: 'Make the experimental comparison sharper.',
    jobId: 'job-1',
    targetPageId: 'page-3',
  });
  await api.presentation.approvePlan({ jobId: 'job-1' });
  await api.presentation.buildDeck({ jobId: 'job-1' });
  await api.presentation.exportDeck({
    alsoExportPdf: false,
    format: 'pptx',
    jobId: 'job-1',
  });
  await api.presentation.readSvgPreview({
    jobId: 'job-1',
    svgPath: 'C:\\jobs\\job-1\\ppt-master-project\\svg_final\\slide_01.svg',
  });

  assert.deepEqual(invokedCalls.map((call) => call.channel), [
    PRESENTATION_CREATE_JOB_CHANNEL,
    PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL,
    PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL,
    PRESENTATION_BUILD_PLAN_CHANNEL,
    PRESENTATION_REVISE_PLAN_CHANNEL,
    PRESENTATION_APPROVE_PLAN_CHANNEL,
    PRESENTATION_BUILD_DECK_CHANNEL,
    PRESENTATION_EXPORT_DECK_CHANNEL,
    PRESENTATION_READ_SVG_PREVIEW_CHANNEL,
  ]);
});
