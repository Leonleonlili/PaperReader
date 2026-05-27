import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';

import type {
  CreateReaderInkAnnotationInput,
  CreateReaderTextAnnotationInput,
  DeleteReaderInkAnnotationInput,
  DeleteReaderTextAnnotationInput,
  ListReaderAnnotationsInput,
  ReaderAnnotationRect,
  ReaderAnnotationPageSnapshot,
  ReaderAnnotationSnapshot,
  ReaderInkAnnotationPoint,
  ReaderInkAnnotationRecord,
  ReaderTextAnnotationPresentationStyle,
  ReaderTextAnnotationRecord,
} from '../../../../shared/readerAnnotations';
import {
  loadPdfJs,
  type PdfJsDisplayModule,
} from './pdfjs';
import * as searchAnchorLayoutModule from './searchAnchorLayout';
import {
  PdfPageAnnotationOverlay,
  type PendingTextSelectionState,
  type SelectedReaderAnnotationTarget,
} from './PdfPageAnnotationOverlay';
import { PdfPageCanvas } from './PdfPageCanvas';
import { PdfPageTextLayer } from './PdfPageTextLayer';

type PdfJsPageViewport = import('pdfjs-dist').PageViewport;
type PdfJsTextContent = import('pdfjs-dist/types/src/display/api').TextContent;

type PdfJsPageLike = {
  getTextContent: () => Promise<PdfJsTextContent>;
  getViewport: (input: { scale: number }) => PdfJsPageViewport;
  render: (input: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfJsPageViewport;
  }) => {
    cancel?: () => void;
    promise: Promise<void>;
  };
};

type PdfJsDocumentLike = {
  getPage: (pageNumber: number) => Promise<PdfJsPageLike>;
  numPages: number;
};

export interface ReaderAnnotationApi {
  createInkAnnotation: (
    input: CreateReaderInkAnnotationInput,
  ) => Promise<ReaderInkAnnotationRecord>;
  createTextAnnotation: (
    input: CreateReaderTextAnnotationInput,
  ) => Promise<ReaderTextAnnotationRecord>;
  deleteInkAnnotation: (input: DeleteReaderInkAnnotationInput) => Promise<void>;
  deleteTextAnnotation: (input: DeleteReaderTextAnnotationInput) => Promise<void>;
  listForPaper: (input: ListReaderAnnotationsInput) => Promise<ReaderAnnotationSnapshot>;
}

export interface PdfJsPageRenderModel {
  baseViewport: PdfJsPageViewport;
  page: PdfJsPageLike;
  pageNumber: number;
  pdfJsModule: Pick<PdfJsDisplayModule, 'TextLayer'>;
  viewport: PdfJsPageViewport;
}

export interface PdfJsDocumentStateSnapshot {
  errorMessage: string | null;
  pageCount: number;
  renderedPageCount: number;
  status: 'idle' | 'loading' | 'rendering' | 'ready' | 'error';
}

export interface FocusedReaderAnnotationTarget {
  annotationId: string;
  kind: 'ink' | 'text';
  pageNumber: number;
  requestKey: number;
}

interface PdfJsDocumentViewProps {
  annotationApi?: ReaderAnnotationApi;
  annotationSnapshot?: ReaderAnnotationSnapshot | null;
  documentUrl: string;
  fitWidthRequestKey?: number;
  focusedAnnotationTarget?: FocusedReaderAnnotationTarget | null;
  isPenModeEnabled?: boolean;
  jumpTarget?: {
    anchorText: string | null;
    chunkIndex: number | null;
    pageNumber: number;
    requestKey: number;
    sourceKind: 'title' | 'chunk';
    sourceRefId: string;
  } | null;
  loadPdfJsModule?: () => Promise<Pick<PdfJsDisplayModule, 'TextLayer' | 'getDocument'>>;
  onAnnotationSnapshotChange?: React.Dispatch<
    React.SetStateAction<ReaderAnnotationSnapshot | null>
  >;
  onDocumentStateChange?: (state: PdfJsDocumentStateSnapshot) => void;
  onFitWidthScaleRequest?: (scale: number) => void;
  onSelectionChange?: (selection: {
    pageNumber: number | null;
    selectedText: string;
  } | null) => void;
  onSelectedAnnotationChange?: (target: SelectedReaderAnnotationTarget | null) => void;
  paperId?: string | null;
  selectedAnnotationTarget?: SelectedReaderAnnotationTarget | null;
  zoomScale: number;
}

const createIdleState = (): PdfJsDocumentStateSnapshot => ({
  errorMessage: null,
  pageCount: 0,
  renderedPageCount: 0,
  status: 'idle',
});

const clampSelectionRectToSurface = (
  rect: DOMRect,
  surfaceBounds: DOMRect,
): DOMRect | null => {
  const left = Math.max(rect.left, surfaceBounds.left);
  const right = Math.min(rect.right, surfaceBounds.right);
  const top = Math.max(rect.top, surfaceBounds.top);
  const bottom = Math.min(rect.bottom, surfaceBounds.bottom);

  if (right <= left || bottom <= top) {
    return null;
  }

  return {
    ...rect,
    bottom,
    height: bottom - top,
    left,
    right,
    top,
    width: right - left,
  };
};

const DEFAULT_TEXT_HIGHLIGHT_COLOR = '#f6e27a';
const SEARCH_ANCHOR_VERTICAL_EXPANSION_RATIO = 0.14;
const SEARCH_ANCHOR_VERTICAL_SHIFT_RATIO = 0.08;
const MIN_SAME_LINE_HORIZONTAL_GAP_PX = 28;
const MAX_SAME_LINE_HORIZONTAL_GAP_RATIO = 0.25;
const MAX_SAME_LINE_HORIZONTAL_GAP_LINE_HEIGHT_MULTIPLIER = 5.5;

interface RectLineGroup {
  rects: DOMRect[];
  bottom: number;
  centerY: number;
  top: number;
}

const getRectHeight = (rect: DOMRect): number => rect.bottom - rect.top;

const getRectCenterY = (rect: DOMRect): number => (rect.top + rect.bottom) / 2;

const getLineCenterY = (lineGroup: RectLineGroup): number => lineGroup.centerY;

const getMedian = (values: number[]): number => {
  if (values.length === 0) {
    return 0;
  }

  const sortedValues = [...values].sort((leftValue, rightValue) => leftValue - rightValue);
  const midpoint = Math.floor(sortedValues.length / 2);

  if (sortedValues.length % 2 === 1) {
    return sortedValues[midpoint] ?? 0;
  }

  return ((sortedValues[midpoint - 1] ?? 0) + (sortedValues[midpoint] ?? 0)) / 2;
};

const getVerticalOverlapPx = (leftRect: DOMRect, rightRect: DOMRect): number => {
  return Math.min(leftRect.bottom, rightRect.bottom) - Math.max(leftRect.top, rightRect.top);
};

const clampNormalizedRectValue = (value: number): number => {
  return Math.min(1, Math.max(0, value));
};

const normalizeSearchAnchorRectForDisplay = (
  rect: ReaderAnnotationRect,
): ReaderAnnotationRect => {
  const verticalShift = rect.height * SEARCH_ANCHOR_VERTICAL_SHIFT_RATIO;
  const verticalExpansion = rect.height * SEARCH_ANCHOR_VERTICAL_EXPANSION_RATIO;
  const nextTop = clampNormalizedRectValue(rect.y + verticalShift);
  const nextBottom = clampNormalizedRectValue(
    rect.y + rect.height + verticalShift + verticalExpansion,
  );

  return {
    ...rect,
    height: Math.max(0, nextBottom - nextTop),
    y: nextTop,
  };
};

const centerSearchAnchorInView = ({
  container,
  pageElement,
  pageViewportHeight,
  rects,
}: {
  container: HTMLDivElement | null;
  pageElement: HTMLElement | undefined;
  pageViewportHeight: number;
  rects: ReaderAnnotationRect[];
}): boolean => {
  if (
    container === null ||
    pageElement === undefined ||
    rects.length === 0 ||
    container.clientHeight <= 0 ||
    pageViewportHeight <= 0
  ) {
    return false;
  }

  const highlightTopPx = Math.min(...rects.map((rect) => rect.y * pageViewportHeight));
  const highlightBottomPx = Math.max(
    ...rects.map((rect) => (rect.y + rect.height) * pageViewportHeight),
  );
  const highlightCenterPx = (highlightTopPx + highlightBottomPx) / 2;
  const nextScrollTop = Math.max(
    0,
    pageElement.offsetTop + highlightCenterPx - container.clientHeight / 2,
  );

  container.scrollTo({
    behavior: 'smooth',
    top: nextScrollTop,
  });

  return true;
};

const centerInkAnnotationInView = ({
  annotation,
  container,
  pageElement,
  pageViewportHeight,
  pageViewportWidth,
}: {
  annotation: ReaderInkAnnotationRecord;
  container: HTMLDivElement | null;
  pageElement: HTMLElement | undefined;
  pageViewportHeight: number;
  pageViewportWidth: number;
}): boolean => {
  if (
    container === null ||
    pageElement === undefined ||
    annotation.points.length === 0 ||
    container.clientHeight <= 0 ||
    container.clientWidth <= 0 ||
    pageViewportHeight <= 0 ||
    pageViewportWidth <= 0
  ) {
    return false;
  }

  const xValues = annotation.points.map((point) => point.x * pageViewportWidth);
  const yValues = annotation.points.map((point) => point.y * pageViewportHeight);
  const centerX = (Math.min(...xValues) + Math.max(...xValues)) / 2;
  const centerY = (Math.min(...yValues) + Math.max(...yValues)) / 2;
  const nextScrollLeft = Math.max(
    0,
    pageElement.offsetLeft + centerX - container.clientWidth / 2,
  );
  const nextScrollTop = Math.max(
    0,
    pageElement.offsetTop + centerY - container.clientHeight / 2,
  );

  container.scrollTo({
    behavior: 'smooth',
    left: nextScrollLeft,
    top: nextScrollTop,
  });

  return true;
};

const getRectLineCompatibilityScore = (
  existingLine: RectLineGroup,
  nextRect: DOMRect,
): number | null => {
  const lineHeight = existingLine.bottom - existingLine.top;
  const nextRectHeight = getRectHeight(nextRect);
  const minimumComparableHeight = Math.min(lineHeight, nextRectHeight);
  const verticalOverlapPx = Math.max(
    0,
    getVerticalOverlapPx(
      {
        ...nextRect,
        bottom: existingLine.bottom,
        height: lineHeight,
        top: existingLine.top,
      },
      nextRect,
    ),
  );
  const verticalOverlapRatio =
    minimumComparableHeight <= 0 ? 0 : verticalOverlapPx / minimumComparableHeight;
  const centerDeltaPx = Math.abs(getLineCenterY(existingLine) - getRectCenterY(nextRect));
  const allowedCenterDeltaPx = Math.max(8, Math.max(lineHeight, nextRectHeight) * 0.72);

  if (verticalOverlapRatio < 0.45 && centerDeltaPx > allowedCenterDeltaPx) {
    return null;
  }

  return verticalOverlapRatio * 1000 - centerDeltaPx;
};

const findBestMatchingLineGroup = (
  lineGroups: RectLineGroup[],
  nextRect: DOMRect,
): RectLineGroup | null => {
  let bestMatch: { group: RectLineGroup; score: number } | null = null;

  lineGroups.forEach((lineGroup) => {
    const compatibilityScore = getRectLineCompatibilityScore(lineGroup, nextRect);

    if (compatibilityScore === null) {
      return;
    }

    if (bestMatch === null || compatibilityScore > bestMatch.score) {
      bestMatch = {
        group: lineGroup,
        score: compatibilityScore,
      };
    }
  });

  return bestMatch?.group ?? null;
};

const lineGroupsOverlap = (
  leftGroup: RectLineGroup | undefined,
  rightGroup: RectLineGroup | undefined,
): boolean => {
  if (leftGroup === undefined || rightGroup === undefined) {
    return false;
  }

  return leftGroup.bottom > rightGroup.top && rightGroup.bottom > leftGroup.top;
};

const mergeAdjacentSelectionRects = (
  rects: DOMRect[],
  surfaceWidth: number,
): DOMRect[] => {
  if (rects.length <= 1) {
    return rects;
  }

  const sortedRects = [...rects].sort((leftRect, rightRect) => {
    if (Math.abs(leftRect.top - rightRect.top) > 2) {
      return leftRect.top - rightRect.top;
    }

    return leftRect.left - rightRect.left;
  });

  const lineGroups = sortedRects.reduce<RectLineGroup[]>((groups, rect) => {
    const matchingGroup = findBestMatchingLineGroup(groups, rect);

    if (matchingGroup === null) {
      groups.push({
        bottom: rect.bottom,
        centerY: getRectCenterY(rect),
        rects: [rect],
        top: rect.top,
      });
      return groups;
    }

    matchingGroup.rects.push(rect);
    matchingGroup.top = Math.min(matchingGroup.top, rect.top);
    matchingGroup.bottom = Math.max(matchingGroup.bottom, rect.bottom);
    matchingGroup.centerY = getMedian(
      matchingGroup.rects.map((lineRect) => getRectCenterY(lineRect)),
    );
    return groups;
  }, []).sort((leftGroup, rightGroup) => leftGroup.top - rightGroup.top);

  return lineGroups.flatMap((lineGroup, lineIndex) => {
    const sortedLineRects = [...lineGroup.rects].sort(
      (leftRect, rightRect) => leftRect.left - rightRect.left,
    );
    const shouldTrimLineBand =
      lineGroupsOverlap(lineGroups[lineIndex - 1], lineGroup) ||
      lineGroupsOverlap(lineGroup, lineGroups[lineIndex + 1]);

    const mergedLineRects = sortedLineRects.reduce<DOMRect[]>((mergedRects, rect) => {
      const previousRect = mergedRects[mergedRects.length - 1];

      if (previousRect === undefined) {
        mergedRects.push(rect);
        return mergedRects;
      }

      const lineHeight = Math.max(lineGroup.bottom - lineGroup.top, rect.height);
      const allowedGapPx = Math.min(
        surfaceWidth * MAX_SAME_LINE_HORIZONTAL_GAP_RATIO,
        Math.max(
          MIN_SAME_LINE_HORIZONTAL_GAP_PX,
          lineHeight * MAX_SAME_LINE_HORIZONTAL_GAP_LINE_HEIGHT_MULTIPLIER,
        ),
      );
      const gapWithinMergeRange = rect.left - previousRect.right <= allowedGapPx;

      if (!gapWithinMergeRange) {
        mergedRects.push(rect);
        return mergedRects;
      }

      const left = Math.min(previousRect.left, rect.left);
      const right = Math.max(previousRect.right, rect.right);
      const top = Math.min(previousRect.top, rect.top);
      const bottom = Math.max(previousRect.bottom, rect.bottom);

      mergedRects[mergedRects.length - 1] = {
        ...previousRect,
        bottom,
        height: bottom - top,
        left,
        right,
        top,
        width: right - left,
      };

      return mergedRects;
    }, []);

    if (!shouldTrimLineBand) {
      return mergedLineRects;
    }

    const previousLineGroup = lineGroups[lineIndex - 1];
    const nextLineGroup = lineGroups[lineIndex + 1];
    const overlapsPreviousLine =
      previousLineGroup !== undefined && lineGroupsOverlap(previousLineGroup, lineGroup);
    const overlapsNextLine =
      nextLineGroup !== undefined && lineGroupsOverlap(lineGroup, nextLineGroup);
    const upperTrimBoundary = overlapsPreviousLine
      ? (getLineCenterY(previousLineGroup) + getLineCenterY(lineGroup)) / 2
      : Number.NEGATIVE_INFINITY;
    const lowerTrimBoundary = overlapsNextLine
      ? (getLineCenterY(lineGroup) + getLineCenterY(nextLineGroup)) / 2
      : Number.POSITIVE_INFINITY;

    return mergedLineRects.map((rect) => {
      const trimmedTop = Math.max(rect.top, upperTrimBoundary);
      const trimmedBottom = Math.min(rect.bottom, lowerTrimBoundary);
      const trimmedHeight = trimmedBottom - trimmedTop;

      if (trimmedHeight >= 1) {
        return {
          ...rect,
          bottom: trimmedBottom,
          height: trimmedHeight,
          top: trimmedTop,
        };
      }

      const lineCenterY = Math.min(
        rect.bottom - 0.5,
        Math.max(rect.top + 0.5, getLineCenterY(lineGroup)),
      );

      return {
        ...rect,
        bottom: lineCenterY + 0.5,
        height: 1,
        top: lineCenterY - 0.5,
      };
    });
  });
};

export const PdfJsDocumentView = ({
  annotationApi,
  annotationSnapshot: controlledAnnotationSnapshot,
  documentUrl,
  fitWidthRequestKey = 0,
  focusedAnnotationTarget = null,
  isPenModeEnabled = false,
  jumpTarget = null,
  loadPdfJsModule = loadPdfJs,
  onAnnotationSnapshotChange,
  onDocumentStateChange,
  onFitWidthScaleRequest,
  onSelectionChange,
  onSelectedAnnotationChange,
  paperId = null,
  selectedAnnotationTarget: controlledSelectedAnnotation = undefined,
  zoomScale,
}: PdfJsDocumentViewProps) => {
  const searchAnchorLayout =
    'default' in searchAnchorLayoutModule &&
    typeof searchAnchorLayoutModule.default === 'object' &&
    searchAnchorLayoutModule.default !== null
      ? searchAnchorLayoutModule.default
      : searchAnchorLayoutModule;
  const documentContainerRef = useRef<HTMLDivElement | null>(null);
  const lastHandledFitWidthRequestKeyRef = useRef<number | null>(null);
  const lastHandledAnnotationFocusRequestKeyRef = useRef<number | null>(null);
  const lastHandledJumpRequestKeyRef = useRef<number | null>(null);
  const pageElementMapRef = useRef(new Map<number, HTMLElement>());
  const pendingSearchAnchorCenterRef = useRef<{
    pageNumber: number;
    rects: ReaderAnnotationRect[];
    requestKey: number;
  } | null>(null);
  const [documentState, setDocumentState] = useState<PdfJsDocumentStateSnapshot>(
    () => createIdleState(),
  );
  const [pageModels, setPageModels] = useState<PdfJsPageRenderModel[]>([]);
  const [annotationErrorMessage, setAnnotationErrorMessage] = useState<string | null>(
    null,
  );
  const [annotationSnapshot, setAnnotationSnapshot] =
    useState<ReaderAnnotationSnapshot | null>(null);
  const [pendingSelection, setPendingSelection] = useState<PendingTextSelectionState | null>(
    null,
  );
  const [selectedAnnotation, setSelectedAnnotation] =
    useState<SelectedReaderAnnotationTarget | null>(null);
  const [searchAnchorHighlight, setSearchAnchorHighlight] = useState<{
    pageNumber: number;
    rects: ReaderAnnotationRect[];
    requestKey: number;
  } | null>(null);

  const resolveAnnotationApi = (): ReaderAnnotationApi | null => {
    if (annotationApi !== undefined) {
      return annotationApi;
    }

    if (typeof window === 'undefined') {
      return null;
    }

    return window.paperReader?.readerAnnotations ?? null;
  };

  const clearDomSelection = (): void => {
    if (typeof window === 'undefined') {
      return;
    }

    window.getSelection?.()?.removeAllRanges();
  };

  const clearSearchAnchorHighlight = (): void => {
    setSearchAnchorHighlight(null);
  };
  const isAnnotationSnapshotControlled = controlledAnnotationSnapshot !== undefined;
  const currentAnnotationSnapshot = isAnnotationSnapshotControlled
    ? controlledAnnotationSnapshot
    : annotationSnapshot;
  const currentSelectedAnnotation =
    controlledSelectedAnnotation !== undefined
      ? controlledSelectedAnnotation
      : selectedAnnotation;
  const { buildPageParagraphAnchors, findParagraphAnchor } = searchAnchorLayout as {
    buildPageParagraphAnchors: typeof searchAnchorLayoutModule.buildPageParagraphAnchors;
    findParagraphAnchor: typeof searchAnchorLayoutModule.findParagraphAnchor;
  };

  const updateAnnotationSnapshot = (
    updater: React.SetStateAction<ReaderAnnotationSnapshot | null>,
  ): void => {
    if (onAnnotationSnapshotChange !== undefined) {
      onAnnotationSnapshotChange(updater);
      return;
    }

    setAnnotationSnapshot(updater);
  };

  const setSelectedAnnotationState = (
    nextTarget: SelectedReaderAnnotationTarget | null,
  ): void => {
    const resolvedTarget =
      nextTarget !== null &&
      currentSelectedAnnotation !== null &&
      currentSelectedAnnotation.annotationId === nextTarget.annotationId &&
      currentSelectedAnnotation.kind === nextTarget.kind &&
      currentSelectedAnnotation.pageNumber === nextTarget.pageNumber
        ? null
        : nextTarget;

    if (onSelectedAnnotationChange !== undefined) {
      onSelectedAnnotationChange(resolvedTarget);
      return;
    }

    setSelectedAnnotation(resolvedTarget);
  };

  const upsertTextAnnotation = (annotation: ReaderTextAnnotationRecord): void => {
    updateAnnotationSnapshot((currentSnapshot) => {
      const nextSnapshot: ReaderAnnotationSnapshot = currentSnapshot ?? {
        pages: [],
        paperId: annotation.paperId,
      };
      const existingPage = nextSnapshot.pages.find(
        (page) => page.pageNumber === annotation.pageNumber,
      );

      if (existingPage === undefined) {
        return {
          ...nextSnapshot,
          pages: [
            ...nextSnapshot.pages,
            {
              inkAnnotations: [],
              pageNumber: annotation.pageNumber,
              textAnnotations: [annotation],
            },
          ].sort((leftPage, rightPage) => leftPage.pageNumber - rightPage.pageNumber),
        };
      }

      return {
        ...nextSnapshot,
        pages: nextSnapshot.pages.map((page) => {
          if (page.pageNumber !== annotation.pageNumber) {
            return page;
          }

          return {
            ...page,
            textAnnotations: [...page.textAnnotations, annotation],
          };
        }),
      };
    });
  };

  const upsertInkAnnotation = (annotation: ReaderInkAnnotationRecord): void => {
    updateAnnotationSnapshot((currentSnapshot) => {
      const nextSnapshot: ReaderAnnotationSnapshot = currentSnapshot ?? {
        pages: [],
        paperId: annotation.paperId,
      };
      const existingPage = nextSnapshot.pages.find(
        (page) => page.pageNumber === annotation.pageNumber,
      );

      if (existingPage === undefined) {
        return {
          ...nextSnapshot,
          pages: [
            ...nextSnapshot.pages,
            {
              inkAnnotations: [annotation],
              pageNumber: annotation.pageNumber,
              textAnnotations: [],
            },
          ].sort((leftPage, rightPage) => leftPage.pageNumber - rightPage.pageNumber),
        };
      }

      return {
        ...nextSnapshot,
        pages: nextSnapshot.pages.map((page) => {
          if (page.pageNumber !== annotation.pageNumber) {
            return page;
          }

          return {
            ...page,
            inkAnnotations: [...page.inkAnnotations, annotation],
          };
        }),
      };
    });
  };

  const removeAnnotation = (
    annotationId: string,
    kind: 'ink' | 'text',
    pageNumber: number,
  ): void => {
    updateAnnotationSnapshot((currentSnapshot) => {
      if (currentSnapshot === null) {
        return currentSnapshot;
      }

      return {
        ...currentSnapshot,
        pages: currentSnapshot.pages
          .map((page) => {
            if (page.pageNumber !== pageNumber) {
              return page;
            }

            return {
              ...page,
              inkAnnotations:
                kind === 'ink'
                  ? page.inkAnnotations.filter(
                      (annotation) => annotation.id !== annotationId,
                    )
                  : page.inkAnnotations,
              textAnnotations:
                kind === 'text'
                  ? page.textAnnotations.filter(
                      (annotation) => annotation.id !== annotationId,
                    )
                  : page.textAnnotations,
            };
          })
          .filter(
            (page) =>
              page.textAnnotations.length > 0 || page.inkAnnotations.length > 0,
          ),
      };
    });
  };

  const getPageAnnotations = (pageNumber: number): ReaderAnnotationPageSnapshot => {
    return (
      currentAnnotationSnapshot?.pages.find((page) => page.pageNumber === pageNumber) ?? {
        inkAnnotations: [],
        pageNumber,
        textAnnotations: [],
      }
    );
  };

  const createPendingSelectionFromPage = (
    pageNumber: number,
    surfaceElement: HTMLDivElement,
  ): PendingTextSelectionState | null => {
    if (typeof window === 'undefined') {
      return null;
    }

    const selection = window.getSelection?.();

    if (
      selection === undefined ||
      selection === null ||
      selection.isCollapsed ||
      selection.rangeCount === 0
    ) {
      return null;
    }

    const selectedText = selection.toString().trim();

    if (selectedText.length === 0) {
      return null;
    }

    const range = selection.getRangeAt(0) as {
      commonAncestorContainer: Node;
      getClientRects: () => ArrayLike<DOMRect>;
    };

    if (!surfaceElement.contains(range.commonAncestorContainer)) {
      return null;
    }

    const surfaceBounds = surfaceElement.getBoundingClientRect();

    if (surfaceBounds.width <= 0 || surfaceBounds.height <= 0) {
      return null;
    }

    const clientRects = Array.from(range.getClientRects())
      .map((rect) => clampSelectionRectToSurface(rect, surfaceBounds))
      .filter((rect): rect is DOMRect => rect !== null && rect.width > 0 && rect.height > 0);

    if (clientRects.length === 0) {
      return null;
    }

    const mergedClientRects = mergeAdjacentSelectionRects(
      clientRects,
      surfaceBounds.width,
    );

    const normalizedRects = mergedClientRects.map((rect) => ({
      height: Number((rect.height / surfaceBounds.height).toFixed(4)),
      width: Number((rect.width / surfaceBounds.width).toFixed(4)),
      x: Number(((rect.left - surfaceBounds.left) / surfaceBounds.width).toFixed(4)),
      y: Number(((rect.top - surfaceBounds.top) / surfaceBounds.height).toFixed(4)),
    }));
    const firstRect = mergedClientRects[0];

    return {
      anchorX: Number(
        (((firstRect.left - surfaceBounds.left) + firstRect.width / 2) /
          surfaceBounds.width).toFixed(4),
      ),
      anchorY: Number(
        Math.max(
          0,
          ((firstRect.top - surfaceBounds.top) / surfaceBounds.height) - 0.04,
        ).toFixed(4),
      ),
      color: DEFAULT_TEXT_HIGHLIGHT_COLOR,
      pageNumber,
      rects: normalizedRects,
      selectedText,
    };
  };

  useEffect(() => {
    let isActive = true;

    setDocumentState({
      errorMessage: null,
      pageCount: 0,
      renderedPageCount: 0,
      status: 'loading',
    });
    setPageModels([]);

    const loadDocument = async () => {
      try {
        const pdfJsModule = await loadPdfJsModule();
        const loadingTask = pdfJsModule.getDocument(documentUrl);
        const pdfDocument = (await loadingTask.promise) as PdfJsDocumentLike;
        const nextPageModels: PdfJsPageRenderModel[] = [];

        if (!isActive) {
          return;
        }

        setDocumentState({
          errorMessage: null,
          pageCount: pdfDocument.numPages,
          renderedPageCount: 0,
          status: 'rendering',
        });

        for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
          const page = await pdfDocument.getPage(pageNumber);
          const baseViewport = page.getViewport({
            scale: 1,
          });
          const viewport = page.getViewport({
            scale: zoomScale,
          });

          nextPageModels.push({
            baseViewport,
            page,
            pageNumber,
            pdfJsModule,
            viewport,
          });
        }

        if (!isActive) {
          return;
        }

        setPageModels(nextPageModels);
      } catch (error) {
        if (!isActive) {
          return;
        }

        setDocumentState({
          errorMessage: (error as Error).message,
          pageCount: 0,
          renderedPageCount: 0,
          status: 'error',
        });
      }
    };

    void loadDocument();

    return () => {
      isActive = false;
    };
  }, [documentUrl, loadPdfJsModule, zoomScale]);

  useEffect(() => {
    onDocumentStateChange?.(documentState);
  }, [documentState, onDocumentStateChange]);

  useEffect(() => {
    onSelectionChange?.(
      pendingSelection === null
        ? null
        : {
            pageNumber: pendingSelection.pageNumber,
            selectedText: pendingSelection.selectedText,
          },
    );
  }, [onSelectionChange, pendingSelection]);

  useEffect(() => {
    let isActive = true;
    const activeAnnotationApi = resolveAnnotationApi();

    if (isAnnotationSnapshotControlled) {
      setAnnotationErrorMessage(null);
      return () => {
        isActive = false;
      };
    }

    if (paperId === null || activeAnnotationApi === null) {
      updateAnnotationSnapshot(null);
      setAnnotationErrorMessage(null);
      return () => {
        isActive = false;
      };
    }

    activeAnnotationApi
      .listForPaper({ paperId })
      .then((snapshot) => {
        if (!isActive) {
          return;
        }

        updateAnnotationSnapshot(snapshot);
        setAnnotationErrorMessage(null);
      })
      .catch((error: Error) => {
        if (!isActive) {
          return;
        }

        updateAnnotationSnapshot({
          pages: [],
          paperId,
        });
        setAnnotationErrorMessage(`Unable to load annotations: ${error.message}`);
      });

    return () => {
      isActive = false;
    };
  }, [annotationApi, isAnnotationSnapshotControlled, paperId]);

  useEffect(() => {
    if (
      fitWidthRequestKey <= 0 ||
      pageModels.length === 0 ||
      lastHandledFitWidthRequestKeyRef.current === fitWidthRequestKey
    ) {
      return;
    }

    const containerWidth = documentContainerRef.current?.clientWidth ?? 0;
    const widestBasePageWidth = Math.max(
      ...pageModels.map((pageModel) => pageModel.baseViewport.width),
    );

    if (containerWidth <= 0 || widestBasePageWidth <= 0) {
      return;
    }

    lastHandledFitWidthRequestKeyRef.current = fitWidthRequestKey;
    onFitWidthScaleRequest?.(containerWidth / widestBasePageWidth);
  }, [fitWidthRequestKey, onFitWidthScaleRequest, pageModels]);

  useEffect(() => {
    if (jumpTarget === null || pageModels.length === 0) {
      return;
    }

    if (lastHandledJumpRequestKeyRef.current === jumpTarget.requestKey) {
      return;
    }

    let isActive = true;
    const targetPageElement = pageElementMapRef.current.get(jumpTarget.pageNumber);
    const targetPageModel = pageModels.find(
      (pageModel) => pageModel.pageNumber === jumpTarget.pageNumber,
    );

    lastHandledJumpRequestKeyRef.current = jumpTarget.requestKey;
    clearSearchAnchorHighlight();

    if (
      targetPageModel === undefined ||
      jumpTarget.sourceKind !== 'chunk' ||
      jumpTarget.anchorText === null
    ) {
      targetPageElement?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'start',
      });
      return () => {
        isActive = false;
      };
    }

    void buildPageParagraphAnchors({
      page: targetPageModel.page,
      pageHeight: targetPageModel.baseViewport.height,
      pageNumber: targetPageModel.pageNumber,
      pageWidth: targetPageModel.baseViewport.width,
    })
      .then((anchors) => {
        if (!isActive) {
          return;
        }

        const matchedAnchor = findParagraphAnchor({
          anchorText: jumpTarget.anchorText,
          anchors,
          chunkIndex: jumpTarget.chunkIndex,
        });

        if (matchedAnchor === null || matchedAnchor.rects.length === 0) {
          targetPageElement?.scrollIntoView?.({
            behavior: 'smooth',
            block: 'start',
          });
          return;
        }

        const displayRects = matchedAnchor.rects.map(normalizeSearchAnchorRectForDisplay);

        setSearchAnchorHighlight({
          pageNumber: matchedAnchor.pageNumber,
          rects: displayRects,
          requestKey: jumpTarget.requestKey,
        });
        pendingSearchAnchorCenterRef.current = {
          pageNumber: matchedAnchor.pageNumber,
          rects: displayRects,
          requestKey: jumpTarget.requestKey,
        };
      })
      .catch(() => {
        return undefined;
      });

    return () => {
      isActive = false;
    };
  }, [jumpTarget, pageModels]);

  useEffect(() => {
    const pendingCenter = pendingSearchAnchorCenterRef.current;

    if (
      searchAnchorHighlight === null ||
      pendingCenter === null ||
      pendingCenter.requestKey !== searchAnchorHighlight.requestKey
    ) {
      return;
    }

    const targetPageModel = pageModels.find(
      (pageModel) => pageModel.pageNumber === pendingCenter.pageNumber,
    );
    const targetPageElement = pageElementMapRef.current.get(pendingCenter.pageNumber);
    const documentContainer = documentContainerRef.current;

    if (
      targetPageModel === undefined ||
      targetPageElement === undefined ||
      documentContainer === null
    ) {
      return;
    }

    if (
      !centerSearchAnchorInView({
        container: documentContainer,
        pageElement: targetPageElement,
        pageViewportHeight: targetPageModel.viewport.height,
        rects: pendingCenter.rects,
      })
    ) {
      targetPageElement?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'start',
      });
    }

    pendingSearchAnchorCenterRef.current = null;
  }, [pageModels, searchAnchorHighlight]);

  useEffect(() => {
    if (
      focusedAnnotationTarget === null ||
      pageModels.length === 0 ||
      currentAnnotationSnapshot === null
    ) {
      return;
    }

    if (
      lastHandledAnnotationFocusRequestKeyRef.current ===
      focusedAnnotationTarget.requestKey
    ) {
      return;
    }

    const targetPageModel = pageModels.find(
      (pageModel) => pageModel.pageNumber === focusedAnnotationTarget.pageNumber,
    );
    const targetPageElement = pageElementMapRef.current.get(
      focusedAnnotationTarget.pageNumber,
    );
    const targetPage = currentAnnotationSnapshot.pages.find(
      (page) => page.pageNumber === focusedAnnotationTarget.pageNumber,
    );

    if (
      targetPageModel === undefined ||
      targetPageElement === undefined ||
      targetPage === undefined
    ) {
      return;
    }

    lastHandledAnnotationFocusRequestKeyRef.current =
      focusedAnnotationTarget.requestKey;

    if (focusedAnnotationTarget.kind === 'text') {
      const targetAnnotation = targetPage.textAnnotations.find(
        (annotation) => annotation.id === focusedAnnotationTarget.annotationId,
      );

      if (
        targetAnnotation === undefined ||
        !centerSearchAnchorInView({
          container: documentContainerRef.current,
          pageElement: targetPageElement,
          pageViewportHeight: targetPageModel.viewport.height,
          rects: targetAnnotation.rects,
        })
      ) {
        targetPageElement.scrollIntoView?.({
          behavior: 'smooth',
          block: 'start',
        });
      }

      return;
    }

    const targetAnnotation = targetPage.inkAnnotations.find(
      (annotation) => annotation.id === focusedAnnotationTarget.annotationId,
    );

    if (
      targetAnnotation === undefined ||
      !centerInkAnnotationInView({
        annotation: targetAnnotation,
        container: documentContainerRef.current,
        pageElement: targetPageElement,
        pageViewportHeight: targetPageModel.viewport.height,
        pageViewportWidth: targetPageModel.viewport.width,
      })
    ) {
      targetPageElement.scrollIntoView?.({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }, [currentAnnotationSnapshot, focusedAnnotationTarget, pageModels]);

  useEffect(() => {
    setPendingSelection(null);
    setSelectedAnnotationState(null);
  }, [documentUrl, isPenModeEnabled, paperId]);

  useEffect(() => {
    setPendingSelection(null);
  }, [zoomScale]);

  useEffect(() => {
    clearSearchAnchorHighlight();

    return () => {
      clearSearchAnchorHighlight();
    };
  }, [documentUrl, paperId]);

  const handlePageRendered = () => {
    setDocumentState((currentState) => {
      const nextRenderedPageCount = Math.min(
        currentState.renderedPageCount + 1,
        currentState.pageCount,
      );

      return {
        ...currentState,
        renderedPageCount: nextRenderedPageCount,
        status:
          nextRenderedPageCount === currentState.pageCount
            ? 'ready'
            : 'rendering',
      };
    });
  };

  const handlePageRenderError = (error: Error) => {
    setDocumentState((currentState) => ({
      ...currentState,
      errorMessage:
        currentState.errorMessage ?? `Unable to render a page: ${error.message}`,
    }));
  };

  const renderedPages = useMemo(() => {
    return pageModels.map((pageModel) => {
      const pageAnnotations = getPageAnnotations(pageModel.pageNumber);
      const pagePendingSelection =
        pendingSelection?.pageNumber === pageModel.pageNumber
          ? pendingSelection
          : null;
      const pageSearchAnchorHighlight =
        searchAnchorHighlight?.pageNumber === pageModel.pageNumber
          ? searchAnchorHighlight
          : null;
      const pageScaleFactor = pageModel.viewport.scale ?? zoomScale;
      const pageSurfaceStyle = {
        '--scale-factor': `${pageScaleFactor}`,
        '--scale-round-x': '1px',
        '--scale-round-y': '1px',
        '--total-scale-factor': 'calc(var(--scale-factor) * var(--user-unit))',
        '--user-unit': `${pageModel.viewport.userUnit ?? 1}`,
        height: `${pageModel.viewport.height}px`,
        width: `${pageModel.viewport.width}px`,
      } as CSSProperties;

      return (
        <article
          className="pdfjs-page"
          key={pageModel.pageNumber}
          ref={(element) => {
            if (element === null) {
              pageElementMapRef.current.delete(pageModel.pageNumber);
              return;
            }

            pageElementMapRef.current.set(pageModel.pageNumber, element);
          }}
        >
          <div
            className={`pdfjs-page__surface${
              isPenModeEnabled ? ' pdfjs-page__surface--pen' : ''
            }`}
            onMouseUp={(event) => {
              if (isPenModeEnabled) {
                return;
              }

              const interactionTarget = event.target as Element | null;

              if (
                interactionTarget?.closest(
                  '.pdfjs-selection-menu, .pdfjs-annotation-menu, .pdfjs-annotation',
                ) !== null
              ) {
                return;
              }

              const nextPendingSelection = createPendingSelectionFromPage(
                pageModel.pageNumber,
                event.currentTarget,
              );

              setPendingSelection(nextPendingSelection);

              if (nextPendingSelection !== null) {
                setSelectedAnnotationState(null);
                clearDomSelection();
              }
            }}
            style={pageSurfaceStyle}
          >
            <PdfPageCanvas
              onRendered={handlePageRendered}
              onRenderError={handlePageRenderError}
              pageModel={pageModel}
            />
            <PdfPageTextLayer pageModel={pageModel} />
            {pageSearchAnchorHighlight?.rects.map((rect, rectIndex) => (
              <div
                className="pdfjs-search-anchor-highlight"
                key={`search-anchor-${pageModel.pageNumber}-${pageSearchAnchorHighlight.requestKey}-${rectIndex}`}
                style={{
                  height: `${rect.height * pageModel.viewport.height}px`,
                  left: `${rect.x * pageModel.viewport.width}px`,
                  top: `${rect.y * pageModel.viewport.height}px`,
                  width: `${rect.width * pageModel.viewport.width}px`,
                }}
              />
            ))}
            <PdfPageAnnotationOverlay
              height={pageModel.viewport.height}
              inkAnnotations={pageAnnotations.inkAnnotations}
              isPenModeEnabled={isPenModeEnabled}
              onCreateInkAnnotation={async (points: ReaderInkAnnotationPoint[]) => {
                const activeAnnotationApi = resolveAnnotationApi();

                if (paperId === null || activeAnnotationApi === null) {
                  return;
                }

                try {
                  const annotation = await activeAnnotationApi.createInkAnnotation({
                    color: '#2b6cb0',
                    pageNumber: pageModel.pageNumber,
                    paperId,
                    points,
                    strokeWidth: 4,
                  });

                  upsertInkAnnotation(annotation);
                  setAnnotationErrorMessage(null);
                } catch (error) {
                  setAnnotationErrorMessage(
                    `Unable to save ink annotation: ${(error as Error).message}`,
                  );
                }
              }}
              onDeleteInkAnnotation={async (annotationId: string) => {
                const activeAnnotationApi = resolveAnnotationApi();

                if (paperId === null || activeAnnotationApi === null) {
                  return;
                }

                try {
                  await activeAnnotationApi.deleteInkAnnotation({
                    annotationId,
                    paperId,
                  });
                  removeAnnotation(annotationId, 'ink', pageModel.pageNumber);
                  setSelectedAnnotationState(null);
                  setAnnotationErrorMessage(null);
                } catch (error) {
                  setAnnotationErrorMessage(
                    `Unable to delete ink annotation: ${(error as Error).message}`,
                  );
                }
              }}
              onDeleteTextAnnotation={async (annotationId: string) => {
                const activeAnnotationApi = resolveAnnotationApi();

                if (paperId === null || activeAnnotationApi === null) {
                  return;
                }

                try {
                  await activeAnnotationApi.deleteTextAnnotation({
                    annotationId,
                    paperId,
                  });
                  removeAnnotation(annotationId, 'text', pageModel.pageNumber);
                  setSelectedAnnotationState(null);
                  setAnnotationErrorMessage(null);
                } catch (error) {
                  setAnnotationErrorMessage(
                    `Unable to delete highlight: ${(error as Error).message}`,
                  );
                }
              }}
              onCreateTextAnnotation={async (
                presentationStyle: ReaderTextAnnotationPresentationStyle,
              ) => {
                const activeAnnotationApi = resolveAnnotationApi();

                if (
                  paperId === null ||
                  pendingSelection === null ||
                  activeAnnotationApi === null
                ) {
                  return;
                }

                try {
                  const annotation = await activeAnnotationApi.createTextAnnotation({
                    color: pendingSelection.color,
                    noteText: null,
                    pageNumber: pendingSelection.pageNumber,
                    paperId,
                    presentationStyle,
                    rects: pendingSelection.rects,
                    selectedText: pendingSelection.selectedText,
                  });

                  upsertTextAnnotation(annotation);
                  setSelectedAnnotationState({
                    annotationId: annotation.id,
                    kind: 'text',
                    pageNumber: annotation.pageNumber,
                  });
                  setAnnotationErrorMessage(null);
                } catch (error) {
                  setAnnotationErrorMessage(
                    `Unable to save highlight: ${(error as Error).message}`,
                  );
                } finally {
                  setPendingSelection(null);
                  clearDomSelection();
                }
              }}
              onSelectionColorChange={(color: string) => {
                setPendingSelection((currentSelection) => {
                  if (currentSelection === null) {
                    return currentSelection;
                  }

                  return {
                    ...currentSelection,
                    color,
                  };
                });
              }}
              onSelectAnnotation={(target) => {
                setPendingSelection(null);
                clearDomSelection();
                setSelectedAnnotationState(target);
              }}
              onSelectionCancel={() => {
                setPendingSelection(null);
                clearDomSelection();
              }}
              pageNumber={pageModel.pageNumber}
              pendingSelection={pagePendingSelection}
              selectedAnnotation={currentSelectedAnnotation}
              textAnnotations={pageAnnotations.textAnnotations}
              width={pageModel.viewport.width}
            />
          </div>
        </article>
      );
    });
  }, [
    currentAnnotationSnapshot,
    isPenModeEnabled,
    pageModels,
    paperId,
    pendingSelection,
    searchAnchorHighlight,
    currentSelectedAnnotation,
  ]);

  if (documentState.status === 'error') {
    return (
      <div className="reader-stage__message reader-stage__message--error">
        {documentState.errorMessage ?? 'Unable to load the selected PDF document.'}
      </div>
    );
  }

  return (
    <div
      ref={documentContainerRef}
      className="reader-stage__document pdfjs-document"
      data-render-status={documentState.status}
    >
      {annotationErrorMessage !== null ? (
        <p className="pdfjs-document__error">{annotationErrorMessage}</p>
      ) : null}
      {renderedPages}
    </div>
  );
};
