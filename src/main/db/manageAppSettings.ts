import type { DatabaseSync } from 'node:sqlite';

import type {
  AppSettingsSnapshot,
  AssistantApiSource,
  AssistantSecretStatus,
  AssistantSettingsSnapshot,
  UpdateAssistantApiKeyInput,
  UpdateAssistantSettingsInput,
} from '../../shared/settings';

const APP_SETTINGS_ASSISTANT_KEY = 'assistant';
const APP_SETTINGS_ASSISTANT_API_KEY = 'assistant.myApi.apiKey';
const DEFAULT_ASSISTANT_TIMEOUT_MS = 30000;

interface PersistedAssistantSettingsRecord {
  enabledSource?: unknown;
  hasCompletedOnboarding?: unknown;
  myApi?: {
    baseUrl?: unknown;
    model?: unknown;
    timeoutMs?: unknown;
  } | null;
}

interface PersistedEncryptedAssistantApiKeyRecord {
  encryptedBase64?: unknown;
}

export interface AssistantSecretAvailability {
  isEncryptionAvailable: () => boolean;
}

export interface AssistantSecretCrypto extends AssistantSecretAvailability {
  decryptString: (value: Buffer) => string;
  encryptString: (value: string) => Buffer;
}

const DEFAULT_ASSISTANT_SETTINGS: AssistantSettingsSnapshot = {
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
    timeoutMs: DEFAULT_ASSISTANT_TIMEOUT_MS,
  },
  secretStatus: {
    hasApiKey: false,
    storageKind: 'safe-storage',
  },
};

const DEFAULT_SECRET_AVAILABILITY: AssistantSecretAvailability = {
  isEncryptionAvailable: () => true,
};

const readAppSettingValue = (
  database: DatabaseSync,
  key: string,
): unknown | null => {
  const row = database
    .prepare(
      `
        SELECT value_json AS valueJson
        FROM app_settings
        WHERE key = ?
      `,
    )
    .get(key) as { valueJson: string } | undefined;

  if (row === undefined) {
    return null;
  }

  try {
    return JSON.parse(row.valueJson) as unknown;
  } catch {
    return null;
  }
};

const writeAppSettingValue = (
  database: DatabaseSync,
  key: string,
  value: unknown,
): void => {
  const updatedAt = new Date().toISOString();

  database
    .prepare(
      `
        INSERT INTO app_settings (key, value_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value_json = excluded.value_json,
          updated_at = excluded.updated_at
      `,
    )
    .run(key, JSON.stringify(value), updatedAt);
};

const deleteAppSettingValue = (
  database: DatabaseSync,
  key: string,
): void => {
  database
    .prepare(
      `
        DELETE FROM app_settings
        WHERE key = ?
      `,
    )
    .run(key);
};

const normalizeAssistantApiSource = (
  value: unknown,
  fallbackValue: AssistantApiSource,
): AssistantApiSource => {
  if (value === 'unset' || value === 'app-api' || value === 'my-api') {
    return value;
  }

  return fallbackValue;
};

const normalizeTrimmedString = (
  value: unknown,
  fallbackValue: string,
): string => {
  if (typeof value !== 'string') {
    return fallbackValue;
  }

  return value.trim();
};

const normalizeTimeoutMs = (
  value: unknown,
  fallbackValue: number,
): number => {
  const normalizedValue = Number(value);

  if (
    !Number.isFinite(normalizedValue) ||
    !Number.isInteger(normalizedValue) ||
    normalizedValue <= 0
  ) {
    return fallbackValue;
  }

  return normalizedValue;
};

const normalizePersistedAssistantSettings = (
  persistedSettings: unknown,
): Omit<AssistantSettingsSnapshot, 'appApi' | 'secretStatus'> => {
  const typedPersistedSettings =
    typeof persistedSettings === 'object' && persistedSettings !== null
      ? (persistedSettings as PersistedAssistantSettingsRecord)
      : null;

  return {
    enabledSource: normalizeAssistantApiSource(
      typedPersistedSettings?.enabledSource,
      DEFAULT_ASSISTANT_SETTINGS.enabledSource,
    ),
    hasCompletedOnboarding:
      typeof typedPersistedSettings?.hasCompletedOnboarding === 'boolean'
        ? typedPersistedSettings.hasCompletedOnboarding
        : DEFAULT_ASSISTANT_SETTINGS.hasCompletedOnboarding,
    myApi: {
      baseUrl: normalizeTrimmedString(
        typedPersistedSettings?.myApi?.baseUrl,
        DEFAULT_ASSISTANT_SETTINGS.myApi.baseUrl,
      ),
      model: normalizeTrimmedString(
        typedPersistedSettings?.myApi?.model,
        DEFAULT_ASSISTANT_SETTINGS.myApi.model,
      ),
      timeoutMs: normalizeTimeoutMs(
        typedPersistedSettings?.myApi?.timeoutMs,
        DEFAULT_ASSISTANT_SETTINGS.myApi.timeoutMs,
      ),
    },
  };
};

const hasStoredAssistantApiKey = (database: DatabaseSync): boolean => {
  const result = database
    .prepare(
      `
        SELECT key
        FROM app_settings
        WHERE key = ?
      `,
    )
    .get(APP_SETTINGS_ASSISTANT_API_KEY) as { key: string } | undefined;

  return result !== undefined;
};

const getAssistantSecretStatus = (
  database: DatabaseSync,
  secretAvailability: AssistantSecretAvailability,
): AssistantSecretStatus => {
  return {
    hasApiKey: hasStoredAssistantApiKey(database),
    storageKind: secretAvailability.isEncryptionAvailable()
      ? 'safe-storage'
      : 'unavailable',
  };
};

const buildSettingsSnapshot = (
  database: DatabaseSync,
  secretAvailability: AssistantSecretAvailability,
): AppSettingsSnapshot => {
  const persistedAssistantSettings = normalizePersistedAssistantSettings(
    readAppSettingValue(database, APP_SETTINGS_ASSISTANT_KEY),
  );

  return {
    assistant: {
      appApi: DEFAULT_ASSISTANT_SETTINGS.appApi,
      enabledSource: persistedAssistantSettings.enabledSource,
      hasCompletedOnboarding: persistedAssistantSettings.hasCompletedOnboarding,
      myApi: persistedAssistantSettings.myApi,
      secretStatus: getAssistantSecretStatus(database, secretAvailability),
    },
  };
};

const validateAssistantSettingsInput = (
  input: UpdateAssistantSettingsInput,
): Omit<AssistantSettingsSnapshot, 'appApi' | 'secretStatus'> => {
  const enabledSource = normalizeAssistantApiSource(input.enabledSource, 'unset');
  const hasCompletedOnboarding = Boolean(input.hasCompletedOnboarding);
  const baseUrl = input.myApi.baseUrl.trim();
  const model = input.myApi.model.trim();
  const timeoutMs = normalizeTimeoutMs(
    input.myApi.timeoutMs,
    DEFAULT_ASSISTANT_TIMEOUT_MS,
  );

  if (input.enabledSource !== enabledSource) {
    throw new Error('Assistant API source is invalid.');
  }

  return {
    enabledSource,
    hasCompletedOnboarding,
    myApi: {
      baseUrl,
      model,
      timeoutMs,
    },
  };
};

const readEncryptedAssistantApiKey = (
  database: DatabaseSync,
): PersistedEncryptedAssistantApiKeyRecord | null => {
  const value = readAppSettingValue(database, APP_SETTINGS_ASSISTANT_API_KEY);

  if (typeof value !== 'object' || value === null) {
    return null;
  }

  return value as PersistedEncryptedAssistantApiKeyRecord;
};

export const getAppSettingsSnapshot = (
  database: DatabaseSync,
  secretAvailability: AssistantSecretAvailability = DEFAULT_SECRET_AVAILABILITY,
): AppSettingsSnapshot => {
  return buildSettingsSnapshot(database, secretAvailability);
};

export const updateAssistantSettings = (
  database: DatabaseSync,
  input: UpdateAssistantSettingsInput,
  secretAvailability: AssistantSecretAvailability = DEFAULT_SECRET_AVAILABILITY,
): AppSettingsSnapshot => {
  writeAppSettingValue(
    database,
    APP_SETTINGS_ASSISTANT_KEY,
    validateAssistantSettingsInput(input),
  );

  return buildSettingsSnapshot(database, secretAvailability);
};

export const updateAssistantApiKey = (
  database: DatabaseSync,
  secretCrypto: AssistantSecretCrypto,
  input: UpdateAssistantApiKeyInput,
): AppSettingsSnapshot => {
  const normalizedApiKey = input.apiKey.trim();

  if (normalizedApiKey.length === 0) {
    deleteAppSettingValue(database, APP_SETTINGS_ASSISTANT_API_KEY);
    return buildSettingsSnapshot(database, secretCrypto);
  }

  if (!secretCrypto.isEncryptionAvailable()) {
    throw new Error('Secure storage is unavailable on this device.');
  }

  writeAppSettingValue(database, APP_SETTINGS_ASSISTANT_API_KEY, {
    encryptedBase64: secretCrypto
      .encryptString(normalizedApiKey)
      .toString('base64'),
  });

  return buildSettingsSnapshot(database, secretCrypto);
};

export const readAssistantApiKey = (
  database: DatabaseSync,
  secretCrypto: AssistantSecretCrypto,
): string | null => {
  const storedApiKeyRecord = readEncryptedAssistantApiKey(database);

  if (
    storedApiKeyRecord === null ||
    typeof storedApiKeyRecord.encryptedBase64 !== 'string' ||
    storedApiKeyRecord.encryptedBase64.length === 0 ||
    !secretCrypto.isEncryptionAvailable()
  ) {
    return null;
  }

  try {
    return secretCrypto.decryptString(
      Buffer.from(storedApiKeyRecord.encryptedBase64, 'base64'),
    );
  } catch {
    return null;
  }
};
