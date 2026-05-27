import type { LibraryFolderSummary } from '../../../shared/library';

export type FolderDialogState =
  | {
      mode: 'create';
      name: string;
    }
  | {
      mode: 'rename';
      folder: LibraryFolderSummary;
      name: string;
    }
  | {
      mode: 'delete';
      folder: LibraryFolderSummary;
    };

interface FolderDialogProps {
  state: FolderDialogState | null;
  isSubmitting: boolean;
  errorMessage: string | null;
  onNameChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const FolderDialog = ({
  state,
  isSubmitting,
  errorMessage,
  onNameChange,
  onCancel,
  onConfirm,
}: FolderDialogProps) => {
  if (state === null) {
    return null;
  }

  const isDeleteDialog = state.mode === 'delete';
  const title =
    state.mode === 'create'
      ? 'Create Folder'
      : state.mode === 'rename'
        ? 'Rename Folder'
        : 'Delete Folder';
  const confirmLabel =
    state.mode === 'create'
      ? 'Create Folder'
      : state.mode === 'rename'
        ? 'Save Name'
        : 'Delete Folder';

  return (
    <div className="dialog-backdrop" role="presentation">
      <div
        aria-labelledby="folder-dialog-title"
        aria-modal="true"
        className="dialog-card"
        role="dialog"
      >
        <div className="dialog-card__header">
          <h3 className="dialog-card__title" id="folder-dialog-title">
            {title}
          </h3>
          <button
            className="dialog-close-button"
            disabled={isSubmitting}
            onClick={onCancel}
            type="button"
          >
            Close
          </button>
        </div>
        <div className="dialog-card__body">
          {isDeleteDialog ? (
            <p className="dialog-card__text">
              Delete folder "{state.folder.name}"? This will also remove the
              papers stored inside it and their managed PDF copies.
            </p>
          ) : (
            <label className="dialog-field">
              <span className="dialog-field__label">Folder name</span>
              <input
                className="dialog-input"
                disabled={isSubmitting}
                onChange={(event) => onNameChange(event.target.value)}
                type="text"
                value={state.name}
              />
            </label>
          )}
          {errorMessage !== null ? (
            <p className="dialog-card__error">{errorMessage}</p>
          ) : null}
        </div>
        <div className="dialog-card__footer">
          <button
            className="dialog-secondary-button"
            disabled={isSubmitting}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="dialog-primary-button"
            disabled={isSubmitting}
            onClick={onConfirm}
            type="button"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
