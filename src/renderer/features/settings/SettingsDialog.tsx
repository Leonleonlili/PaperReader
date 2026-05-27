import type { AssistantSettingsSnapshot } from '../../../shared/settings';
import { AssistantSettingsSection } from './AssistantSettingsSection';

interface SettingsDialogProps {
  activeSection: 'assistant';
  assistantApiKeyDraft: string;
  draftAssistantSettings: AssistantSettingsSnapshot;
  isOpen: boolean;
  isSaving: boolean;
  onAssistantApiKeyChange: (value: string) => void;
  onAssistantDraftChange: (value: AssistantSettingsSnapshot) => void;
  onClose: () => void;
  onSave: () => void;
  saveErrorMessage: string | null;
}

export const SettingsDialog = ({
  activeSection,
  assistantApiKeyDraft,
  draftAssistantSettings,
  isOpen,
  isSaving,
  onAssistantApiKeyChange,
  onAssistantDraftChange,
  onClose,
  onSave,
  saveErrorMessage,
}: SettingsDialogProps) => {
  if (!isOpen) {
    return null;
  }

  return (
    <div className="settings-backdrop" role="presentation">
      <div
        aria-labelledby="settings-dialog-title"
        aria-modal="true"
        className="settings-dialog"
        role="dialog"
      >
        <aside className="settings-dialog__nav">
          <button
            aria-current={activeSection === 'assistant'}
            className="settings-dialog__nav-button"
            type="button"
          >
            Assistant
          </button>
        </aside>
        <div className="settings-dialog__content">
          <header className="settings-dialog__header">
            <div>
              <p className="panel__eyebrow">Global Settings</p>
              <h2 className="settings-dialog__title" id="settings-dialog-title">
                Settings
              </h2>
            </div>
            <button
              aria-label="Close Settings"
              className="dialog-close-button"
              disabled={isSaving}
              onClick={onClose}
              type="button"
            >
              Close
            </button>
          </header>
          <div className="settings-dialog__body">
            <AssistantSettingsSection
              apiKeyDraft={assistantApiKeyDraft}
              onApiKeyDraftChange={onAssistantApiKeyChange}
              onDraftChange={onAssistantDraftChange}
              settings={draftAssistantSettings}
            />
            {saveErrorMessage !== null ? (
              <p className="settings-dialog__error">{saveErrorMessage}</p>
            ) : null}
          </div>
          <div className="settings-dialog__actions">
            <button
              className="dialog-secondary-button"
              disabled={isSaving}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="dialog-primary-button"
              data-save-settings
              disabled={isSaving}
              onClick={onSave}
              type="button"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
