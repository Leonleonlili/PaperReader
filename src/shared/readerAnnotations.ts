export const READER_LIST_ANNOTATIONS_CHANNEL = 'readerAnnotations:listForPaper';
export const READER_CREATE_TEXT_ANNOTATION_CHANNEL =
  'readerAnnotations:createTextAnnotation';
export const READER_DELETE_TEXT_ANNOTATION_CHANNEL =
  'readerAnnotations:deleteTextAnnotation';
export const READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL =
  'readerAnnotations:updateTextAnnotationNote';
export const READER_CREATE_INK_ANNOTATION_CHANNEL =
  'readerAnnotations:createInkAnnotation';
export const READER_DELETE_INK_ANNOTATION_CHANNEL =
  'readerAnnotations:deleteInkAnnotation';
export const READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL =
  'readerAnnotations:updateInkAnnotationNote';
export const READER_EXPORT_ANNOTATED_PDF_CHANNEL =
  'readerAnnotations:exportAnnotatedPdf';

export type AnnotatedPdfExportMode = 'note-column' | 'summary-pages';
export type ReaderTextAnnotationPresentationStyle =
  | 'highlight'
  | 'underline'
  | 'squiggle';

export const DEFAULT_READER_TEXT_ANNOTATION_PRESENTATION_STYLE:
  ReaderTextAnnotationPresentationStyle = 'highlight';

export interface ReaderAnnotationRect {
  height: number;
  width: number;
  x: number;
  y: number;
}

export interface ReaderInkAnnotationPoint {
  x: number;
  y: number;
}

export interface ReaderTextAnnotationRecord {
  color: string;
  createdAt: string;
  id: string;
  noteText: string | null;
  pageNumber: number;
  paperId: string;
  presentationStyle?: ReaderTextAnnotationPresentationStyle;
  rects: ReaderAnnotationRect[];
  selectedText: string;
  updatedAt: string;
}

export interface ReaderInkAnnotationRecord {
  color: string;
  createdAt: string;
  id: string;
  noteText: string | null;
  pageNumber: number;
  paperId: string;
  points: ReaderInkAnnotationPoint[];
  strokeWidth: number;
  updatedAt: string;
}

export interface ReaderAnnotationPageSnapshot {
  inkAnnotations: ReaderInkAnnotationRecord[];
  pageNumber: number;
  textAnnotations: ReaderTextAnnotationRecord[];
}

export interface ReaderAnnotationSnapshot {
  pages: ReaderAnnotationPageSnapshot[];
  paperId: string;
}

export interface ListReaderAnnotationsInput {
  paperId: string;
}

export interface CreateReaderTextAnnotationInput {
  color: string;
  noteText: string | null;
  pageNumber: number;
  paperId: string;
  presentationStyle?: ReaderTextAnnotationPresentationStyle;
  rects: ReaderAnnotationRect[];
  selectedText: string;
}

export interface DeleteReaderTextAnnotationInput {
  annotationId: string;
  paperId: string;
}

export interface CreateReaderInkAnnotationInput {
  color: string;
  noteText?: string | null;
  pageNumber: number;
  paperId: string;
  points: ReaderInkAnnotationPoint[];
  strokeWidth: number;
}

export interface DeleteReaderInkAnnotationInput {
  annotationId: string;
  paperId: string;
}

export interface UpdateReaderTextAnnotationNoteInput {
  annotationId: string;
  noteText: string | null;
  paperId: string;
}

export interface UpdateReaderInkAnnotationNoteInput {
  annotationId: string;
  noteText: string | null;
  paperId: string;
}

export interface ExportAnnotatedPdfInput {
  mode: AnnotatedPdfExportMode;
  paperId: string;
}

export interface ExportAnnotatedPdfResult {
  canceled: boolean;
  filePath: string | null;
  mode: AnnotatedPdfExportMode;
  skippedAnnotationCount: number;
}

export const getReaderTextAnnotationPresentationStyle = (input: {
  presentationStyle?: ReaderTextAnnotationPresentationStyle | null;
}): ReaderTextAnnotationPresentationStyle => {
  return (
    input.presentationStyle ?? DEFAULT_READER_TEXT_ANNOTATION_PRESENTATION_STYLE
  );
};
