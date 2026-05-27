import type { DragEventHandler } from 'react';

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
import { LibrarySearchDropdown } from './LibrarySearchDropdown';

interface LibrarySidebarProps {
  snapshot: LibrarySnapshot;
  isLoading: boolean;
  isImporting: boolean;
  isDropTargetActive: boolean;
  errorMessage: string | null;
  importResult: PdfImportResult | null;
  onCollapse?: () => void;
  selectedFolderId: string | null;
  selectedPaperId: string | null;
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
  onDragEnter?: DragEventHandler<HTMLElement>;
  onDragOver?: DragEventHandler<HTMLElement>;
  onDragLeave?: DragEventHandler<HTMLElement>;
  onDrop?: DragEventHandler<HTMLElement>;
}

const formatCountLabel = (
  count: number,
  singular: string,
  plural: string,
): string => {
  return `${count} ${count === 1 ? singular : plural}`;
};

const getPaperParseBadge = (
  paper: LibraryPaperSummary,
): {
  className: string;
  label: string;
  title: string;
} => {
  if (paper.parseStatus === 'done') {
    return {
      className: 'library-badge--parse-done',
      label: '解析成功',
      title: 'Paper text parsing completed.',
    };
  }

  if (paper.parseStatus === 'pending') {
    return {
      className: 'library-badge--parse-pending',
      label: '解析中',
      title: 'Paper text parsing is still running.',
    };
  }

  return {
    className: 'library-badge--parse-failed',
    label: '解析失败',
    title: 'Paper text parsing failed. Re-import or re-parse this PDF.',
  };
};

export const handleLibrarySearchInputKeyDown = ({
  key,
  onNavigateResults,
  onSubmitSelection,
  preventDefault,
}: {
  key: string;
  onNavigateResults: (direction: -1 | 1) => void;
  onSubmitSelection: () => void;
  preventDefault: () => void;
}): void => {
  if (key === 'ArrowDown') {
    preventDefault();
    onNavigateResults(1);
    return;
  }

  if (key === 'ArrowUp') {
    preventDefault();
    onNavigateResults(-1);
    return;
  }

  if (key === 'Enter') {
    preventDefault();
    onSubmitSelection();
  }
};

export const LibrarySidebar = ({
  snapshot,
  isLoading,
  isImporting,
  isDropTargetActive,
  errorMessage,
  importResult,
  onCollapse = () => undefined,
  selectedFolderId,
  selectedPaperId,
  onCreateFolder,
  onImportPdfs,
  onSelectFolder,
  onSelectPaper,
  onDeletePaper,
  onRenameFolder,
  onDeleteFolder,
  onRetryFailedImports,
  searchQuery = '',
  searchScope = 'current-folder',
  searchResult = null,
  isSearchOpen = false,
  isSearching = false,
  onSearchQueryChange = () => undefined,
  onSearchScopeChange = () => undefined,
  onSearchInputInteract = () => undefined,
  onSearchNavigateResults = () => undefined,
  onSearchSubmitSelection = () => undefined,
  onSearchDropdownScroll = () => undefined,
  onCloseSearch = () => undefined,
  onSelectSearchPaperGroup = () => undefined,
  onSelectSearchHit = () => undefined,
  searchDropdownScrollTop = 0,
  selectedSearchItemId = null,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
}: LibrarySidebarProps) => {
  const shouldShowImportSummary =
    importResult !== null && !importResult.canceled;
  const selectedFolder = snapshot.folders.find(
    (folder) => folder.id === selectedFolderId,
  );
  const visiblePapers =
    selectedFolderId === null
      ? snapshot.papers
      : snapshot.papers.filter((paper) => paper.folderId === selectedFolderId);

  const foldersContent = (() => {
    if (isLoading) {
      return (
        <p className="placeholder-card__text">
          Loading folders from the local library database...
        </p>
      );
    }

    if (errorMessage !== null) {
      return <p className="placeholder-card__text">{errorMessage}</p>;
    }

    if (snapshot.folders.length === 0) {
      return (
        <p className="placeholder-card__text">
          No folders yet. Create your first folder next and it will appear
          here.
        </p>
      );
    }

    return (
      <>
        <div className="library-filter-bar">
          <button
            aria-pressed={selectedFolderId === null}
            className={`library-filter-button${
              selectedFolderId === null ? ' library-filter-button--selected' : ''
            }`}
            onClick={() => onSelectFolder(null)}
            type="button"
          >
            All Papers
          </button>
        </div>
        <ul className="library-list">
        {snapshot.folders.map((folder) => (
          <li className="library-list__item" key={folder.id}>
            <button
              aria-pressed={selectedFolderId === folder.id}
              className={`library-list__select-button${
                selectedFolderId === folder.id
                  ? ' library-list__select-button--selected'
                  : ''
              }`}
              onClick={() => onSelectFolder(folder.id)}
              type="button"
            >
              <span className="library-list__row">
                <span className="library-list__label-group">
                  {folder.color !== null ? (
                    <span
                      aria-hidden="true"
                      className="library-list__swatch"
                      style={{ backgroundColor: folder.color }}
                    />
                  ) : null}
                  <span className="library-list__title">{folder.name}</span>
                </span>
                <span className="library-list__meta">
                  {folder.paperCount}{' '}
                  {folder.paperCount === 1 ? 'paper' : 'papers'}
                </span>
              </span>
            </button>
            <div className="library-list__actions">
              <button
                className="inline-action-button"
                onClick={() => onRenameFolder(folder)}
                type="button"
              >
                Rename
              </button>
              <button
                className="inline-action-button inline-action-button--danger"
                onClick={() => onDeleteFolder(folder)}
                type="button"
              >
                Delete
              </button>
            </div>
          </li>
        ))}
        </ul>
      </>
    );
  })();

  const papersContent = (() => {
    if (isLoading) {
      return (
        <p className="placeholder-card__text">
          Loading imported papers and arXiv records...
        </p>
      );
    }

    if (errorMessage !== null) {
      return <p className="placeholder-card__text">{errorMessage}</p>;
    }

    if (snapshot.papers.length === 0) {
      return (
        <p className="placeholder-card__text">
          No papers imported yet. Once we wire the import flow, this list will
          come directly from SQLite.
        </p>
      );
    }

    if (visiblePapers.length === 0) {
      return (
        <p className="placeholder-card__text">
          {selectedFolder === undefined
            ? 'No papers match the current selection yet.'
            : `No papers in ${selectedFolder.name} yet.`}
        </p>
      );
    }

    return (
      <>
        <ul className="library-list">
        {visiblePapers.map((paper) => {
          const parseBadge = getPaperParseBadge(paper);

          return (
            <li className="library-list__item library-list__item--paper" key={paper.id}>
              <span className="library-list__paper-content">
                <button
                  aria-pressed={selectedPaperId === paper.id}
                  className={`library-list__select-button${
                    selectedPaperId === paper.id
                      ? ' library-list__select-button--selected'
                      : ''
                  }`}
                  onClick={() => onSelectPaper(paper.id)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    onDeletePaper(paper);
                  }}
                  title={paper.title}
                  type="button"
                >
                  <span className="library-list__title">{paper.title}</span>
                </button>
                <span
                  className={`library-badge library-badge--parse ${parseBadge.className}`}
                  title={parseBadge.title}
                >
                  {parseBadge.label}
                </span>
              </span>
            </li>
          );
        })}
        </ul>
      </>
    );
  })();

  return (
    <aside
      className="panel panel--library"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="panel__header">
        <div className="panel__header-row">
          <div>
            <p className="panel__eyebrow">Left Panel</p>
            <h2 className="panel__title">Library</h2>
          </div>
          <div className="panel__header-actions">
            <button
              aria-label="Collapse Library panel"
              className="panel-action-button"
              onClick={onCollapse}
              type="button"
            >
              Hide
            </button>
            <button
              className="panel-action-button"
              disabled={isImporting}
              onClick={onImportPdfs}
              type="button"
            >
              Import PDFs
            </button>
            <button
              className="panel-action-button"
              disabled={isImporting}
              onClick={onCreateFolder}
              type="button"
            >
              New Folder
            </button>
          </div>
        </div>
        <div className="library-search">
          <label className="library-search__label" htmlFor="library-search-input">
            Search Library
          </label>
          <div className="library-search__controls">
            <input
              className="library-search__input"
              id="library-search-input"
              onClick={onSearchInputInteract}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              onFocus={onSearchInputInteract}
              onKeyDown={(event) => {
                handleLibrarySearchInputKeyDown({
                  key: event.key,
                  onNavigateResults: onSearchNavigateResults,
                  onSubmitSelection: onSearchSubmitSelection,
                  preventDefault: () => {
                    event.preventDefault();
                  },
                });
              }}
              placeholder="Search titles and parsed text"
              type="search"
              value={searchQuery}
            />
            <select
              aria-label="Search scope"
              className="library-search__scope-select"
              onChange={(event) =>
                onSearchScopeChange(event.target.value as SearchScope)
              }
              value={searchScope}
            >
              <option value="current-folder">Current Folder</option>
              <option value="all-papers">All Papers</option>
            </select>
          </div>
          <LibrarySearchDropdown
            isOpen={isSearchOpen}
            isSearching={isSearching}
            onClose={onCloseSearch}
            onScrollPositionChange={onSearchDropdownScroll}
            onSelectPaperGroup={onSelectSearchPaperGroup}
            onSelectSearchHit={onSelectSearchHit}
            result={searchResult}
            restoreScrollTop={searchDropdownScrollTop}
            scope={searchResult?.effectiveScope ?? searchScope}
            selectedItemId={selectedSearchItemId}
          />
        </div>
      </div>
      <div className="panel__body panel__body--stack">
        {isDropTargetActive ? (
          <section className="library-drop-target">
            <strong className="placeholder-card__title">
              Drop PDFs here to import them
            </strong>
            <p className="placeholder-card__text">
              Release your files and then choose the destination folder in the
              import dialog.
            </p>
          </section>
        ) : null}
        {shouldShowImportSummary ? (
          <section className="library-import-summary">
            <strong className="placeholder-card__title">Latest Import</strong>
            <p className="placeholder-card__text">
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
              <p className="library-import-summary__error">
                {importResult.failed[0]?.errorMessage}
              </p>
            ) : null}
            <details className="library-import-details">
              <summary className="library-import-details__summary">
                Review Details
              </summary>
              <div className="library-import-details__body">
                {importResult.imported.length > 0 ? (
                  <div>
                    <strong className="library-import-details__title">
                      Imported
                    </strong>
                    <ul className="library-import-details__list">
                      {importResult.imported.map((paper) => (
                        <li key={paper.paperId}>{paper.originalFileName}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {importResult.duplicates.length > 0 ? (
                  <div>
                    <strong className="library-import-details__title">
                      Duplicates
                    </strong>
                    <ul className="library-import-details__list">
                      {importResult.duplicates.map((paper) => (
                        <li key={paper.sourceFilePath}>
                          {paper.originalFileName}: {paper.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {importResult.failed.length > 0 ? (
                  <div>
                    <strong className="library-import-details__title">
                      Failed
                    </strong>
                    <ul className="library-import-details__list">
                      {importResult.failed.map((paper) => (
                        <li key={paper.sourceFilePath}>
                          {paper.originalFileName}: {paper.errorMessage}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </details>
            {importResult.failed.length > 0 ? (
              <button
                className="inline-action-button"
                disabled={isImporting}
                onClick={onRetryFailedImports}
                type="button"
              >
                Retry Failed
              </button>
            ) : null}
          </section>
        ) : null}
        <section className="placeholder-card">
          <strong className="placeholder-card__title">Folders</strong>
          {foldersContent}
        </section>
        <section className="placeholder-card">
          <strong className="placeholder-card__title">Paper List</strong>
          {papersContent}
        </section>
      </div>
    </aside>
  );
};
