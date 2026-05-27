import { useState } from 'react';

import type { AnnotatedPdfExportMode } from '../../../shared/readerAnnotations';

interface ReaderAnnotationExportDialogProps {
  isOpen: boolean;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: (mode: AnnotatedPdfExportMode) => void;
}

export const ReaderAnnotationExportDialog = ({
  isOpen,
  isSubmitting,
  onCancel,
  onConfirm,
}: ReaderAnnotationExportDialogProps) => {
  const [mode, setMode] = useState<AnnotatedPdfExportMode>('note-column');

  if (!isOpen) {
    return null;
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div
        aria-modal="true"
        className="dialog-card reader-export-dialog"
        role="dialog"
      >
        <div className="dialog-card__header">
          <h3 className="dialog-card__title">Export Annotated PDF</h3>
        </div>
        <div className="dialog-card__body">
          <p className="dialog-card__text">
            Choose how annotation notes should be laid out in the exported PDF.
          </p>
          <div className="reader-export-dialog__options">
            <label className="reader-export-dialog__option">
              <input
                checked={mode === 'note-column'}
                name="reader-export-mode"
                onChange={() => setMode('note-column')}
                type="radio"
              />
              <span>Right-Side Note Column</span>
            </label>
            <label className="reader-export-dialog__option">
              <input
                checked={mode === 'summary-pages'}
                name="reader-export-mode"
                onChange={() => setMode('summary-pages')}
                type="radio"
              />
              <span>End-of-Document Summary</span>
            </label>
          </div>
        </div>
        <div className="dialog-card__footer">
          <button
            className="dialog-secondary-button"
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="dialog-primary-button"
            data-confirm-export
            disabled={isSubmitting}
            onClick={() => onConfirm(mode)}
            type="button"
          >
            Export
          </button>
        </div>
      </div>
    </div>
  );
};
