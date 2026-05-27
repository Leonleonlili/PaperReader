import type {
  LibraryFolderSummary,
  PdfImportResult,
} from '../../../shared/library';

export interface ImportPdfsDialogState {
  isOpen: boolean;
  pendingFileCount: number;
}

interface ImportPdfsDialogProps {
  state: ImportPdfsDialogState | null;
  folders: LibraryFolderSummary[];
  selectedFolderId: string;
  newFolderName: string;
  importResult: PdfImportResult | null;
  showRetryAction: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onFolderChange: (folderId: string) => void;
  onNewFolderNameChange: (value: string) => void;
  onCreateFolder: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  onRetryFailed: () => void;
}

const formatCountLabel = (
  count: number,
  singular: string,
  plural: string,
): string => {
  return `${count} ${count === 1 ? singular : plural}`;
};

export const ImportPdfsDialog = ({
  state,
  folders,
  selectedFolderId,
  newFolderName,
  importResult,
  showRetryAction,
  isSubmitting,
  errorMessage,
  onFolderChange,
  onNewFolderNameChange,
  onCreateFolder,
  onConfirm,
  onCancel,
  onRetryFailed,
}: ImportPdfsDialogProps) => {
  if (state === null || !state.isOpen) {
    return null;
  }

  const hasFolders = folders.length > 0;
  const confirmLabel =
    state.pendingFileCount > 0
      ? `Import ${formatCountLabel(state.pendingFileCount, 'PDF', 'PDFs')}`
      : 'Choose PDFs';

  return (
    <div className="dialog-backdrop" role="presentation">
      <div
        aria-labelledby="import-pdfs-dialog-title"
        aria-modal="true"
        className="dialog-card"
        role="dialog"
      >
        <div className="dialog-card__header">
          <h3 className="dialog-card__title" id="import-pdfs-dialog-title">
            Import PDFs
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
          {state.pendingFileCount > 0 ? (
            <p className="dialog-card__text">
              {formatCountLabel(state.pendingFileCount, 'dropped PDF', 'dropped PDFs')}{' '}
              ready for import.
            </p>
          ) : (
            <p className="dialog-card__text">
              Choose one or more local PDFs and import them into a Library
              folder.
            </p>
          )}
          {hasFolders ? (
            <label className="dialog-field">
              <span className="dialog-field__label">Destination Folder</span>
              <select
                className="dialog-select"
                disabled={isSubmitting}
                onChange={(event) => onFolderChange(event.target.value)}
                value={selectedFolderId}
              >
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="dialog-card__text">
              Create a folder to start importing PDFs.
            </p>
          )}
          <div className="dialog-field">
            <span className="dialog-field__label">Create New Folder</span>
            <div className="dialog-inline-actions">
              <input
                className="dialog-input"
                disabled={isSubmitting}
                onChange={(event) => onNewFolderNameChange(event.target.value)}
                placeholder="New folder name"
                type="text"
                value={newFolderName}
              />
              <button
                className="dialog-secondary-button"
                disabled={isSubmitting}
                onClick={onCreateFolder}
                type="button"
              >
                Create Folder
              </button>
            </div>
          </div>
          {importResult !== null && !importResult.canceled ? (
            <section className="import-dialog-summary">
              <strong className="placeholder-card__title">Latest Import</strong>
              <p className="dialog-card__text">
                Imported{' '}
                {formatCountLabel(importResult.imported.length, 'PDF', 'PDFs')},{' '}
                {formatCountLabel(
                  importResult.duplicates.length,
                  'duplicate',
                  'duplicates',
                )}
                ,{' '}
                {formatCountLabel(importResult.failed.length, 'failed', 'failed')}.
              </p>
              {importResult.failed.length > 0 ? (
                <p className="dialog-card__error">
                  {importResult.failed[0]?.errorMessage}
                </p>
              ) : null}
              {showRetryAction ? (
                <button
                  className="dialog-secondary-button"
                  disabled={isSubmitting}
                  onClick={onRetryFailed}
                  type="button"
                >
                  Retry Failed
                </button>
              ) : null}
            </section>
          ) : null}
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
            disabled={isSubmitting || (!hasFolders && newFolderName.trim().length === 0)}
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
