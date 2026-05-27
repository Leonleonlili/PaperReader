import type {
  AskCurrentPaperInput,
  AssistantAskCurrentPaperResponse,
  AssistantFailure,
  AssistantTranslateSelectionResponse,
  TranslateSelectionInput,
} from '../../../shared/assistant';
import type { AppSettingsSnapshot } from '../../../shared/settings';
import type { AssistantPaperContext } from '../../db/getAssistantPaperContext';

interface AppAssistantProvider {
  askCurrentPaper: (input: {
    context: AssistantPaperContext;
    question: string;
  }) => Promise<AssistantAskCurrentPaperResponse>;
  translateSelection: (input: {
    selectedText: string;
  }) => Promise<AssistantTranslateSelectionResponse>;
}

interface MyAssistantProvider {
  askCurrentPaper: (input: {
    apiKey: string;
    baseUrl: string;
    context: AssistantPaperContext;
    model: string;
    question: string;
    timeoutMs: number;
  }) => Promise<AssistantAskCurrentPaperResponse>;
  translateSelection: (input: {
    apiKey: string;
    baseUrl: string;
    model: string;
    selectedText: string;
    timeoutMs: number;
  }) => Promise<AssistantTranslateSelectionResponse>;
}

const MAX_SELECTION_TRANSLATION_LENGTH = 1200;

const createFailure = (
  code: AssistantFailure['code'],
  message: string,
): AssistantFailure => ({
  code,
  message,
  status: 'error',
});

const isAssistantFailure = (
  value: AppSettingsSnapshot | AssistantFailure,
): value is AssistantFailure => {
  return 'status' in value;
};

const normalizeProviderError = (error: unknown): AssistantFailure => {
  if (
    error instanceof Error &&
    (error.name === 'AbortError' || /abort/i.test(error.message))
  ) {
    return createFailure('timeout', 'Assistant request timed out. Please retry.');
  }

  if (error instanceof TypeError) {
    return createFailure(
      'network_error',
      'Assistant request failed because the network request could not be completed.',
    );
  }

  return createFailure(
    'upstream_error',
    error instanceof Error
      ? error.message
      : 'Assistant request failed unexpectedly.',
  );
};

const getPaperParsingFailure = (
  context: AssistantPaperContext,
): AssistantFailure | null => {
  if (context.parseStatus === 'pending') {
    return createFailure(
      'paper_parse_pending',
      '论文仍在解析中，请稍后再使用 Ask This Paper。',
    );
  }

  if (context.parseStatus === 'failed') {
    const parseErrorMessage = context.parseErrorMessage?.trim();

    return createFailure(
      'paper_parse_failed',
      parseErrorMessage && parseErrorMessage.length > 0
        ? `论文解析失败，请重新导入/重新解析后再使用 Ask This Paper。${parseErrorMessage}`
        : '论文解析失败，请重新导入/重新解析后再使用 Ask This Paper。',
    );
  }

  if (context.parseStatus === 'done' && context.chunks.length === 0) {
    return createFailure(
      'paper_parse_failed',
      '论文解析没有生成可用正文内容，请重新导入/重新解析后再使用 Ask This Paper。',
    );
  }

  return null;
};

export const createAssistantService = ({
  getCurrentSettings,
  getPaperContext,
  providers,
  readAssistantApiKey,
}: {
  getCurrentSettings: () => AppSettingsSnapshot;
  getPaperContext: (
    input: {
      paperId: string;
      question: string;
    },
  ) => Promise<AssistantPaperContext> | AssistantPaperContext;
  providers: {
    appApi: AppAssistantProvider;
    myApi: MyAssistantProvider;
  };
  readAssistantApiKey: () => string | null;
}) => {
  const ensureConfigured = (): AppSettingsSnapshot | AssistantFailure => {
    const snapshot = getCurrentSettings();

    if (
      snapshot.assistant.enabledSource === 'unset' ||
      !snapshot.assistant.hasCompletedOnboarding
    ) {
      return createFailure(
        'settings_required',
        'Open Settings and finish Assistant setup before using this feature.',
      );
    }

    if (snapshot.assistant.enabledSource === 'app-api') {
      if (!snapshot.assistant.appApi.isAvailable) {
        return createFailure(
          'provider_not_available',
          'App API is not available right now.',
        );
      }

      return snapshot;
    }

    if (snapshot.assistant.myApi.baseUrl.trim().length === 0) {
      return createFailure(
        'invalid_configuration',
        'My API is selected but the base URL is missing in Settings.',
      );
    }

    if (snapshot.assistant.myApi.model.trim().length === 0) {
      return createFailure(
        'invalid_configuration',
        'My API is selected but the model is missing in Settings.',
      );
    }

    return snapshot;
  };

  return {
    askCurrentPaper: async (
      input: AskCurrentPaperInput,
    ): Promise<AssistantAskCurrentPaperResponse> => {
      const settingsOrFailure = ensureConfigured();

      if (isAssistantFailure(settingsOrFailure)) {
        return settingsOrFailure;
      }

      const trimmedQuestion = input.question.trim();

      if (trimmedQuestion.length === 0) {
        return createFailure('question_empty', 'Question cannot be empty.');
      }

      try {
        const context = await getPaperContext({
          paperId: input.paperId,
          question: trimmedQuestion,
        });
        const parsingFailure = getPaperParsingFailure(context);

        if (parsingFailure !== null) {
          return parsingFailure;
        }

        if (settingsOrFailure.assistant.enabledSource === 'app-api') {
          return await providers.appApi.askCurrentPaper({
            context,
            question: trimmedQuestion,
          });
        }

        const apiKey = readAssistantApiKey();

        if (apiKey === null || apiKey.trim().length === 0) {
          return createFailure(
            'invalid_configuration',
            'My API is selected but no API key is saved in Settings.',
          );
        }

        return await providers.myApi.askCurrentPaper({
          apiKey,
          baseUrl: settingsOrFailure.assistant.myApi.baseUrl,
          context,
          model: settingsOrFailure.assistant.myApi.model,
          question: trimmedQuestion,
          timeoutMs: settingsOrFailure.assistant.myApi.timeoutMs,
        });
      } catch (error) {
        return normalizeProviderError(error);
      }
    },
    translateSelection: async (
      input: TranslateSelectionInput,
    ): Promise<AssistantTranslateSelectionResponse> => {
      const settingsOrFailure = ensureConfigured();

      if (isAssistantFailure(settingsOrFailure)) {
        return settingsOrFailure;
      }

      const trimmedSelection = input.selectedText.trim();

      if (trimmedSelection.length > MAX_SELECTION_TRANSLATION_LENGTH) {
        return createFailure(
          'selection_too_long',
          'Selection is too long. Please translate a shorter passage.',
        );
      }

      try {
        if (settingsOrFailure.assistant.enabledSource === 'app-api') {
          return await providers.appApi.translateSelection({
            selectedText: trimmedSelection,
          });
        }

        const apiKey = readAssistantApiKey();

        if (apiKey === null || apiKey.trim().length === 0) {
          return createFailure(
            'invalid_configuration',
            'My API is selected but no API key is saved in Settings.',
          );
        }

        return await providers.myApi.translateSelection({
          apiKey,
          baseUrl: settingsOrFailure.assistant.myApi.baseUrl,
          model: settingsOrFailure.assistant.myApi.model,
          selectedText: trimmedSelection,
          timeoutMs: settingsOrFailure.assistant.myApi.timeoutMs,
        });
      } catch (error) {
        return normalizeProviderError(error);
      }
    },
  };
};
