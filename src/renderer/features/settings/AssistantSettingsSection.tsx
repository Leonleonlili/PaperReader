import type { AssistantSettingsSnapshot } from '../../../shared/settings';

interface AssistantSettingsSectionProps {
  apiKeyDraft: string;
  onApiKeyDraftChange: (value: string) => void;
  onDraftChange: (nextValue: AssistantSettingsSnapshot) => void;
  settings: AssistantSettingsSnapshot;
}

export const AssistantSettingsSection = ({
  apiKeyDraft,
  onApiKeyDraftChange,
  onDraftChange,
  settings,
}: AssistantSettingsSectionProps) => {
  const hasSavedApiKey = settings.secretStatus.hasApiKey;

  return (
    <section className="settings-section">
      <div className="settings-section__heading">
        <p className="panel__eyebrow">Assistant</p>
        <h3 className="settings-section__title">Assistant API</h3>
        <p className="settings-section__description">
          Choose whether PaperReader should use the built-in App API or your
          own OpenAI-compatible API.
        </p>
      </div>
      <div className="settings-card">
        <label className="settings-choice">
          <input
            checked={settings.enabledSource === 'app-api'}
            name="assistant-source"
            onChange={() =>
              onDraftChange({
                ...settings,
                enabledSource: 'app-api',
                hasCompletedOnboarding: true,
              })
            }
            type="radio"
          />
          <span className="settings-choice__content">
            <strong>App API</strong>
            <span>{settings.appApi.displayName}</span>
          </span>
        </label>
      </div>
      <div className="settings-card settings-card--stack">
        <label className="settings-choice">
          <input
            checked={settings.enabledSource === 'my-api'}
            name="assistant-source"
            onChange={() =>
              onDraftChange({
                ...settings,
                enabledSource: 'my-api',
                hasCompletedOnboarding: true,
              })
            }
            type="radio"
          />
          <span className="settings-choice__content">
            <strong>My API</strong>
            <span>Use your own OpenAI-compatible base URL, model, and API key.</span>
          </span>
        </label>
        <label className="dialog-field">
          <span className="dialog-field__label">Base URL</span>
          <input
            aria-label="My API base URL"
            className="dialog-input"
            onChange={(event) =>
              onDraftChange({
                ...settings,
                myApi: {
                  ...settings.myApi,
                  baseUrl: event.currentTarget.value,
                },
              })
            }
            placeholder="https://api.openai.com/v1"
            type="text"
            value={settings.myApi.baseUrl}
          />
        </label>
        <label className="dialog-field">
          <span className="dialog-field__label">Model</span>
          <input
            aria-label="My API model"
            className="dialog-input"
            onChange={(event) =>
              onDraftChange({
                ...settings,
                myApi: {
                  ...settings.myApi,
                  model: event.currentTarget.value,
                },
              })
            }
            placeholder="gpt-4.1-mini"
            type="text"
            value={settings.myApi.model}
          />
        </label>
        <label className="dialog-field">
          <span className="dialog-field__label">Timeout (ms)</span>
          <input
            aria-label="My API timeout"
            className="dialog-input"
            min={1000}
            onChange={(event) =>
              onDraftChange({
                ...settings,
                myApi: {
                  ...settings.myApi,
                  timeoutMs: Number.parseInt(event.currentTarget.value, 10) || 0,
                },
              })
            }
            step={1000}
            type="number"
            value={settings.myApi.timeoutMs}
          />
        </label>
        <label className="dialog-field">
          <span className="dialog-field__label">API key</span>
          <input
            aria-label="My API key"
            className="dialog-input"
            onChange={(event) => onApiKeyDraftChange(event.currentTarget.value)}
            placeholder={hasSavedApiKey ? 'Saved on this device' : 'sk-...'}
            type="password"
            value={apiKeyDraft}
          />
        </label>
        <p className="settings-card__hint">
          {settings.secretStatus.storageKind === 'unavailable'
            ? 'Secure key storage is unavailable on this device.'
            : hasSavedApiKey
              ? 'An API key is already saved on this device.'
              : 'The API key will be stored with secure local encryption.'}
        </p>
      </div>
    </section>
  );
};
