interface ReaderAnnotationToolbarProps {
  isPenModeEnabled?: boolean;
  isReady: boolean;
  onFitWidth: () => void;
  onNextSearchHit?: () => void;
  onPreviousSearchHit?: () => void;
  onResetZoom: () => void;
  onTogglePenMode?: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  pageCount: number;
  paperTitle: string | null;
  searchHitNavigation?: {
    currentIndex: number;
    totalCount: number;
  } | null;
  statusLabel: string;
  zoomScale: number;
}

export const ReaderAnnotationToolbar = ({
  isPenModeEnabled = false,
  isReady,
  onFitWidth,
  onNextSearchHit,
  onPreviousSearchHit,
  onResetZoom,
  onTogglePenMode,
  onZoomIn,
  onZoomOut,
  pageCount,
  paperTitle,
  searchHitNavigation = null,
  statusLabel,
  zoomScale,
}: ReaderAnnotationToolbarProps) => {
  const zoomPercentage = Math.round(zoomScale * 100);

  return (
    <div className="reader-toolbar">
      <div className="reader-toolbar__summary">
        <strong className="reader-toolbar__title">
          {paperTitle ?? 'No paper selected'}
        </strong>
        <div className="reader-toolbar__meta">
          <span>{statusLabel}</span>
          {searchHitNavigation !== null ? (
            <span>
              Match {searchHitNavigation.currentIndex + 1} of {searchHitNavigation.totalCount}
            </span>
          ) : null}
          <span>{pageCount > 0 ? `${pageCount} pages` : 'Pages pending'}</span>
          <span>{zoomPercentage}%</span>
        </div>
      </div>
      <div className="reader-toolbar__actions">
        {searchHitNavigation !== null ? (
          <>
            <button
              className="reader-toolbar__button"
              disabled={!isReady}
              onClick={onPreviousSearchHit}
              title="Previous Match"
              type="button"
            >
              Previous Match
            </button>
            <button
              className="reader-toolbar__button"
              disabled={!isReady}
              onClick={onNextSearchHit}
              title="Next Match"
              type="button"
            >
              Next Match
            </button>
          </>
        ) : null}
        <button
          className="reader-toolbar__button"
          disabled={!isReady}
          onClick={onZoomOut}
          type="button"
        >
          Zoom Out
        </button>
        <button
          className="reader-toolbar__button"
          disabled={!isReady}
          onClick={onZoomIn}
          type="button"
        >
          Zoom In
        </button>
        <button
          className="reader-toolbar__button"
          disabled={!isReady}
          onClick={onFitWidth}
          type="button"
        >
          Fit Width
        </button>
        <button
          className="reader-toolbar__button"
          disabled={!isReady}
          onClick={onResetZoom}
          type="button"
        >
          Reset Zoom
        </button>
        {onTogglePenMode !== undefined ? (
          <button
            aria-pressed={isPenModeEnabled}
            className={`reader-toolbar__button${
              isPenModeEnabled ? ' reader-toolbar__button--active' : ''
            }`}
            disabled={!isReady}
            onClick={onTogglePenMode}
            type="button"
          >
            Pen
          </button>
        ) : null}
      </div>
    </div>
  );
};
