import {
  type CSSProperties,
  type ComponentType,
  type WheelEventHandler,
  useEffect,
  useRef,
  useState,
} from 'react';

import type { ReaderAnnotationListItem } from '../../../shared/readerAnnotationPresentation';
import type {
  AnnotatedPdfExportMode,
  ReaderAnnotationSnapshot,
  ReaderInkAnnotationRecord,
  ReaderTextAnnotationRecord,
} from '../../../shared/readerAnnotations';
import {
  AssistantConversationDrawer,
  AssistantSummaryDrawer,
  AssistantTranslationDrawer,
  type AssistantSelectionTranslationViewState,
} from '../assistant/AssistantDrawers';
import type {
  AssistantConversationExchange,
  AssistantFolderSummaryEntry,
} from '../assistant/useAssistantState';
import { ReaderAnnotationDrawer } from './ReaderAnnotationDrawer';
import { ReaderAnnotationExportDialog } from './ReaderAnnotationExportDialog';
import { ReaderAnnotationPanel } from './ReaderAnnotationPanel';
import { useReaderAnnotations } from './useReaderAnnotations';
import {
  PdfJsDocumentView,
  type FocusedReaderAnnotationTarget,
  type PdfJsDocumentStateSnapshot,
} from './pdfjs/PdfJsDocumentView';
import { ReaderAnnotationToolbar } from './pdfjs/ReaderAnnotationToolbar';

const DEFAULT_READER_ZOOM_SCALE = 1;
const MIN_READER_ZOOM_SCALE = 0.6;
const MAX_READER_ZOOM_SCALE = 2.4;
const READER_ZOOM_STEP = 0.1;
const DEFAULT_READER_LEFT_PANEL_WIDTH = 260;
const DEFAULT_READER_LEFT_PANEL_COLLAPSED_WIDTH = 56;
const MIN_READER_LEFT_PANEL_WIDTH = 210;
const MAX_READER_LEFT_PANEL_WIDTH = 420;
const DEFAULT_READER_RIGHT_DRAWER_WIDTH = 320;
const MIN_READER_RIGHT_DRAWER_WIDTH = 260;
const MAX_READER_RIGHT_DRAWER_WIDTH = 520;
const DEFAULT_READER_ASSISTANT_DOCK_WIDTH = 360;
const DEFAULT_READER_ASSISTANT_RAIL_WIDTH = 144;
const MIN_READER_ASSISTANT_DOCK_WIDTH = 280;
const MAX_READER_ASSISTANT_DOCK_WIDTH = 680;

type ReaderSidebarResizeSide = 'assistant' | 'left' | 'right';

const clampZoomScale = (zoomScale: number): number => {
  return Math.min(
    MAX_READER_ZOOM_SCALE,
    Math.max(MIN_READER_ZOOM_SCALE, Number(zoomScale.toFixed(2))),
  );
};

const clampReaderSidebarWidth = ({
  maximumWidth,
  minimumWidth,
  width,
}: {
  maximumWidth: number;
  minimumWidth: number;
  width: number;
}): number => {
  return Math.min(maximumWidth, Math.max(minimumWidth, Math.round(width)));
};

const ReaderCollapsedRail = ({
  label,
  onExpand,
}: {
  label: string;
  onExpand: () => void;
}) => {
  return (
    <aside className="reader-annotation-rail" data-reader-annotation-rail>
      <span className="reader-annotation-rail__label">{label}</span>
      <button
        aria-label={`Expand ${label}`}
        className="reader-annotation-rail__button"
        onClick={onExpand}
        type="button"
      >
        Show
      </button>
    </aside>
  );
};

export interface ReaderDocumentViewProps {
  annotationSnapshot?: ReaderAnnotationSnapshot | null;
  paperId: string | null;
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
  onAnnotationSnapshotChange?: React.Dispatch<
    React.SetStateAction<ReaderAnnotationSnapshot | null>
  >;
  onDocumentStateChange?: (state: PdfJsDocumentStateSnapshot) => void;
  onFitWidthScaleRequest?: (scale: number) => void;
  onSelectionChange?: (selection: {
    pageNumber: number | null;
    selectedText: string;
  } | null) => void;
  onSelectedAnnotationChange?: (target: {
    annotationId: string;
    kind: 'ink' | 'text';
    pageNumber: number;
  } | null) => void;
  selectedAnnotationTarget?: {
    annotationId: string;
    kind: 'ink' | 'text';
    pageNumber: number;
  } | null;
  zoomScale: number;
}

export interface ReaderWorkspaceAnnotationStateOverride {
  activeAnnotationId: string | null;
  drawerItem: ReaderAnnotationListItem | null;
  flatItems: ReaderAnnotationListItem[];
  isExporting?: boolean;
  isExportDisabled: boolean;
  isSavingNote: boolean;
  noteDraft: string;
  onDeleteAnnotation: (item: ReaderAnnotationListItem) => void | Promise<void>;
  onExportAnnotatedPdf?: (
    mode: AnnotatedPdfExportMode,
  ) => void | Promise<void>;
  onNoteDraftChange: (value: string) => void;
  onSaveNote: () => void | Promise<void>;
  onStartExport: () => void;
  onToggleAnnotationSelection: (annotationId: string) => void;
  saveErrorMessage: string | null;
  snapshot: ReaderAnnotationSnapshot | null;
}

interface ReaderWorkspaceProps {
  assistantConversationActionErrorMessage?: string | null;
  assistantConversationExchanges?: AssistantConversationExchange[];
  assistantCurrentSelection?: {
    pageNumber: number | null;
    selectedText: string;
  } | null;
  assistantFolderName?: string | null;
  assistantFolderSummaryEntries?: AssistantFolderSummaryEntry[];
  assistantFolderSummaryErrorMessage?: string | null;
  assistantFolderSummaryProgressLabel?: string | null;
  assistantIsAskingCurrentPaper?: boolean;
  assistantIsSummarizingFolder?: boolean;
  assistantQuestionDraft?: string;
  assistantSelectionTranslationState?: AssistantSelectionTranslationViewState;
  assistantWorkflowState?: 'locked' | 'ready';
  annotationStateOverride?: ReaderWorkspaceAnnotationStateOverride;
  paperTitle: string | null;
  paperId: string | null;
  pdfUrl: string | null;
  isLoading: boolean;
  errorMessage: string | null;
  onAskAssistantQuestion?: () => void;
  onAssistantQuestionDraftChange?: (value: string) => void;
  onAssistantTranslateSelection?: () => void;
  onDeleteAssistantConversationExchange?: (exchangeId: string) => void;
  onDeleteAssistantConversationThread?: () => void;
  onExportAssistantConversationExchange?: (exchangeId: string) => void;
  onExportAssistantConversationThread?: () => void;
  onExportAssistantFolderSummary?: () => void;
  onOpenAssistantSettings?: () => void;
  onRunAssistantFolderSummary?: () => void;
  jumpTarget?: {
    anchorText: string | null;
    chunkIndex: number | null;
    pageNumber: number;
    requestKey: number;
    sourceKind: 'title' | 'chunk';
    sourceRefId: string;
    statusLabel: string;
  } | null;
  onNavigateToNextSearchHit?: () => void;
  onNavigateToPreviousSearchHit?: () => void;
  onSelectionChange?: (selection: {
    pageNumber: number | null;
    selectedText: string;
  } | null) => void;
  searchHitNavigation?: {
    currentIndex: number;
    totalCount: number;
  } | null;
  DocumentViewComponent?: ComponentType<ReaderDocumentViewProps>;
}

export const ReaderWorkspace = ({
  assistantConversationActionErrorMessage = null,
  assistantConversationExchanges = [],
  assistantCurrentSelection = null,
  assistantFolderName = null,
  assistantFolderSummaryEntries = [],
  assistantFolderSummaryErrorMessage = null,
  assistantFolderSummaryProgressLabel = null,
  assistantIsAskingCurrentPaper = false,
  assistantIsSummarizingFolder = false,
  assistantQuestionDraft = '',
  assistantSelectionTranslationState = {
    errorMessage: null,
    isLoading: false,
    providerLabel: null,
    translatedText: null,
  },
  assistantWorkflowState = 'locked',
  annotationStateOverride,
  paperTitle,
  paperId,
  pdfUrl,
  isLoading,
  errorMessage,
  onAskAssistantQuestion = () => undefined,
  onAssistantQuestionDraftChange = () => undefined,
  onAssistantTranslateSelection = () => undefined,
  onDeleteAssistantConversationExchange = () => undefined,
  onDeleteAssistantConversationThread = () => undefined,
  onExportAssistantConversationExchange = () => undefined,
  onExportAssistantConversationThread = () => undefined,
  onExportAssistantFolderSummary = () => undefined,
  onOpenAssistantSettings = () => undefined,
  onRunAssistantFolderSummary = () => undefined,
  jumpTarget = null,
  onNavigateToNextSearchHit = () => undefined,
  onNavigateToPreviousSearchHit = () => undefined,
  onSelectionChange,
  searchHitNavigation = null,
  DocumentViewComponent = PdfJsDocumentView,
}: ReaderWorkspaceProps) => {
  const resizeStateRef = useRef<{
    side: ReaderSidebarResizeSide;
    startWidth: number;
    startX: number;
  } | null>(null);
  const [fitWidthRequestKey, setFitWidthRequestKey] = useState(0);
  const [focusRequestKey, setFocusRequestKey] = useState(0);
  const [isPenModeEnabled, setIsPenModeEnabled] = useState(false);
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [activeResizeSide, setActiveResizeSide] =
    useState<ReaderSidebarResizeSide | null>(null);
  const [isAnnotationPanelCollapsed, setIsAnnotationPanelCollapsed] = useState(false);
  const [documentState, setDocumentState] = useState<PdfJsDocumentStateSnapshot>({
    errorMessage: null,
    pageCount: 0,
    renderedPageCount: 0,
    status: 'idle',
  });
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isConversationDrawerOpen, setIsConversationDrawerOpen] = useState(false);
  const [isSummaryDrawerOpen, setIsSummaryDrawerOpen] = useState(false);
  const [isTranslationDrawerOpen, setIsTranslationDrawerOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [leftPanelWidth, setLeftPanelWidth] = useState(DEFAULT_READER_LEFT_PANEL_WIDTH);
  const [rightDrawerWidth, setRightDrawerWidth] = useState(
    DEFAULT_READER_RIGHT_DRAWER_WIDTH,
  );
  const [assistantDockWidth, setAssistantDockWidth] = useState(
    DEFAULT_READER_ASSISTANT_DOCK_WIDTH,
  );
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState(DEFAULT_READER_ZOOM_SCALE);
  const annotationState = useReaderAnnotations({ paperId });
  const openAssistantDrawerCount =
    Number(isTranslationDrawerOpen) +
    Number(isConversationDrawerOpen) +
    Number(isSummaryDrawerOpen);
  const readerBodyLayoutClassName = `reader-body-layout${
    openAssistantDrawerCount > 0 ? ' reader-body-layout--assistant-open' : ''
  }`;
  const readerAssistantDockClassName = `reader-assistant-dock${
    openAssistantDrawerCount === 0 ? ' reader-assistant-dock--collapsed' : ''
  }`;
  const readerAssistantPanelsStyle = {
    '--assistant-open-drawer-count': String(Math.max(openAssistantDrawerCount, 1)),
  } as CSSProperties;

  const replaceAnnotationInSnapshot = (
    currentSnapshot: ReaderAnnotationSnapshot | null,
    updatedAnnotation: ReaderTextAnnotationRecord | ReaderInkAnnotationRecord,
  ): ReaderAnnotationSnapshot | null => {
    if (currentSnapshot === null) {
      return currentSnapshot;
    }

    return {
      ...currentSnapshot,
      pages: currentSnapshot.pages.map((page) => {
        if (page.pageNumber !== updatedAnnotation.pageNumber) {
          return page;
        }

        return 'rects' in updatedAnnotation
          ? {
              ...page,
              textAnnotations: page.textAnnotations.map((annotation) =>
                annotation.id === updatedAnnotation.id ? updatedAnnotation : annotation,
              ),
            }
          : {
              ...page,
              inkAnnotations: page.inkAnnotations.map((annotation) =>
                annotation.id === updatedAnnotation.id ? updatedAnnotation : annotation,
              ),
            };
      }),
    };
  };

  const removeAnnotationFromSnapshot = (
    currentSnapshot: ReaderAnnotationSnapshot | null,
    item: ReaderAnnotationListItem,
  ): ReaderAnnotationSnapshot | null => {
    if (currentSnapshot === null) {
      return currentSnapshot;
    }

    return {
      ...currentSnapshot,
      pages: currentSnapshot.pages
        .map((page) => {
          if (page.pageNumber !== item.pageNumber) {
            return page;
          }

          return item.kind === 'text'
            ? {
                ...page,
                textAnnotations: page.textAnnotations.filter(
                  (annotation) => annotation.id !== item.id,
                ),
              }
            : {
                ...page,
                inkAnnotations: page.inkAnnotations.filter(
                  (annotation) => annotation.id !== item.id,
                ),
              };
        })
        .filter(
          (page) =>
            page.textAnnotations.length > 0 || page.inkAnnotations.length > 0,
        ),
    };
  };

  useEffect(() => {
    if (pdfUrl !== null) {
      return;
    }

    setDocumentState({
      errorMessage: null,
      pageCount: 0,
      renderedPageCount: 0,
      status: 'idle',
    });
    setActiveAnnotationId(null);
    setIsExportDialogOpen(false);
    setIsExporting(false);
    setFitWidthRequestKey(0);
    setFocusRequestKey(0);
    setIsPenModeEnabled(false);
    setIsSavingNote(false);
    setNoteDraft('');
    setIsAnnotationPanelCollapsed(false);
    setIsConversationDrawerOpen(false);
    setIsSummaryDrawerOpen(false);
    setIsTranslationDrawerOpen(false);
    setLeftPanelWidth(DEFAULT_READER_LEFT_PANEL_WIDTH);
    setRightDrawerWidth(DEFAULT_READER_RIGHT_DRAWER_WIDTH);
    setAssistantDockWidth(DEFAULT_READER_ASSISTANT_DOCK_WIDTH);
    setSaveErrorMessage(null);
    setZoomScale(DEFAULT_READER_ZOOM_SCALE);
  }, [pdfUrl]);

  useEffect(() => {
    if (activeResizeSide === null || typeof window === 'undefined') {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const resizeState = resizeStateRef.current;

      if (resizeState === null) {
        return;
      }

      if (resizeState.side === 'left') {
        setLeftPanelWidth(
          clampReaderSidebarWidth({
            maximumWidth: MAX_READER_LEFT_PANEL_WIDTH,
            minimumWidth: MIN_READER_LEFT_PANEL_WIDTH,
            width: resizeState.startWidth + (event.clientX - resizeState.startX),
          }),
        );
        return;
      }

      if (resizeState.side === 'assistant') {
        setAssistantDockWidth(
          clampReaderSidebarWidth({
            maximumWidth: MAX_READER_ASSISTANT_DOCK_WIDTH,
            minimumWidth: MIN_READER_ASSISTANT_DOCK_WIDTH,
            width: resizeState.startWidth - (event.clientX - resizeState.startX),
          }),
        );
        return;
      }

      setRightDrawerWidth(
        clampReaderSidebarWidth({
          maximumWidth: MAX_READER_RIGHT_DRAWER_WIDTH,
          minimumWidth: MIN_READER_RIGHT_DRAWER_WIDTH,
          width: resizeState.startWidth - (event.clientX - resizeState.startX),
        }),
      );
    };

    const handleMouseUp = () => {
      resizeStateRef.current = null;
      setActiveResizeSide(null);
    };

    const previousCursor = window.document.body.style.cursor;
    const previousUserSelect = window.document.body.style.userSelect;
    window.document.body.style.cursor = 'col-resize';
    window.document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.document.body.style.cursor = previousCursor;
      window.document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [activeResizeSide]);

  const flatItems = annotationStateOverride?.flatItems ?? annotationState.flatItems;
  const drawerItem =
    annotationStateOverride?.drawerItem ??
    flatItems.find((item) => item.id === activeAnnotationId) ??
    null;
  const selectedAnnotationTarget =
    drawerItem === null
      ? null
      : {
          annotationId: drawerItem.id,
          kind: drawerItem.kind,
          pageNumber: drawerItem.pageNumber,
        };
  const focusedAnnotationTarget =
    drawerItem === null
      ? null
      : {
          ...selectedAnnotationTarget,
          requestKey: focusRequestKey,
        };
  const noteDraftValue = annotationStateOverride?.noteDraft ?? noteDraft;
  const isExportPending = annotationStateOverride?.isExporting ?? isExporting;
  const isSavePending = annotationStateOverride?.isSavingNote ?? isSavingNote;
  const currentSaveErrorMessage =
    annotationStateOverride?.saveErrorMessage ?? saveErrorMessage;

  useEffect(() => {
    if (annotationStateOverride !== undefined) {
      return;
    }

    if (activeAnnotationId === null) {
      return;
    }

    if (flatItems.some((item) => item.id === activeAnnotationId)) {
      return;
    }

    setActiveAnnotationId(null);
  }, [activeAnnotationId, annotationStateOverride, flatItems]);

  useEffect(() => {
    if (annotationStateOverride !== undefined) {
      return;
    }

    if (drawerItem === null) {
      setNoteDraft('');
      setSaveErrorMessage(null);
      return;
    }

    setNoteDraft(drawerItem.annotation.noteText ?? '');
    setSaveErrorMessage(null);
  }, [
    annotationStateOverride,
    drawerItem?.annotation.noteText,
    drawerItem?.id,
  ]);

  useEffect(() => {
    if (drawerItem === null) {
      return;
    }

    setFocusRequestKey((currentValue) => currentValue + 1);
  }, [drawerItem?.id]);

  const handleToggleAnnotationSelection = (annotationId: string): void => {
    if (annotationStateOverride !== undefined) {
      annotationStateOverride.onToggleAnnotationSelection(annotationId);
      return;
    }

    setActiveAnnotationId((currentValue) =>
      currentValue === annotationId ? null : annotationId,
    );
  };

  const handleSelectedAnnotationChange = (target: {
    annotationId: string;
    kind: 'ink' | 'text';
    pageNumber: number;
  } | null): void => {
    if (annotationStateOverride !== undefined) {
      if (target === null) {
        if (annotationStateOverride.activeAnnotationId !== null) {
          annotationStateOverride.onToggleAnnotationSelection(
            annotationStateOverride.activeAnnotationId,
          );
        }
        return;
      }

      if (annotationStateOverride.activeAnnotationId !== target.annotationId) {
        annotationStateOverride.onToggleAnnotationSelection(target.annotationId);
      }
      return;
    }

    setActiveAnnotationId(target?.annotationId ?? null);
  };

  const handleDeleteAnnotation = async (
    item: ReaderAnnotationListItem,
  ): Promise<void> => {
    if (annotationStateOverride !== undefined) {
      await annotationStateOverride.onDeleteAnnotation(item);
      return;
    }

    if (paperId === null || typeof window === 'undefined') {
      return;
    }

    const annotationApi = window.paperReader?.readerAnnotations;

    if (annotationApi === undefined) {
      return;
    }

    if (item.kind === 'text') {
      await annotationApi.deleteTextAnnotation({
        annotationId: item.id,
        paperId,
      });
    } else {
      await annotationApi.deleteInkAnnotation({
        annotationId: item.id,
        paperId,
      });
    }

    annotationState.setSnapshot((currentSnapshot) =>
      removeAnnotationFromSnapshot(currentSnapshot, item),
    );
    setActiveAnnotationId((currentValue) =>
      currentValue === item.id ? null : currentValue,
    );
  };

  const handleSaveNote = async (): Promise<void> => {
    if (annotationStateOverride !== undefined) {
      await annotationStateOverride.onSaveNote();
      return;
    }

    if (drawerItem === null || paperId === null || typeof window === 'undefined') {
      return;
    }

    const annotationApi = window.paperReader?.readerAnnotations;

    if (annotationApi === undefined) {
      return;
    }

    setIsSavingNote(true);
    setSaveErrorMessage(null);

    try {
      const updatedAnnotation =
        drawerItem.kind === 'text'
          ? await annotationApi.updateTextAnnotationNote({
              annotationId: drawerItem.id,
              noteText: noteDraft,
              paperId,
            })
          : await annotationApi.updateInkAnnotationNote({
              annotationId: drawerItem.id,
              noteText: noteDraft,
              paperId,
            });

      annotationState.setSnapshot((currentSnapshot) =>
        replaceAnnotationInSnapshot(currentSnapshot, updatedAnnotation),
      );
      setNoteDraft(updatedAnnotation.noteText ?? '');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown save error.';
      setSaveErrorMessage(`Unable to save note: ${message}`);
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleStartExport = (): void => {
    annotationStateOverride?.onStartExport();
    setIsExportDialogOpen(true);
  };

  const handleExportAnnotatedPdf = async (
    mode: AnnotatedPdfExportMode,
  ): Promise<void> => {
    if (annotationStateOverride?.onExportAnnotatedPdf !== undefined) {
      await annotationStateOverride.onExportAnnotatedPdf(mode);
      return;
    }

    if (paperId === null || typeof window === 'undefined') {
      return;
    }

    const annotationApi = window.paperReader?.readerAnnotations;

    if (annotationApi === undefined) {
      return;
    }

    setIsExporting(true);

    try {
      await annotationApi.exportAnnotatedPdf({
        mode,
        paperId,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const toolbarLabel = paperTitle ?? 'No paper selected';
  const toolbarStatus = (() => {
    if (isLoading) {
      return 'Loading selected paper';
    }

    if (errorMessage !== null) {
      return 'Reader error';
    }

    if (pdfUrl === null) {
      return 'Awaiting selection';
    }

    if (jumpTarget !== null) {
      return jumpTarget.statusLabel;
    }

    if (documentState.status === 'loading') {
      return 'Loading document...';
    }

    if (documentState.status === 'rendering') {
      return `Rendering pages ${documentState.renderedPageCount} / ${documentState.pageCount}`;
    }

    if (documentState.status === 'ready') {
      return `${documentState.pageCount} pages rendered`;
    }

    if (documentState.status === 'error') {
      return 'Reader error';
    }

    return 'Preparing document';
  })();

  const readerCanvas = (() => {
    if (errorMessage !== null) {
      return (
        <div className="reader-stage__message reader-stage__message--error">
          {errorMessage}
        </div>
      );
    }

    if (isLoading) {
      return (
        <div className="reader-stage__message">
          Loading selected PDF...
        </div>
      );
    }

    if (pdfUrl !== null) {
      return (
        <DocumentViewComponent
          annotationSnapshot={annotationStateOverride?.snapshot ?? annotationState.snapshot}
          paperId={paperId}
          documentUrl={pdfUrl}
          fitWidthRequestKey={fitWidthRequestKey}
          focusedAnnotationTarget={focusedAnnotationTarget}
          isPenModeEnabled={isPenModeEnabled}
          jumpTarget={
            jumpTarget === null
                ? null
                : {
                  anchorText: jumpTarget.anchorText,
                  chunkIndex: jumpTarget.chunkIndex,
                  pageNumber: jumpTarget.pageNumber,
                  requestKey: jumpTarget.requestKey,
                  sourceKind: jumpTarget.sourceKind,
                  sourceRefId: jumpTarget.sourceRefId,
                }
          }
          onAnnotationSnapshotChange={
            annotationStateOverride === undefined
              ? annotationState.setSnapshot
              : undefined
          }
          onDocumentStateChange={setDocumentState}
          onFitWidthScaleRequest={(nextZoomScale) => {
            setZoomScale(clampZoomScale(nextZoomScale));
          }}
          onSelectionChange={onSelectionChange}
          onSelectedAnnotationChange={handleSelectedAnnotationChange}
          selectedAnnotationTarget={selectedAnnotationTarget}
          zoomScale={zoomScale}
        />
      );
    }

    return (
      <div className="reader-stage__message">
        Select a paper from the Library to open its PDF.
      </div>
    );
  })();

  const handleReaderCanvasWheel: WheelEventHandler<HTMLDivElement> = (event) => {
    if (!event.ctrlKey) {
      return;
    }

    const target = event.target;

    if (
      target === null ||
      typeof (target as { closest?: unknown }).closest !== 'function'
    ) {
      return;
    }

    const targetWithClosest = target as unknown as {
      closest: (selector: string) => Element | null;
    };

    if (targetWithClosest.closest('.reader-stage__document') === null) {
      return;
    }

    event.preventDefault();

    if (event.deltaY === 0) {
      return;
    }

    setZoomScale((currentValue) =>
      clampZoomScale(
        currentValue + (event.deltaY < 0 ? READER_ZOOM_STEP : -READER_ZOOM_STEP),
      ),
    );
  };

  const startSidebarResize = (
    side: ReaderSidebarResizeSide,
    clientX: number,
  ): void => {
    resizeStateRef.current = {
      side,
      startWidth:
        side === 'left'
          ? leftPanelWidth
          : side === 'assistant'
            ? assistantDockWidth
            : rightDrawerWidth,
      startX: clientX,
    };
    setActiveResizeSide(side);
  };

  const readerBodyLayoutStyle = {
    '--reader-assistant-dock-width': `${assistantDockWidth}px`,
    '--reader-assistant-rail-width': `${DEFAULT_READER_ASSISTANT_RAIL_WIDTH}px`,
  } as CSSProperties;

  const readerLayoutStyle = {
    '--reader-left-rail-width': `${DEFAULT_READER_LEFT_PANEL_COLLAPSED_WIDTH}px`,
    '--reader-left-panel-width': `${leftPanelWidth}px`,
    '--reader-right-drawer-width': `${rightDrawerWidth}px`,
  } as CSSProperties;

  return (
    <section
      className={`panel panel--reader${
        drawerItem !== null ? ' panel--reader-drawer-open' : ''
      }`}
    >
      <div className="panel__header">
        <p className="panel__eyebrow">Center Panel</p>
        <h2 className="panel__title">Reader</h2>
      </div>
      <div className="panel__body panel__body--reader">
        <div className={readerBodyLayoutClassName} style={readerBodyLayoutStyle}>
          <section
            className={`reader-layout${
              drawerItem !== null ? ' reader-layout--drawer-open' : ''
            }${
              isAnnotationPanelCollapsed ? ' reader-layout--left-collapsed' : ''
            }`}
            style={readerLayoutStyle}
          >
            {isAnnotationPanelCollapsed ? (
              <ReaderCollapsedRail
                label="Annotations"
                onExpand={() => {
                  setIsAnnotationPanelCollapsed(false);
                }}
              />
            ) : (
              <>
                <ReaderAnnotationPanel
                  activeAnnotationId={
                    annotationStateOverride?.activeAnnotationId ?? activeAnnotationId
                  }
                  isExportDisabled={
                    flatItems.length === 0 ||
                    (annotationStateOverride?.isExportDisabled ?? false)
                  }
                  items={flatItems}
                  onCollapse={() => {
                    setIsAnnotationPanelCollapsed(true);
                  }}
                  onDeleteAnnotation={handleDeleteAnnotation}
                  onSelectAnnotation={handleToggleAnnotationSelection}
                  onStartExport={handleStartExport}
                  paperTitle={paperTitle}
                />
                <div
                  aria-label="Resize annotation list"
                  aria-orientation="vertical"
                  className={`reader-layout__resize-handle${
                    activeResizeSide === 'left'
                      ? ' reader-layout__resize-handle--active'
                      : ''
                  }`}
                  data-reader-resize-handle="left"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    startSidebarResize('left', event.clientX);
                  }}
                  role="separator"
                />
              </>
            )}
            <section className="reader-stage">
              <ReaderAnnotationToolbar
                isPenModeEnabled={isPenModeEnabled}
                isReady={pdfUrl !== null && errorMessage === null && !isLoading}
                onFitWidth={() => {
                  setFitWidthRequestKey((currentValue) => currentValue + 1);
                }}
                onNextSearchHit={onNavigateToNextSearchHit}
                onPreviousSearchHit={onNavigateToPreviousSearchHit}
                onResetZoom={() => {
                  setZoomScale(DEFAULT_READER_ZOOM_SCALE);
                }}
                onTogglePenMode={() => {
                  setIsPenModeEnabled((currentValue) => !currentValue);
                }}
                onZoomIn={() => {
                  setZoomScale((currentValue) =>
                    clampZoomScale(currentValue + READER_ZOOM_STEP),
                  );
                }}
                onZoomOut={() => {
                  setZoomScale((currentValue) =>
                    clampZoomScale(currentValue - READER_ZOOM_STEP),
                  );
                }}
                pageCount={documentState.pageCount}
                paperTitle={toolbarLabel}
                searchHitNavigation={searchHitNavigation}
                statusLabel={toolbarStatus}
                zoomScale={zoomScale}
              />
              <div className="reader-stage__canvas" onWheelCapture={handleReaderCanvasWheel}>
                {readerCanvas}
              </div>
            </section>
            {drawerItem !== null ? (
              <>
                <div
                  aria-label="Resize annotation editor"
                  aria-orientation="vertical"
                  className={`reader-layout__resize-handle${
                    activeResizeSide === 'right'
                      ? ' reader-layout__resize-handle--active'
                      : ''
                  }`}
                  data-reader-resize-handle="right"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    startSidebarResize('right', event.clientX);
                  }}
                  role="separator"
                />
                <ReaderAnnotationDrawer
                  isSavingNote={isSavePending}
                  item={drawerItem}
                  noteDraft={noteDraftValue}
                  onDelete={() => {
                    if (drawerItem !== null) {
                      return handleDeleteAnnotation(drawerItem);
                    }

                    return undefined;
                  }}
                  onNoteDraftChange={(value) => {
                    if (annotationStateOverride !== undefined) {
                      annotationStateOverride.onNoteDraftChange(value);
                      return;
                    }

                    setNoteDraft(value);
                  }}
                  onSave={handleSaveNote}
                  saveErrorMessage={currentSaveErrorMessage}
                />
              </>
            ) : null}
          </section>
          {openAssistantDrawerCount > 0 ? (
            <div
              aria-label="Resize assistant drawers"
              aria-orientation="vertical"
              className={`reader-assistant-resize-handle${
                activeResizeSide === 'assistant'
                  ? ' reader-assistant-resize-handle--active'
                  : ''
              }`}
              data-reader-resize-handle="assistant"
              onMouseDown={(event) => {
                event.preventDefault();
                startSidebarResize('assistant', event.clientX);
              }}
              role="separator"
            />
          ) : null}
          <aside className={readerAssistantDockClassName}>
            <div className="reader-assistant-dock__bar">
              <button
                aria-pressed={isTranslationDrawerOpen}
                aria-label={`${isTranslationDrawerOpen ? 'Close' : 'Open'} Translate drawer`}
                className={`reader-assistant-dock__toggle${
                  isTranslationDrawerOpen
                    ? ' reader-assistant-dock__toggle--active'
                    : ''
                }`}
                onClick={() => {
                  setIsTranslationDrawerOpen((currentValue) => !currentValue);
                }}
                type="button"
              >
                Translate
              </button>
              <button
                aria-pressed={isConversationDrawerOpen}
                aria-label={`${isConversationDrawerOpen ? 'Close' : 'Open'} Ask drawer`}
                className={`reader-assistant-dock__toggle${
                  isConversationDrawerOpen
                    ? ' reader-assistant-dock__toggle--active'
                    : ''
                }`}
                onClick={() => {
                  setIsConversationDrawerOpen((currentValue) => !currentValue);
                }}
                type="button"
              >
                Ask
              </button>
              <button
                aria-pressed={isSummaryDrawerOpen}
                aria-label={`${isSummaryDrawerOpen ? 'Close' : 'Open'} Summary drawer`}
                className={`reader-assistant-dock__toggle${
                  isSummaryDrawerOpen
                    ? ' reader-assistant-dock__toggle--active'
                    : ''
                }`}
                onClick={() => {
                  setIsSummaryDrawerOpen((currentValue) => !currentValue);
                }}
                type="button"
              >
                Summary
              </button>
            </div>
            {openAssistantDrawerCount > 0 ? (
              <div
                className="reader-assistant-dock__panels"
                style={readerAssistantPanelsStyle}
              >
                <AssistantTranslationDrawer
                  currentSelection={assistantCurrentSelection}
                  isOpen={isTranslationDrawerOpen}
                  onOpenSettings={onOpenAssistantSettings}
                  onToggle={() => {
                    setIsTranslationDrawerOpen(false);
                  }}
                  onTranslate={onAssistantTranslateSelection}
                  selectionTranslationState={assistantSelectionTranslationState}
                  workflowState={assistantWorkflowState}
                />
                <AssistantConversationDrawer
                  conversationActionErrorMessage={assistantConversationActionErrorMessage}
                  conversationExchanges={assistantConversationExchanges}
                  isAskingCurrentPaper={assistantIsAskingCurrentPaper}
                  isOpen={isConversationDrawerOpen}
                  onAskQuestion={onAskAssistantQuestion}
                  onDeleteConversationExchange={onDeleteAssistantConversationExchange}
                  onDeleteConversationThread={onDeleteAssistantConversationThread}
                  onExportConversationExchange={onExportAssistantConversationExchange}
                  onExportConversationThread={onExportAssistantConversationThread}
                  onOpenSettings={onOpenAssistantSettings}
                  onQuestionDraftChange={onAssistantQuestionDraftChange}
                  onToggle={() => {
                    setIsConversationDrawerOpen(false);
                  }}
                  questionDraft={assistantQuestionDraft}
                  workflowState={assistantWorkflowState}
                />
                <AssistantSummaryDrawer
                  folderName={assistantFolderName}
                  folderSummaryEntries={assistantFolderSummaryEntries}
                  folderSummaryErrorMessage={assistantFolderSummaryErrorMessage}
                  folderSummaryProgressLabel={assistantFolderSummaryProgressLabel}
                  isOpen={isSummaryDrawerOpen}
                  isSummarizingFolder={assistantIsSummarizingFolder}
                  onExportFolderSummary={onExportAssistantFolderSummary}
                  onOpenSettings={onOpenAssistantSettings}
                  onRunFolderSummary={onRunAssistantFolderSummary}
                  onToggle={() => {
                    setIsSummaryDrawerOpen(false);
                  }}
                  workflowState={assistantWorkflowState}
                />
              </div>
            ) : null}
          </aside>
        </div>
        <ReaderAnnotationExportDialog
          isOpen={isExportDialogOpen}
          isSubmitting={isExportPending}
          onCancel={() => {
            setIsExportDialogOpen(false);
          }}
          onConfirm={(mode) => {
            void handleExportAnnotatedPdf(mode).finally(() => {
              setIsExportDialogOpen(false);
            });
          }}
        />
      </div>
    </section>
  );
};
