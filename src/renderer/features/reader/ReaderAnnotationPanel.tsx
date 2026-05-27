import type { ReaderAnnotationListItem } from '../../../shared/readerAnnotationPresentation';
import { getReaderTextAnnotationPresentationStyle } from '../../../shared/readerAnnotations';

interface ReaderAnnotationPanelProps {
  activeAnnotationId: string | null;
  isExportDisabled: boolean;
  items: ReaderAnnotationListItem[];
  onCollapse: () => void;
  onDeleteAnnotation: (item: ReaderAnnotationListItem) => void | Promise<void>;
  onSelectAnnotation: (annotationId: string) => void;
  onStartExport: () => void;
  paperTitle: string | null;
}

const truncatePanelText = (value: string, maximumLength: number): string => {
  const normalizedValue = value.trim().replace(/\s+/g, ' ');

  if (normalizedValue.length <= maximumLength) {
    return normalizedValue;
  }

  return `${normalizedValue.slice(0, maximumLength - 3).trimEnd()}...`;
};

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

const getAnnotationPreview = (item: ReaderAnnotationListItem): string => {
  if (item.kind === 'text') {
    return truncatePanelText(item.annotation.selectedText, 180);
  }

  return truncatePanelText(item.annotation.noteText ?? 'Freehand annotation', 180);
};

const getAnnotationNotePreview = (item: ReaderAnnotationListItem): string => {
  return truncatePanelText(item.annotation.noteText ?? 'No note yet', 64);
};

export const ReaderAnnotationPanel = ({
  activeAnnotationId,
  isExportDisabled,
  items,
  onCollapse,
  onDeleteAnnotation,
  onSelectAnnotation,
  onStartExport,
  paperTitle,
}: ReaderAnnotationPanelProps) => {
  return (
    <aside className="reader-annotation-panel">
      <div className="reader-annotation-panel__header">
        <div className="reader-annotation-panel__heading">
          <p className="reader-annotation-panel__eyebrow">Current Paper</p>
          <strong className="reader-annotation-panel__title">Annotations</strong>
          <span className="reader-annotation-panel__meta">
            {paperTitle ?? 'No paper selected'}
          </span>
        </div>
        <div className="reader-annotation-panel__header-actions">
          <button
            aria-label="Collapse annotation panel"
            className="reader-annotation-panel__collapse-button"
            onClick={onCollapse}
            type="button"
          >
            Hide
          </button>
          <button
            className="reader-annotation-panel__export-button"
            disabled={isExportDisabled}
            onClick={onStartExport}
            type="button"
          >
            Export Annotated PDF
          </button>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="reader-annotation-panel__empty">No annotations yet for this paper.</p>
      ) : (
        <ul className="reader-annotation-panel__list">
          {items.map((item) => (
            <li className="reader-annotation-panel__list-item" key={item.id}>
              <div
                className={`reader-annotation-panel__card${
                  activeAnnotationId === item.id
                    ? ' reader-annotation-panel__card--active'
                    : ''
                }`}
              >
                <button
                  aria-pressed={activeAnnotationId === item.id}
                  className="reader-annotation-panel__item"
                  onClick={() => onSelectAnnotation(item.id)}
                  type="button"
                >
                  <span className="reader-annotation-panel__item-number">#{item.number}</span>
                  <span className="reader-annotation-panel__item-label">
                    {getAnnotationLabel(item)}
                  </span>
                  <span className="reader-annotation-panel__item-page">p.{item.pageNumber}</span>
                  <span className="reader-annotation-panel__item-preview">
                    {getAnnotationPreview(item)}
                  </span>
                  <span className="reader-annotation-panel__item-note">
                    {getAnnotationNotePreview(item)}
                  </span>
                </button>
                <div className="reader-annotation-panel__item-actions">
                  <button
                    className="reader-annotation-panel__delete-button"
                    data-delete-annotation={item.id}
                    onClick={() => {
                      void onDeleteAnnotation(item);
                    }}
                    type="button"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
};
