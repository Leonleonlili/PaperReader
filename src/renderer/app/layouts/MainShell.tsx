import { type CSSProperties, type DragEventHandler, useState } from 'react';

import type {
  LibraryFolderSummary,
  LibraryPaperSummary,
  LibrarySnapshot,
  PdfImportResult,
} from '../../../shared/library';
import type {
  SearchQueryResult,
  SearchResultHit,
  SearchScope,
} from '../../../shared/search';
import type { AssistantSelectionTranslationViewState } from '../../features/assistant/AssistantDrawers';
import type {
  AssistantConversationExchange,
  AssistantFolderSummaryEntry,
} from '../../features/assistant/useAssistantState';
import { LibrarySidebar } from '../../features/library/LibrarySidebar';
import { ReaderWorkspace } from '../../features/reader/ReaderWorkspace';

interface MainShellProps {
  systemStatus: string;
  onOpenPresentationDialog?: () => void;
  assistantCurrentSelection: {
    pageNumber: number | null;
    selectedText: string;
  } | null;
  assistantFolderName: string | null;
  assistantFolderSummaryEntries: AssistantFolderSummaryEntry[];
  assistantFolderSummaryErrorMessage?: string | null;
  assistantFolderSummaryProgressLabel: string | null;
  assistantIsAskingCurrentPaper: boolean;
  assistantIsSummarizingFolder: boolean;
  assistantQuestionDraft: string;
  assistantSelectionTranslationState: AssistantSelectionTranslationViewState;
  assistantConversationActionErrorMessage?: string | null;
  assistantConversationExchanges: AssistantConversationExchange[];
  assistantWorkflowState: 'locked' | 'ready';
  onAskAssistantQuestion: () => void;
  onAssistantQuestionDraftChange: (value: string) => void;
  onAssistantTranslateSelection: () => void;
  onDeleteAssistantConversationExchange: (exchangeId: string) => void;
  onDeleteAssistantConversationThread: () => void;
  onExportAssistantConversationExchange: (exchangeId: string) => void;
  onExportAssistantConversationThread: () => void;
  onExportAssistantFolderSummary: () => void;
  onOpenSettings: () => void;
  onRunAssistantFolderSummary: () => void;
  onReaderSelectionChange: (selection: {
    pageNumber: number | null;
    selectedText: string;
  } | null) => void;
  librarySnapshot: LibrarySnapshot;
  isLibraryLoading: boolean;
  isImporting: boolean;
  isLibraryDropTargetActive: boolean;
  libraryErrorMessage: string | null;
  latestImportResult: PdfImportResult | null;
  onCreateFolder: () => void;
  onImportPdfs: () => void;
  onSelectFolder: (folderId: string | null) => void;
  onSelectPaper: (paperId: string) => void;
  onDeletePaper: (paper: LibraryPaperSummary) => void;
  onRenameFolder: (folder: LibraryFolderSummary) => void;
  onDeleteFolder: (folder: LibraryFolderSummary) => void;
  onRetryFailedImports: () => void;
  searchQuery?: string;
  searchScope?: SearchScope;
  searchResult?: SearchQueryResult | null;
  isSearchOpen?: boolean;
  isSearching?: boolean;
  onSearchQueryChange?: (value: string) => void;
  onSearchScopeChange?: (scope: SearchScope) => void;
  onSearchInputInteract?: () => void;
  onSearchNavigateResults?: (direction: -1 | 1) => void;
  onSearchSubmitSelection?: () => void;
  onSearchDropdownScroll?: (scrollTop: number) => void;
  onCloseSearch?: () => void;
  onSelectSearchPaperGroup?: (paperId: string) => void;
  onSelectSearchHit?: (paperId: string, hit: SearchResultHit) => void;
  searchDropdownScrollTop?: number;
  selectedSearchItemId?: string | null;
  readerJumpTarget?: {
    anchorText: string | null;
    chunkIndex: number | null;
    pageNumber: number;
    requestKey: number;
    sourceKind: 'title' | 'chunk';
    sourceRefId: string;
    statusLabel: string;
  } | null;
  readerSearchHitNavigation?: {
    currentIndex: number;
    totalCount: number;
  } | null;
  readerPaperId: string | null;
  readerPaperTitle: string | null;
  readerPdfUrl: string | null;
  readerErrorMessage: string | null;
  isReaderLoading: boolean;
  onNavigateToNextSearchHit?: () => void;
  onNavigateToPreviousSearchHit?: () => void;
  selectedFolderId: string | null;
  selectedPaperId: string | null;
  onLibraryDragEnter?: DragEventHandler<HTMLElement>;
  onLibraryDragOver?: DragEventHandler<HTMLElement>;
  onLibraryDragLeave?: DragEventHandler<HTMLElement>;
  onLibraryDrop?: DragEventHandler<HTMLElement>;
}

const DEFAULT_WORKSPACE_LIBRARY_WIDTH = 300;

const CollapsedSidebarRail = ({
  label,
  onExpand,
}: {
  label: string;
  onExpand: () => void;
}) => {
  return (
    <aside
      className="panel panel--collapsed"
      data-collapsed-panel="library"
    >
      <div className="panel-collapsed__body">
        <span className="panel-collapsed__label">{label}</span>
        <button
          aria-label={`Expand ${label} panel`}
          className="panel-collapsed__arrow-button"
          onClick={onExpand}
          type="button"
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </aside>
  );
};

export const MainShell = ({
  systemStatus,
  onOpenPresentationDialog,
  assistantCurrentSelection,
  assistantFolderName,
  assistantFolderSummaryEntries,
  assistantFolderSummaryErrorMessage,
  assistantFolderSummaryProgressLabel,
  assistantIsAskingCurrentPaper,
  assistantIsSummarizingFolder,
  assistantQuestionDraft,
  assistantSelectionTranslationState,
  assistantConversationActionErrorMessage,
  assistantConversationExchanges,
  assistantWorkflowState,
  onAskAssistantQuestion,
  onAssistantQuestionDraftChange,
  onAssistantTranslateSelection,
  onDeleteAssistantConversationExchange,
  onDeleteAssistantConversationThread,
  onExportAssistantConversationExchange,
  onExportAssistantConversationThread,
  onExportAssistantFolderSummary,
  onOpenSettings,
  onRunAssistantFolderSummary,
  onReaderSelectionChange,
  librarySnapshot,
  isLibraryLoading,
  isImporting,
  isLibraryDropTargetActive,
  libraryErrorMessage,
  latestImportResult,
  onCreateFolder,
  onImportPdfs,
  onSelectFolder,
  onSelectPaper,
  onDeletePaper,
  onRenameFolder,
  onDeleteFolder,
  onRetryFailedImports,
  searchQuery,
  searchScope,
  searchResult,
  isSearchOpen,
  isSearching,
  onSearchQueryChange,
  onSearchScopeChange,
  onSearchInputInteract,
  onSearchNavigateResults,
  onSearchSubmitSelection,
  onSearchDropdownScroll,
  onCloseSearch,
  onSelectSearchPaperGroup,
  onSelectSearchHit,
  searchDropdownScrollTop,
  selectedSearchItemId,
  readerJumpTarget,
  readerSearchHitNavigation,
  readerPaperId,
  readerPaperTitle,
  readerPdfUrl,
  readerErrorMessage,
  isReaderLoading,
  onNavigateToNextSearchHit,
  onNavigateToPreviousSearchHit,
  selectedFolderId,
  selectedPaperId,
  onLibraryDragEnter,
  onLibraryDragOver,
  onLibraryDragLeave,
  onLibraryDrop,
}: MainShellProps) => {
  const [isLibraryCollapsed, setIsLibraryCollapsed] = useState(false);
  const workspaceStyle = {
    '--workspace-library-width': `${
      isLibraryCollapsed
        ? 56
        : DEFAULT_WORKSPACE_LIBRARY_WIDTH
    }px`,
  } as CSSProperties;

  return (
    <main className="shell">
      <div className="shell-toolbar">
        {onOpenPresentationDialog !== undefined ? (
          <button
            aria-label="Open Presentation"
            className="shell-toolbar__button"
            onClick={onOpenPresentationDialog}
            type="button"
          >
            Generate PPT
          </button>
        ) : null}
        <button
          aria-label="Open Settings"
          className="shell-toolbar__button"
          onClick={onOpenSettings}
          title={systemStatus}
          type="button"
        >
          Open Settings
        </button>
      </div>
      <section className="workspace" style={workspaceStyle}>
        {isLibraryCollapsed ? (
          <CollapsedSidebarRail
            label="Library"
            onExpand={() => {
              setIsLibraryCollapsed(false);
            }}
          />
        ) : (
          <LibrarySidebar
            errorMessage={libraryErrorMessage}
            importResult={latestImportResult}
            isDropTargetActive={isLibraryDropTargetActive}
            isImporting={isImporting}
            isLoading={isLibraryLoading}
            onCloseSearch={onCloseSearch}
            onCollapse={() => {
              setIsLibraryCollapsed(true);
            }}
            onCreateFolder={onCreateFolder}
            onDeleteFolder={onDeleteFolder}
            onDeletePaper={onDeletePaper}
            onDragEnter={onLibraryDragEnter}
            onDragLeave={onLibraryDragLeave}
            onDragOver={onLibraryDragOver}
            onDrop={onLibraryDrop}
            onImportPdfs={onImportPdfs}
            onRenameFolder={onRenameFolder}
            onRetryFailedImports={onRetryFailedImports}
            onSearchDropdownScroll={onSearchDropdownScroll}
            onSearchInputInteract={onSearchInputInteract}
            onSearchNavigateResults={onSearchNavigateResults}
            onSearchQueryChange={onSearchQueryChange}
            onSearchScopeChange={onSearchScopeChange}
            onSearchSubmitSelection={onSearchSubmitSelection}
            onSelectFolder={onSelectFolder}
            onSelectPaper={onSelectPaper}
            onSelectSearchHit={onSelectSearchHit}
            onSelectSearchPaperGroup={onSelectSearchPaperGroup}
            searchDropdownScrollTop={searchDropdownScrollTop}
            searchQuery={searchQuery}
            searchResult={searchResult}
            searchScope={searchScope}
            selectedSearchItemId={selectedSearchItemId}
            selectedFolderId={selectedFolderId}
            selectedPaperId={selectedPaperId}
            snapshot={librarySnapshot}
            isSearchOpen={isSearchOpen}
            isSearching={isSearching}
          />
        )}
        <ReaderWorkspace
          errorMessage={readerErrorMessage}
          isLoading={isReaderLoading}
          jumpTarget={readerJumpTarget}
          onNavigateToNextSearchHit={onNavigateToNextSearchHit}
          onNavigateToPreviousSearchHit={onNavigateToPreviousSearchHit}
          onSelectionChange={onReaderSelectionChange}
          assistantConversationActionErrorMessage={
            assistantConversationActionErrorMessage
          }
          assistantConversationExchanges={assistantConversationExchanges}
          assistantCurrentSelection={assistantCurrentSelection}
          assistantFolderName={assistantFolderName}
          assistantFolderSummaryEntries={assistantFolderSummaryEntries}
          assistantFolderSummaryErrorMessage={assistantFolderSummaryErrorMessage}
          assistantFolderSummaryProgressLabel={assistantFolderSummaryProgressLabel}
          assistantIsAskingCurrentPaper={assistantIsAskingCurrentPaper}
          assistantIsSummarizingFolder={assistantIsSummarizingFolder}
          assistantQuestionDraft={assistantQuestionDraft}
          assistantSelectionTranslationState={assistantSelectionTranslationState}
          assistantWorkflowState={assistantWorkflowState}
          onAskAssistantQuestion={onAskAssistantQuestion}
          onAssistantQuestionDraftChange={onAssistantQuestionDraftChange}
          onAssistantTranslateSelection={onAssistantTranslateSelection}
          onDeleteAssistantConversationExchange={onDeleteAssistantConversationExchange}
          onDeleteAssistantConversationThread={onDeleteAssistantConversationThread}
          onExportAssistantConversationExchange={onExportAssistantConversationExchange}
          onExportAssistantConversationThread={onExportAssistantConversationThread}
          onExportAssistantFolderSummary={onExportAssistantFolderSummary}
          onOpenAssistantSettings={onOpenSettings}
          onRunAssistantFolderSummary={onRunAssistantFolderSummary}
          paperId={readerPaperId}
          paperTitle={readerPaperTitle}
          pdfUrl={readerPdfUrl}
          searchHitNavigation={readerSearchHitNavigation}
        />
      </section>
    </main>
  );
};
