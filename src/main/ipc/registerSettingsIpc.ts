import { ipcMain } from 'electron';

import type {
  AppSettingsSnapshot,
  UpdateAssistantApiKeyInput,
  UpdateAssistantSettingsInput,
} from '../../shared/settings';
import {
  SETTINGS_GET_SNAPSHOT_CHANNEL,
  SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
  SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
} from '../../shared/settings';

interface SettingsService {
  getSnapshot: () => Promise<AppSettingsSnapshot> | AppSettingsSnapshot;
  updateAssistantApiKey: (
    input: UpdateAssistantApiKeyInput,
  ) => Promise<AppSettingsSnapshot> | AppSettingsSnapshot;
  updateAssistantSettings: (
    input: UpdateAssistantSettingsInput,
  ) => Promise<AppSettingsSnapshot> | AppSettingsSnapshot;
}

interface SettingsIpcMainModule {
  handle: (
    channel: string,
    listener: (
      event: unknown,
      input?: UpdateAssistantApiKeyInput | UpdateAssistantSettingsInput,
    ) => Promise<AppSettingsSnapshot> | AppSettingsSnapshot,
  ) => void;
  removeHandler: (channel: string) => void;
}

export const registerSettingsIpc = ({
  ipcMainModule = ipcMain,
  settingsService,
}: {
  ipcMainModule?: SettingsIpcMainModule;
  settingsService: SettingsService;
}): void => {
  ipcMainModule.removeHandler(SETTINGS_GET_SNAPSHOT_CHANNEL);
  ipcMainModule.removeHandler(SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL);
  ipcMainModule.removeHandler(SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL);

  ipcMainModule.handle(
    SETTINGS_GET_SNAPSHOT_CHANNEL,
    async () => settingsService.getSnapshot(),
  );
  ipcMainModule.handle(
    SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
    async (_, input: UpdateAssistantSettingsInput) =>
      settingsService.updateAssistantSettings(input),
  );
  ipcMainModule.handle(
    SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
    async (_, input: UpdateAssistantApiKeyInput) =>
      settingsService.updateAssistantApiKey(input),
  );
};
