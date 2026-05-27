import type {
  ReaderAnnotationRect,
  ReaderInkAnnotationPoint,
} from '../../../shared/readerAnnotations';

interface PdfPageSize {
  height: number;
  width: number;
}

export const convertHighlightRectToPdfSpace = (
  rect: ReaderAnnotationRect,
  pageSize: PdfPageSize,
): { height: number; width: number; x: number; y: number } => {
  const width = rect.width * pageSize.width;
  const height = rect.height * pageSize.height;
  const x = rect.x * pageSize.width;
  const y = pageSize.height - (rect.y * pageSize.height + height);

  return {
    height,
    width,
    x,
    y,
  };
};

export const convertInkPointToPdfSpace = (
  point: ReaderInkAnnotationPoint,
  pageSize: PdfPageSize,
): { x: number; y: number } => {
  return {
    x: point.x * pageSize.width,
    y: pageSize.height - point.y * pageSize.height,
  };
};
