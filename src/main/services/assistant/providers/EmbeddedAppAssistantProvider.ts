import { createDecipheriv, pbkdf2Sync } from 'node:crypto';

import type {
  AssistantAskCurrentPaperResponse,
  AssistantTranslateSelectionResponse,
} from '../../../../shared/assistant';
import type { AssistantPaperContext } from '../../../db/getAssistantPaperContext';
import { createOpenAiCompatibleAssistantProvider } from './OpenAiCompatibleAssistantProvider';

const APP_API_PROVIDER_LABEL = 'App API';
const APP_API_TIMEOUT_MS = 100 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 30000;
const APP_API_MAX_CHAT_COMPLETION_ATTEMPTS = 10;
const APP_API_FINAL_FAILURE_MESSAGE = 'Failed.';

export interface EmbeddedAppAssistantEncryptedConfig {
  authTagBase64: string;
  cipherTextBase64: string;
  ivBase64: string;
  iterations: number;
  saltBase64: string;
}

interface EmbeddedAppAssistantDecryptedConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

const DEFAULT_PASSPHRASE_PARTS = [
  'paper-reader',
  'assistant',
  'built-in',
  'app-api',
  '2026',
];

const DEFAULT_ENCRYPTED_CONFIG: EmbeddedAppAssistantEncryptedConfig = {
  authTagBase64: 'qGVROBYZwnwkqhdcnEtzpg==',
  cipherTextBase64:
    'xQlWtD3lP66utDfl/M9HWO0eGRIIxkgYa3E5Wf96eFf61uoPl7YgmQTfkEMesZoTqZVJeWYYy47pUvJuZmQ7iSy+FOXuJjvwqqwfxdK0Nj+g1oeTOEbyKNJ4duWW4LonvSWhDtnAFZ8DwWeHbP2CTcVCJZKDjjklfOebqi1mgJvlZiHIGI53XORDnDIPvA0KTf1d+0TqKY2Gpg==',
  ivBase64: 'wAylBBtB8u1e2yBM',
  iterations: 180000,
  saltBase64: 'eZibtEaJ/IRlVxrR++/wPA==',
};

const parseEmbeddedConfig = (
  value: unknown,
): EmbeddedAppAssistantDecryptedConfig => {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Bundled App API configuration is invalid.');
  }

  const typedValue = value as Partial<EmbeddedAppAssistantDecryptedConfig>;
  const baseUrl = typedValue.baseUrl?.trim();
  const model = typedValue.model?.trim();
  const apiKey = typedValue.apiKey?.trim();
  const timeoutMs =
    typeof typedValue.timeoutMs === 'number' &&
    Number.isFinite(typedValue.timeoutMs) &&
    Number.isInteger(typedValue.timeoutMs) &&
    typedValue.timeoutMs > 0
      ? typedValue.timeoutMs
      : DEFAULT_TIMEOUT_MS;

  if (
    typeof baseUrl !== 'string' ||
    baseUrl.length === 0 ||
    typeof model !== 'string' ||
    model.length === 0 ||
    typeof apiKey !== 'string' ||
    apiKey.length === 0
  ) {
    throw new Error('Bundled App API configuration is incomplete.');
  }

  return {
    apiKey,
    baseUrl,
    model,
    timeoutMs,
  };
};

const decryptEmbeddedConfig = ({
  encryptedConfig,
  passphraseParts,
}: {
  encryptedConfig: EmbeddedAppAssistantEncryptedConfig;
  passphraseParts: string[];
}): EmbeddedAppAssistantDecryptedConfig => {
  const key = pbkdf2Sync(
    passphraseParts.join(':'),
    Buffer.from(encryptedConfig.saltBase64, 'base64'),
    encryptedConfig.iterations,
    32,
    'sha256',
  );
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(encryptedConfig.ivBase64, 'base64'),
  );

  decipher.setAuthTag(Buffer.from(encryptedConfig.authTagBase64, 'base64'));

  const decryptedValue = Buffer.concat([
    decipher.update(Buffer.from(encryptedConfig.cipherTextBase64, 'base64')),
    decipher.final(),
  ]).toString('utf8');

  return parseEmbeddedConfig(JSON.parse(decryptedValue) as unknown);
};

export const createEmbeddedAppAssistantProvider = ({
  encryptedConfig = DEFAULT_ENCRYPTED_CONFIG,
  fetchImpl = fetch,
  passphraseParts = DEFAULT_PASSPHRASE_PARTS,
  retryDelayMs,
}: {
  encryptedConfig?: EmbeddedAppAssistantEncryptedConfig;
  fetchImpl?: typeof fetch;
  passphraseParts?: string[];
  retryDelayMs?: number;
} = {}) => {
  const openAiCompatibleProvider = createOpenAiCompatibleAssistantProvider({
    finalFailureMessage: APP_API_FINAL_FAILURE_MESSAGE,
    fetchImpl,
    maxChatCompletionAttempts: APP_API_MAX_CHAT_COMPLETION_ATTEMPTS,
    providerLabel: APP_API_PROVIDER_LABEL,
    retryDelayMs,
    retryInvalidResponses: true,
  });
  let cachedConfig: EmbeddedAppAssistantDecryptedConfig | null = null;

  const getDecryptedConfig = (): EmbeddedAppAssistantDecryptedConfig => {
    if (cachedConfig === null) {
      cachedConfig = decryptEmbeddedConfig({
        encryptedConfig,
        passphraseParts,
      });
    }

    return cachedConfig;
  };

  return {
    askCurrentPaper: async ({
      context,
      question,
    }: {
      context: AssistantPaperContext;
      question: string;
    }): Promise<AssistantAskCurrentPaperResponse> => {
      const config = getDecryptedConfig();

      return openAiCompatibleProvider.askCurrentPaper({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        context,
        model: config.model,
        question,
        timeoutMs: APP_API_TIMEOUT_MS,
      });
    },
    translateSelection: async ({
      selectedText,
    }: {
      selectedText: string;
    }): Promise<AssistantTranslateSelectionResponse> => {
      const config = getDecryptedConfig();

      return openAiCompatibleProvider.translateSelection({
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
        model: config.model,
        selectedText,
        timeoutMs: APP_API_TIMEOUT_MS,
      });
    },
  };
};
