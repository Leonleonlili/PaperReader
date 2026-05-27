import type { PaperTextItem, PaperTextLine } from './types';

const buildClusteredColumnBuckets = (
  pageItems: PaperTextItem[],
  pageWidth: number,
): PaperTextItem[][] | null => {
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

const buildColumnBuckets = (pageItems: PaperTextItem[]): PaperTextItem[][] => {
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

const mapItemsToLine = (lineItems: PaperTextItem[]): PaperTextLine => {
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
    pageNumber: orderedItems[0].pageNumber,
    text,
    top: Math.min(...orderedItems.map((item) => item.y)),
  };
};

const splitLineItemsOnLargeGaps = (lineItems: PaperTextItem[]): PaperTextItem[][] => {
  if (lineItems.length <= 1) {
    return [lineItems];
  }

  const orderedItems = [...lineItems].sort((left, right) => {
    if (left.x !== right.x) {
      return left.x - right.x;
    }

    return left.itemIndex - right.itemIndex;
  });
  const splitLines: PaperTextItem[][] = [];
  let currentLineItems: PaperTextItem[] = [];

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

export const groupTextItemsIntoLines = (items: PaperTextItem[]): PaperTextLine[] => {
  const pageItemsByNumber = new Map<number, PaperTextItem[]>();

  items
    .filter((item) => item.text.trim().length > 0)
    .forEach((item) => {
      const pageItems = pageItemsByNumber.get(item.pageNumber) ?? [];
      pageItems.push(item);
      pageItemsByNumber.set(item.pageNumber, pageItems);
    });

  const lines: PaperTextLine[] = [];

  [...pageItemsByNumber.keys()]
    .sort((left, right) => left - right)
    .forEach((pageNumber) => {
      const pageItems = pageItemsByNumber.get(pageNumber) ?? [];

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
        let currentLineItems: PaperTextItem[] = [];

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
            Math.abs(lastItem.y - item.y) >
              Math.max(lastItem.height, item.height) * 0.6
          ) {
            flushLine();
          }

          currentLineItems.push(item);
        });

        flushLine();
      });
    });

  return lines;
};
