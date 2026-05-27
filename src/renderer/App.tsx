import { useEffect, useRef, useState, type DragEvent } from 'react';

import type {
  LibraryFolderSummary,
  LibraryPaperSummary,
  LibrarySnapshot,
  PdfImportResult,
} from '../shared/library';
import type { ReaderPaperDocument } from '../shared/reader';
import type { SearchQueryResult, SearchResultHit, SearchScope } from '../shared/search';
import type { SystemPingResponse } from '../shared/system';
import { MainShell } from './app/layouts/MainShell';
import { useAssistantState } from './features/assistant/useAssistantState';
import { PresentationDialog } from './features/presentation/PresentationDialog';
import { usePresentationState } from './features/presentation/usePresentationState';
import { SettingsDialog } from './features/settings/SettingsDialog';
import { useAppSettings } from './features/settings/useAppSettings';
import {
  FolderDialog,
  type FolderDialogState,
} from './features/library/FolderDialog';
import {
  ImportPdfsDialog,
  type ImportPdfsDialogState,
} from './features/library/ImportPdfsDialog';
import {
  buildLibrarySearchDropdownItems,
  collapseLibrarySearch,
  findAdjacentLibrarySearchDropdownItemId,
  getLibrarySearchChunkHitItemsForPaper,
  getLibrarySearchDropdownItemById,
  getLibrarySearchHitItemId,
  getLibrarySearchPaperItemId,
  reopenLibrarySearch,
} from './features/library/librarySearchState';

interface ImportDialogControllerState {
  pendingFilePaths: string[];
  selectedFolderId: string;
}

interface PendingSearchJumpTarget {
  anchorText: string | null;
  chunkIndex: number | null;
  pageNumber: number;
  paperId: string;
  requestKey: number;
  sourceKind: 'title' | 'chunk';
  sourceRefId: string;
  statusLabel: string;
}

const getVisiblePapers = (
  snapshot: LibrarySnapshot,
  selectedFolderId: string | null,
) => {
  return selectedFolderId === null
    ? snapshot.papers
    : snapshot.papers.filter((paper) => paper.folderId === selectedFolderId);
};

const getFirstVisiblePaperId = (
  snapshot: LibrarySnapshot,
  selectedFolderId: string | null,
): string | null => {
  return getVisiblePapers(snapshot, selectedFolderId)[0]?.id ?? null;
};

const isPdfFilePath = (filePath: string): boolean => {
  return filePath.toLowerCase().endsWith('.pdf');
};

const App = () => {
  const nextSearchJumpRequestKeyRef = useRef(1);
  const settingsState = useAppSettings();
  const [systemStatus, setSystemStatus] = useState<string>(
    'Checking main process connection...',
  );
  const [librarySnapshot, setLibrarySnapshot] = useState<LibrarySnapshot>({
    folders: [],
    papers: [],
  });
  const [isLibraryLoading, setIsLibraryLoading] = useState(true);
  const [libraryErrorMessage, setLibraryErrorMessage] = useState<string | null>(
    null,
  );
  const [folderDialogState, setFolderDialogState] =
    useState<FolderDialogState | null>(null);
  const [importDialogState, setImportDialogState] =
    useState<ImportDialogControllerState | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [currentReaderSelection, setCurrentReaderSelection] = useState<{
    pageNumber: number | null;
    selectedText: string;
  } | null>(null);
  const [shouldResumeAssistantIntent, setShouldResumeAssistantIntent] =
    useState(false);
  const [importErrorMessage, setImportErrorMessage] = useState<string | null>(
    null,
  );
  const [newImportFolderName, setNewImportFolderName] = useState('');
  const [latestImportResult, setLatestImportResult] =
    useState<PdfImportResult | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isLibraryDropTargetActive, setIsLibraryDropTargetActive] =
    useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('current-folder');
  const [searchResult, setSearchResult] = useState<SearchQueryResult | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedSearchItemId, setSelectedSearchItemId] = useState<string | null>(null);
  const [searchDropdownScrollTop, setSearchDropdownScrollTop] = useState(0);
  const [pendingSearchJumpTarget, setPendingSearchJumpTarget] =
    useState<PendingSearchJumpTarget | null>(null);
  const [activeReaderSearchHitId, setActiveReaderSearchHitId] = useState<string | null>(null);
  const [readerPaperTitle, setReaderPaperTitle] = useState<string | null>(null);
  const [readerPdfUrl, setReaderPdfUrl] = useState<string | null>(null);
  const [readerErrorMessage, setReaderErrorMessage] = useState<string | null>(
    null,
  );
  const [isReaderLoading, setIsReaderLoading] = useState(false);
  const hasPendingPaperParsing = librarySnapshot.papers.some(
    (paper) => paper.parseStatus === 'pending',
  );
  const normalizedSearchQuery = searchQuery.trim();
  const activeSearchResult =
    searchResult !== null && searchResult.query === normalizedSearchQuery
      ? searchResult
      : null;
  const readerSearchHits =
    selectedPaperId === null
      ? []
      : getLibrarySearchChunkHitItemsForPaper({
          paperId: selectedPaperId,
          result: activeSearchResult,
        });
  const activeReaderSearchHitIndex =
    activeReaderSearchHitId === null
      ? -1
      : readerSearchHits.findIndex(
          (hit) => hit.searchDocumentId === activeReaderSearchHitId,
        );
  const selectedFolder =
    selectedFolderId === null
      ? null
      : (librarySnapshot.folders.find((folder) => folder.id === selectedFolderId) ??
        null);
  const selectedFolderPapers =
    selectedFolderId === null
      ? []
      : librarySnapshot.papers.filter((paper) => paper.folderId === selectedFolderId);
  const readerSearchHitNavigation =
    activeReaderSearchHitIndex < 0
      ? null
      : {
          currentIndex: activeReaderSearchHitIndex,
          totalCount: readerSearchHits.length,
        };
  const assistantState = useAssistantState({
    currentSelection: currentReaderSelection,
    onRequireSettings: () => {
      setIsSettingsOpen(true);
    },
    paperId: selectedPaperId,
    paperTitle: readerPaperTitle,
    selectedFolder:
      selectedFolder === null
        ? null
        : {
            id: selectedFolder.id,
            name: selectedFolder.name,
          },
    selectedFolderPapers,
    settings: settingsState.snapshot.assistant,
  });
  const presentationState = usePresentationState({
    onRequireSettings: () => {
      setIsSettingsOpen(true);
    },
    settings: settingsState.snapshot.assistant,
  });

  const applyLibrarySnapshot = (snapshot: LibrarySnapshot) => {
    setLibrarySnapshot(snapshot);
    setLibraryErrorMessage(null);
  };

  const setLibraryError = (prefix: string, error: Error) => {
    setLibraryErrorMessage(`${prefix}: ${error.message}`);
  };

  const runLibraryMutation = async (
    mutation: () => Promise<LibrarySnapshot>,
    failurePrefix: string,
    onSuccess?: (snapshot: LibrarySnapshot) => void,
  ) => {
    setIsLibraryLoading(true);

    try {
      const snapshot = await mutation();
      applyLibrarySnapshot(snapshot);
      onSuccess?.(snapshot);
      setFolderDialogState(null);
    } catch (error) {
      setLibraryError(failurePrefix, error as Error);
    } finally {
      setIsLibraryLoading(false);
    }
  };

  const createImportDialogState = (
    snapshot: LibrarySnapshot,
    pendingFilePaths: string[] = [],
  ): ImportDialogControllerState => {
    return {
      pendingFilePaths,
      selectedFolderId: snapshot.folders[0]?.id ?? '',
    };
  };

  const createSearchJumpTarget = (
    paperId: string,
    hit: SearchResultHit,
  ): PendingSearchJumpTarget => {
    const requestKey = nextSearchJumpRequestKeyRef.current;
    nextSearchJumpRequestKeyRef.current += 1;

    return {
      anchorText: hit.anchorText,
      chunkIndex: hit.chunkIndex,
      pageNumber: hit.pageNumber ?? 1,
      paperId,
      requestKey,
      sourceKind: hit.sourceKind,
      sourceRefId: hit.sourceRefId,
      statusLabel:
        hit.sourceKind === 'title'
          ? 'Opened matching paper title'
          : `Matched paragraph on page ${hit.pageNumber ?? 1}`,
    };
  };

  const handleCreateFolder = async () => {
    setLibraryErrorMessage(null);
    setFolderDialogState({
      mode: 'create',
      name: '',
    });
  };

  const handleRenameFolder = async (folder: LibraryFolderSummary) => {
    setLibraryErrorMessage(null);
    setFolderDialogState({
      mode: 'rename',
      folder,
      name: folder.name,
    });
  };

  const handleDeleteFolder = async (folder: LibraryFolderSummary) => {
    setLibraryErrorMessage(null);
    setFolderDialogState({
      mode: 'delete',
      folder,
    });
  };

  const handleFolderDialogNameChange = (value: string) => {
    setFolderDialogState((currentState) => {
      if (
        currentState === null ||
        currentState.mode === 'delete'
      ) {
        return currentState;
      }

      return {
        ...currentState,
        name: value,
      };
    });
  };

  const handleFolderDialogCancel = () => {
    if (isLibraryLoading) {
      return;
    }

    setFolderDialogState(null);
    setLibraryErrorMessage(null);
  };

  const handleFolderDialogConfirm = async () => {
    if (folderDialogState === null) {
      return;
    }

    if (folderDialogState.mode === 'create') {
      const requestedFolderName = folderDialogState.name.trim();

      await runLibraryMutation(
        () =>
          window.paperReader.library.createFolder({
            name: folderDialogState.name,
          }),
        'Unable to create folder',
        (snapshot) => {
          const createdFolder = snapshot.folders.find(
            (folder) => folder.name === requestedFolderName,
          );

          setSelectedFolderId(createdFolder?.id ?? null);
          setSelectedPaperId(null);
        },
      );
      return;
    }

    if (folderDialogState.mode === 'rename') {
      await runLibraryMutation(
        () =>
          window.paperReader.library.renameFolder({
            id: folderDialogState.folder.id,
            name: folderDialogState.name,
          }),
        'Unable to rename folder',
      );
      return;
    }

    await runLibraryMutation(
      () =>
        window.paperReader.library.deleteFolder({
          id: folderDialogState.folder.id,
        }),
      'Unable to delete folder',
      () => {
        if (selectedFolderId === folderDialogState.folder.id) {
          setSelectedFolderId(null);
        }
      },
    );
  };

  const handleDeletePaper = async (paper: LibraryPaperSummary) => {
    setLibraryErrorMessage(null);

    if (!window.confirm(`Delete "${paper.title}" from the library?`)) {
      return;
    }

    await runLibraryMutation(
      () =>
        window.paperReader.library.deletePaper({
          id: paper.id,
        }),
      'Unable to delete PDF',
      (snapshot) => {
        setActiveReaderSearchHitId(null);
        setPendingSearchJumpTarget(null);
        setSelectedPaperId(getFirstVisiblePaperId(snapshot, selectedFolderId));
      },
    );
  };

  const handleOpenImportDialog = () => {
    setImportErrorMessage(null);
    setImportDialogState(createImportDialogState(librarySnapshot));
  };

  const handleImportDialogCancel = () => {
    if (isImporting) {
      return;
    }

    setImportDialogState(null);
    setImportErrorMessage(null);
    setNewImportFolderName('');
  };

  const handleImportDialogFolderChange = (folderId: string) => {
    setImportDialogState((currentState) => {
      if (currentState === null) {
        return currentState;
      }

      return {
        ...currentState,
        selectedFolderId: folderId,
      };
    });
  };

  const handleImportDialogCreateFolder = async () => {
    setImportErrorMessage(null);
    setIsImporting(true);

    try {
      const snapshot = await window.paperReader.library.createFolder({
        name: newImportFolderName,
      });
      const createdFolder = snapshot.folders.find(
        (folder) => folder.name === newImportFolderName.trim(),
      );

      applyLibrarySnapshot(snapshot);
      setImportDialogState((currentState) => {
        if (currentState === null) {
          return currentState;
        }

        return {
          ...currentState,
          selectedFolderId:
            createdFolder?.id ??
            currentState.selectedFolderId ??
            snapshot.folders[0]?.id ??
            '',
        };
      });
      setSelectedFolderId(createdFolder?.id ?? null);
      setSelectedPaperId(null);
      setNewImportFolderName('');
    } catch (error) {
      setImportErrorMessage(
        `Unable to create folder: ${(error as Error).message}`,
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportDialogConfirm = async () => {
    if (importDialogState === null) {
      return;
    }

    if (importDialogState.selectedFolderId.length === 0) {
      setImportErrorMessage('Choose or create a folder before importing PDFs.');
      return;
    }

    setImportErrorMessage(null);
    setIsImporting(true);

    try {
      const result =
        importDialogState.pendingFilePaths.length > 0
          ? await window.paperReader.library.importDroppedPdfs({
              filePaths: importDialogState.pendingFilePaths,
              folderId: importDialogState.selectedFolderId,
            })
          : await window.paperReader.library.importPdfs({
              folderId: importDialogState.selectedFolderId,
            });

      if (result.canceled) {
        return;
      }

      applyLibrarySnapshot(result.snapshot);
      setLatestImportResult(result);
      setSelectedFolderId(result.destinationFolderId);
      setSelectedPaperId(
        result.imported[0]?.paperId ??
          getFirstVisiblePaperId(result.snapshot, result.destinationFolderId),
      );
      setImportDialogState(null);
      setNewImportFolderName('');
    } catch (error) {
      setImportErrorMessage(
        `Unable to import PDFs: ${(error as Error).message}`,
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleRetryFailedImports = async () => {
    if (latestImportResult === null || latestImportResult.failed.length === 0) {
      return;
    }

    setLibraryErrorMessage(null);
    setIsImporting(true);

    try {
      const result = await window.paperReader.library.retryPdfImport({
        filePaths: latestImportResult.failed.map((file) => file.sourceFilePath),
        folderId: latestImportResult.destinationFolderId,
      });

      applyLibrarySnapshot(result.snapshot);
      setLatestImportResult(result);
      setSelectedFolderId(result.destinationFolderId);
      setSelectedPaperId(
        result.imported[0]?.paperId ??
          getFirstVisiblePaperId(result.snapshot, result.destinationFolderId),
      );
    } catch (error) {
      setLibraryError(
        'Unable to retry failed imports',
        error as Error,
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleLibraryDragEnter = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsLibraryDropTargetActive(true);
  };

  const handleLibraryDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setIsLibraryDropTargetActive(true);
  };

  const handleLibraryDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();

    if (
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    ) {
      return;
    }

    setIsLibraryDropTargetActive(false);
  };

  const handleLibraryDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsLibraryDropTargetActive(false);

    const droppedFilePaths = Array.from(event.dataTransfer.files)
      .map(
        (file) =>
          (file as File & {
            path?: string;
          }).path ?? '',
      )
      .filter((filePath) => filePath.length > 0 && isPdfFilePath(filePath));

    if (droppedFilePaths.length === 0) {
      setLibraryErrorMessage('Only PDF files can be dropped into the library.');
      return;
    }

    setLibraryErrorMessage(null);
    setImportErrorMessage(null);
    setImportDialogState(
      createImportDialogState(librarySnapshot, droppedFilePaths),
    );
  };

  const handleSelectFolder = (folderId: string | null) => {
    const nextSelectedFolderId =
      selectedFolderId === folderId ? null : folderId;

    setSelectedFolderId(nextSelectedFolderId);
    setActiveReaderSearchHitId(null);
    setPendingSearchJumpTarget(null);
    setSelectedPaperId(
      getFirstVisiblePaperId(librarySnapshot, nextSelectedFolderId),
    );
  };

  const handleSelectPaper = (paperId: string) => {
    setActiveReaderSearchHitId(null);
    setPendingSearchJumpTarget(null);
    setSelectedPaperId(paperId);
  };

  const closeSearch = () => {
    const nextState = collapseLibrarySearch({
      isSearchOpen,
      isSearching,
      searchQuery,
      searchResult,
    });

    setIsSearchOpen(nextState.isSearchOpen);
    setIsSearching(nextState.isSearching);
  };

  const reopenSearch = () => {
    const nextState = reopenLibrarySearch({
      isSearchOpen,
      isSearching,
      searchQuery,
      searchResult,
    });

    setIsSearchOpen(nextState.isSearchOpen);
  };

  const handleSearchQueryChange = (value: string) => {
    if (searchQuery !== value) {
      setActiveReaderSearchHitId(null);
      setSearchDropdownScrollTop(0);
      setSelectedSearchItemId(null);
    }

    setSearchQuery(value);
    setIsSearchOpen(value.trim().length > 0);
  };

  const handleSearchScopeChange = (scope: SearchScope) => {
    if (searchScope !== scope) {
      setActiveReaderSearchHitId(null);
      setSearchDropdownScrollTop(0);
      setSelectedSearchItemId(null);
    }

    setSearchScope(scope);

    if (searchQuery.trim().length > 0) {
      setIsSearchOpen(true);
    }
  };

  const handleSelectSearchPaperGroup = (paperId: string) => {
    setActiveReaderSearchHitId(null);
    setPendingSearchJumpTarget(null);
    setSelectedSearchItemId(getLibrarySearchPaperItemId(paperId));
    setSelectedPaperId(paperId);
    closeSearch();
  };

  const handleSelectSearchHit = (paperId: string, hit: SearchResultHit) => {
    setActiveReaderSearchHitId(hit.searchDocumentId);
    setPendingSearchJumpTarget(createSearchJumpTarget(paperId, hit));
    setSelectedSearchItemId(getLibrarySearchHitItemId(hit));
    setSelectedPaperId(paperId);
    closeSearch();
  };

  const handleSearchNavigateResults = (direction: -1 | 1) => {
    if (normalizedSearchQuery.length === 0 || isSearching) {
      return;
    }

    const nextItemId = findAdjacentLibrarySearchDropdownItemId({
      direction,
      result: activeSearchResult,
      selectedItemId: selectedSearchItemId,
    });

    if (nextItemId === null) {
      return;
    }

    setIsSearchOpen(true);
    setSelectedSearchItemId(nextItemId);
  };

  const handleSearchSubmitSelection = () => {
    const selectedItem = getLibrarySearchDropdownItemById({
      itemId: selectedSearchItemId,
      result: activeSearchResult,
    });

    if (selectedItem === null) {
      return;
    }

    if (selectedItem.kind === 'paper') {
      handleSelectSearchPaperGroup(selectedItem.paperId);
      return;
    }

    handleSelectSearchHit(selectedItem.paperId, selectedItem.hit);
  };

  const handleNavigateReaderSearchHit = (direction: -1 | 1) => {
    if (
      selectedPaperId === null ||
      activeReaderSearchHitIndex < 0 ||
      readerSearchHits.length === 0
    ) {
      return;
    }

    const nextIndex =
      (activeReaderSearchHitIndex + direction + readerSearchHits.length) %
      readerSearchHits.length;
    const nextHit = readerSearchHits[nextIndex];

    if (nextHit === undefined) {
      return;
    }

    setActiveReaderSearchHitId(nextHit.searchDocumentId);
    setPendingSearchJumpTarget(createSearchJumpTarget(selectedPaperId, nextHit));
  };

  useEffect(() => {
    if (selectedFolderId === null && searchScope === 'current-folder') {
      setSearchScope('all-papers');
    }
  }, [searchScope, selectedFolderId]);

  useEffect(() => {
    setCurrentReaderSelection(null);
  }, [selectedPaperId]);

  useEffect(() => {
    if (!shouldResumeAssistantIntent || assistantState.workflowState !== 'ready') {
      return;
    }

    setShouldResumeAssistantIntent(false);
    void assistantState.resumePendingIntent();
  }, [
    assistantState.resumePendingIntent,
    assistantState.workflowState,
    shouldResumeAssistantIntent,
  ]);

  useEffect(() => {
    const normalizedQuery = searchQuery.trim();

    if (normalizedQuery.length === 0) {
      setSearchResult(null);
      setIsSearchOpen(false);
      setIsSearching(false);
      return;
    }

    let isActive = true;
    const effectiveScope: SearchScope =
      selectedFolderId === null && searchScope === 'current-folder'
        ? 'all-papers'
        : searchScope;

    setIsSearching(true);

    const timeoutId = window.setTimeout(() => {
      void window.paperReader.search
        .query({
          currentFolderId: selectedFolderId,
          currentPaperId: selectedPaperId,
          folderId: selectedFolderId,
          limitHitsPerPaper: 0,
          limitPaperGroups: 0,
          query: normalizedQuery,
          scope: effectiveScope,
        })
        .then((result) => {
          if (!isActive) {
            return;
          }

          setSearchResult(result);
          setIsSearching(false);
        })
        .catch((error: Error) => {
          if (!isActive) {
            return;
          }

          setSearchResult({
            effectiveScope,
            errorMessage: `Search is temporarily unavailable: ${error.message}`,
            paperGroups: [],
            query: normalizedQuery,
            status: 'service_error',
          });
          setIsSearching(false);
        });
    }, 250);

    return () => {
      isActive = false;
      window.clearTimeout(timeoutId);
    };
  }, [searchQuery, searchScope, selectedFolderId, selectedPaperId]);

  useEffect(() => {
    if (normalizedSearchQuery.length === 0) {
      setSelectedSearchItemId(null);
      return;
    }

    if (activeSearchResult === null) {
      return;
    }

    const availableItems = buildLibrarySearchDropdownItems(activeSearchResult);

    if (availableItems.length === 0) {
      setSelectedSearchItemId(null);
      return;
    }

    if (
      selectedSearchItemId !== null &&
      availableItems.some((item) => item.id === selectedSearchItemId)
    ) {
      return;
    }

    setSelectedSearchItemId(availableItems[0]?.id ?? null);
  }, [activeSearchResult, normalizedSearchQuery, selectedSearchItemId]);

  useEffect(() => {
    if (
      activeReaderSearchHitId === null ||
      readerSearchHits.some(
        (hit) => hit.searchDocumentId === activeReaderSearchHitId,
      )
    ) {
      return;
    }

    setActiveReaderSearchHitId(null);
  }, [activeReaderSearchHitId, readerSearchHits]);

  useEffect(() => {
    let isMounted = true;

    window.paperReader.system
      .ping()
      .then((response: SystemPingResponse) => {
        if (!isMounted) {
          return;
        }

        setSystemStatus(`${response.message} (${response.appName})`);
      })
      .catch((error: Error) => {
        if (!isMounted) {
          return;
        }

        setSystemStatus(`IPC check failed: ${error.message}`);
      });

    window.paperReader.library
      .getSnapshot()
      .then((snapshot: LibrarySnapshot) => {
        if (!isMounted) {
          return;
        }

        applyLibrarySnapshot(snapshot);
        setIsLibraryLoading(false);
      })
      .catch((error: Error) => {
        if (!isMounted) {
          return;
        }

        setLibraryError('Unable to load library', error);
        setIsLibraryLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!hasPendingPaperParsing) {
      return;
    }

    let isActive = true;
    const intervalId = window.setInterval(() => {
      void window.paperReader.library
        .getSnapshot()
        .then((snapshot: LibrarySnapshot) => {
          if (!isActive) {
            return;
          }

          applyLibrarySnapshot(snapshot);
        })
        .catch((error: Error) => {
          if (!isActive) {
            return;
          }

          setLibraryErrorMessage(
            `Unable to refresh parsing status: ${error.message}`,
          );
        });
    }, 2500);

    return () => {
      isActive = false;
      window.clearInterval(intervalId);
    };
  }, [hasPendingPaperParsing]);

  useEffect(() => {
    setImportDialogState((currentState) => {
      if (currentState === null) {
        return currentState;
      }

      const folderIds = new Set(librarySnapshot.folders.map((folder) => folder.id));

      if (
        currentState.selectedFolderId.length > 0 &&
        folderIds.has(currentState.selectedFolderId)
      ) {
        return currentState;
      }

      const fallbackFolderId = librarySnapshot.folders[0]?.id ?? '';

      if (fallbackFolderId === currentState.selectedFolderId) {
        return currentState;
      }

      return {
        ...currentState,
        selectedFolderId: fallbackFolderId,
      };
    });
  }, [librarySnapshot.folders]);

  useEffect(() => {
    if (
      selectedFolderId !== null &&
      !librarySnapshot.folders.some((folder) => folder.id === selectedFolderId)
    ) {
      setSelectedFolderId(null);
    }
  }, [librarySnapshot.folders, selectedFolderId]);

  useEffect(() => {
    const visiblePaperIds = new Set(
      getVisiblePapers(librarySnapshot, selectedFolderId).map((paper) => paper.id),
    );

    if (selectedPaperId !== null && visiblePaperIds.has(selectedPaperId)) {
      return;
    }

    const fallbackPaperId =
      getFirstVisiblePaperId(librarySnapshot, selectedFolderId);

    if (fallbackPaperId === selectedPaperId) {
      return;
    }

    setSelectedPaperId(fallbackPaperId);
  }, [librarySnapshot, selectedFolderId, selectedPaperId]);

  useEffect(() => {
    let isActive = true;

    if (selectedPaperId === null) {
      setReaderPaperTitle(null);
      setReaderErrorMessage(null);
      setIsReaderLoading(false);
      setReaderPdfUrl(null);
      return () => {
        isActive = false;
      };
    }

    const selectedPaperSummary = librarySnapshot.papers.find(
      (paper) => paper.id === selectedPaperId,
    );

    setReaderPaperTitle(selectedPaperSummary?.title ?? null);
    setReaderErrorMessage(null);
    setIsReaderLoading(true);
    setReaderPdfUrl(null);

    window.paperReader.reader
      .getPaperDocument({ paperId: selectedPaperId })
      .then((document: ReaderPaperDocument) => {
        if (!isActive) {
          return;
        }

        setReaderPdfUrl(document.documentUrl);
        setReaderPaperTitle(document.title);
        setReaderErrorMessage(null);
        setIsReaderLoading(false);
      })
      .catch((error: Error) => {
        if (!isActive) {
          return;
        }

        setReaderPdfUrl(null);
        setReaderErrorMessage(`Unable to load selected PDF: ${error.message}`);
        setIsReaderLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, [librarySnapshot.papers, selectedPaperId]);

  return (
    <>
      <MainShell
        onOpenPresentationDialog={() => {
          presentationState.open();
        }}
        assistantConversationActionErrorMessage={
          assistantState.conversationActionErrorMessage
        }
        assistantConversationExchanges={assistantState.conversationExchanges}
        assistantCurrentSelection={assistantState.currentSelection}
        assistantFolderName={selectedFolder?.name ?? null}
        assistantFolderSummaryEntries={assistantState.folderSummaryEntries}
        assistantFolderSummaryErrorMessage={
          assistantState.folderSummaryActionErrorMessage
        }
        assistantFolderSummaryProgressLabel={
          assistantState.folderSummaryProgressLabel
        }
        assistantIsAskingCurrentPaper={assistantState.isAskingCurrentPaper}
        assistantIsSummarizingFolder={assistantState.isSummarizingFolder}
        assistantQuestionDraft={assistantState.questionDraft}
        assistantSelectionTranslationState={assistantState.selectionTranslationState}
        assistantWorkflowState={assistantState.workflowState}
        isImporting={isImporting}
        isLibraryDropTargetActive={isLibraryDropTargetActive}
        isLibraryLoading={isLibraryLoading}
        libraryErrorMessage={libraryErrorMessage}
        latestImportResult={latestImportResult}
        onAskAssistantQuestion={() => {
          void assistantState.runAskCurrentPaper();
        }}
        onAssistantQuestionDraftChange={assistantState.setQuestionDraft}
        onAssistantTranslateSelection={() => {
          void assistantState.runSelectionTranslation();
        }}
        onDeleteAssistantConversationExchange={(exchangeId) => {
          assistantState.deleteConversationExchange(exchangeId);
        }}
        onDeleteAssistantConversationThread={() => {
          assistantState.deleteConversationThread();
        }}
        onExportAssistantConversationExchange={(exchangeId) => {
          void assistantState.exportConversationExchange(exchangeId);
        }}
        onExportAssistantConversationThread={() => {
          void assistantState.exportConversationThread();
        }}
        onExportAssistantFolderSummary={() => {
          void assistantState.exportFolderSummary();
        }}
        librarySnapshot={librarySnapshot}
        onCreateFolder={handleCreateFolder}
        onDeleteFolder={handleDeleteFolder}
        onDeletePaper={handleDeletePaper}
        onImportPdfs={handleOpenImportDialog}
        onOpenSettings={() => {
          setIsSettingsOpen(true);
        }}
        onRunAssistantFolderSummary={() => {
          void assistantState.runFolderSummary();
        }}
        onLibraryDragEnter={handleLibraryDragEnter}
        onLibraryDragLeave={handleLibraryDragLeave}
        onLibraryDragOver={handleLibraryDragOver}
        onLibraryDrop={handleLibraryDrop}
        onCloseSearch={closeSearch}
        onNavigateToNextSearchHit={() => {
          handleNavigateReaderSearchHit(1);
        }}
        onNavigateToPreviousSearchHit={() => {
          handleNavigateReaderSearchHit(-1);
        }}
        onRenameFolder={handleRenameFolder}
        onRetryFailedImports={handleRetryFailedImports}
        onSearchDropdownScroll={setSearchDropdownScrollTop}
        onSearchInputInteract={reopenSearch}
        onSearchNavigateResults={handleSearchNavigateResults}
        onSearchQueryChange={handleSearchQueryChange}
        onSearchScopeChange={handleSearchScopeChange}
        onSearchSubmitSelection={handleSearchSubmitSelection}
        onSelectFolder={handleSelectFolder}
        onSelectPaper={handleSelectPaper}
        onSelectSearchHit={handleSelectSearchHit}
        onSelectSearchPaperGroup={handleSelectSearchPaperGroup}
        onReaderSelectionChange={setCurrentReaderSelection}
        readerJumpTarget={
          pendingSearchJumpTarget?.paperId === selectedPaperId
            ? pendingSearchJumpTarget
            : null
        }
        readerErrorMessage={readerErrorMessage}
        readerSearchHitNavigation={readerSearchHitNavigation}
        readerPaperId={selectedPaperId}
        readerPaperTitle={readerPaperTitle}
        readerPdfUrl={readerPdfUrl}
        searchDropdownScrollTop={searchDropdownScrollTop}
        searchQuery={searchQuery}
        searchResult={searchResult}
        searchScope={searchScope}
        selectedSearchItemId={selectedSearchItemId}
        selectedFolderId={selectedFolderId}
        selectedPaperId={selectedPaperId}
        systemStatus={systemStatus}
        isReaderLoading={isReaderLoading}
        isSearchOpen={isSearchOpen}
        isSearching={isSearching}
      />
      <PresentationDialog
        availablePapers={librarySnapshot.papers}
        currentStep={presentationState.currentStep}
        draftRequest={presentationState.draftRequest}
        errorMessage={presentationState.errorMessage}
        isBusy={presentationState.isBusy}
        isOpen={presentationState.isOpen}
        jobSnapshot={presentationState.jobSnapshot}
        onApprovePlan={() => {
          void presentationState.buildDeck();
        }}
        onBuildPlan={() => {
          void presentationState.buildPlan();
        }}
        onClose={presentationState.close}
        onDraftChange={presentationState.updateDraftRequest}
        onExportDeck={() => {
          void presentationState.exportDeck();
        }}
        onRevisePlan={(instruction) => {
          void presentationState.revisePlan(instruction);
        }}
        onSelectPaper={presentationState.togglePaperSelection}
        onSelectSvgPreview={(index) => {
          void presentationState.selectSvgPreview(index);
        }}
        svgPreviewContent={presentationState.svgPreviewContent}
        svgPreviewError={presentationState.svgPreviewError}
        svgPreviewIndex={presentationState.svgPreviewIndex}
      />
      <SettingsDialog
        activeSection="assistant"
        assistantApiKeyDraft={settingsState.assistantApiKeyDraft}
        draftAssistantSettings={settingsState.draftAssistantSettings}
        isOpen={isSettingsOpen}
        isSaving={settingsState.isSaving || !settingsState.isLoaded}
        onAssistantApiKeyChange={settingsState.setAssistantApiKeyDraft}
        onAssistantDraftChange={settingsState.setDraftAssistantSettings}
        onClose={() => {
          if (settingsState.isSaving) {
            return;
          }

          settingsState.resetDraftAssistantSettings();
          setIsSettingsOpen(false);
        }}
        onSave={() => {
          void settingsState.saveAssistantSettings().then((result) => {
            if (result === null) {
              return;
            }

            setIsSettingsOpen(false);
            setShouldResumeAssistantIntent(true);
          });
        }}
        saveErrorMessage={settingsState.saveErrorMessage}
      />
      <FolderDialog
        errorMessage={libraryErrorMessage}
        isSubmitting={isLibraryLoading}
        onCancel={handleFolderDialogCancel}
        onConfirm={handleFolderDialogConfirm}
        onNameChange={handleFolderDialogNameChange}
        state={folderDialogState}
      />
      <ImportPdfsDialog
        errorMessage={importErrorMessage}
        folders={librarySnapshot.folders}
        importResult={latestImportResult}
        isSubmitting={isImporting}
        newFolderName={newImportFolderName}
        onCancel={handleImportDialogCancel}
        onConfirm={handleImportDialogConfirm}
        onCreateFolder={handleImportDialogCreateFolder}
        onFolderChange={handleImportDialogFolderChange}
        onNewFolderNameChange={setNewImportFolderName}
        onRetryFailed={handleRetryFailedImports}
        selectedFolderId={importDialogState?.selectedFolderId ?? ''}
        showRetryAction={
          latestImportResult !== null && latestImportResult.failed.length > 0
        }
        state={
          importDialogState === null
            ? null
            : ({
                isOpen: true,
                pendingFileCount: importDialogState.pendingFilePaths.length,
              } satisfies ImportPdfsDialogState)
        }
      />
    </>
  );
};

export default App;
