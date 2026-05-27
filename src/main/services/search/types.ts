import type { SearchResultHit, SearchResultPaperGroup, SearchScope, SearchSourceKind } from '../../../shared/search';

export interface SearchCandidateRow {
  anchorText: string;
  chunkIndex: number | null;
  folderId: string | null;
  folderName: string | null;
  pageNumber: number | null;
  paperId: string;
  paperTitle: string;
  rankScore: number;
  searchDocumentId: string;
  snippetText: string;
  sourceKind: SearchSourceKind;
  sourceRefId: string;
}

export interface ScoredSearchHit extends SearchResultHit {
  hitScore: number;
}

export interface ScoredSearchPaperGroup extends SearchResultPaperGroup {
  effectiveScope: SearchScope;
  hits: ScoredSearchHit[];
}
