import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

import {
  DEFAULT_READER_TEXT_ANNOTATION_PRESENTATION_STYLE,
} from '../../shared/readerAnnotations';
import type {
  CreateReaderInkAnnotationInput,
  CreateReaderTextAnnotationInput,
  DeleteReaderInkAnnotationInput,
  DeleteReaderTextAnnotationInput,
  ListReaderAnnotationsInput,
  ReaderAnnotationPageSnapshot,
  ReaderAnnotationRect,
  ReaderAnnotationSnapshot,
  ReaderInkAnnotationPoint,
  ReaderInkAnnotationRecord,
  ReaderTextAnnotationPresentationStyle,
  ReaderTextAnnotationRecord,
  UpdateReaderInkAnnotationNoteInput,
  UpdateReaderTextAnnotationNoteInput,
} from '../../shared/readerAnnotations';

interface ReaderTextAnnotationRow {
  color: string;
  createdAt: string;
  id: string;
  noteText: string | null;
  pageNumber: number;
  paperId: string;
  presentationStyle?: string | null;
  rectanglesJson: string;
  selectedText: string;
  updatedAt: string;
}

interface ReaderInkAnnotationRow {
  color: string;
  createdAt: string;
  id: string;
  noteText: string | null;
  pageNumber: number;
  paperId: string;
  pointsJson: string;
  strokeWidth: number;
  updatedAt: string;
}

const ensurePaperExists = (database: DatabaseSync, paperId: string): void => {
  const paper = database
    .prepare(
      `
        SELECT id
        FROM papers
        WHERE id = ?
      `,
    )
    .get(paperId) as { id: string } | undefined;

  if (paper === undefined) {
    throw new Error('Paper not found.');
  }
};

const normalizePageNumber = (pageNumber: number): number => {
  if (!Number.isInteger(pageNumber) || pageNumber <= 0) {
    throw new Error('Page number must be a positive integer.');
  }

  return pageNumber;
};

const normalizeColor = (color: string): string => {
  const trimmedColor = color.trim();

  if (trimmedColor.length === 0) {
    throw new Error('Annotation color cannot be empty.');
  }

  return trimmedColor;
};

const normalizeSelectedText = (selectedText: string): string => {
  const trimmedSelectedText = selectedText.trim();

  if (trimmedSelectedText.length === 0) {
    throw new Error('Selected text cannot be empty.');
  }

  return trimmedSelectedText;
};

const normalizePresentationStyle = (
  presentationStyle:
    | ReaderTextAnnotationPresentationStyle
    | null
    | undefined
    | string,
): ReaderTextAnnotationPresentationStyle => {
  if (
    presentationStyle === 'highlight' ||
    presentationStyle === 'underline' ||
    presentationStyle === 'squiggle'
  ) {
    return presentationStyle;
  }

  if (
    presentationStyle === undefined ||
    presentationStyle === null ||
    presentationStyle === ''
  ) {
    return DEFAULT_READER_TEXT_ANNOTATION_PRESENTATION_STYLE;
  }

  throw new Error('Text annotation presentation style is invalid.');
};

const normalizeOptionalNoteText = (
  noteText: string | null | undefined,
): string | null => {
  if (noteText == null) {
    return null;
  }

  const trimmedNoteText = noteText.trim();
  return trimmedNoteText.length === 0 ? null : trimmedNoteText;
};

const normalizeRectangles = (
  rects: ReaderAnnotationRect[],
): ReaderAnnotationRect[] => {
  if (rects.length === 0) {
    throw new Error('Text annotations require at least one rectangle.');
  }

  return rects.map((rect) => {
    const normalizedRect = {
      height: Number(rect.height),
      width: Number(rect.width),
      x: Number(rect.x),
      y: Number(rect.y),
    };

    const hasInvalidNumber = Object.values(normalizedRect).some(
      (value) => !Number.isFinite(value),
    );

    if (hasInvalidNumber || normalizedRect.height <= 0 || normalizedRect.width <= 0) {
      throw new Error('Text annotation rectangles must contain finite positive dimensions.');
    }

    return normalizedRect;
  });
};

const normalizeInkPoints = (
  points: ReaderInkAnnotationPoint[],
): ReaderInkAnnotationPoint[] => {
  if (points.length < 2) {
    throw new Error('Ink annotations require at least two points.');
  }

  return points.map((point) => {
    const normalizedPoint = {
      x: Number(point.x),
      y: Number(point.y),
    };

    if (
      !Number.isFinite(normalizedPoint.x) ||
      !Number.isFinite(normalizedPoint.y)
    ) {
      throw new Error('Ink annotation points must be finite numbers.');
    }

    return normalizedPoint;
  });
};

const normalizeStrokeWidth = (strokeWidth: number): number => {
  const normalizedStrokeWidth = Number(strokeWidth);

  if (!Number.isFinite(normalizedStrokeWidth) || normalizedStrokeWidth <= 0) {
    throw new Error('Ink annotation stroke width must be a positive number.');
  }

  return normalizedStrokeWidth;
};

const mapReaderTextAnnotationRow = (
  row: ReaderTextAnnotationRow,
): ReaderTextAnnotationRecord => {
  return {
    color: row.color,
    createdAt: row.createdAt,
    id: row.id,
    noteText: row.noteText,
    pageNumber: Number(row.pageNumber),
    paperId: row.paperId,
    presentationStyle: normalizePresentationStyle(row.presentationStyle),
    rects: JSON.parse(row.rectanglesJson) as ReaderAnnotationRect[],
    selectedText: row.selectedText,
    updatedAt: row.updatedAt,
  };
};

const mapReaderInkAnnotationRow = (
  row: ReaderInkAnnotationRow,
): ReaderInkAnnotationRecord => {
  return {
    color: row.color,
    createdAt: row.createdAt,
    id: row.id,
    noteText: row.noteText,
    pageNumber: Number(row.pageNumber),
    paperId: row.paperId,
    points: JSON.parse(row.pointsJson) as ReaderInkAnnotationPoint[],
    strokeWidth: Number(row.strokeWidth),
    updatedAt: row.updatedAt,
  };
};

const createPageSnapshotMap = (
  textAnnotations: ReaderTextAnnotationRecord[],
  inkAnnotations: ReaderInkAnnotationRecord[],
): Map<number, ReaderAnnotationPageSnapshot> => {
  const pageSnapshotMap = new Map<number, ReaderAnnotationPageSnapshot>();

  const ensurePageSnapshot = (pageNumber: number): ReaderAnnotationPageSnapshot => {
    const existingSnapshot = pageSnapshotMap.get(pageNumber);

    if (existingSnapshot !== undefined) {
      return existingSnapshot;
    }

    const nextSnapshot: ReaderAnnotationPageSnapshot = {
      inkAnnotations: [],
      pageNumber,
      textAnnotations: [],
    };

    pageSnapshotMap.set(pageNumber, nextSnapshot);
    return nextSnapshot;
  };

  textAnnotations.forEach((annotation) => {
    ensurePageSnapshot(annotation.pageNumber).textAnnotations.push(annotation);
  });
  inkAnnotations.forEach((annotation) => {
    ensurePageSnapshot(annotation.pageNumber).inkAnnotations.push(annotation);
  });

  return pageSnapshotMap;
};

export const listReaderAnnotations = (
  database: DatabaseSync,
  input: ListReaderAnnotationsInput,
): ReaderAnnotationSnapshot => {
  ensurePaperExists(database, input.paperId);

  const textAnnotationRows = database
    .prepare(
      `
        SELECT
          id AS id,
          paper_id AS paperId,
          page_number AS pageNumber,
          selected_text AS selectedText,
          note_text AS noteText,
          color AS color,
          presentation_style AS presentationStyle,
          rectangles_json AS rectanglesJson,
          created_at AS createdAt,
          updated_at AS updatedAt
        FROM paper_text_annotations
        WHERE paper_id = ?
        ORDER BY page_number ASC, created_at ASC, id ASC
      `,
    )
    .all(input.paperId) as unknown as ReaderTextAnnotationRow[];
  const inkAnnotationRows = database
    .prepare(
      `
        SELECT
          id AS id,
          paper_id AS paperId,
          page_number AS pageNumber,
          color AS color,
          note_text AS noteText,
          stroke_width AS strokeWidth,
          points_json AS pointsJson,
          created_at AS createdAt,
          updated_at AS updatedAt
        FROM paper_ink_annotations
        WHERE paper_id = ?
        ORDER BY page_number ASC, created_at ASC, id ASC
      `,
    )
    .all(input.paperId) as unknown as ReaderInkAnnotationRow[];

  const pageSnapshotMap = createPageSnapshotMap(
    textAnnotationRows.map(mapReaderTextAnnotationRow),
    inkAnnotationRows.map(mapReaderInkAnnotationRow),
  );

  return {
    pages: Array.from(pageSnapshotMap.values()).sort(
      (leftPage, rightPage) => leftPage.pageNumber - rightPage.pageNumber,
    ),
    paperId: input.paperId,
  };
};

export const createReaderTextAnnotation = (
  database: DatabaseSync,
  input: CreateReaderTextAnnotationInput,
): ReaderTextAnnotationRecord => {
  ensurePaperExists(database, input.paperId);

  const annotation: ReaderTextAnnotationRecord = {
    color: normalizeColor(input.color),
    createdAt: new Date().toISOString(),
    id: randomUUID(),
    noteText: normalizeOptionalNoteText(input.noteText),
    pageNumber: normalizePageNumber(input.pageNumber),
    paperId: input.paperId,
    presentationStyle: normalizePresentationStyle(input.presentationStyle),
    rects: normalizeRectangles(input.rects),
    selectedText: normalizeSelectedText(input.selectedText),
    updatedAt: new Date().toISOString(),
  };

  database
    .prepare(
      `
        INSERT INTO paper_text_annotations (
          id,
          paper_id,
          page_number,
          selected_text,
          note_text,
          color,
          presentation_style,
          rectangles_json,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      annotation.id,
      annotation.paperId,
      annotation.pageNumber,
      annotation.selectedText,
      annotation.noteText,
      annotation.color,
      annotation.presentationStyle,
      JSON.stringify(annotation.rects),
      annotation.createdAt,
      annotation.updatedAt,
    );

  return annotation;
};

export const deleteReaderTextAnnotation = (
  database: DatabaseSync,
  input: DeleteReaderTextAnnotationInput,
): void => {
  ensurePaperExists(database, input.paperId);

  const result = database
    .prepare(
      `
        DELETE FROM paper_text_annotations
        WHERE id = ?
          AND paper_id = ?
      `,
    )
    .run(input.annotationId, input.paperId);

  if ((result.changes ?? 0) === 0) {
    throw new Error('Text annotation not found.');
  }
};

export const updateReaderTextAnnotationNote = (
  database: DatabaseSync,
  input: UpdateReaderTextAnnotationNoteInput,
): ReaderTextAnnotationRecord => {
  ensurePaperExists(database, input.paperId);

  const updatedAt = new Date().toISOString();
  const result = database
    .prepare(
      `
        UPDATE paper_text_annotations
        SET note_text = ?,
            updated_at = ?
        WHERE id = ?
          AND paper_id = ?
      `,
    )
    .run(
      normalizeOptionalNoteText(input.noteText),
      updatedAt,
      input.annotationId,
      input.paperId,
    );

  if ((result.changes ?? 0) === 0) {
    throw new Error('Text annotation not found.');
  }

  const annotationRow = database
    .prepare(
      `
        SELECT
          id AS id,
          paper_id AS paperId,
          page_number AS pageNumber,
          selected_text AS selectedText,
          note_text AS noteText,
          color AS color,
          presentation_style AS presentationStyle,
          rectangles_json AS rectanglesJson,
          created_at AS createdAt,
          updated_at AS updatedAt
        FROM paper_text_annotations
        WHERE id = ?
          AND paper_id = ?
      `,
    )
    .get(input.annotationId, input.paperId) as unknown as
    | ReaderTextAnnotationRow
    | undefined;

  if (annotationRow === undefined) {
    throw new Error('Text annotation not found.');
  }

  return mapReaderTextAnnotationRow(annotationRow);
};

export const createReaderInkAnnotation = (
  database: DatabaseSync,
  input: CreateReaderInkAnnotationInput,
): ReaderInkAnnotationRecord => {
  ensurePaperExists(database, input.paperId);

  const now = new Date().toISOString();
  const annotation: ReaderInkAnnotationRecord = {
    color: normalizeColor(input.color),
    createdAt: now,
    id: randomUUID(),
    noteText: normalizeOptionalNoteText(input.noteText),
    pageNumber: normalizePageNumber(input.pageNumber),
    paperId: input.paperId,
    points: normalizeInkPoints(input.points),
    strokeWidth: normalizeStrokeWidth(input.strokeWidth),
    updatedAt: now,
  };

  database
    .prepare(
      `
        INSERT INTO paper_ink_annotations (
          id,
          paper_id,
          page_number,
          color,
          note_text,
          stroke_width,
          points_json,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      annotation.id,
      annotation.paperId,
      annotation.pageNumber,
      annotation.color,
      annotation.noteText,
      annotation.strokeWidth,
      JSON.stringify(annotation.points),
      annotation.createdAt,
      annotation.updatedAt,
    );

  return annotation;
};

export const deleteReaderInkAnnotation = (
  database: DatabaseSync,
  input: DeleteReaderInkAnnotationInput,
): void => {
  ensurePaperExists(database, input.paperId);

  const result = database
    .prepare(
      `
        DELETE FROM paper_ink_annotations
        WHERE id = ?
          AND paper_id = ?
      `,
    )
    .run(input.annotationId, input.paperId);

  if ((result.changes ?? 0) === 0) {
    throw new Error('Ink annotation not found.');
  }
};

export const updateReaderInkAnnotationNote = (
  database: DatabaseSync,
  input: UpdateReaderInkAnnotationNoteInput,
): ReaderInkAnnotationRecord => {
  ensurePaperExists(database, input.paperId);

  const updatedAt = new Date().toISOString();
  const result = database
    .prepare(
      `
        UPDATE paper_ink_annotations
        SET note_text = ?,
            updated_at = ?
        WHERE id = ?
          AND paper_id = ?
      `,
    )
    .run(
      normalizeOptionalNoteText(input.noteText),
      updatedAt,
      input.annotationId,
      input.paperId,
    );

  if ((result.changes ?? 0) === 0) {
    throw new Error('Ink annotation not found.');
  }

  const annotationRow = database
    .prepare(
      `
        SELECT
          id AS id,
          paper_id AS paperId,
          page_number AS pageNumber,
          color AS color,
          note_text AS noteText,
          stroke_width AS strokeWidth,
          points_json AS pointsJson,
          created_at AS createdAt,
          updated_at AS updatedAt
        FROM paper_ink_annotations
        WHERE id = ?
          AND paper_id = ?
      `,
    )
    .get(input.annotationId, input.paperId) as unknown as
    | ReaderInkAnnotationRow
    | undefined;

  if (annotationRow === undefined) {
    throw new Error('Ink annotation not found.');
  }

  return mapReaderInkAnnotationRow(annotationRow);
};
