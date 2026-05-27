export const SETTINGS_GET_SNAPSHOT_CHANNEL = 'settings:getSnapshot';
export const SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL =
  'settings:updateAssistantSettings';
export const SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL =
  'settings:updateAssistantApiKey';

export type AssistantApiSource = 'unset' | 'app-api' | 'my-api';
export type AssistantSecretStorageKind = 'safe-storage' | 'unavailable';

export interface AssistantSecretStatus {
  hasApiKey: boolean;
  storageKind: AssistantSecretStorageKind;
}

export interface AssistantSettingsSnapshot {
  appApi: {
    displayName: string;
    isAvailable: boolean;
    mockMode: boolean;
  };
  enabledSource: AssistantApiSource;
  hasCompletedOnboarding: boolean;
  myApi: {
    baseUrl: string;
    model: string;
    timeoutMs: number;
  };
  secretStatus: AssistantSecretStatus;
}

export interface AppSettingsSnapshot {
  assistant: AssistantSettingsSnapshot;
}

export interface UpdateAssistantSettingsInput {
  enabledSource: AssistantApiSource;
  hasCompletedOnboarding: boolean;
  myApi: {
    baseUrl: string;
    model: string;
    timeoutMs: number;
  };
}

export interface UpdateAssistantApiKeyInput {
  apiKey: string;
}
