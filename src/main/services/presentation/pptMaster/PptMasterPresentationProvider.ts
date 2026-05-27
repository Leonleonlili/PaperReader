import type {
  PptMasterDesignConfirmation,
  PresentationRequest,
} from '../../../../shared/presentation';
import {
  buildDesignConfirmationPrompt,
  buildDesignSpecPrompt,
  buildSvgPagePrompt,
  getPptMasterPageCountRangeForDeckLength,
  type PptMasterMarkdownSource,
  type PptMasterSourceVisualAsset,
} from './PptMasterPromptTemplates';

interface ChatResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
}

const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504, 524]);
const VERSION_FALLBACK_STATUS_CODES = new Set([404, 405]);
const DEFAULT_MAX_REQUEST_ATTEMPTS = 3;
const DEFAULT_RETRY_DELAY_MS = 350;
const DEFAULT_MAX_SVG_GENERATION_ATTEMPTS = 2;

interface ProviderRequestBase {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

const ensureRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('PPTMaster provider must return a JSON object.');
  }

  return value as Record<string, unknown>;
};

const getString = (value: unknown, fallback = ''): string => {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : fallback;
};

const getStringArray = (value: unknown): string[] => {
  return Array.isArray(value)
    ? value
        .map((entry) => String(entry).trim())
        .filter((entry) => entry.length > 0)
    : [];
};

const parseJson = <T>(value: string): T => JSON.parse(value) as T;

const tryParseJson = <T>(value: string): T | null => {
  try {
    return parseJson<T>(value);
  } catch {
    return null;
  }
};

const stripMarkdownFence = (value: string): string => {
  return value
    .replace(/^```(?:json|svg)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
};

const isHtmlLikeResponse = (value: string): boolean => /^\s*</.test(value);

const hasExplicitApiVersionPrefix = (baseUrl: string): boolean => {
  return /\/v\d+$/i.test(baseUrl);
};

const createVersionFallbackBaseUrl = (baseUrl: string): string | null => {
  return hasExplicitApiVersionPrefix(baseUrl) ? null : `${baseUrl}/v1`;
};

const shouldRetryWithVersionedBaseUrl = ({
  hasRetriedWithVersionedBaseUrl,
  rawText,
  responseStatus,
  versionFallbackBaseUrl,
}: {
  hasRetriedWithVersionedBaseUrl: boolean;
  rawText: string;
  responseStatus?: number;
  versionFallbackBaseUrl: string | null;
}): boolean => {
  return (
    versionFallbackBaseUrl !== null &&
    !hasRetriedWithVersionedBaseUrl &&
    (isHtmlLikeResponse(rawText) ||
      (responseStatus !== undefined &&
        VERSION_FALLBACK_STATUS_CODES.has(responseStatus)))
  );
};

const createHtmlResponseError = ({
  shouldSuggestVersionPrefix,
}: {
  shouldSuggestVersionPrefix: boolean;
}): Error => {
  return new Error(
    shouldSuggestVersionPrefix
      ? 'PPTMaster provider returned HTML instead of JSON. Make sure the API Base URL points to the OpenAI-compatible endpoint and includes the API prefix such as /v1.'
      : 'PPTMaster provider returned HTML instead of JSON. The configured API endpoint may be a web page, proxy login page, or upstream error page.',
  );
};

const delay = async (timeoutMs: number): Promise<void> => {
  await new Promise((resolve) => {
    setTimeout(resolve, timeoutMs);
  });
};

const createStatusResponseError = (status: number): Error => {
  if (status === 524) {
    return new Error(
      'PPTMaster provider request failed with status 524: the upstream API gateway timed out while generating the response. Deep Dive generation sends larger SVG/spec requests; try again, use a faster model/API route, or reduce deck length if this repeats.',
    );
  }

  return new Error(`PPTMaster provider request failed with status ${status}.`);
};

const validateSvgPageContent = (content: string): string | null => {
  if (!/^\s*(?:<\?xml[^>]*>\s*)?<svg(?:\s|>)/i.test(content)) {
    return 'response does not start with an SVG document';
  }

  if (!/\bviewBox=(["'])0 0 1280 720\1/i.test(content)) {
    return 'SVG is missing viewBox="0 0 1280 720"';
  }

  return null;
};

const truncateForRepairPrompt = (value: string): string =>
  value.length <= 2_000
    ? value
    : `${value.slice(0, 2_000)}\n[truncated invalid SVG response]`;

const buildSvgRepairPrompt = ({
  invalidContent,
  prompt,
  reason,
}: {
  invalidContent: string;
  prompt: string;
  reason: string;
}): string =>
  [
    prompt,
    'Repair the previous invalid SVG response.',
    `Validation failure: ${reason}.`,
    'Return exactly one complete SVG document with viewBox="0 0 1280 720"; no prose, no markdown fence, no foreignObject/script/style/CSS classes/rgba(), and no opacity on <g>.',
    `Previous invalid response:\n${truncateForRepairPrompt(invalidContent)}`,
  ].join('\n\n');

const requestChatContent = async ({
  apiKey,
  baseUrl,
  fetchFn,
  model,
  prompt,
  systemMessage,
  timeoutMs,
}: ProviderRequestBase & {
  fetchFn: typeof fetch;
  prompt: string;
  systemMessage: string;
}): Promise<string> => {
  let activeBaseUrl = baseUrl.replace(/\/$/, '');
  const versionFallbackBaseUrl = createVersionFallbackBaseUrl(activeBaseUrl);
  let hasRetriedWithVersionedBaseUrl = false;

  for (
    let attemptNumber = 1;
    attemptNumber <= DEFAULT_MAX_REQUEST_ATTEMPTS;
    attemptNumber += 1
  ) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(
        `${activeBaseUrl}/chat/completions`,
        {
          body: JSON.stringify({
            messages: [
              { content: systemMessage, role: 'system' },
              { content: prompt, role: 'user' },
            ],
            model,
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
          RETRYABLE_STATUS_CODES.has(response.status) &&
          attemptNumber < DEFAULT_MAX_REQUEST_ATTEMPTS
        ) {
          await delay(attemptNumber * DEFAULT_RETRY_DELAY_MS);
          continue;
        }

        if (
          shouldRetryWithVersionedBaseUrl({
            hasRetriedWithVersionedBaseUrl,
            rawText,
            responseStatus: response.status,
            versionFallbackBaseUrl,
          })
        ) {
          activeBaseUrl = versionFallbackBaseUrl;
          hasRetriedWithVersionedBaseUrl = true;
          continue;
        }

        throw isHtmlLikeResponse(rawText)
          ? createHtmlResponseError({
              shouldSuggestVersionPrefix:
                versionFallbackBaseUrl !== null &&
                !hasRetriedWithVersionedBaseUrl,
            })
          : createStatusResponseError(response.status);
      }

      const outer = tryParseJson<ChatResponse>(rawText);

      if (outer === null) {
        if (
          shouldRetryWithVersionedBaseUrl({
            hasRetriedWithVersionedBaseUrl,
            rawText,
            versionFallbackBaseUrl,
          })
        ) {
          activeBaseUrl = versionFallbackBaseUrl;
          hasRetriedWithVersionedBaseUrl = true;
          continue;
        }

        throw isHtmlLikeResponse(rawText)
          ? createHtmlResponseError({
              shouldSuggestVersionPrefix:
                versionFallbackBaseUrl !== null &&
                !hasRetriedWithVersionedBaseUrl,
            })
          : new Error('PPTMaster provider returned an invalid JSON response.');
      }

      const content = outer.choices?.[0]?.message?.content?.trim() ?? '';

      if (content.length === 0) {
        throw new Error('PPTMaster provider returned an empty response.');
      }

      return content;
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'AbortError' || /abort/i.test(error.message)) &&
        attemptNumber < DEFAULT_MAX_REQUEST_ATTEMPTS
      ) {
        await delay(attemptNumber * DEFAULT_RETRY_DELAY_MS);
        continue;
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error('PPTMaster provider request failed.');
};

const requestJson = async ({
  apiKey,
  baseUrl,
  fetchFn,
  model,
  prompt,
  timeoutMs,
}: ProviderRequestBase & {
  fetchFn: typeof fetch;
  prompt: string;
}): Promise<Record<string, unknown>> => {
  const content = await requestChatContent({
    apiKey,
    baseUrl,
    fetchFn,
    model,
    prompt,
    systemMessage: 'Return valid JSON only.',
    timeoutMs,
  });

  const parsedContent = tryParseJson<unknown>(stripMarkdownFence(content));

  if (parsedContent === null) {
    throw isHtmlLikeResponse(content)
      ? createHtmlResponseError({ shouldSuggestVersionPrefix: false })
      : new Error('PPTMaster provider returned invalid JSON content.');
  }

  return ensureRecord(parsedContent);
};

const normalizeRhythm = (
  rhythm: string,
): PptMasterDesignConfirmation['slideOutline'][number]['rhythm'] => {
  return rhythm === 'anchor' || rhythm === 'breathing' ? rhythm : 'dense';
};

const normalizePageCountRange = (
  value: unknown,
  deckLength: PresentationRequest['deckLength'],
): string => {
  const fallback = getPptMasterPageCountRangeForDeckLength(deckLength);
  const candidate = getString(value, fallback);

  if (deckLength !== 'deep-dive') {
    return candidate;
  }

  const rangeNumbers = candidate
    .match(/\d+/g)
    ?.map((entry) => Number(entry))
    .filter((entry) => Number.isFinite(entry)) ?? [];
  const maximumPageCount =
    rangeNumbers.length === 0 ? 0 : Math.max(...rangeNumbers);

  return maximumPageCount >= 20 ? candidate : fallback;
};

const normalizeConfirmation = (
  payload: Record<string, unknown>,
  request: PresentationRequest,
): PptMasterDesignConfirmation => {
  const confirmation: PptMasterDesignConfirmation = {
    canvasFormat: getString(payload.canvasFormat, 'ppt169'),
    colorScheme: getString(payload.colorScheme),
    iconUsage: getString(payload.iconUsage),
    imageUsage: getString(payload.imageUsage),
    pageCountRange: normalizePageCountRange(
      payload.pageCountRange,
      request.deckLength,
    ),
    slideOutline: Array.isArray(payload.slideOutline)
      ? payload.slideOutline.map((entry, index) => {
          const page = ensureRecord(entry);

          return {
            goal: getString(page.goal),
            rhythm: normalizeRhythm(
              getString(page.rhythm, index === 0 ? 'anchor' : 'dense'),
            ),
            slideId: getString(
              page.slideId,
              `P${String(index + 1).padStart(2, '0')}`,
            ),
            sourceHints: getStringArray(page.sourceHints),
            title: getString(page.title, `Slide ${index + 1}`),
          };
        })
      : [],
    styleObjective: getString(payload.styleObjective),
    targetAudience: getString(payload.targetAudience),
    typographyPlan: getString(payload.typographyPlan),
  };

  if (
    request.deckLength === 'deep-dive' &&
    confirmation.slideOutline.length > 0 &&
    confirmation.slideOutline.length < 20
  ) {
    throw new Error(
      `PPTMaster Deep Dive design returned ${confirmation.slideOutline.length} slides. Deep Dive must return 20-28 slides; regenerate the design with a deeper outline.`,
    );
  }

  return confirmation;
};

export const createPptMasterPresentationProvider = ({
  fetchFn = fetch,
}: {
  fetchFn?: typeof fetch;
} = {}) => ({
  buildDesignConfirmation: async (input: ProviderRequestBase & {
    markdownSources: PptMasterMarkdownSource[];
    request: PresentationRequest;
    sourceVisualAssets?: PptMasterSourceVisualAsset[];
  }): Promise<PptMasterDesignConfirmation> => {
    return normalizeConfirmation(
      await requestJson({
        ...input,
        fetchFn,
        prompt: buildDesignConfirmationPrompt(input),
      }),
      input.request,
    );
  },

  buildDesignSpec: async (input: ProviderRequestBase & {
    confirmation: PptMasterDesignConfirmation;
    markdownSources: PptMasterMarkdownSource[];
    sourceVisualAssets?: PptMasterSourceVisualAsset[];
  }): Promise<{
    designSpecMarkdown: string;
    specLockMarkdown: string;
  }> => {
    const payload = await requestJson({
      ...input,
      fetchFn,
      prompt: buildDesignSpecPrompt(input),
    });

    return {
      designSpecMarkdown: getString(payload.designSpecMarkdown),
      specLockMarkdown: getString(payload.specLockMarkdown),
    };
  },

  buildSvgPage: async (input: ProviderRequestBase & {
    confirmation: PptMasterDesignConfirmation;
    designSpecMarkdown: string;
    markdownSources: PptMasterMarkdownSource[];
    pageIndex: number;
    sourceVisualAssets?: PptMasterSourceVisualAsset[];
    specLockMarkdown: string;
  }): Promise<string> => {
    let prompt = buildSvgPagePrompt(input);

    for (
      let attemptNumber = 1;
      attemptNumber <= DEFAULT_MAX_SVG_GENERATION_ATTEMPTS;
      attemptNumber += 1
    ) {
      const content = stripMarkdownFence(
        await requestChatContent({
          ...input,
          fetchFn,
          prompt,
          systemMessage: 'Return one complete SVG document only.',
        }),
      );
      const validationError = validateSvgPageContent(content);

      if (validationError === null) {
        return content;
      }

      if (attemptNumber === DEFAULT_MAX_SVG_GENERATION_ATTEMPTS) {
        throw new Error(`PPTMaster provider returned invalid SVG: ${validationError}.`);
      }

      prompt = buildSvgRepairPrompt({
        invalidContent: content,
        prompt: buildSvgPagePrompt(input),
        reason: validationError,
      });
    }

    throw new Error('PPTMaster provider returned invalid SVG.');
  },
});
