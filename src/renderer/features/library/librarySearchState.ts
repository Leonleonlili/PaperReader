import type { SearchQueryResult, SearchResultHit } from '../../../shared/search';

export interface LibrarySearchPanelState {
  isSearchOpen: boolean;
  isSearching: boolean;
  searchQuery: string;
  searchResult: SearchQueryResult | null;
}

export type LibrarySearchDropdownItem =
  | {
      id: string;
      kind: 'paper';
      paperId: string;
    }
  | {
      hit: SearchResultHit;
      id: string;
      kind: 'hit';
      paperId: string;
    };

export const getLibrarySearchPaperItemId = (paperId: string): string => {
  return `paper:${paperId}`;
};

export const getLibrarySearchHitItemId = (hit: Pick<SearchResultHit, 'searchDocumentId'>): string => {
  return `hit:${hit.searchDocumentId}`;
};

export const buildLibrarySearchDropdownItems = (
  result: SearchQueryResult | null,
): LibrarySearchDropdownItem[] => {
  if (result === null || result.status !== 'ok') {
    return [];
  }

  return result.paperGroups.flatMap((paperGroup) => {
    const paperItem: LibrarySearchDropdownItem = {
      id: getLibrarySearchPaperItemId(paperGroup.paperId),
      kind: 'paper',
      paperId: paperGroup.paperId,
    };
    const hitItems: LibrarySearchDropdownItem[] = paperGroup.hits.map((hit) => ({
      hit,
      id: getLibrarySearchHitItemId(hit),
      kind: 'hit',
      paperId: paperGroup.paperId,
    }));

    return [paperItem, ...hitItems];
  });
};

export const findAdjacentLibrarySearchDropdownItemId = ({
  direction,
  result,
  selectedItemId,
}: {
  direction: -1 | 1;
  result: SearchQueryResult | null;
  selectedItemId: string | null;
}): string | null => {
  const items = buildLibrarySearchDropdownItems(result);

  if (items.length === 0) {
    return null;
  }

  if (selectedItemId === null) {
    return direction === -1
      ? items[items.length - 1]?.id ?? null
      : items[0]?.id ?? null;
  }

  const selectedIndex = items.findIndex((item) => item.id === selectedItemId);

  if (selectedIndex < 0) {
    return direction === -1
      ? items[items.length - 1]?.id ?? null
      : items[0]?.id ?? null;
  }

  const nextIndex = (selectedIndex + direction + items.length) % items.length;

  return items[nextIndex]?.id ?? null;
};

export const getLibrarySearchDropdownItemById = ({
  itemId,
  result,
}: {
  itemId: string | null;
  result: SearchQueryResult | null;
}): LibrarySearchDropdownItem | null => {
  if (itemId === null) {
    return null;
  }

  return buildLibrarySearchDropdownItems(result).find((item) => item.id === itemId) ?? null;
};

export const getLibrarySearchChunkHitItemsForPaper = ({
  paperId,
  result,
}: {
  paperId: string;
  result: SearchQueryResult | null;
}): SearchResultHit[] => {
  if (result === null || result.status !== 'ok') {
    return [];
  }

  return (
    result.paperGroups
      .find((paperGroup) => paperGroup.paperId === paperId)
      ?.hits.filter(
        (hit) => hit.sourceKind === 'chunk' && hit.pageNumber !== null,
      ) ?? []
  );
};

export const collapseLibrarySearch = (
  state: LibrarySearchPanelState,
): LibrarySearchPanelState => {
  return {
    ...state,
    isSearchOpen: false,
    isSearching: false,
  };
};

export const reopenLibrarySearch = (
  state: LibrarySearchPanelState,
): LibrarySearchPanelState => {
  if (state.searchQuery.trim().length === 0) {
    return state;
  }

  return {
    ...state,
    isSearchOpen: true,
  };
};
