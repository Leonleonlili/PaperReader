import type {
  AssistantAskCurrentPaperResponse,
  AssistantTranslateSelectionResponse,
} from '../../../../shared/assistant';
import type { AssistantPaperContext } from '../../../db/getAssistantPaperContext';

interface OpenAiChatCompletionChoice {
  message?: {
    content?: string | null;
  };
}

interface OpenAiChatCompletionResponse {
  choices?: OpenAiChatCompletionChoice[];
}

interface AssistantPromptContextChunk {
  chunkIndex: number | null;
  pageNumber: number | null;
  sourceRefId: string;
  textContent: string;
}

const RETRYABLE_STATUS_CODES = new Set([429, 502, 503, 504]);
const DEFAULT_MAX_CHAT_COMPLETION_ATTEMPTS = 3;
const DEFAULT_PROVIDER_LABEL = 'My API';
const DEFAULT_RETRY_DELAY_MS = 250;
const MAX_ABSTRACT_CONTEXT_CHARS = 1800;
const MAX_INTRODUCTION_CONTEXT_CHARS = 6000;
const MAX_CHUNK_CONTEXT_CHARS = 700;
const MAX_TOTAL_CHUNK_CONTEXT_CHARS = 12_000;
const ASK_CURRENT_PAPER_MAX_TOKENS = 2000;

const extractAssistantMessage = (
  payload: OpenAiChatCompletionResponse,
): string => {
  return payload.choices?.[0]?.message?.content?.trim() ?? '';
};

const isHtmlLikeResponse = (rawText: string): boolean => {
  return /^\s*</.test(rawText);
};

const createHtmlEndpointError = ({
  shouldSuggestVersionPrefix,
}: {
  shouldSuggestVersionPrefix: boolean;
}): Error => {
  return new Error(
    shouldSuggestVersionPrefix
      ? 'Configured API Base URL returned HTML instead of JSON. If you are using an OpenAI-compatible API, make sure the Base URL includes the API prefix such as /v1.'
      : 'Assistant provider returned an HTML error page instead of JSON. The upstream relay may have failed or timed out.',
  );
};

const createFailedError = (finalFailureMessage: string | null): Error => {
  return new Error(finalFailureMessage ?? 'Failed.');
};

const hasExplicitApiVersionPrefix = (baseUrl: string): boolean => {
  return /\/v\d+$/i.test(baseUrl);
};

const createVersionFallbackBaseUrl = (baseUrl: string): string | null => {
  return hasExplicitApiVersionPrefix(baseUrl) ? null : `${baseUrl}/v1`;
};

const truncateContextText = (
  value: string | null,
  maxLength: number,
): string | null => {
  if (value === null) {
    return null;
  }

  const normalizedValue = value.trim();

  if (normalizedValue.length <= maxLength) {
    return normalizedValue;
  }

  return `${normalizedValue.slice(0, maxLength)} [truncated for Assistant context]`;
};

const compactPromptChunks = (
  chunks: AssistantPromptContextChunk[],
): AssistantPromptContextChunk[] => {
  const compactedChunks: AssistantPromptContextChunk[] = [];
  let usedCharacters = 0;

  for (const chunk of chunks) {
    const textContent =
      truncateContextText(chunk.textContent, MAX_CHUNK_CONTEXT_CHARS) ?? '';
    const remainingCharacters = MAX_TOTAL_CHUNK_CONTEXT_CHARS - usedCharacters;

    if (remainingCharacters <= 0) {
      break;
    }

    if (textContent.length > remainingCharacters) {
      if (remainingCharacters >= 200) {
        compactedChunks.push({
          ...chunk,
          textContent: `${textContent.slice(
            0,
            remainingCharacters,
          )} [truncated for Assistant context]`,
        });
      }

      break;
    }

    compactedChunks.push({
      ...chunk,
      textContent,
    });
    usedCharacters += textContent.length;
  }

  return compactedChunks;
};

const formatPromptChunk = (chunk: AssistantPromptContextChunk): string => {
  const pageLabel = chunk.pageNumber === null ? 'unknown' : String(chunk.pageNumber);
  const chunkLabel = chunk.chunkIndex === null ? 'unknown' : String(chunk.chunkIndex);

  return [
    `[source=${chunk.sourceRefId}; page=${pageLabel}; chunk=${chunkLabel}]`,
    chunk.textContent,
  ].join('\n');
};

const buildAskCurrentPaperPrompt = ({
  context,
  question,
}: {
  context: AssistantPaperContext;
  question: string;
}): string => {
  const chunks = compactPromptChunks(
    context.chunks as AssistantPromptContextChunk[],
  );
  const excerptText =
    chunks.length === 0
      ? 'No extracted paper excerpts are available.'
      : chunks.map(formatPromptChunk).join('\n\n');
  const fallbackContextSections =
    chunks.length > 0
      ? []
      : [
          truncateContextText(context.abstractText, MAX_ABSTRACT_CONTEXT_CHARS) === null
            ? null
            : `Parsed abstract:\n${truncateContextText(
                context.abstractText,
                MAX_ABSTRACT_CONTEXT_CHARS,
              )}`,
          truncateContextText(
            context.introductionText,
            MAX_INTRODUCTION_CONTEXT_CHARS,
          ) === null
            ? null
            : `Parsed introduction:\n${truncateContextText(
                context.introductionText,
                MAX_INTRODUCTION_CONTEXT_CHARS,
              )}`,
        ].filter((section): section is string => section !== null);

  return [
    `Question:\n${question}`,
    `Paper title:\n${context.title}`,
    `Paper excerpts:\n${excerptText}`,
    ...fallbackContextSections,
    [
      'Instructions:',
      'Answer in the same language as the question.',
      'Use only the paper excerpts above as evidence.',
      'If the excerpts do not contain enough evidence, say that the current paper context is insufficient.',
    ].join('\n'),
  ].join('\n\n');
};

const tryParseJson = (rawText: string): unknown | null => {
  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    return null;
  }
};

const createUpstreamStatusError = (
  rawText: string,
  status: number,
  shouldSuggestVersionPrefix: boolean,
): Error => {
  if (isHtmlLikeResponse(rawText)) {
    return createHtmlEndpointError({
      shouldSuggestVersionPrefix,
    });
  }

  const parsedPayload = tryParseJson(rawText);
  const upstreamMessage =
    typeof parsedPayload === 'object' &&
    parsedPayload !== null &&
    'error' in parsedPayload &&
    typeof parsedPayload.error === 'object' &&
    parsedPayload.error !== null &&
    'message' in parsedPayload.error &&
    typeof parsedPayload.error.message === 'string'
      ? parsedPayload.error.message
      : null;

  return new Error(
    upstreamMessage === null
      ? `Upstream request failed with status ${status}.`
      : `Upstream request failed with status ${status}: ${upstreamMessage}`,
  );
};

const createInvalidJsonError = (rawText: string): Error => {
  if (isHtmlLikeResponse(rawText)) {
    return createHtmlEndpointError({
      shouldSuggestVersionPrefix: false,
    });
  }

  return new Error(
    'Assistant provider returned an invalid JSON response.',
  );
};

const requestChatCompletion = async ({
  apiKey,
  baseUrl,
  finalFailureMessage = null,
  fetchImpl,
  maxChatCompletionAttempts = DEFAULT_MAX_CHAT_COMPLETION_ATTEMPTS,
  messages,
  model,
  requestBodyExtras,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  retryInvalidResponses = false,
  timeoutMs,
}: {
  apiKey: string;
  baseUrl: string;
  finalFailureMessage?: string | null;
  fetchImpl: typeof fetch;
  maxChatCompletionAttempts?: number;
  messages: Array<{
    content: string;
    role: 'system' | 'user';
  }>;
  model: string;
  requestBodyExtras?: Record<string, unknown>;
  retryDelayMs?: number;
  retryInvalidResponses?: boolean;
  timeoutMs: number;
}): Promise<string> => {
  let activeBaseUrl = baseUrl.replace(/\/$/, '');
  const versionFallbackBaseUrl = createVersionFallbackBaseUrl(activeBaseUrl);
  let hasRetriedWithVersionedBaseUrl = false;

  for (
    let attemptNumber = 1;
    attemptNumber <= maxChatCompletionAttempts;
    attemptNumber += 1
  ) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(
        `${activeBaseUrl}/chat/completions`,
        {
          body: JSON.stringify({
            messages,
            model,
            ...requestBodyExtras,
          }),
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          method: 'POST',
          signal: controller.signal,
        },
      );
      const rawText = await response.text();

      if (!response.ok) {
        if (
          isHtmlLikeResponse(rawText) &&
          versionFallbackBaseUrl !== null &&
          !hasRetriedWithVersionedBaseUrl
        ) {
          activeBaseUrl = versionFallbackBaseUrl;
          hasRetriedWithVersionedBaseUrl = true;
          continue;
        }

        if (
          RETRYABLE_STATUS_CODES.has(response.status) &&
          attemptNumber < maxChatCompletionAttempts
        ) {
          await new Promise((resolve) => {
            setTimeout(resolve, attemptNumber * retryDelayMs);
          });
          continue;
        }

        if (
          RETRYABLE_STATUS_CODES.has(response.status) &&
          finalFailureMessage !== null
        ) {
          throw createFailedError(finalFailureMessage);
        }

        throw createUpstreamStatusError(
          rawText,
          response.status,
          versionFallbackBaseUrl !== null && !hasRetriedWithVersionedBaseUrl,
        );
      }

      const parsedPayload = tryParseJson(rawText);

      if (parsedPayload === null) {
        if (
          isHtmlLikeResponse(rawText) &&
          versionFallbackBaseUrl !== null &&
          !hasRetriedWithVersionedBaseUrl
        ) {
          activeBaseUrl = versionFallbackBaseUrl;
          hasRetriedWithVersionedBaseUrl = true;
          continue;
        }

        if (
          retryInvalidResponses &&
          attemptNumber < maxChatCompletionAttempts
        ) {
          await new Promise((resolve) => {
            setTimeout(resolve, attemptNumber * retryDelayMs);
          });
          continue;
        }

        if (retryInvalidResponses && finalFailureMessage !== null) {
          throw createFailedError(finalFailureMessage);
        }

        throw isHtmlLikeResponse(rawText)
          ? createHtmlEndpointError({
              shouldSuggestVersionPrefix:
                versionFallbackBaseUrl !== null &&
                !hasRetriedWithVersionedBaseUrl,
            })
          : createInvalidJsonError(rawText);
      }

      const assistantMessage = extractAssistantMessage(
        parsedPayload as OpenAiChatCompletionResponse,
      );

      if (assistantMessage.length > 0) {
        return assistantMessage;
      }

      if (
        retryInvalidResponses &&
        attemptNumber < maxChatCompletionAttempts
      ) {
        await new Promise((resolve) => {
          setTimeout(resolve, attemptNumber * retryDelayMs);
        });
        continue;
      }

      if (retryInvalidResponses && finalFailureMessage !== null) {
        throw createFailedError(finalFailureMessage);
      }

      return assistantMessage;
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'AbortError' || /abort/i.test(error.message)) &&
        attemptNumber < maxChatCompletionAttempts
      ) {
        await new Promise((resolve) => {
          setTimeout(resolve, attemptNumber * retryDelayMs);
        });
        continue;
      }

      if (
        error instanceof Error &&
        (error.name === 'AbortError' || /abort/i.test(error.message)) &&
        finalFailureMessage !== null
      ) {
        throw createFailedError(finalFailureMessage);
      }

      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw createFailedError(finalFailureMessage);
};

export const createOpenAiCompatibleAssistantProvider = ({
  fetchImpl = fetch,
  finalFailureMessage = null,
  maxChatCompletionAttempts = DEFAULT_MAX_CHAT_COMPLETION_ATTEMPTS,
  providerLabel = DEFAULT_PROVIDER_LABEL,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  retryInvalidResponses = false,
}: {
  fetchImpl?: typeof fetch;
  finalFailureMessage?: string | null;
  maxChatCompletionAttempts?: number;
  providerLabel?: string;
  retryDelayMs?: number;
  retryInvalidResponses?: boolean;
}) => {
  return {
    askCurrentPaper: async ({
      apiKey,
      baseUrl,
      context,
      model,
      question,
      timeoutMs,
    }: {
      apiKey: string;
      baseUrl: string;
      context: AssistantPaperContext;
      model: string;
      question: string;
      timeoutMs: number;
    }): Promise<AssistantAskCurrentPaperResponse> => {
      const answerText = await requestChatCompletion({
        apiKey,
        baseUrl,
        finalFailureMessage,
        fetchImpl,
        maxChatCompletionAttempts,
        messages: [
          {
            role: 'system',
            content:
              'Answer only from the provided current-paper excerpts. The excerpts are ordered from the whole paper, not just the visible reader viewport. If the excerpts do not support the answer, say you do not know from the current paper.',
          },
          {
            role: 'user',
            content: buildAskCurrentPaperPrompt({ context, question }),
          },
        ],
        model,
        retryDelayMs,
        retryInvalidResponses,
        requestBodyExtras: {
          max_tokens: ASK_CURRENT_PAPER_MAX_TOKENS,
        },
        timeoutMs,
      });

      return {
        answerText,
        citations: context.chunks.slice(0, 3).map((chunk) => ({
          chunkIndex: chunk.chunkIndex,
          excerpt: chunk.textContent,
          pageNumber: chunk.pageNumber,
          sourceRefId: chunk.sourceRefId,
        })),
        isMock: false,
        providerLabel,
        status: 'ok',
        warnings: [],
      };
    },
    translateSelection: async ({
      apiKey,
      baseUrl,
      model,
      selectedText,
      timeoutMs,
    }: {
      apiKey: string;
      baseUrl: string;
      model: string;
      selectedText: string;
      timeoutMs: number;
    }): Promise<AssistantTranslateSelectionResponse> => {
      const translatedText = await requestChatCompletion({
        apiKey,
        baseUrl,
        finalFailureMessage,
        fetchImpl,
        maxChatCompletionAttempts,
        messages: [
          {
            role: 'system',
            content:
              'Translate the user-selected academic text from English to Chinese.',
          },
          {
            role: 'user',
            content: selectedText,
          },
        ],
        model,
        retryDelayMs,
        retryInvalidResponses,
        timeoutMs,
      });

      return {
        isMock: false,
        providerLabel,
        status: 'ok',
        translatedText,
        warnings: [],
      };
    },
  };
};
