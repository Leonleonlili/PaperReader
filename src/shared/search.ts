export const SEARCH_QUERY_CHANNEL = 'search:query';

const SEARCH_SNIPPET_SEPARATOR_PATTERN = /\s\.\.\.\s/g;
const SEARCH_SNIPPET_MARKUP_PATTERN = /<\/?mark>/gi;
const SEARCH_SNIPPET_WHITESPACE_PATTERN = /\s+/g;
const SEARCH_SNIPPET_EDGE_ELLIPSIS_PATTERN = /^(?:\.\.\.\s*)+|(?:\s*\.\.\.)+$/g;

export type SearchScope = 'current-folder' | 'all-papers';
export type SearchResultStatus =
  | 'ok'
  | 'empty'
  | 'syntax_error'
  | 'service_error';
export type SearchSourceKind = 'title' | 'chunk';

export interface SearchQueryInput {
  currentFolderId: string | null;
  currentPaperId: string | null;
  folderId: string | null;
  limitHitsPerPaper: number;
  limitPaperGroups: number;
  query: string;
  scope: SearchScope;
}

export interface SearchResultHit {
  anchorText: string | null;
  chunkIndex: number | null;
  matchLabel: string;
  pageNumber: number | null;
  searchDocumentId: string;
  snippetText: string;
  sourceKind: SearchSourceKind;
  sourceRefId: string;
}

export interface SearchResultPaperGroup {
  folderId: string | null;
  folderName: string | null;
  groupScore: number;
  hits: SearchResultHit[];
  paperId: string;
  paperTitle: string;
  titleMatched: boolean;
}

export interface SearchQueryResult {
  effectiveScope: SearchScope;
  errorMessage?: string;
  paperGroups: SearchResultPaperGroup[];
  query: string;
  status: SearchResultStatus;
}

const normalizeAnchorSegment = (value: string): string => {
  return value
    .replace(SEARCH_SNIPPET_MARKUP_PATTERN, '')
    .replace(SEARCH_SNIPPET_EDGE_ELLIPSIS_PATTERN, ' ')
    .replace(SEARCH_SNIPPET_WHITESPACE_PATTERN, ' ')
    .trim();
};

export const deriveSearchAnchorText = ({
  fallbackText,
  snippetText,
  sourceKind,
}: {
  fallbackText: string | null;
  snippetText: string;
  sourceKind: SearchSourceKind;
}): string | null => {
  if (sourceKind !== 'chunk') {
    return null;
  }

  const rawSnippetSegments = snippetText
    .split(SEARCH_SNIPPET_SEPARATOR_PATTERN)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  const prioritizedSegments = rawSnippetSegments.filter((segment) =>
    /<mark>/i.test(segment),
  );
  const bestSegmentSource =
    (prioritizedSegments.length > 0 ? prioritizedSegments : rawSnippetSegments).sort(
      (left, right) =>
        normalizeAnchorSegment(right).length - normalizeAnchorSegment(left).length,
    )[0] ?? '';
  const bestSegment = normalizeAnchorSegment(bestSegmentSource);

  if (bestSegment.length > 0) {
    return bestSegment;
  }

  const normalizedFallback = normalizeAnchorSegment(fallbackText ?? '');

  return normalizedFallback.length > 0 ? normalizedFallback : null;
};
