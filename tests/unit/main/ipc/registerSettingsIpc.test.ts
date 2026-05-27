import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SETTINGS_GET_SNAPSHOT_CHANNEL,
  SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
  SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
  type AppSettingsSnapshot,
  type UpdateAssistantApiKeyInput,
  type UpdateAssistantSettingsInput,
} from '../../../../src/shared/settings';

test('registerSettingsIpc removes existing handlers and routes snapshot and update requests through the settings service', async () => {
  const removedChannels: string[] = [];
  const registeredHandlers = new Map<string, (...args: unknown[]) => unknown>();
  const routedAssistantSettingsInputs: UpdateAssistantSettingsInput[] = [];
  const routedAssistantApiKeyInputs: UpdateAssistantApiKeyInput[] = [];

  const { registerSettingsIpc } = await import(
    '../../../../src/main/ipc/registerSettingsIpc'
  );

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
        hasApiKey: true,
        storageKind: 'safe-storage',
      },
    },
  };

  registerSettingsIpc({
    ipcMainModule: {
      handle: (channel, handler) => {
        registeredHandlers.set(channel, handler);
      },
      removeHandler: (channel) => {
        removedChannels.push(channel);
      },
    },
    settingsService: {
      getSnapshot: () => snapshot,
      updateAssistantApiKey: (input: UpdateAssistantApiKeyInput) => {
        routedAssistantApiKeyInputs.push(input);
        return snapshot;
      },
      updateAssistantSettings: (input: UpdateAssistantSettingsInput) => {
        routedAssistantSettingsInputs.push(input);
        return snapshot;
      },
    },
  });

  const getSnapshotHandler = registeredHandlers.get(SETTINGS_GET_SNAPSHOT_CHANNEL);
  const updateAssistantSettingsHandler = registeredHandlers.get(
    SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
  );
  const updateAssistantApiKeyHandler = registeredHandlers.get(
    SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
  );

  assert.deepEqual(removedChannels, [
    SETTINGS_GET_SNAPSHOT_CHANNEL,
    SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
    SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
  ]);
  assert.ok(getSnapshotHandler);
  assert.ok(updateAssistantSettingsHandler);
  assert.ok(updateAssistantApiKeyHandler);

  const updateAssistantSettingsInput: UpdateAssistantSettingsInput = {
    enabledSource: 'my-api',
    hasCompletedOnboarding: true,
    myApi: {
      baseUrl: 'https://example.invalid/v1',
      model: 'gpt-4.1-mini',
      timeoutMs: 45000,
    },
  };
  const updateAssistantApiKeyInput: UpdateAssistantApiKeyInput = {
    apiKey: 'sk-example',
  };

  const getSnapshotResult = await getSnapshotHandler?.({});
  const updateAssistantSettingsResult = await updateAssistantSettingsHandler?.(
    {},
    updateAssistantSettingsInput,
  );
  const updateAssistantApiKeyResult = await updateAssistantApiKeyHandler?.(
    {},
    updateAssistantApiKeyInput,
  );

  assert.deepEqual(getSnapshotResult, snapshot);
  assert.deepEqual(updateAssistantSettingsResult, snapshot);
  assert.deepEqual(updateAssistantApiKeyResult, snapshot);
  assert.deepEqual(routedAssistantSettingsInputs, [updateAssistantSettingsInput]);
  assert.deepEqual(routedAssistantApiKeyInputs, [updateAssistantApiKeyInput]);
});
