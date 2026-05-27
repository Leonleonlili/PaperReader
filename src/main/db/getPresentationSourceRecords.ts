import type { DatabaseSync } from 'node:sqlite';

import type { PresentationSourceRecord } from '../../shared/presentation';

interface PresentationSourcePaperRow {
  abstractText: string;
  authorsJson: string;
  introductionText: string | null;
  paperId: string;
  paperTitle: string;
  pdfPath: string;
  parseStatus: 'pending' | 'done' | 'failed';
  venue: string | null;
  year: number | null;
}

interface PresentationSourceChunkRow {
  chunkId: string;
  chunkIndex: number;
  pageNumber: number;
  paperId: string;
  sectionLabel: string | null;
  text: string;
}

const CAPTION_MAX_CHARS = 280;
const CAPTION_LABEL_SOURCE = '([0-9]+[a-z]?|[ivxlcdm]+)';
const RESULT_KEYWORD_PATTERN =
  /\b(?:ablation|accuracy|baseline|benchmark|comparison|evaluation|experiment|latency|memory|performance|result|throughput)\b/i;
const CAPTION_KEYWORD_PATTERN = /\b(?:figure|table)\b/i;
const METHOD_KEYWORD_PATTERN =
  /\b(?:algorithm|architecture|decoding|design|inference|method|pipeline|propose|scheduler|system|training)\b/i;

const parseAuthors = (authorsJson: string): string[] => {
  try {
    const parsedValue = JSON.parse(authorsJson) as unknown;

    return Array.isArray(parsedValue)
      ? parsedValue
          .map((value) => String(value).trim())
          .filter((value) => value.length > 0)
      : [];
  } catch {
    return [];
  }
};

const truncateCaption = (value: string): string => {
  const normalizedValue = value.replace(/\s+/g, ' ').trim();

  if (normalizedValue.length <= CAPTION_MAX_CHARS) {
    return normalizedValue;
  }

  return `${normalizedValue.slice(0, CAPTION_MAX_CHARS)}...`;
};

const normalizeCaptionId = (prefix: 'figure' | 'table', label: string): string => {
  return `${prefix}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
};

const createNumberedCaptionPattern = (kind: 'figure' | 'table'): RegExp => {
  const prefixSource =
    kind === 'figure'
      ? String.raw`(?:fig\.\s*|figure\s+)`
      : String.raw`(?:tab\.\s*|table\s+)`;
  const labelBoundarySource =
    String.raw`(?=\s*(?:[:.\-]|[A-Z]|\b(?:shows?|lists?|presents?|reports?|summarizes?|compares?)\b))`;

  return new RegExp(
    String.raw`\b${prefixSource}${CAPTION_LABEL_SOURCE}${labelBoundarySource}\s*[:.\-]?\s*(.*)$`,
    'i',
  );
};

const extractNumberedCaption = ({
  kind,
  text,
}: {
  kind: 'figure' | 'table';
  text: string;
}): { caption: string; id: string } | null => {
  const normalizedText = text.replace(/\s+/g, ' ').trim();
  const strictCaptionMatch = createNumberedCaptionPattern(kind).exec(normalizedText);

  if (strictCaptionMatch === null) {
    return null;
  }

  const flexiblePattern =
    kind === 'figure'
      ? new RegExp(
          String.raw`\b(?:fig(?:ure)?\.?)\s*${CAPTION_LABEL_SOURCE}\s*[-:：]?\s*(.*)$`,
          'i',
        )
      : new RegExp(
          String.raw`\b(?:tab(?:le)?\.?)\s*${CAPTION_LABEL_SOURCE}\s*[-:：]?\s*(.*)$`,
          'i',
        );
  const flexibleMatch = flexiblePattern.exec(normalizedText);

  if (flexibleMatch !== null) {
    const label = flexibleMatch[1] ?? '1';

    return {
      caption: truncateCaption(normalizedText.slice(flexibleMatch.index)),
      id: normalizeCaptionId(kind, label),
    };
  }

  /* eslint-disable no-useless-escape -- Keep caption separators explicit across PDF text encodings. */
  const pattern =
    kind === 'figure'
      ? /\b(?:fig(?:ure)?\.?)\s*([0-9]+[a-z]?)\s*[:：.\-]?\s*(.*)$/i
      : /\btable\s*([0-9]+[a-z]?)\s*[:：.\-]?\s*(.*)$/i;
  /* eslint-enable no-useless-escape */
  const match = pattern.exec(normalizedText);

  if (match === null) {
    return null;
  }

  const label = match[1] ?? '1';

  return {
    caption: truncateCaption(normalizedText.slice(match.index)),
    id: normalizeCaptionId(kind, label),
  };
};

const scorePresentationChunk = (chunkRow: PresentationSourceChunkRow): number => {
  let score = 0;
  const hasNumberedCaption =
    extractNumberedCaption({ kind: 'figure', text: chunkRow.text }) !== null ||
    extractNumberedCaption({ kind: 'table', text: chunkRow.text }) !== null;

  if (!hasNumberedCaption && RESULT_KEYWORD_PATTERN.test(chunkRow.text)) {
    score += 10;
  }

  if (hasNumberedCaption || CAPTION_KEYWORD_PATTERN.test(chunkRow.text)) {
    score += 5;
  }

  if (!hasNumberedCaption && METHOD_KEYWORD_PATTERN.test(chunkRow.text)) {
    score += 5;
  }

  if (chunkRow.sectionLabel === 'abstract') {
    score += 3;
  }

  if (chunkRow.sectionLabel === 'introduction') {
    score += 2;
  }

  return score;
};

const compareChunkOrder = (
  left: PresentationSourceChunkRow,
  right: PresentationSourceChunkRow,
): number => {
  return (
    left.pageNumber - right.pageNumber ||
    left.chunkIndex - right.chunkIndex ||
    left.chunkId.localeCompare(right.chunkId)
  );
};

const selectPresentationChunks = ({
  chunkLimit,
  chunkRows,
}: {
  chunkLimit: number;
  chunkRows: PresentationSourceChunkRow[];
}): PresentationSourceChunkRow[] => {
  if (chunkRows.length <= chunkLimit) {
    return chunkRows.slice().sort(compareChunkOrder);
  }

  const selectedRowsById = new Map<string, PresentationSourceChunkRow>();

  chunkRows.slice(0, Math.min(2, chunkLimit)).forEach((chunkRow) => {
    selectedRowsById.set(chunkRow.chunkId, chunkRow);
  });

  chunkRows
    .slice()
    .sort((left, right) => {
      return (
        scorePresentationChunk(right) - scorePresentationChunk(left) ||
        compareChunkOrder(left, right)
      );
    })
    .forEach((chunkRow) => {
      if (selectedRowsById.size >= chunkLimit) {
        return;
      }

      selectedRowsById.set(chunkRow.chunkId, chunkRow);
    });

  return Array.from(selectedRowsById.values()).sort(compareChunkOrder);
};

const toSourceChunks = (
  chunkRows: PresentationSourceChunkRow[],
): PresentationSourceRecord['relevantChunks'] => {
  return chunkRows.map((chunkRow) => ({
    chunkId: chunkRow.chunkId,
    pageNumber: chunkRow.pageNumber,
    score: 1,
    sectionLabel: chunkRow.sectionLabel,
    text: chunkRow.text,
  }));
};

const buildAvailableFigures = (
  chunkRows: PresentationSourceChunkRow[],
): PresentationSourceRecord['availableFigures'] => {
  const figuresById = new Map<
    string,
    PresentationSourceRecord['availableFigures'][number]
  >();

  chunkRows.forEach((chunkRow) => {
    const caption = extractNumberedCaption({
      kind: 'figure',
      text: chunkRow.text,
    });

    if (caption !== null && !figuresById.has(caption.id)) {
      figuresById.set(caption.id, {
        caption: caption.caption,
        figureId: caption.id,
        pageNumber: chunkRow.pageNumber,
      });
    }
  });

  return Array.from(figuresById.values());
};

const buildAvailableTables = (
  chunkRows: PresentationSourceChunkRow[],
): PresentationSourceRecord['availableTables'] => {
  const tablesById = new Map<
    string,
    PresentationSourceRecord['availableTables'][number]
  >();

  chunkRows.forEach((chunkRow) => {
    const caption = extractNumberedCaption({
      kind: 'table',
      text: chunkRow.text,
    });

    if (caption !== null && !tablesById.has(caption.id)) {
      tablesById.set(caption.id, {
        caption: caption.caption,
        pageNumber: chunkRow.pageNumber,
        tableId: caption.id,
      });
    }
  });

  return Array.from(tablesById.values());
};

const buildWarnings = (parseStatus: PresentationSourcePaperRow['parseStatus']): string[] => {
  if (parseStatus === 'pending') {
    return ['Paper parsing is still pending, so source grounding may be limited.'];
  }

  if (parseStatus === 'failed') {
    return ['Paper parsing previously failed, so source grounding may be limited.'];
  }

  return [];
};

export const getPresentationSourceRecords = (
  database: DatabaseSync,
  input: {
    chunkLimitPerPaper: number;
    paperIds: string[];
  },
): PresentationSourceRecord[] => {
  if (input.paperIds.length === 0) {
    return [];
  }

  const uniquePaperIds = Array.from(new Set(input.paperIds));
  const placeholders = uniquePaperIds.map(() => '?').join(', ');

  const paperRows = database
    .prepare(
      `
        SELECT
          papers.id AS paperId,
          papers.title AS paperTitle,
          papers.abstract_text AS abstractText,
          papers.introduction_text AS introductionText,
          papers.pdf_path AS pdfPath,
          papers.authors_json AS authorsJson,
          papers.publication_year AS year,
          papers.venue AS venue,
          papers.parse_status AS parseStatus
        FROM papers
        WHERE papers.id IN (${placeholders})
      `,
    )
    .all(...uniquePaperIds) as unknown as PresentationSourcePaperRow[];

  const chunkRows = database
    .prepare(
      `
        SELECT
          paper_chunks.id AS chunkId,
          paper_chunks.paper_id AS paperId,
          paper_chunks.page_number AS pageNumber,
          paper_chunks.chunk_index AS chunkIndex,
          paper_chunks.section_type AS sectionLabel,
          paper_chunks.text_content AS text
        FROM paper_chunks
        WHERE paper_chunks.paper_id IN (${placeholders})
        ORDER BY
          paper_chunks.paper_id ASC,
          paper_chunks.page_number ASC,
          paper_chunks.chunk_index ASC,
          paper_chunks.id ASC
      `,
    )
    .all(...uniquePaperIds) as unknown as PresentationSourceChunkRow[];

  const chunksByPaperId = new Map<string, PresentationSourceChunkRow[]>();

  chunkRows.forEach((chunkRow) => {
    const existingChunks = chunksByPaperId.get(chunkRow.paperId) ?? [];
    existingChunks.push(chunkRow);
    chunksByPaperId.set(chunkRow.paperId, existingChunks);
  });

  const papersById = new Map(
    paperRows.map((paperRow) => {
      const paperChunks = chunksByPaperId.get(paperRow.paperId) ?? [];

      return [
        paperRow.paperId,
        {
          abstractText: paperRow.abstractText,
          authors: parseAuthors(paperRow.authorsJson),
          availableFigures: buildAvailableFigures(paperChunks),
          availableFormulaCaptures: [],
          availableTables: buildAvailableTables(paperChunks),
          introductionText: paperRow.introductionText,
          paperId: paperRow.paperId,
          paperTitle: paperRow.paperTitle,
          pdfPath: paperRow.pdfPath,
          parseStatus: paperRow.parseStatus,
          relevantChunks: toSourceChunks(
            selectPresentationChunks({
              chunkLimit: input.chunkLimitPerPaper,
              chunkRows: paperChunks,
            }),
          ),
          venue: paperRow.venue,
          warnings: buildWarnings(paperRow.parseStatus),
          year: paperRow.year,
        } satisfies PresentationSourceRecord,
      ];
    }),
  );

  return uniquePaperIds.flatMap((paperId) => {
    const record = papersById.get(paperId);
    return record === undefined ? [] : [record];
  });
};
