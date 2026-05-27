import { useEffect, useState } from 'react';

import type {
  AppSettingsSnapshot,
  AssistantSettingsSnapshot,
  UpdateAssistantSettingsInput,
} from '../../../shared/settings';

const createEmptySnapshot = (): AppSettingsSnapshot => {
  return {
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
  };
};

export const useAppSettings = () => {
  const [assistantApiKeyDraft, setAssistantApiKeyDraft] = useState('');
  const [snapshot, setSnapshot] = useState<AppSettingsSnapshot>(createEmptySnapshot);
  const [draftAssistantSettings, setDraftAssistantSettings] =
    useState<AssistantSettingsSnapshot>(createEmptySnapshot().assistant);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;

    void window.paperReader.settings
      .getSnapshot()
      .then((nextSnapshot) => {
        if (!isActive) {
          return;
        }

        setSnapshot(nextSnapshot);
        setDraftAssistantSettings(nextSnapshot.assistant);
        setIsLoaded(true);
      })
      .catch((error: Error) => {
        if (!isActive) {
          return;
        }

        setSaveErrorMessage(`Unable to load settings: ${error.message}`);
        setIsLoaded(true);
      });

    return () => {
      isActive = false;
    };
  }, []);

  const resetDraftAssistantSettings = () => {
    setAssistantApiKeyDraft('');
    setDraftAssistantSettings(snapshot.assistant);
    setSaveErrorMessage(null);
  };

  const updateAssistantDraft = (nextValue: AssistantSettingsSnapshot) => {
    setDraftAssistantSettings(nextValue);
  };

  const saveAssistantSettings = async () => {
    setIsSaving(true);
    setSaveErrorMessage(null);

    try {
      await window.paperReader.settings.updateAssistantSettings({
        enabledSource: draftAssistantSettings.enabledSource,
        hasCompletedOnboarding: draftAssistantSettings.hasCompletedOnboarding,
        myApi: draftAssistantSettings.myApi,
      } satisfies UpdateAssistantSettingsInput);

      if (assistantApiKeyDraft.trim().length > 0) {
        await window.paperReader.settings.updateAssistantApiKey({
          apiKey: assistantApiKeyDraft,
        });
      }

      const reloadedSnapshot = await window.paperReader.settings.getSnapshot();
      setSnapshot(reloadedSnapshot);
      setDraftAssistantSettings(reloadedSnapshot.assistant);
      setAssistantApiKeyDraft('');
      return reloadedSnapshot;
    } catch (error) {
      setSaveErrorMessage(`Unable to save settings: ${(error as Error).message}`);
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  return {
    assistantApiKeyDraft,
    draftAssistantSettings,
    isLoaded,
    isSaving,
    resetDraftAssistantSettings,
    saveAssistantSettings,
    saveErrorMessage,
    setAssistantApiKeyDraft,
    setDraftAssistantSettings: updateAssistantDraft,
    snapshot,
  };
};
