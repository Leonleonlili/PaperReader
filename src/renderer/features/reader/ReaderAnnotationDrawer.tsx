import type { ReaderAnnotationListItem } from '../../../shared/readerAnnotationPresentation';
import { getReaderTextAnnotationPresentationStyle } from '../../../shared/readerAnnotations';

interface ReaderAnnotationDrawerProps {
  isSavingNote: boolean;
  item: ReaderAnnotationListItem | null;
  noteDraft: string;
  onDelete: () => void | Promise<void>;
  onNoteDraftChange: (value: string) => void;
  onSave: () => void | Promise<void>;
  saveErrorMessage: string | null;
}

const getAnnotationLabel = (item: ReaderAnnotationListItem): string => {
  if (item.kind === 'ink') {
    return 'Ink Annotation';
  }

  const presentationStyle = getReaderTextAnnotationPresentationStyle(item.annotation);

  if (presentationStyle === 'underline') {
    return 'Text Underline';
  }

  if (presentationStyle === 'squiggle') {
    return 'Text Wavy Underline';
  }

  return 'Text Highlight';
};

export const ReaderAnnotationDrawer = ({
  isSavingNote,
  item,
  noteDraft,
  onDelete,
  onNoteDraftChange,
  onSave,
  saveErrorMessage,
}: ReaderAnnotationDrawerProps) => {
  if (item === null) {
    return null;
  }

  return (
    <aside className="reader-annotation-drawer">
      <div className="reader-annotation-drawer__header">
        <p className="reader-annotation-drawer__eyebrow">Selected Annotation</p>
        <strong className="reader-annotation-drawer__title">
          #{item.number} {getAnnotationLabel(item)}
        </strong>
        <span className="reader-annotation-drawer__meta">Page {item.pageNumber}</span>
      </div>
      <div className="reader-annotation-drawer__body">
        {item.kind === 'text' ? (
          <blockquote className="reader-annotation-drawer__quote">
            {item.annotation.selectedText}
          </blockquote>
        ) : (
          <p className="reader-annotation-drawer__hint">
            Add context for this freehand mark so it can appear in the exported PDF.
          </p>
        )}
        <label className="reader-annotation-drawer__label" htmlFor="annotation-note-draft">
          Note
        </label>
        <textarea
          className="reader-annotation-drawer__textarea"
          id="annotation-note-draft"
          onInput={(event) =>
            onNoteDraftChange((event.target as HTMLTextAreaElement).value)
          }
          value={noteDraft}
        />
        {saveErrorMessage !== null ? (
          <p className="reader-annotation-drawer__error">{saveErrorMessage}</p>
        ) : null}
      </div>
      <div className="reader-annotation-drawer__actions">
        <button
          className="reader-annotation-drawer__button"
          data-save-annotation-note
          disabled={isSavingNote}
          onClick={() => {
            void onSave();
          }}
          type="button"
        >
          Save Note
        </button>
        <button
          className="reader-annotation-drawer__button reader-annotation-drawer__button--danger"
          data-delete-annotation
          onClick={() => {
            void onDelete();
          }}
          type="button"
        >
          Delete
        </button>
      </div>
    </aside>
  );
};
