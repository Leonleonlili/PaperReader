import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  useMemo,
  useRef,
  useState,
} from 'react';

import type {
  ReaderAnnotationRect,
  ReaderInkAnnotationPoint,
  ReaderInkAnnotationRecord,
  ReaderTextAnnotationPresentationStyle,
  ReaderTextAnnotationRecord,
} from '../../../../shared/readerAnnotations';
import {
  getReaderTextAnnotationPresentationStyle,
} from '../../../../shared/readerAnnotations';

const PENDING_SELECTION_PREVIEW_COLOR = 'rgba(73, 128, 209, 0.22)';

export interface PendingTextSelectionState {
  anchorX: number;
  anchorY: number;
  color: string;
  pageNumber: number;
  rects: ReaderAnnotationRect[];
  selectedText: string;
}

export interface SelectedReaderAnnotationTarget {
  annotationId: string;
  kind: 'ink' | 'text';
  pageNumber: number;
}

interface PdfPageAnnotationOverlayProps {
  height: number;
  inkAnnotations: ReaderInkAnnotationRecord[];
  isPenModeEnabled: boolean;
  onCreateInkAnnotation: (points: ReaderInkAnnotationPoint[]) => void | Promise<void>;
  onCreateTextAnnotation: (
    presentationStyle: ReaderTextAnnotationPresentationStyle,
  ) => void | Promise<void>;
  onDeleteInkAnnotation: (annotationId: string) => void | Promise<void>;
  onDeleteTextAnnotation: (annotationId: string) => void | Promise<void>;
  onSelectionColorChange: (color: string) => void;
  onSelectAnnotation: (target: SelectedReaderAnnotationTarget | null) => void;
  onSelectionCancel: () => void;
  pageNumber: number;
  pendingSelection: PendingTextSelectionState | null;
  selectedAnnotation: SelectedReaderAnnotationTarget | null;
  textAnnotations: ReaderTextAnnotationRecord[];
  width: number;
}

const buildInkPath = (
  points: ReaderInkAnnotationPoint[],
  width: number,
  height: number,
): string => {
  return points
    .map((point, index) => {
      const command = index === 0 ? 'M' : 'L';
      return `${command} ${point.x * width} ${point.y * height}`;
    })
    .join(' ');
};

const HIGHLIGHT_COLOR_SWATCHES = [
  '#f6e27a',
  '#b7e4c7',
  '#93c5fd',
  '#f4b6c2',
] as const;

const TEXT_ANNOTATION_STYLE_OPTIONS: Array<{
  label: string;
  presentationStyle: ReaderTextAnnotationPresentationStyle;
}> = [
  {
    label: 'Highlight',
    presentationStyle: 'highlight',
  },
  {
    label: 'Underline',
    presentationStyle: 'underline',
  },
  {
    label: 'Wavy Underline',
    presentationStyle: 'squiggle',
  },
];

const withAlpha = (color: string, alpha: number): string => {
  const normalizedColor = color.trim();

  if (/^#[0-9a-f]{6}$/i.test(normalizedColor)) {
    const red = Number.parseInt(normalizedColor.slice(1, 3), 16);
    const green = Number.parseInt(normalizedColor.slice(3, 5), 16);
    const blue = Number.parseInt(normalizedColor.slice(5, 7), 16);

    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }

  return normalizedColor;
};

const createTextMenuAnchor = (
  annotation: ReaderTextAnnotationRecord,
): { left: number; top: number } | null => {
  const firstRect = annotation.rects[0];

  if (firstRect === undefined) {
    return null;
  }

  return {
    left: firstRect.x + firstRect.width / 2,
    top: Math.max(0, firstRect.y - 0.04),
  };
};

const createInkMenuAnchor = (
  annotation: ReaderInkAnnotationRecord,
): { left: number; top: number } | null => {
  if (annotation.points.length === 0) {
    return null;
  }

  const xValues = annotation.points.map((point) => point.x);
  const yValues = annotation.points.map((point) => point.y);

  return {
    left: (Math.min(...xValues) + Math.max(...xValues)) / 2,
    top: Math.max(0, Math.min(...yValues) - 0.04),
  };
};

const buildSquiggleUnderlineBackground = (color: string): string => {
  const encodedSvg = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="6" viewBox="0 0 12 6"><path d="M0 4 Q 1.5 0 3 4 T 6 4 T 9 4 T 12 4" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  );

  return `url("data:image/svg+xml,${encodedSvg}")`;
};

const getTextAnnotationButtonClassName = (
  annotation: ReaderTextAnnotationRecord,
  isSelected: boolean,
): string => {
  const presentationStyle = getReaderTextAnnotationPresentationStyle(annotation);

  return `pdfjs-annotation pdfjs-annotation--text pdfjs-annotation--text-${presentationStyle}${
    isSelected ? ' pdfjs-annotation--selected' : ''
  }`;
};

const getTextAnnotationButtonStyle = ({
  annotation,
  height,
  rect,
  width,
}: {
  annotation: ReaderTextAnnotationRecord;
  height: number;
  rect: ReaderAnnotationRect;
  width: number;
}): CSSProperties => {
  const presentationStyle = getReaderTextAnnotationPresentationStyle(annotation);
  const baseStyle = {
    height: `${rect.height * height}px`,
    left: `${rect.x * width}px`,
    top: `${rect.y * height}px`,
    width: `${rect.width * width}px`,
  };

  if (presentationStyle === 'underline') {
    return {
      ...baseStyle,
      boxShadow: `inset 0 -2px 0 ${annotation.color}`,
    };
  }

  if (presentationStyle === 'squiggle') {
    return {
      ...baseStyle,
      backgroundImage: buildSquiggleUnderlineBackground(annotation.color),
      backgroundPosition: 'left bottom',
      backgroundRepeat: 'repeat-x',
      backgroundSize: '12px 6px',
    };
  }

  return {
    ...baseStyle,
    backgroundColor: withAlpha(annotation.color, 0.42),
  };
};

export const PdfPageAnnotationOverlay = ({
  height,
  inkAnnotations,
  isPenModeEnabled,
  onCreateInkAnnotation,
  onCreateTextAnnotation,
  onDeleteInkAnnotation,
  onDeleteTextAnnotation,
  onSelectionColorChange,
  onSelectAnnotation,
  onSelectionCancel,
  pageNumber,
  pendingSelection,
  selectedAnnotation,
  textAnnotations,
  width,
}: PdfPageAnnotationOverlayProps) => {
  const draftInkPointsRef = useRef<ReaderInkAnnotationPoint[]>([]);
  const isDrawingInkRef = useRef(false);
  const [draftInkPoints, setDraftInkPoints] = useState<ReaderInkAnnotationPoint[]>([]);
  const stopMenuEventPropagation = (
    event: ReactMouseEvent<HTMLDivElement | HTMLButtonElement | SVGPathElement>,
  ) => {
    event.stopPropagation();
  };

  const toNormalizedPoint = (
    clientX: number,
    clientY: number,
    currentTarget: HTMLDivElement,
  ): ReaderInkAnnotationPoint | null => {
    const bounds = currentTarget.getBoundingClientRect();

    if (bounds.width <= 0 || bounds.height <= 0) {
      return null;
    }

    return {
      x: Number(((clientX - bounds.left) / bounds.width).toFixed(4)),
      y: Number(((clientY - bounds.top) / bounds.height).toFixed(4)),
    };
  };

  const draftInkPath = useMemo(() => {
    if (draftInkPoints.length < 2) {
      return null;
    }

    return buildInkPath(draftInkPoints, width, height);
  }, [draftInkPoints, height, width]);

  const selectedTextAnnotation =
    selectedAnnotation?.kind === 'text' && selectedAnnotation.pageNumber === pageNumber
      ? textAnnotations.find(
          (annotation) => annotation.id === selectedAnnotation.annotationId,
        ) ?? null
      : null;
  const selectedInkAnnotation =
    selectedAnnotation?.kind === 'ink' && selectedAnnotation.pageNumber === pageNumber
      ? inkAnnotations.find(
          (annotation) => annotation.id === selectedAnnotation.annotationId,
        ) ?? null
      : null;
  const selectedTextMenuAnchor =
    selectedTextAnnotation === null
      ? null
      : createTextMenuAnchor(selectedTextAnnotation);
  const selectedInkMenuAnchor =
    selectedInkAnnotation === null
      ? null
      : createInkMenuAnchor(selectedInkAnnotation);

  return (
    <div
      className={`pdfjs-page__annotation-overlay${
        isPenModeEnabled ? ' pdfjs-page__annotation-overlay--pen' : ''
      }`}
      onMouseDown={(event) => {
        if (!isPenModeEnabled) {
          return;
        }

        const nextPoint = toNormalizedPoint(
          event.clientX,
          event.clientY,
          event.currentTarget,
        );

        if (nextPoint === null) {
          return;
        }

        isDrawingInkRef.current = true;
        draftInkPointsRef.current = [nextPoint];
        setDraftInkPoints([nextPoint]);
        onSelectAnnotation(null);
      }}
      onMouseLeave={() => {
        if (!isDrawingInkRef.current) {
          return;
        }

        isDrawingInkRef.current = false;
        draftInkPointsRef.current = [];
        setDraftInkPoints([]);
      }}
      onMouseMove={(event) => {
        if (!isDrawingInkRef.current || !isPenModeEnabled) {
          return;
        }

        const nextPoint = toNormalizedPoint(
          event.clientX,
          event.clientY,
          event.currentTarget,
        );

        if (nextPoint === null) {
          return;
        }

        const nextPoints = [...draftInkPointsRef.current, nextPoint];
        draftInkPointsRef.current = nextPoints;
        setDraftInkPoints(nextPoints);
      }}
      onMouseUp={async (event) => {
        if (!isDrawingInkRef.current || !isPenModeEnabled) {
          return;
        }

        const nextPoint = toNormalizedPoint(
          event.clientX,
          event.clientY,
          event.currentTarget,
        );
        const completedPoints =
          nextPoint === null
            ? draftInkPointsRef.current
            : [...draftInkPointsRef.current, nextPoint];

        isDrawingInkRef.current = false;
        draftInkPointsRef.current = [];
        setDraftInkPoints([]);

        if (completedPoints.length < 2) {
          return;
        }

        await onCreateInkAnnotation(completedPoints);
      }}
    >
      {pendingSelection?.rects.map((rect, rectIndex) => (
        <div
          className="pdfjs-annotation--pending-text"
          key={`pending-${pageNumber}-${rectIndex}`}
          style={{
            backgroundColor: PENDING_SELECTION_PREVIEW_COLOR,
            height: `${rect.height * height}px`,
            left: `${rect.x * width}px`,
            top: `${rect.y * height}px`,
            width: `${rect.width * width}px`,
          }}
        />
      ))}
      {textAnnotations.flatMap((annotation) => {
        return annotation.rects.map((rect, rectIndex) => (
          <button
            className={getTextAnnotationButtonClassName(
              annotation,
              selectedTextAnnotation?.id === annotation.id,
            )}
            key={`${annotation.id}-${rectIndex}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onSelectAnnotation({
                annotationId: annotation.id,
                kind: 'text',
                pageNumber,
              });
            }}
            onMouseDown={stopMenuEventPropagation}
            onMouseUp={stopMenuEventPropagation}
            style={getTextAnnotationButtonStyle({
              annotation,
              height,
              rect,
              width,
            })}
            title={annotation.selectedText}
            type="button"
          />
        ));
      })}
      <svg className="pdfjs-page__annotation-svg" height={height} width={width}>
        {inkAnnotations.map((annotation) => (
          <path
            className={`pdfjs-annotation pdfjs-annotation--ink${
              selectedInkAnnotation?.id === annotation.id
                ? ' pdfjs-annotation--selected'
                : ''
            }`}
            d={buildInkPath(annotation.points, width, height)}
            key={annotation.id}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onSelectAnnotation({
                annotationId: annotation.id,
                kind: 'ink',
                pageNumber,
              });
            }}
            onMouseDown={stopMenuEventPropagation}
            onMouseUp={stopMenuEventPropagation}
            stroke={annotation.color}
            strokeWidth={annotation.strokeWidth}
          />
        ))}
        {draftInkPath !== null ? (
          <path
            className="pdfjs-annotation pdfjs-annotation--ink-draft"
            d={draftInkPath}
            stroke="#2b6cb0"
            strokeWidth={4}
          />
        ) : null}
      </svg>
      {pendingSelection !== null ? (
        <div
          className="pdfjs-selection-menu"
          onClick={stopMenuEventPropagation}
          onMouseDown={stopMenuEventPropagation}
          onMouseUp={stopMenuEventPropagation}
          style={{
            left: `${pendingSelection.anchorX * width}px`,
            top: `${pendingSelection.anchorY * height}px`,
          }}
        >
          <div className="pdfjs-selection-menu__palette">
            {HIGHLIGHT_COLOR_SWATCHES.map((color) => (
              <button
                aria-label={`Choose highlight color ${color}`}
                className={`pdfjs-selection-menu__color${
                  pendingSelection.color === color
                    ? ' pdfjs-selection-menu__color--selected'
                    : ''
                }`}
                data-highlight-color={color}
                key={color}
                onClick={() => {
                  onSelectionColorChange(color);
                }}
                style={{
                  backgroundColor: color,
                }}
                type="button"
              />
            ))}
          </div>
          <div className="pdfjs-selection-menu__actions">
            {TEXT_ANNOTATION_STYLE_OPTIONS.map((styleOption) => (
              <button
                key={styleOption.presentationStyle}
                onClick={() => {
                  void onCreateTextAnnotation(styleOption.presentationStyle);
                }}
                type="button"
              >
                {styleOption.label}
              </button>
            ))}
            <button onClick={onSelectionCancel} type="button">
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {selectedTextAnnotation !== null ? (
        <div
          className="pdfjs-annotation-menu"
          onClick={stopMenuEventPropagation}
          onMouseDown={stopMenuEventPropagation}
          onMouseUp={stopMenuEventPropagation}
          style={{
            left: `${(selectedTextMenuAnchor?.left ?? 0.5) * width}px`,
            top: `${(selectedTextMenuAnchor?.top ?? 0) * height}px`,
          }}
        >
          <button
            onClick={() => {
              void onDeleteTextAnnotation(selectedTextAnnotation.id);
            }}
            type="button"
          >
            Delete Highlight
          </button>
        </div>
      ) : null}
      {selectedInkAnnotation !== null ? (
        <div
          className="pdfjs-annotation-menu"
          onClick={stopMenuEventPropagation}
          onMouseDown={stopMenuEventPropagation}
          onMouseUp={stopMenuEventPropagation}
          style={{
            left: `${(selectedInkMenuAnchor?.left ?? 0.5) * width}px`,
            top: `${(selectedInkMenuAnchor?.top ?? 0) * height}px`,
          }}
        >
          <button
            onClick={() => {
              void onDeleteInkAnnotation(selectedInkAnnotation.id);
            }}
            type="button"
          >
            Delete Ink
          </button>
        </div>
      ) : null}
    </div>
  );
};
