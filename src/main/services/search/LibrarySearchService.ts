import type { DatabaseSync } from 'node:sqlite';

import type {
  SearchQueryInput,
  SearchQueryResult,
  SearchResultHit,
  SearchResultPaperGroup,
  SearchScope,
} from '../../../shared/search';
import { deriveSearchAnchorText } from '../../../shared/search';
import type {
  ScoredSearchHit,
  SearchCandidateRow,
} from './types';

const CURRENT_PAPER_BOOST = 1000;
const CURRENT_FOLDER_BOOST = 200;
const TITLE_MATCH_BOOST = 50;
const TITLE_HIT_BOOST = 10;
const MAX_HIT_COUNT_BONUS = 5;
const DEFAULT_CANDIDATE_LIMIT = 50;

const isUnlimitedLimit = (value: number): boolean => {
  return value <= 0;
};

const normalizeQuery = (query: string): string => {
  return query.trim();
};

const hasBalancedQuotes = (query: string): boolean => {
  let quoteCount = 0;

  for (const character of query) {
    if (character === '"') {
      quoteCount += 1;
    }
  }

  return quoteCount % 2 === 0;
};

const hasBalancedParentheses = (query: string): boolean => {
  let depth = 0;
  let insideQuotes = false;

  for (const character of query) {
    if (character === '"') {
      insideQuotes = !insideQuotes;
      continue;
    }

    if (insideQuotes) {
      continue;
    }

    if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth -= 1;

      if (depth < 0) {
        return false;
      }
    }
  }

  return depth === 0 && insideQuotes === false;
};

const isObviouslyInvalidQuery = (query: string): boolean => {
  return !hasBalancedQuotes(query) || !hasBalancedParentheses(query);
};

const isFtsSyntaxError = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }

  return /fts5|syntax error|unterminated/i.test(error.message);
};

const normalizeRankScore = (rankScore: number): number => {
  if (!Number.isFinite(rankScore)) {
    return 0;
  }

  return -rankScore;
};

const getHitMatchLabel = (hit: SearchCandidateRow): string => {
  if (hit.sourceKind === 'title') {
    return 'Title match';
  }

  return hit.pageNumber === null ? 'Match' : `p.${hit.pageNumber}`;
};

const scoreSearchHit = (candidate: SearchCandidateRow): ScoredSearchHit => {
  const hitScore =
    normalizeRankScore(candidate.rankScore) +
    (candidate.sourceKind === 'title' ? TITLE_HIT_BOOST : 0);

  return {
    anchorText: deriveSearchAnchorText({
      fallbackText: candidate.anchorText,
      snippetText: candidate.snippetText,
      sourceKind: candidate.sourceKind,
    }),
    chunkIndex: candidate.chunkIndex,
    hitScore,
    matchLabel: getHitMatchLabel(candidate),
    pageNumber: candidate.pageNumber,
    searchDocumentId: candidate.searchDocumentId,
    snippetText: candidate.snippetText,
    sourceKind: candidate.sourceKind,
    sourceRefId: candidate.sourceRefId,
  };
};

const compareScoredHitsByDisplayOrder = (
  left: ScoredSearchHit,
  right: ScoredSearchHit,
): number => {
  if (left.sourceKind === 'title' && right.sourceKind !== 'title') {
    return -1;
  }

  if (left.sourceKind !== 'title' && right.sourceKind === 'title') {
    return 1;
  }

  if ((left.pageNumber ?? Number.MAX_SAFE_INTEGER) !== (right.pageNumber ?? Number.MAX_SAFE_INTEGER)) {
    return (left.pageNumber ?? Number.MAX_SAFE_INTEGER) - (right.pageNumber ?? Number.MAX_SAFE_INTEGER);
  }

  if ((left.chunkIndex ?? Number.MAX_SAFE_INTEGER) !== (right.chunkIndex ?? Number.MAX_SAFE_INTEGER)) {
    return (left.chunkIndex ?? Number.MAX_SAFE_INTEGER) - (right.chunkIndex ?? Number.MAX_SAFE_INTEGER);
  }

  if (right.hitScore !== left.hitScore) {
    return right.hitScore - left.hitScore;
  }

  return left.searchDocumentId.localeCompare(right.searchDocumentId);
};

const comparePaperGroups = (
  left: SearchResultPaperGroup,
  right: SearchResultPaperGroup,
): number => {
  if (right.groupScore !== left.groupScore) {
    return right.groupScore - left.groupScore;
  }

  return left.paperTitle.localeCompare(right.paperTitle);
};

export class LibrarySearchService {
  public constructor(private readonly database: DatabaseSync) {}

  query(input: SearchQueryInput): SearchQueryResult {
    const normalizedQuery = normalizeQuery(input.query);
    const effectiveScope: SearchScope =
      input.scope === 'current-folder' && input.folderId !== null
        ? 'current-folder'
        : 'all-papers';

    if (normalizedQuery.length === 0) {
      return {
        effectiveScope,
        paperGroups: [],
        query: normalizedQuery,
        status: 'empty',
      };
    }

    if (isObviouslyInvalidQuery(normalizedQuery)) {
      return {
        effectiveScope,
        errorMessage: 'Invalid search syntax',
        paperGroups: [],
        query: normalizedQuery,
        status: 'syntax_error',
      };
    }

    try {
      const candidateRows = this.listCandidateRows({
        effectiveScope,
        input,
        normalizedQuery,
      });

      return {
        effectiveScope,
        paperGroups: this.groupCandidateRows({
          candidateRows,
          currentFolderId: input.currentFolderId,
          currentPaperId: input.currentPaperId,
          limitHitsPerPaper: input.limitHitsPerPaper,
          limitPaperGroups: input.limitPaperGroups,
        }),
        query: normalizedQuery,
        status: 'ok',
      };
    } catch (error) {
      const isSyntaxError = isFtsSyntaxError(error);

      return {
        effectiveScope,
        errorMessage: isSyntaxError
          ? 'Invalid search syntax'
          : 'Search is temporarily unavailable',
        paperGroups: [],
        query: normalizedQuery,
        status: isSyntaxError ? 'syntax_error' : 'service_error',
      };
    }
  }

  private listCandidateRows({
    effectiveScope,
    input,
    normalizedQuery,
  }: {
    effectiveScope: SearchScope;
    input: SearchQueryInput;
    normalizedQuery: string;
  }): SearchCandidateRow[] {
    const scopeFilterSql =
      effectiveScope === 'current-folder'
        ? 'AND papers.folder_id = ?'
        : '';
    const hasUnlimitedResults =
      isUnlimitedLimit(input.limitHitsPerPaper) ||
      isUnlimitedLimit(input.limitPaperGroups);
    const candidateLimit = hasUnlimitedResults
      ? null
      : Math.max(
          DEFAULT_CANDIDATE_LIMIT,
          input.limitPaperGroups * Math.max(input.limitHitsPerPaper, 1) * 4,
        );
    const statement = this.database.prepare(
      `
        SELECT
          search_documents.id AS searchDocumentId,
          search_documents.paper_id AS paperId,
          papers.title AS paperTitle,
          papers.folder_id AS folderId,
          folders.name AS folderName,
          search_documents.source_kind AS sourceKind,
          search_documents.source_ref_id AS sourceRefId,
          search_documents.page_number AS pageNumber,
          search_documents.chunk_index AS chunkIndex,
          search_documents.text_content AS anchorText,
          snippet(search_documents_fts, 1, '<mark>', '</mark>', ' ... ', 18) AS snippetText,
          bm25(search_documents_fts) AS rankScore
        FROM search_documents_fts
        JOIN search_documents
          ON search_documents.id = search_documents_fts.search_document_id
        JOIN papers
          ON papers.id = search_documents.paper_id
        LEFT JOIN folders
          ON folders.id = papers.folder_id
        WHERE search_documents_fts MATCH ?
          ${scopeFilterSql}
        ORDER BY bm25(search_documents_fts) ASC
        ${candidateLimit === null ? '' : 'LIMIT ?'}
      `,
    );

    const rows = (() => {
      if (effectiveScope === 'current-folder') {
        return candidateLimit === null
          ? statement.all(normalizedQuery, input.folderId)
          : statement.all(normalizedQuery, input.folderId, candidateLimit);
      }

      return candidateLimit === null
        ? statement.all(normalizedQuery)
        : statement.all(normalizedQuery, candidateLimit);
    })();

    return (rows as Array<{
      anchorText: string;
      chunkIndex: number | null;
      folderId: string | null;
      folderName: string | null;
      pageNumber: number | null;
      paperId: string;
      paperTitle: string;
      rankScore: number;
      searchDocumentId: string;
      snippetText: string | null;
      sourceKind: 'title' | 'chunk';
      sourceRefId: string;
    }>).map((row) => ({
      anchorText: row.anchorText,
      chunkIndex: row.chunkIndex,
      folderId: row.folderId,
      folderName: row.folderName,
      pageNumber: row.pageNumber,
      paperId: row.paperId,
      paperTitle: row.paperTitle,
      rankScore: Number(row.rankScore),
      searchDocumentId: row.searchDocumentId,
      snippetText: row.snippetText ?? '',
      sourceKind: row.sourceKind,
      sourceRefId: row.sourceRefId,
    }));
  }

  private groupCandidateRows({
    candidateRows,
    currentFolderId,
    currentPaperId,
    limitHitsPerPaper,
    limitPaperGroups,
  }: {
    candidateRows: SearchCandidateRow[];
    currentFolderId: string | null;
    currentPaperId: string | null;
    limitHitsPerPaper: number;
    limitPaperGroups: number;
  }): SearchResultPaperGroup[] {
    const groups = new Map<
      string,
      {
        folderId: string | null;
        folderName: string | null;
        hits: ScoredSearchHit[];
        paperId: string;
        paperTitle: string;
      }
    >();

    candidateRows.forEach((candidateRow) => {
      const group = groups.get(candidateRow.paperId) ?? {
        folderId: candidateRow.folderId,
        folderName: candidateRow.folderName,
        hits: [],
        paperId: candidateRow.paperId,
        paperTitle: candidateRow.paperTitle,
      };

      group.hits.push(scoreSearchHit(candidateRow));
      groups.set(candidateRow.paperId, group);
    });

    return Array.from(groups.values())
      .map((group) => {
        const sortedHits = group.hits.sort(compareScoredHitsByDisplayOrder);
        const titleMatched = sortedHits.some((hit) => hit.sourceKind === 'title');
        const topHitScore = Math.max(...group.hits.map((hit) => hit.hitScore), 0);
        const groupScore =
          topHitScore +
          (group.paperId === currentPaperId ? CURRENT_PAPER_BOOST : 0) +
          (group.folderId !== null && group.folderId === currentFolderId
            ? CURRENT_FOLDER_BOOST
            : 0) +
          (titleMatched ? TITLE_MATCH_BOOST : 0) +
          Math.min(sortedHits.length, MAX_HIT_COUNT_BONUS);

        const limitedHits = isUnlimitedLimit(limitHitsPerPaper)
          ? sortedHits
          : sortedHits.slice(0, Math.max(limitHitsPerPaper, 1));

        return {
          folderId: group.folderId,
          folderName: group.folderName,
          groupScore,
          hits: limitedHits.map<SearchResultHit>((hit) => ({
            anchorText: hit.anchorText,
            chunkIndex: hit.chunkIndex,
            matchLabel: hit.matchLabel,
            pageNumber: hit.pageNumber,
            searchDocumentId: hit.searchDocumentId,
            snippetText: hit.snippetText,
            sourceKind: hit.sourceKind,
            sourceRefId: hit.sourceRefId,
          })),
          paperId: group.paperId,
          paperTitle: group.paperTitle,
          titleMatched,
        };
      })
      .sort(comparePaperGroups)
      .slice(
        0,
        isUnlimitedLimit(limitPaperGroups)
          ? Number.MAX_SAFE_INTEGER
          : Math.max(limitPaperGroups, 1),
      );
  }
}

export const createLibrarySearchService = ({
  database,
}: {
  database: DatabaseSync;
}): LibrarySearchService => {
  return new LibrarySearchService(database);
};
