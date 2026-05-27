import type {
  ReaderAnnotationSnapshot,
  ReaderInkAnnotationRecord,
  ReaderTextAnnotationRecord,
} from './readerAnnotations';

export interface ReaderAnnotationListItemBase {
  id: string;
  kind: 'ink' | 'text';
  number: number;
  pageNumber: number;
  sortLeft: number;
  sortTop: number;
}

export type ReaderAnnotationListItem =
  | (ReaderAnnotationListItemBase & {
      annotation: ReaderTextAnnotationRecord;
      kind: 'text';
    })
  | (ReaderAnnotationListItemBase & {
      annotation: ReaderInkAnnotationRecord;
      kind: 'ink';
    });

export const getInkAnnotationBounds = (
  annotation: ReaderInkAnnotationRecord,
): { left: number; top: number } => {
  if (annotation.points.length === 0) {
    return {
      left: 0,
      top: 0,
    };
  }

  return {
    left: Math.min(...annotation.points.map((point) => point.x)),
    top: Math.min(...annotation.points.map((point) => point.y)),
  };
};

export const flattenReaderAnnotations = (
  snapshot: ReaderAnnotationSnapshot,
): ReaderAnnotationListItem[] => {
  const items = snapshot.pages.flatMap<ReaderAnnotationListItem>((page) => {
    const textItems = page.textAnnotations.map((annotation) => ({
      annotation,
      id: annotation.id,
      kind: 'text' as const,
      number: 0,
      pageNumber: annotation.pageNumber,
      sortLeft: annotation.rects[0]?.x ?? 0,
      sortTop: annotation.rects[0]?.y ?? 0,
    }));
    const inkItems = page.inkAnnotations.map((annotation) => {
      const bounds = getInkAnnotationBounds(annotation);

      return {
        annotation,
        id: annotation.id,
        kind: 'ink' as const,
        number: 0,
        pageNumber: annotation.pageNumber,
        sortLeft: bounds.left,
        sortTop: bounds.top,
      };
    });

    return [...textItems, ...inkItems];
  });

  return items
    .sort((leftItem, rightItem) => {
      if (leftItem.pageNumber !== rightItem.pageNumber) {
        return leftItem.pageNumber - rightItem.pageNumber;
      }

      if (leftItem.sortTop !== rightItem.sortTop) {
        return leftItem.sortTop - rightItem.sortTop;
      }

      if (leftItem.sortLeft !== rightItem.sortLeft) {
        return leftItem.sortLeft - rightItem.sortLeft;
      }

      return leftItem.id.localeCompare(rightItem.id);
    })
    .map((item, index) => ({
      ...item,
      number: index + 1,
    }));
};
