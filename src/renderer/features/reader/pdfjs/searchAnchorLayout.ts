import type { ReaderAnnotationRect } from '../../../../shared/readerAnnotations';

interface PdfJsTextItemLike {
  height?: number;
  str?: string;
  transform?: number[];
  width?: number;
}

interface PdfJsTextContentLike {
  items: unknown[];
}

interface PdfJsPageLike {
  getTextContent: () => Promise<PdfJsTextContentLike>;
}

interface PageTextItem {
  fontSize: number;
  height: number;
  itemIndex: number;
  pageNumber: number;
  text: string;
  width: number;
  x: number;
  y: number;
}

interface PageTextLine {
  bottom: number;
  fontSize: number;
  maxX: number;
  minX: number;
  pageNumber: number;
  text: string;
  top: number;
}

export interface PageParagraphAnchor {
  chunkIndex: number;
  lineTexts?: string[];
  pageNumber: number;
  rects: ReaderAnnotationRect[];
  textContent: string;
}

const KNOWN_SECTION_HEADING_PATTERN =
  /^(abstract|(?:[0-9]+\.?|[ivx]+\.?)?\s*introduction)$/i;

const isPdfJsTextItemLike = (value: unknown): value is PdfJsTextItemLike => {
  return typeof value === 'object' && value !== null && 'str' in value;
};

const normalizeParagraphText = (value: string): string => {
  return value
    .toLowerCase()
    .replace(/[-\u00ad\u2010-\u2015]/g, ' ')
    .replace(/[.,;:!?()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const tokenizeNormalizedText = (value: string): string[] => {
  return value.split(' ').filter((token) => token.length > 0);
};

const countLeadingMatchingTokens = (
  leftTokens: string[],
  rightTokens: string[],
): number => {
  let matchingTokenCount = 0;

  while (
    matchingTokenCount < leftTokens.length &&
    matchingTokenCount < rightTokens.length &&
    leftTokens[matchingTokenCount] === rightTokens[matchingTokenCount]
  ) {
    matchingTokenCount += 1;
  }

  return matchingTokenCount;
};

const countSharedTokens = (leftTokens: string[], rightTokens: string[]): number => {
  const remainingCounts = new Map<string, number>();

  leftTokens.forEach((token) => {
    remainingCounts.set(token, (remainingCounts.get(token) ?? 0) + 1);
  });

  return rightTokens.reduce((sharedTokenCount, token) => {
    const remainingCount = remainingCounts.get(token) ?? 0;

    if (remainingCount <= 0) {
      return sharedTokenCount;
    }

    remainingCounts.set(token, remainingCount - 1);
    return sharedTokenCount + 1;
  }, 0);
};

const buildClusteredColumnBuckets = (
  pageItems: PageTextItem[],
  pageWidth: number,
): PageTextItem[][] | null => {
  const narrowItems = pageItems.filter((item) => item.width <= pageWidth * 0.62);
  const clusteringItems = narrowItems.length >= 4 ? narrowItems : pageItems;
  const itemStarts = clusteringItems.map((item) => item.x);
  let leftCenter = Math.min(...itemStarts);
  let rightCenter = Math.max(...itemStarts);

  if (Math.abs(rightCenter - leftCenter) < Math.max(pageWidth * 0.18, 90)) {
    return null;
  }

    for (let iteration = 0; iteration < 8; iteration += 1) {
      const leftCluster = clusteringItems.filter((item) => {
      const center = item.x;

      return Math.abs(center - leftCenter) <= Math.abs(center - rightCenter);
    });
    const rightCluster = clusteringItems.filter((item) => {
      const center = item.x;

      return Math.abs(center - rightCenter) < Math.abs(center - leftCenter);
    });

    if (leftCluster.length === 0 || rightCluster.length === 0) {
      return null;
    }

    leftCenter =
      leftCluster.reduce((sum, item) => sum + item.x, 0) /
      leftCluster.length;
    rightCenter =
      rightCluster.reduce((sum, item) => sum + item.x, 0) /
      rightCluster.length;
  }

  const clusteredLeftItems = pageItems.filter((item) => {
    const center = item.x;

    return Math.abs(center - leftCenter) <= Math.abs(center - rightCenter);
  });
  const clusteredRightItems = pageItems.filter((item) => {
    const center = item.x;

    return Math.abs(center - rightCenter) < Math.abs(center - leftCenter);
  });

  if (clusteredLeftItems.length < 2 || clusteredRightItems.length < 2) {
    return null;
  }

  return [clusteredLeftItems, clusteredRightItems].sort((leftColumn, rightColumn) => {
    return (
      Math.min(...leftColumn.map((item) => item.x)) -
      Math.min(...rightColumn.map((item) => item.x))
    );
  });
};

const buildColumnBuckets = (pageItems: PageTextItem[]): PageTextItem[][] => {
  if (pageItems.length < 4) {
    return [pageItems];
  }

  const sortedByX = [...pageItems].sort((left, right) => left.x - right.x);
  const pageMinX = Math.min(...sortedByX.map((item) => item.x));
  const pageMaxX = Math.max(...sortedByX.map((item) => item.x + item.width));
  const pageWidth = pageMaxX - pageMinX;
  let largestGap = 0;
  let splitX = 0;

  for (let index = 0; index < sortedByX.length - 1; index += 1) {
    const currentItem = sortedByX[index];
    const nextItem = sortedByX[index + 1];
    const gap = nextItem.x - (currentItem.x + currentItem.width);

    if (gap > largestGap) {
      largestGap = gap;
      splitX = currentItem.x + currentItem.width + gap / 2;
    }
  }

  if (largestGap >= Math.max(pageWidth * 0.12, 60)) {
    const leftColumnItems = pageItems.filter((item) => item.x < splitX);
    const rightColumnItems = pageItems.filter((item) => item.x >= splitX);

    if (leftColumnItems.length >= 2 && rightColumnItems.length >= 2) {
      return [leftColumnItems, rightColumnItems].sort((leftColumn, rightColumn) => {
        return (
          Math.min(...leftColumn.map((item) => item.x)) -
          Math.min(...rightColumn.map((item) => item.x))
        );
      });
    }
  }

  return buildClusteredColumnBuckets(pageItems, pageWidth) ?? [pageItems];
};

const mapItemsToLine = (lineItems: PageTextItem[]): PageTextLine => {
  const orderedItems = [...lineItems].sort((left, right) => {
    if (left.x !== right.x) {
      return left.x - right.x;
    }

    return left.itemIndex - right.itemIndex;
  });
  const text = orderedItems.reduce((lineText, item, index) => {
    if (index === 0) {
      return item.text;
    }

    const previousItem = orderedItems[index - 1];
    const gap = item.x - (previousItem.x + previousItem.width);
    const shouldInsertSpace = gap > Math.max(previousItem.fontSize * 0.25, 2);

    return `${lineText}${shouldInsertSpace ? ' ' : ''}${item.text}`;
  }, '');

  return {
    bottom: Math.max(...orderedItems.map((item) => item.y + item.height)),
    fontSize:
      orderedItems.reduce((sum, item) => sum + item.fontSize, 0) /
      orderedItems.length,
    maxX: Math.max(...orderedItems.map((item) => item.x + item.width)),
    minX: Math.min(...orderedItems.map((item) => item.x)),
    pageNumber: orderedItems[0]?.pageNumber ?? 1,
    text,
    top: Math.min(...orderedItems.map((item) => item.y)),
  };
};

const splitLineItemsOnLargeGaps = (lineItems: PageTextItem[]): PageTextItem[][] => {
  if (lineItems.length <= 1) {
    return [lineItems];
  }

  const orderedItems = [...lineItems].sort((left, right) => {
    if (left.x !== right.x) {
      return left.x - right.x;
    }

    return left.itemIndex - right.itemIndex;
  });
  const splitLines: PageTextItem[][] = [];
  let currentLineItems: PageTextItem[] = [];

  orderedItems.forEach((item) => {
    const previousItem = currentLineItems[currentLineItems.length - 1];

    if (previousItem === undefined) {
      currentLineItems.push(item);
      return;
    }

    const gap = item.x - (previousItem.x + previousItem.width);
    const splitGapThreshold = Math.max(
      Math.max(previousItem.fontSize, item.fontSize) * 3.5,
      48,
    );

    if (gap > splitGapThreshold) {
      splitLines.push(currentLineItems);
      currentLineItems = [item];
      return;
    }

    currentLineItems.push(item);
  });

  if (currentLineItems.length > 0) {
    splitLines.push(currentLineItems);
  }

  return splitLines;
};

const groupTextItemsIntoLines = (items: PageTextItem[]): PageTextLine[] => {
  const pageItems = items.filter((item) => item.text.trim().length > 0);

  if (pageItems.length === 0) {
    return [];
  }

  const lines: PageTextLine[] = [];

  buildColumnBuckets(pageItems).forEach((columnItems) => {
    const sortedColumnItems = [...columnItems].sort((left, right) => {
      if (Math.abs(left.y - right.y) > 2) {
        return left.y - right.y;
      }

      if (left.x !== right.x) {
        return left.x - right.x;
      }

      return left.itemIndex - right.itemIndex;
    });
    let currentLineItems: PageTextItem[] = [];

    const flushLine = () => {
      if (currentLineItems.length === 0) {
        return;
      }

      splitLineItemsOnLargeGaps(currentLineItems).forEach((lineItems) => {
        lines.push(mapItemsToLine(lineItems));
      });
      currentLineItems = [];
    };

    sortedColumnItems.forEach((item) => {
      const lastItem = currentLineItems[currentLineItems.length - 1];

      if (
        lastItem !== undefined &&
        Math.abs(lastItem.y - item.y) > Math.max(lastItem.height, item.height) * 0.6
      ) {
        flushLine();
      }

      currentLineItems.push(item);
    });

    flushLine();
  });

  return lines;
};

const getMedianFontSize = (lines: PageTextLine[]): number => {
  if (lines.length === 0) {
    return 0;
  }

  const sortedFontSizes = [...lines]
    .map((line) => line.fontSize)
    .sort((left, right) => left - right);

  return sortedFontSizes[Math.floor(sortedFontSizes.length / 2)] ?? 0;
};

const isHeadingLikeLine = (line: PageTextLine, medianFontSize: number): boolean => {
  const trimmedText = line.text.trim();

  if (KNOWN_SECTION_HEADING_PATTERN.test(trimmedText)) {
    return true;
  }

  const wordCount = trimmedText.split(/\s+/).filter(Boolean).length;

  return wordCount <= 10 && line.fontSize >= medianFontSize * 1.18;
};

const clampNormalizedValue = (value: number): number => {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
};

const toNormalizedRect = (
  line: PageTextLine,
  pageWidth: number,
  pageHeight: number,
): ReaderAnnotationRect | null => {
  if (pageWidth <= 0 || pageHeight <= 0) {
    return null;
  }

  const x = clampNormalizedValue(line.minX / pageWidth);
  const y = clampNormalizedValue(line.top / pageHeight);
  const right = clampNormalizedValue(line.maxX / pageWidth);
  const bottom = clampNormalizedValue(line.bottom / pageHeight);
  const width = right - x;
  const height = bottom - y;

  if (width <= 0 || height <= 0) {
    return null;
  }

  return {
    height,
    width,
    x,
    y,
  };
};

const extractPageTextItems = async ({
  page,
  pageHeight,
  pageNumber,
}: {
  page: PdfJsPageLike;
  pageHeight: number;
  pageNumber: number;
}): Promise<PageTextItem[]> => {
  const textContent = await page.getTextContent();
  const items: PageTextItem[] = [];

  textContent.items.forEach((rawItem, itemIndex) => {
    if (!isPdfJsTextItemLike(rawItem) || rawItem.str?.trim().length === 0) {
      return;
    }

    const transform = rawItem.transform ?? [0, 0, 0, 0, 0, 0];
    const fontSize = Math.max(
      Math.abs(Number(transform[0] ?? 0)),
      Math.abs(Number(transform[3] ?? 0)),
      Number(rawItem.height ?? 0),
    );
    const height = Math.max(Number(rawItem.height ?? 0), fontSize);
    const pdfSpaceX = Number(transform[4] ?? 0);
    const pdfSpaceY = Number(transform[5] ?? 0);
    const pageSpaceTop = Math.max(0, pageHeight - pdfSpaceY - height);

    items.push({
      fontSize,
      height,
      itemIndex,
      pageNumber,
      text: rawItem.str ?? '',
      width: Number(rawItem.width ?? 0),
      x: pdfSpaceX,
      y: pageSpaceTop,
    });
  });

  return items;
};

export const buildPageParagraphAnchors = async ({
  page,
  pageHeight,
  pageNumber,
  pageWidth,
}: {
  page: PdfJsPageLike;
  pageHeight: number;
  pageNumber: number;
  pageWidth: number;
}): Promise<PageParagraphAnchor[]> => {
  const lines = groupTextItemsIntoLines(
    await extractPageTextItems({
      page,
      pageHeight,
      pageNumber,
    }),
  );

  if (lines.length === 0) {
    return [];
  }

  // `groupTextItemsIntoLines` already emits lines in reading order:
  // top-to-bottom within each detected column, then left column before right column.
  // Re-sorting by `top` here re-interleaves both columns and breaks multi-line anchors.
  const orderedLines = lines;
  const medianFontSize = getMedianFontSize(orderedLines);
  const anchors: PageParagraphAnchor[] = [];
  let currentAnchorLines: PageTextLine[] = [];
  let currentChunkIndex = 0;
  let currentAnchorIsHeadingLike = false;

  const flushAnchor = () => {
    if (currentAnchorLines.length === 0) {
      return;
    }

    const rects = currentAnchorLines
      .map((line) => toNormalizedRect(line, pageWidth, pageHeight))
      .filter((rect): rect is ReaderAnnotationRect => rect !== null);

    anchors.push({
      chunkIndex: currentChunkIndex,
      lineTexts: currentAnchorLines.map((line) => line.text.trim()),
      pageNumber,
      rects,
      textContent: currentAnchorLines.map((line) => line.text.trim()).join(' '),
    });

    currentChunkIndex += 1;
    currentAnchorLines = [];
    currentAnchorIsHeadingLike = false;
  };

  orderedLines.forEach((line, index) => {
    const previousLine = orderedLines[index - 1];
    const lineIsHeadingLike = isHeadingLikeLine(line, medianFontSize);
    const verticalGap =
      previousLine === undefined ? 0 : line.top - previousLine.bottom;
    const indentDelta =
      previousLine === undefined ? 0 : Math.abs(line.minX - previousLine.minX);
    const startsNewAnchor =
      currentAnchorLines.length === 0 ||
      previousLine === undefined ||
      lineIsHeadingLike ||
      currentAnchorIsHeadingLike ||
      verticalGap > medianFontSize * 0.9 ||
      indentDelta > medianFontSize * 2.25;

    if (startsNewAnchor) {
      flushAnchor();
      currentAnchorIsHeadingLike = lineIsHeadingLike;
    }

    currentAnchorLines.push(line);
  });

  flushAnchor();

  return anchors;
};

interface AnchorMatchCandidate {
  anchor: PageParagraphAnchor;
  lengthDelta: number;
  matchKind: 0 | 1 | 2 | 3;
  prefixTokenCount: number;
  sharedTokenCount: number;
}

const expandAnchorCandidates = (
  anchor: PageParagraphAnchor,
): PageParagraphAnchor[] => {
  const lineTexts = anchor.lineTexts ?? [];

  if (lineTexts.length <= 1 || lineTexts.length !== anchor.rects.length) {
    return [anchor];
  }

  const candidates: PageParagraphAnchor[] = [anchor];
  const maxWindowSize = Math.min(lineTexts.length, 6);

  for (let startIndex = 0; startIndex < lineTexts.length; startIndex += 1) {
    for (
      let windowSize = 1;
      windowSize <= maxWindowSize && startIndex + windowSize <= lineTexts.length;
      windowSize += 1
    ) {
      if (windowSize === lineTexts.length && startIndex === 0) {
        continue;
      }

      const nextLineTexts = lineTexts.slice(startIndex, startIndex + windowSize);

      candidates.push({
        ...anchor,
        lineTexts: nextLineTexts,
        rects: anchor.rects.slice(startIndex, startIndex + windowSize),
        textContent: nextLineTexts.join(' '),
      });
    }
  }

  return candidates;
};

const findBestAnchorCandidate = ({
  anchors,
  chunkIndex,
  normalizedAnchorText,
}: {
  anchors: PageParagraphAnchor[];
  chunkIndex: number | null;
  normalizedAnchorText: string;
}): PageParagraphAnchor | null => {
  const anchorTokens = tokenizeNormalizedText(normalizedAnchorText);
  const matchingCandidates = anchors
    .flatMap((anchor) => expandAnchorCandidates(anchor))
    .map<AnchorMatchCandidate | null>((anchor) => {
      const normalizedText = normalizeParagraphText(anchor.textContent);

      if (normalizedText.length === 0) {
        return null;
      }

       const candidateTokens = tokenizeNormalizedText(normalizedText);
       const prefixTokenCount = countLeadingMatchingTokens(
         anchorTokens,
         candidateTokens,
       );
       const sharedTokenCount = countSharedTokens(anchorTokens, candidateTokens);

      let matchKind: AnchorMatchCandidate['matchKind'] = 0;

      if (normalizedText === normalizedAnchorText) {
        matchKind = 3;
      } else if (normalizedText.includes(normalizedAnchorText)) {
        matchKind = 2;
      } else if (normalizedAnchorText.includes(normalizedText)) {
        matchKind = 1;
      }

      if (
        matchKind === 0 &&
        (prefixTokenCount < 2 || sharedTokenCount < Math.max(3, prefixTokenCount))
      ) {
        return null;
      }

      return {
        anchor,
        lengthDelta: Math.abs(normalizedText.length - normalizedAnchorText.length),
        matchKind,
        prefixTokenCount,
        sharedTokenCount,
      };
    })
    .filter((candidate): candidate is AnchorMatchCandidate => candidate !== null);

  if (matchingCandidates.length === 0) {
    return null;
  }

  return matchingCandidates.sort((left, right) => {
    if (left.matchKind === 3 || right.matchKind === 3) {
      return right.matchKind - left.matchKind;
    }

    if (right.prefixTokenCount !== left.prefixTokenCount) {
      return right.prefixTokenCount - left.prefixTokenCount;
    }

    if (left.prefixTokenCount > 0 && left.lengthDelta !== right.lengthDelta) {
      return left.lengthDelta - right.lengthDelta;
    }

    if (right.sharedTokenCount !== left.sharedTokenCount) {
      return right.sharedTokenCount - left.sharedTokenCount;
    }

    const leftChunkMatched = chunkIndex !== null && left.anchor.chunkIndex === chunkIndex;
    const rightChunkMatched =
      chunkIndex !== null && right.anchor.chunkIndex === chunkIndex;

    if (leftChunkMatched !== rightChunkMatched) {
      return Number(rightChunkMatched) - Number(leftChunkMatched);
    }

    if (right.matchKind !== left.matchKind) {
      return right.matchKind - left.matchKind;
    }

    if (left.lengthDelta !== right.lengthDelta) {
      return left.lengthDelta - right.lengthDelta;
    }

    return left.anchor.rects.length - right.anchor.rects.length;
  })[0]?.anchor ?? null;
};

export const findParagraphAnchor = ({
  anchorText,
  anchors,
  chunkIndex,
}: {
  anchorText: string;
  anchors: PageParagraphAnchor[];
  chunkIndex: number | null;
}): PageParagraphAnchor | null => {
  const normalizedAnchorText = normalizeParagraphText(anchorText);

  if (normalizedAnchorText.length === 0) {
    return null;
  }

  return findBestAnchorCandidate({
    anchors,
    chunkIndex,
    normalizedAnchorText,
  });
};
