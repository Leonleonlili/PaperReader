import { useEffect, useRef } from 'react';

import type {
  SearchQueryResult,
  SearchResultHit,
  SearchScope,
} from '../../../shared/search';
import {
  getLibrarySearchHitItemId,
  getLibrarySearchPaperItemId,
} from './librarySearchState';

interface LibrarySearchDropdownProps {
  isOpen: boolean;
  isSearching: boolean;
  onClose: () => void;
  onScrollPositionChange?: (scrollTop: number) => void;
  onSelectPaperGroup: (paperId: string) => void;
  onSelectSearchHit: (paperId: string, hit: SearchResultHit) => void;
  result: SearchQueryResult | null;
  restoreScrollTop?: number;
  scope: SearchScope;
  selectedItemId?: string | null;
}

const getScopeLabel = (scope: SearchScope): string => {
  return scope === 'current-folder' ? 'Current Folder' : 'All Papers';
};

export const LibrarySearchDropdown = ({
  isOpen,
  isSearching,
  onClose,
  onScrollPositionChange = () => undefined,
  onSelectPaperGroup,
  onSelectSearchHit,
  result,
  restoreScrollTop = 0,
  scope,
  selectedItemId = null,
}: LibrarySearchDropdownProps) => {
  const groupsContainerRef = useRef<HTMLDivElement | null>(null);
  const selectedItemElementRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const container = groupsContainerRef.current;

    if (container === null) {
      return;
    }

    container.scrollTop = restoreScrollTop;
  }, [isOpen, restoreScrollTop, result]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    selectedItemElementRef.current?.scrollIntoView?.({
      block: 'nearest',
    });
  }, [isOpen, selectedItemId]);

  if (!isOpen) {
    return null;
  }

  const content = (() => {
    if (isSearching) {
      return <p className="library-search-dropdown__state">Searching...</p>;
    }

    if (result === null) {
      return <p className="library-search-dropdown__state">Start typing to search.</p>;
    }

    if (result.status === 'syntax_error') {
      return (
        <p className="library-search-dropdown__state">
          {result.errorMessage ?? 'Invalid search syntax'}
        </p>
      );
    }

    if (result.status === 'service_error') {
      return (
        <p className="library-search-dropdown__state">
          {result.errorMessage ?? 'Search is temporarily unavailable'}
        </p>
      );
    }

    if (result.paperGroups.length === 0) {
      return <p className="library-search-dropdown__state">No matches found</p>;
    }

    return null;
  })();

  return (
    <div className="library-search-dropdown" role="dialog">
      <div className="library-search-dropdown__header">
        <span className="library-search-dropdown__scope">{getScopeLabel(scope)}</span>
        <button
          className="library-search-dropdown__close"
          onClick={onClose}
          type="button"
        >
          Close
        </button>
      </div>
      {result !== null && result.status === 'ok' && result.paperGroups.length > 0 ? (
        <div
          className="library-search-dropdown__groups"
          onScroll={(event) => {
            onScrollPositionChange(event.currentTarget.scrollTop);
          }}
          ref={groupsContainerRef}
        >
          {result.paperGroups.map((paperGroup) => (
            <section className="library-search-dropdown__group" key={paperGroup.paperId}>
              <button
                aria-selected={selectedItemId === getLibrarySearchPaperItemId(paperGroup.paperId)}
                className={`library-search-dropdown__paper-button${
                  selectedItemId === getLibrarySearchPaperItemId(paperGroup.paperId)
                    ? ' library-search-dropdown__paper-button--active'
                    : ''
                }`}
                onClick={() => onSelectPaperGroup(paperGroup.paperId)}
                ref={(element) => {
                  if (selectedItemId === getLibrarySearchPaperItemId(paperGroup.paperId)) {
                    selectedItemElementRef.current = element;
                  }
                }}
                type="button"
              >
                <span className="library-search-dropdown__paper-title">
                  {paperGroup.paperTitle}
                </span>
                <span className="library-search-dropdown__paper-meta">
                  {paperGroup.folderName ?? 'Unfiled'}
                </span>
              </button>
              <ul className="library-search-dropdown__hit-list">
                {paperGroup.hits.map((hit) => (
                  <li key={hit.searchDocumentId}>
                    <button
                      aria-selected={selectedItemId === getLibrarySearchHitItemId(hit)}
                      className={`library-search-dropdown__hit-button${
                        selectedItemId === getLibrarySearchHitItemId(hit)
                          ? ' library-search-dropdown__hit-button--active'
                          : ''
                      }`}
                      onClick={() => onSelectSearchHit(paperGroup.paperId, hit)}
                      ref={(element) => {
                        if (selectedItemId === getLibrarySearchHitItemId(hit)) {
                          selectedItemElementRef.current = element;
                        }
                      }}
                      type="button"
                    >
                      <span className="library-search-dropdown__hit-label">
                        {hit.matchLabel}
                      </span>
                      <span
                        className="library-search-dropdown__hit-snippet"
                        dangerouslySetInnerHTML={{ __html: hit.snippetText }}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        content
      )}
    </div>
  );
};
