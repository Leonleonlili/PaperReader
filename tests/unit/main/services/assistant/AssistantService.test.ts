import assert from 'node:assert/strict';
import test from 'node:test';

import { createAssistantService } from '../../../../../src/main/services/assistant/AssistantService';

test('AssistantService returns settings_required when onboarding is incomplete', async () => {
  const service = createAssistantService({
    getCurrentSettings: () => ({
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
    }),
    getPaperContext: async () => {
      throw new Error('should not be called');
    },
    providers: {
      appApi: {
        askCurrentPaper: async () => {
          throw new Error('should not be called');
        },
        translateSelection: async () => {
          throw new Error('should not be called');
        },
      },
      myApi: {
        askCurrentPaper: async () => {
          throw new Error('should not be called');
        },
        translateSelection: async () => {
          throw new Error('should not be called');
        },
      },
    },
    readAssistantApiKey: () => null,
  });

  const response = await service.translateSelection({
    pageNumber: 1,
    paperId: 'paper-1',
    selectedText: 'compact vision-language architecture',
  });

  assert.deepEqual(response, {
    code: 'settings_required',
    message: 'Open Settings and finish Assistant setup before using this feature.',
    status: 'error',
  });
});

test('AssistantService routes app-api requests to the built-in provider and keeps answers grounded in current-paper context', async () => {
  let receivedContext: unknown = null;
  const service = createAssistantService({
    getCurrentSettings: () => ({
      assistant: {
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
    }),
    getPaperContext: async () => ({
      abstractText: 'We introduce a compact architecture.',
      chunks: [
        {
          chunkIndex: 0,
          pageNumber: 1,
          sourceRefId: 'chunk-1',
          textContent: 'The model fuses image tokens with instruction tokens.',
        },
      ],
      introductionText: 'The introduction explains the motivation.',
      paperId: 'paper-1',
      title: 'Compact Vision-Language Models',
    }),
    providers: {
      appApi: {
        askCurrentPaper: async (input) => {
          receivedContext = input.context;
          return {
            answerText:
              'The paper claims it fuses image tokens with instruction tokens.',
            citations: [
              {
                chunkIndex: 0,
                excerpt: 'The model fuses image tokens with instruction tokens.',
                pageNumber: 1,
                sourceRefId: 'chunk-1',
              },
            ],
            isMock: false,
            providerLabel: 'App API',
            status: 'ok',
            warnings: [],
          };
        },
        translateSelection: async () => ({
          isMock: false,
          providerLabel: 'App API',
          status: 'ok',
          translatedText: 'Built-in translation',
          warnings: [],
        }),
      },
      myApi: {
        askCurrentPaper: async () => {
          throw new Error('should not be called');
        },
        translateSelection: async () => {
          throw new Error('should not be called');
        },
      },
    },
    readAssistantApiKey: () => null,
  });

  const response = await service.askCurrentPaper({
    paperId: 'paper-1',
    question: 'What is the model contribution?',
  });

  assert.equal(response.status, 'ok');
  assert.deepEqual(receivedContext, {
    abstractText: 'We introduce a compact architecture.',
    chunks: [
      {
        chunkIndex: 0,
        pageNumber: 1,
        sourceRefId: 'chunk-1',
        textContent: 'The model fuses image tokens with instruction tokens.',
      },
    ],
    introductionText: 'The introduction explains the motivation.',
    paperId: 'paper-1',
    title: 'Compact Vision-Language Models',
  });
});

test('AssistantService does not call the provider when the current paper parsing failed', async () => {
  let providerCalled = false;
  const service = createAssistantService({
    getCurrentSettings: () => ({
      assistant: {
        appApi: {
          displayName: 'PaperReader App API',
          isAvailable: true,
          mockMode: false,
        },
        enabledSource: 'my-api',
        hasCompletedOnboarding: true,
        myApi: {
          baseUrl: 'https://example.invalid/v1',
          model: 'gpt-5.4',
          timeoutMs: 30000,
        },
        secretStatus: {
          hasApiKey: true,
          storageKind: 'safe-storage',
        },
      },
    }),
    getPaperContext: async () => ({
      abstractText: '',
      chunks: [],
      introductionText: null,
      paperId: 'paper-1',
      parseErrorMessage: 'No readable text content was extracted from the PDF.',
      parseStatus: 'failed',
      title: 'Unreadable Paper',
    }),
    providers: {
      appApi: {
        askCurrentPaper: async () => {
          providerCalled = true;
          throw new Error('should not be called');
        },
        translateSelection: async () => {
          throw new Error('should not be called');
        },
      },
      myApi: {
        askCurrentPaper: async () => {
          providerCalled = true;
          throw new Error('should not be called');
        },
        translateSelection: async () => {
          throw new Error('should not be called');
        },
      },
    },
    readAssistantApiKey: () => 'test-key',
  });

  const response = await service.askCurrentPaper({
    paperId: 'paper-1',
    question: 'What problem does this paper solve?',
  });

  assert.equal(providerCalled, false);
  assert.deepEqual(response, {
    code: 'paper_parse_failed',
    message:
      '论文解析失败，请重新导入/重新解析后再使用 Ask This Paper。No readable text content was extracted from the PDF.',
    status: 'error',
  });
});

test('AssistantService does not call the provider while current paper parsing is pending', async () => {
  let providerCalled = false;
  const service = createAssistantService({
    getCurrentSettings: () => ({
      assistant: {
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
    }),
    getPaperContext: async () => ({
      abstractText: '',
      chunks: [],
      introductionText: null,
      paperId: 'paper-1',
      parseErrorMessage: null,
      parseStatus: 'pending',
      title: 'Parsing Paper',
    }),
    providers: {
      appApi: {
        askCurrentPaper: async () => {
          providerCalled = true;
          throw new Error('should not be called');
        },
        translateSelection: async () => {
          throw new Error('should not be called');
        },
      },
      myApi: {
        askCurrentPaper: async () => {
          providerCalled = true;
          throw new Error('should not be called');
        },
        translateSelection: async () => {
          throw new Error('should not be called');
        },
      },
    },
    readAssistantApiKey: () => null,
  });

  const response = await service.askCurrentPaper({
    paperId: 'paper-1',
    question: 'What problem does this paper solve?',
  });

  assert.equal(providerCalled, false);
  assert.deepEqual(response, {
    code: 'paper_parse_pending',
    message: '论文仍在解析中，请稍后再使用 Ask This Paper。',
    status: 'error',
  });
});
