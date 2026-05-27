import type { PaperParagraphChunk, PaperTextLine } from './types';

const KNOWN_SECTION_HEADING_PATTERN =
  /^(abstract|(?:[0-9]+\.?|[ivx]+\.?)?\s*introduction)$/i;

const getMedianFontSize = (lines: PaperTextLine[]): number => {
  if (lines.length === 0) {
    return 0;
  }

  const sortedFontSizes = [...lines]
    .map((line) => line.fontSize)
    .sort((left, right) => left - right);

  return sortedFontSizes[Math.floor(sortedFontSizes.length / 2)] ?? 0;
};

const isHeadingLikeLine = (line: PaperTextLine, medianFontSize: number): boolean => {
  const trimmedText = line.text.trim();

  if (KNOWN_SECTION_HEADING_PATTERN.test(trimmedText)) {
    return true;
  }

  const wordCount = trimmedText.split(/\s+/).filter(Boolean).length;

  return wordCount <= 10 && line.fontSize >= medianFontSize * 1.18;
};

export const groupLinesIntoParagraphChunks = (
  lines: PaperTextLine[],
): PaperParagraphChunk[] => {
  if (lines.length === 0) {
    return [];
  }

  const orderedLines = lines
    .map((line, index) => ({
      index,
      line,
    }))
    .sort((left, right) => {
      if (left.line.pageNumber !== right.line.pageNumber) {
        return left.line.pageNumber - right.line.pageNumber;
      }

      return left.index - right.index;
    })
    .map((entry) => entry.line);
  const medianFontSize = getMedianFontSize(orderedLines);
  const chunks: PaperParagraphChunk[] = [];
  const chunkIndexByPage = new Map<number, number>();
  let currentChunkLines: PaperTextLine[] = [];
  let currentChunkIsHeadingLike = false;
  let currentPageNumber: number | null = null;

  const flushChunk = () => {
    if (currentChunkLines.length === 0 || currentPageNumber === null) {
      return;
    }

    const nextChunkIndex = chunkIndexByPage.get(currentPageNumber) ?? 0;

    chunks.push({
      bboxJson: null,
      charEnd: null,
      charStart: null,
      chunkIndex: nextChunkIndex,
      isHeadingLike: currentChunkIsHeadingLike,
      pageNumber: currentPageNumber,
      sectionType: null,
      textContent: currentChunkLines.map((line) => line.text.trim()).join(' '),
    });

    chunkIndexByPage.set(currentPageNumber, nextChunkIndex + 1);
    currentChunkLines = [];
    currentChunkIsHeadingLike = false;
    currentPageNumber = null;
  };

  orderedLines.forEach((line, index) => {
    const previousLine = orderedLines[index - 1];
    const lineIsHeadingLike = isHeadingLikeLine(line, medianFontSize);
    const isSamePageAsPrevious =
      previousLine !== undefined && previousLine.pageNumber === line.pageNumber;
    const verticalGap = isSamePageAsPrevious ? line.top - previousLine.bottom : 0;
    const indentDelta = isSamePageAsPrevious
      ? Math.abs(line.minX - previousLine.minX)
      : 0;
    const startsNewChunk =
      currentChunkLines.length === 0 ||
      previousLine === undefined ||
      line.pageNumber !== previousLine.pageNumber ||
      lineIsHeadingLike ||
      currentChunkIsHeadingLike ||
      verticalGap > medianFontSize * 0.9 ||
      indentDelta > medianFontSize * 0.75;

    if (startsNewChunk) {
      flushChunk();
      currentPageNumber = line.pageNumber;
      currentChunkIsHeadingLike = lineIsHeadingLike;
    }

    currentChunkLines.push(line);
  });

  flushChunk();

  return chunks;
};
