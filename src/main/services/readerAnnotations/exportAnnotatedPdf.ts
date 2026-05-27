import { readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import fontkit from '@pdf-lib/fontkit';
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
  type RGB,
} from 'pdf-lib';

import type { ReaderAnnotationListItem } from '../../../shared/readerAnnotationPresentation';
import {
  DEFAULT_READER_TEXT_ANNOTATION_PRESENTATION_STYLE,
  getReaderTextAnnotationPresentationStyle,
} from '../../../shared/readerAnnotations';
import type {
  AnnotatedPdfExportMode,
  ExportAnnotatedPdfResult,
  ReaderAnnotationRect,
  ReaderInkAnnotationPoint,
} from '../../../shared/readerAnnotations';
import {
  convertHighlightRectToPdfSpace,
  convertInkPointToPdfSpace,
} from './exportAnnotationGeometry';

const NOTE_COLUMN_WIDTH = 220;
const PAGE_MARGIN = 18;
const NOTE_BLOCK_GAP = 10;
const SECTION_GAP = 6;
const SUMMARY_HEADER_SIZE = 16;
const BODY_FONT_SIZE = 9.5;
const TITLE_FONT_SIZE = 11;
const MARKER_FONT_SIZE = 8;
const HIGHLIGHT_OPACITY = 0.32;

interface ExportAnnotatedPdfOptions {
  annotations: ReaderAnnotationListItem[];
  destinationFilePath: string;
  mode: AnnotatedPdfExportMode;
  paperTitle: string;
  sourcePdfBytes: Uint8Array | ArrayBuffer | Buffer;
}

interface ExportFontBundle {
  latinBold: PDFFont;
  latinRegular: PDFFont;
  unicodeRegular: PDFFont;
}

const ANNOTATION_MARKER_TEXT_COLOR = rgb(0.1, 0.14, 0.2);
const SEPARATOR_COLOR = rgb(0.82, 0.85, 0.89);
const NOTE_COLUMN_BACKGROUND = rgb(0.985, 0.985, 0.99);

const parseHexColor = (hexColor: string): RGB => {
  const normalized = hexColor.trim().replace('#', '');

  if (!/^[0-9a-f]{6}$/i.test(normalized)) {
    return rgb(0.17, 0.2, 0.25);
  }

  return rgb(
    parseInt(normalized.slice(0, 2), 16) / 255,
    parseInt(normalized.slice(2, 4), 16) / 255,
    parseInt(normalized.slice(4, 6), 16) / 255,
  );
};

const isFiniteNumber = (value: unknown): value is number => {
  return typeof value === 'number' && Number.isFinite(value);
};

const isValidRect = (rect: ReaderAnnotationRect): boolean => {
  return (
    isFiniteNumber(rect.height) &&
    isFiniteNumber(rect.width) &&
    isFiniteNumber(rect.x) &&
    isFiniteNumber(rect.y) &&
    rect.height > 0 &&
    rect.width > 0
  );
};

const isValidInkPoint = (point: ReaderInkAnnotationPoint): boolean => {
  return isFiniteNumber(point.x) && isFiniteNumber(point.y);
};

const isDrawableAnnotation = (
  item: ReaderAnnotationListItem,
  pageCount: number,
): boolean => {
  if (!Number.isInteger(item.pageNumber) || item.pageNumber <= 0 || item.pageNumber > pageCount) {
    return false;
  }

  if (item.kind === 'text') {
    return item.annotation.rects.length > 0 && item.annotation.rects.every(isValidRect);
  }

  return (
    item.annotation.points.length >= 2 &&
    item.annotation.points.every(isValidInkPoint) &&
    isFiniteNumber(item.annotation.strokeWidth) &&
    item.annotation.strokeWidth > 0
  );
};

const buildAnnotationLabel = (item: ReaderAnnotationListItem): string => {
  if (item.kind === 'ink') {
    return 'Ink Annotation';
  }

  const presentationStyle = getReaderTextAnnotationPresentationStyle(item.annotation);

  if (presentationStyle === 'underline') {
    return 'Text Underline';
  }

  if (presentationStyle === 'squiggle') {
    return 'Text Wavy Underline';
  }

  return 'Text Highlight';
};

const getAnnotationExcerpt = (item: ReaderAnnotationListItem): string => {
  return item.kind === 'text' ? item.annotation.selectedText : 'Ink stroke';
};

const getAnnotationNoteText = (item: ReaderAnnotationListItem): string => {
  return item.annotation.noteText?.trim() || 'No note';
};

type ExportFontWeight = 'bold' | 'regular';

interface WrappedExportTextLine {
  segments: Array<{
    font: PDFFont;
    text: string;
  }>;
}

const isLatinExportCharacter = (character: string): boolean => {
  const codePoint = character.codePointAt(0);

  if (codePoint === undefined) {
    return true;
  }

  return codePoint <= 0x00ff;
};

const resolveExportFontForCharacter = (
  fonts: ExportFontBundle,
  character: string,
  fontWeight: ExportFontWeight,
): PDFFont => {
  if (!isLatinExportCharacter(character)) {
    return fonts.unicodeRegular;
  }

  return fontWeight === 'bold' ? fonts.latinBold : fonts.latinRegular;
};

const appendWrappedLineSegment = (
  segments: WrappedExportTextLine['segments'],
  font: PDFFont,
  character: string,
): void => {
  const lastSegment = segments[segments.length - 1];

  if (lastSegment !== undefined && lastSegment.font === font) {
    lastSegment.text += character;
    return;
  }

  segments.push({
    font,
    text: character,
  });
};

const getWrappedLineWidth = (
  line: WrappedExportTextLine,
  fontSize: number,
): number => {
  return line.segments.reduce((totalWidth, segment) => {
    return (
      totalWidth +
      Array.from(segment.text).reduce((segmentWidth, character) => {
        return segmentWidth + segment.font.widthOfTextAtSize(character, fontSize);
      }, 0)
    );
  }, 0);
};

const drawExportTextSegment = ({
  color,
  font,
  fontSize,
  page,
  text,
  x,
  y,
}: {
  color: RGB;
  font: PDFFont;
  fontSize: number;
  page: PDFPage;
  text: string;
  x: number;
  y: number;
}): number => {
  let cursorX = x;

  Array.from(text).forEach((character) => {
    page.drawText(character, {
      color,
      font,
      size: fontSize,
      x: cursorX,
      y,
    });
    cursorX += font.widthOfTextAtSize(character, fontSize);
  });

  return cursorX;
};

const createTextLine = ({
  fontWeight = 'regular',
  fonts,
  text,
}: {
  fontWeight?: ExportFontWeight;
  fonts: ExportFontBundle;
  text: string;
}): WrappedExportTextLine => {
  const line: WrappedExportTextLine = {
    segments: [],
  };

  Array.from(text).forEach((character) => {
    appendWrappedLineSegment(
      line.segments,
      resolveExportFontForCharacter(fonts, character, fontWeight),
      character,
    );
  });

  return line;
};

const appendTextSegments = (
  targetLine: WrappedExportTextLine,
  sourceSegments: WrappedExportTextLine['segments'],
): void => {
  sourceSegments.forEach((segment) => {
    const lastSegment = targetLine.segments[targetLine.segments.length - 1];

    if (lastSegment !== undefined && lastSegment.font === segment.font) {
      lastSegment.text += segment.text;
      return;
    }

    targetLine.segments.push({
      font: segment.font,
      text: segment.text,
    });
  });
};

const tokenizeParagraph = (paragraph: string): string[] => {
  return paragraph.match(/\s+|[^\s]+/g) ?? [];
};

const wrapLongToken = ({
  fontWeight = 'regular',
  fonts,
  fontSize,
  maxWidth,
  token,
}: {
  fontSize: number;
  fontWeight?: ExportFontWeight;
  fonts: ExportFontBundle;
  maxWidth: number;
  token: string;
}): WrappedExportTextLine[] => {
  const lines: WrappedExportTextLine[] = [];
  let currentLine: WrappedExportTextLine = {
    segments: [],
  };

  Array.from(token).forEach((character) => {
    const nextCharacterLine = createTextLine({
      fontWeight,
      fonts,
      text: character,
    });
    const nextCharacterWidth = getWrappedLineWidth(nextCharacterLine, fontSize);

    if (
      currentLine.segments.length > 0 &&
      getWrappedLineWidth(currentLine, fontSize) + nextCharacterWidth > maxWidth
    ) {
      lines.push(currentLine);
      currentLine = {
        segments: [],
      };
    }

    appendTextSegments(currentLine, nextCharacterLine.segments);
  });

  if (currentLine.segments.length > 0) {
    lines.push(currentLine);
  }

  return lines;
};

const wrapText = ({
  fontWeight = 'regular',
  fonts,
  fontSize,
  maxWidth,
  text,
}: {
  fontSize: number;
  fontWeight?: ExportFontWeight;
  fonts: ExportFontBundle;
  maxWidth: number;
  text: string;
}): WrappedExportTextLine[] => {
  const normalizedText = text.replace(/\r\n/g, '\n').trim();

  if (normalizedText.length === 0) {
    return [];
  }

  const wrappedLines: WrappedExportTextLine[] = [];

  normalizedText.split('\n').forEach((paragraph) => {
    const trimmedParagraph = paragraph.trim();

    if (trimmedParagraph.length === 0) {
      wrappedLines.push({ segments: [] });
      return;
    }

    let currentLine: WrappedExportTextLine = { segments: [] };

    tokenizeParagraph(trimmedParagraph).forEach((token) => {
      const tokenLine = createTextLine({
        fontWeight,
        fonts,
        text: token,
      });
      const tokenWidth = getWrappedLineWidth(tokenLine, fontSize);
      const isWhitespace = token.trim().length === 0;

      if (
        currentLine.segments.length > 0 &&
        getWrappedLineWidth(currentLine, fontSize) + tokenWidth > maxWidth
      ) {
        wrappedLines.push(currentLine);
        currentLine = { segments: [] };
      }

      if (isWhitespace && currentLine.segments.length === 0) {
        return;
      }

      if (tokenWidth > maxWidth && !isWhitespace) {
        const wrappedTokenLines = wrapLongToken({
          fontWeight,
          fonts,
          fontSize,
          maxWidth,
          token,
        });

        wrappedTokenLines.forEach((wrappedTokenLine, wrappedTokenLineIndex) => {
          if (wrappedTokenLineIndex === 0 && currentLine.segments.length === 0) {
            currentLine = wrappedTokenLine;
            return;
          }

          if (currentLine.segments.length > 0) {
            wrappedLines.push(currentLine);
          }

          currentLine = wrappedTokenLine;
        });

        return;
      }

      appendTextSegments(currentLine, tokenLine.segments);
    });

    if (currentLine.segments.length > 0) {
      wrappedLines.push(currentLine);
    }
  });

  return wrappedLines;
};

const drawLines = ({
  color,
  fontSize,
  lines,
  page,
  startX,
  startY,
}: {
  color: RGB;
  fontSize: number;
  lines: WrappedExportTextLine[];
  page: PDFPage;
  startX: number;
  startY: number;
}): number => {
  const lineHeight = fontSize + 3;
  let cursorY = startY;

  lines.forEach((line) => {
    let cursorX = startX;

    line.segments.forEach((segment) => {
      cursorX = drawExportTextSegment({
        color,
        font: segment.font,
        fontSize,
        page,
        text: segment.text,
        x: cursorX,
        y: cursorY,
      });
    });

    if (line.segments.length === 0) {
      cursorY -= lineHeight;
      return;
    }

    cursorY -= lineHeight;
  });

  return cursorY;
};

const drawTextLine = ({
  color,
  fontWeight = 'regular',
  fonts,
  fontSize,
  page,
  text,
  x,
  y,
}: {
  color: RGB;
  fontSize: number;
  fontWeight?: ExportFontWeight;
  fonts: ExportFontBundle;
  page: PDFPage;
  text: string;
  x: number;
  y: number;
}): void => {
  const line = createTextLine({
    fontWeight,
    fonts,
    text,
  });
  let cursorX = x;

  line.segments.forEach((segment) => {
    cursorX = drawExportTextSegment({
      color,
      font: segment.font,
      fontSize,
      page,
      text: segment.text,
      x: cursorX,
      y,
    });
  });
};

const getInkAnnotationBoundsInPdfSpace = (
  points: ReaderInkAnnotationPoint[],
  pageSize: { height: number; width: number },
): { maxY: number; minX: number } => {
  const convertedPoints = points.map((point) =>
    convertInkPointToPdfSpace(point, pageSize),
  );

  return {
    maxY: Math.max(...convertedPoints.map((point) => point.y)),
    minX: Math.min(...convertedPoints.map((point) => point.x)),
  };
};

const drawAnnotationMarker = ({
  color,
  font,
  label,
  page,
  x,
  y,
}: {
  color: RGB;
  font: PDFFont;
  label: string;
  page: PDFPage;
  x: number;
  y: number;
}): void => {
  const padding = 3;
  const textWidth = font.widthOfTextAtSize(label, MARKER_FONT_SIZE);
  const markerWidth = textWidth + padding * 2;
  const markerHeight = MARKER_FONT_SIZE + padding * 2;
  const clampedX = Math.min(
    Math.max(PAGE_MARGIN / 2, x),
    page.getWidth() - markerWidth - PAGE_MARGIN / 2,
  );
  const clampedY = Math.min(
    Math.max(PAGE_MARGIN / 2, y),
    page.getHeight() - markerHeight - PAGE_MARGIN / 2,
  );

  page.drawRectangle({
    borderColor: color,
    borderWidth: 1,
    color: rgb(1, 1, 1),
    height: markerHeight,
    opacity: 0.95,
    width: markerWidth,
    x: clampedX,
    y: clampedY,
  });
  page.drawText(label, {
    color: ANNOTATION_MARKER_TEXT_COLOR,
    font,
    size: MARKER_FONT_SIZE,
    x: clampedX + padding,
    y: clampedY + padding,
  });
};

const drawSquiggleLine = ({
  color,
  endX,
  page,
  startX,
  y,
}: {
  color: RGB;
  endX: number;
  page: PDFPage;
  startX: number;
  y: number;
}): void => {
  const stepWidth = 6;
  let cursorX = startX;
  let currentY = y;
  let nextY = y + 2.4;

  while (cursorX < endX) {
    const nextX = Math.min(endX, cursorX + stepWidth / 2);

    page.drawLine({
      color,
      end: {
        x: nextX,
        y: nextY,
      },
      start: {
        x: cursorX,
        y: currentY,
      },
      thickness: 1.2,
    });

    cursorX = nextX;
    [currentY, nextY] = [nextY, currentY];
  }
};

const drawTextAnnotation = ({
  font,
  item,
  page,
  pageHeight,
  pageWidth,
}: {
  font: PDFFont;
  item: Extract<ReaderAnnotationListItem, { kind: 'text' }>;
  page: PDFPage;
  pageHeight: number;
  pageWidth: number;
}): void => {
  const annotationColor = parseHexColor(item.annotation.color);
  const firstRect = item.annotation.rects[0];
  const presentationStyle =
    item.annotation.presentationStyle ??
    DEFAULT_READER_TEXT_ANNOTATION_PRESENTATION_STYLE;

  item.annotation.rects.forEach((rect) => {
    const convertedRect = convertHighlightRectToPdfSpace(rect, {
      height: pageHeight,
      width: pageWidth,
    });

    if (presentationStyle === 'underline') {
      page.drawLine({
        color: annotationColor,
        end: {
          x: convertedRect.x + convertedRect.width,
          y: convertedRect.y + 1.5,
        },
        start: {
          x: convertedRect.x,
          y: convertedRect.y + 1.5,
        },
        thickness: 1.6,
      });

      return;
    }

    if (presentationStyle === 'squiggle') {
      drawSquiggleLine({
        color: annotationColor,
        endX: convertedRect.x + convertedRect.width,
        page,
        startX: convertedRect.x,
        y: convertedRect.y + 1.5,
      });
      return;
    }

    page.drawRectangle({
      color: annotationColor,
      height: convertedRect.height,
      opacity: HIGHLIGHT_OPACITY,
      width: convertedRect.width,
      x: convertedRect.x,
      y: convertedRect.y,
    });
  });

  if (firstRect !== undefined) {
    const convertedFirstRect = convertHighlightRectToPdfSpace(firstRect, {
      height: pageHeight,
      width: pageWidth,
    });

    drawAnnotationMarker({
      color: annotationColor,
      font,
      label: `#${item.number}`,
      page,
      x: convertedFirstRect.x,
      y: convertedFirstRect.y + convertedFirstRect.height + 4,
    });
  }
};

const drawInkAnnotation = ({
  font,
  item,
  page,
  pageHeight,
  pageWidth,
}: {
  font: PDFFont;
  item: Extract<ReaderAnnotationListItem, { kind: 'ink' }>;
  page: PDFPage;
  pageHeight: number;
  pageWidth: number;
}): void => {
  const annotationColor = parseHexColor(item.annotation.color);
  const convertedPoints = item.annotation.points.map((point) =>
    convertInkPointToPdfSpace(point, {
      height: pageHeight,
      width: pageWidth,
    }),
  );

  for (let pointIndex = 1; pointIndex < convertedPoints.length; pointIndex += 1) {
    page.drawLine({
      color: annotationColor,
      end: convertedPoints[pointIndex],
      start: convertedPoints[pointIndex - 1],
      thickness: Math.min(8, Math.max(1.5, item.annotation.strokeWidth)),
    });
  }

  const bounds = getInkAnnotationBoundsInPdfSpace(item.annotation.points, {
    height: pageHeight,
    width: pageWidth,
  });

  drawAnnotationMarker({
    color: annotationColor,
    font,
    label: `#${item.number}`,
    page,
    x: bounds.minX,
    y: bounds.maxY + 4,
  });
};

const drawPageAnnotations = ({
  font,
  items,
  page,
  pageHeight,
  pageWidth,
}: {
  font: PDFFont;
  items: ReaderAnnotationListItem[];
  page: PDFPage;
  pageHeight: number;
  pageWidth: number;
}): void => {
  items.forEach((item) => {
    if (item.kind === 'text') {
      drawTextAnnotation({
        font,
        item,
        page,
        pageHeight,
        pageWidth,
      });
      return;
    }

    drawInkAnnotation({
      font,
      item,
      page,
      pageHeight,
      pageWidth,
    });
  });
};

const drawNoteColumn = ({
  fonts,
  items,
  page,
  pageHeight,
  pageWidth,
}: {
  fonts: ExportFontBundle;
  items: ReaderAnnotationListItem[];
  page: PDFPage;
  pageHeight: number;
  pageWidth: number;
}): void => {
  const columnX = pageWidth;
  const contentX = columnX + PAGE_MARGIN;
  const contentWidth = NOTE_COLUMN_WIDTH - PAGE_MARGIN * 2;
  let cursorY = pageHeight - PAGE_MARGIN - 6;

  page.drawRectangle({
    color: NOTE_COLUMN_BACKGROUND,
    height: pageHeight,
    width: NOTE_COLUMN_WIDTH,
    x: columnX,
    y: 0,
  });
  page.drawLine({
    color: SEPARATOR_COLOR,
    end: { x: columnX, y: pageHeight },
    start: { x: columnX, y: 0 },
    thickness: 1,
  });
  drawTextLine({
    color: ANNOTATION_MARKER_TEXT_COLOR,
    fontSize: SUMMARY_HEADER_SIZE,
    fontWeight: 'bold',
    fonts,
    page,
    text: 'Annotations',
    x: contentX,
    y: cursorY,
  });
  cursorY -= SUMMARY_HEADER_SIZE + SECTION_GAP;

  if (items.length === 0) {
    drawLines({
      color: rgb(0.35, 0.39, 0.45),
      fontSize: BODY_FONT_SIZE,
      lines: wrapText({
        fonts,
        fontSize: BODY_FONT_SIZE,
        text: 'No annotations on this page.',
        maxWidth: contentWidth,
      }),
      page,
      startX: contentX,
      startY: cursorY,
    });
    return;
  }

  for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
    if (cursorY < PAGE_MARGIN + 36) {
      drawTextLine({
        color: rgb(0.35, 0.39, 0.45),
        fontSize: BODY_FONT_SIZE,
        fonts,
        page,
        text: `+${items.length - itemIndex} more annotations`,
        x: contentX,
        y: PAGE_MARGIN,
      });
      break;
    }

    const item = items[itemIndex];

    drawTextLine({
      color: ANNOTATION_MARKER_TEXT_COLOR,
      fontSize: TITLE_FONT_SIZE,
      fontWeight: 'bold',
      fonts,
      page,
      text: `#${item.number} ${buildAnnotationLabel(item)}`,
      x: contentX,
      y: cursorY,
    });
    cursorY -= TITLE_FONT_SIZE + 2;

    cursorY = drawLines({
      color: rgb(0.22, 0.24, 0.28),
      fontSize: BODY_FONT_SIZE,
      lines: wrapText({
        fonts,
        fontSize: BODY_FONT_SIZE,
        maxWidth: contentWidth,
        text: `Excerpt: ${getAnnotationExcerpt(item)}`,
      }),
      page,
      startX: contentX,
      startY: cursorY,
    });
    cursorY -= 1;
    cursorY = drawLines({
      color: rgb(0.32, 0.36, 0.42),
      fontSize: BODY_FONT_SIZE,
      lines: wrapText({
        fonts,
        fontSize: BODY_FONT_SIZE,
        maxWidth: contentWidth,
        text: `Note: ${getAnnotationNoteText(item)}`,
      }),
      page,
      startX: contentX,
      startY: cursorY,
    });
    cursorY -= NOTE_BLOCK_GAP;

    if (itemIndex < items.length - 1) {
      page.drawLine({
        color: SEPARATOR_COLOR,
        end: { x: columnX + NOTE_COLUMN_WIDTH - PAGE_MARGIN, y: cursorY + 4 },
        start: { x: contentX, y: cursorY + 4 },
        thickness: 1,
      });
      cursorY -= 4;
    }
  }
};

const drawSummaryPageHeader = ({
  annotationCount,
  fonts,
  page,
  paperTitle,
  timestamp,
}: {
  annotationCount: number;
  fonts: ExportFontBundle;
  page: PDFPage;
  paperTitle: string;
  timestamp: string;
}): number => {
  const { height } = page.getSize();
  const startY = height - PAGE_MARGIN - 4;
  const titleLines = wrapText({
    fontWeight: 'bold',
    fonts,
    fontSize: SUMMARY_HEADER_SIZE,
    maxWidth: page.getWidth() - PAGE_MARGIN * 2,
    text: `${paperTitle} Annotation Summary`,
  });

  const afterTitleY = drawLines({
    color: ANNOTATION_MARKER_TEXT_COLOR,
    fontSize: SUMMARY_HEADER_SIZE,
    lines: titleLines,
    page,
    startX: PAGE_MARGIN,
    startY,
  });

  return drawLines({
    color: rgb(0.32, 0.36, 0.42),
    fontSize: BODY_FONT_SIZE,
    lines: [
      ...wrapText({
        fonts,
        fontSize: BODY_FONT_SIZE,
        maxWidth: page.getWidth() - PAGE_MARGIN * 2,
        text: `Exported: ${timestamp}`,
      }),
      ...wrapText({
        fonts,
        fontSize: BODY_FONT_SIZE,
        maxWidth: page.getWidth() - PAGE_MARGIN * 2,
        text: `Total annotations: ${annotationCount}`,
      }),
    ],
    page,
    startX: PAGE_MARGIN,
    startY: afterTitleY - 4,
  }) - SECTION_GAP;
};

const appendSummaryPages = ({
  fonts,
  items,
  paperTitle,
  pdfDoc,
}: {
  fonts: ExportFontBundle;
  items: ReaderAnnotationListItem[];
  paperTitle: string;
  pdfDoc: PDFDocument;
}): void => {
  const basePage = pdfDoc.getPages()[0];
  const baseSize = basePage?.getSize() ?? { height: 792, width: 612 };
  const contentWidth = baseSize.width - PAGE_MARGIN * 2;
  const exportTimestamp = new Date().toISOString();

  let summaryPage = pdfDoc.addPage([baseSize.width, baseSize.height]);
  let cursorY = drawSummaryPageHeader({
    annotationCount: items.length,
    fonts,
    page: summaryPage,
    paperTitle,
    timestamp: exportTimestamp,
  });

  items.forEach((item) => {
    const blockLines = [
      ...wrapText({
        fontWeight: 'bold',
        fonts,
        fontSize: BODY_FONT_SIZE,
        maxWidth: contentWidth,
        text: `#${item.number} Page ${item.pageNumber} - ${buildAnnotationLabel(item)}`,
      }),
      ...wrapText({
        fonts,
        fontSize: BODY_FONT_SIZE,
        maxWidth: contentWidth,
        text: `Excerpt: ${getAnnotationExcerpt(item)}`,
      }),
      ...wrapText({
        fonts,
        fontSize: BODY_FONT_SIZE,
        maxWidth: contentWidth,
        text: `Note: ${getAnnotationNoteText(item)}`,
      }),
    ];
    const requiredHeight =
      blockLines.length * (BODY_FONT_SIZE + 3) + NOTE_BLOCK_GAP + 8;

    if (cursorY - requiredHeight < PAGE_MARGIN) {
      summaryPage = pdfDoc.addPage([baseSize.width, baseSize.height]);
      cursorY = drawSummaryPageHeader({
        annotationCount: items.length,
        fonts,
        page: summaryPage,
        paperTitle,
        timestamp: exportTimestamp,
      });
    }

    cursorY = drawLines({
      color: ANNOTATION_MARKER_TEXT_COLOR,
      fontSize: BODY_FONT_SIZE,
      lines: blockLines,
      page: summaryPage,
      startX: PAGE_MARGIN,
      startY: cursorY,
    });
    summaryPage.drawLine({
      color: SEPARATOR_COLOR,
      end: { x: baseSize.width - PAGE_MARGIN, y: cursorY + 4 },
      start: { x: PAGE_MARGIN, y: cursorY + 4 },
      thickness: 1,
    });
    cursorY -= NOTE_BLOCK_GAP;
  });
};

const UNICODE_FONT_CANDIDATE_PATHS = [
  'C:\\Windows\\Fonts\\simhei.ttf',
  'C:\\Windows\\Fonts\\ARIALUNI.TTF',
  'C:\\Windows\\Fonts\\Deng.ttf',
  'C:\\Windows\\Fonts\\simfang.ttf',
  'C:\\Windows\\Fonts\\simkai.ttf',
  'C:\\Windows\\Fonts\\simsunb.ttf',
  'C:\\Windows\\Fonts\\NotoSansSC-VF.ttf',
  '/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.otf',
  '/usr/share/fonts/truetype/noto/NotoSansSC-Regular.ttf',
] as const;

const loadReadableUnicodeFont = async (): Promise<{
  fontBytes: Buffer;
  shouldSubset: boolean;
}> => {
  for (const fontPath of UNICODE_FONT_CANDIDATE_PATHS) {
    try {
      const fontBytes = await readFile(fontPath);

      return {
        fontBytes,
        shouldSubset: false,
      };
    } catch {
      continue;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fallbackFontAssetPath = require(
    '@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff',
  ) as string;
  const fallbackFontPath = isAbsolute(fallbackFontAssetPath)
    ? fallbackFontAssetPath
    : join(__dirname, fallbackFontAssetPath);

  return {
    fontBytes: await readFile(fallbackFontPath),
    shouldSubset: true,
  };
};

const loadExportFonts = async (pdfDoc: PDFDocument): Promise<ExportFontBundle> => {
  const { fontBytes, shouldSubset } = await loadReadableUnicodeFont();

  return {
    latinBold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    latinRegular: await pdfDoc.embedFont(StandardFonts.Helvetica),
    unicodeRegular: await pdfDoc.embedFont(fontBytes, { subset: shouldSubset }),
  };
};

export const exportAnnotatedPdf = async ({
  annotations,
  destinationFilePath,
  mode,
  paperTitle,
  sourcePdfBytes,
}: ExportAnnotatedPdfOptions): Promise<ExportAnnotatedPdfResult> => {
  const pdfDoc = await PDFDocument.load(sourcePdfBytes);
  pdfDoc.registerFontkit(fontkit);

  const exportFonts = await loadExportFonts(pdfDoc);
  const sourcePages = [...pdfDoc.getPages()];
  const drawableAnnotations = annotations.filter((item) =>
    isDrawableAnnotation(item, sourcePages.length),
  );
  const skippedAnnotationCount = annotations.length - drawableAnnotations.length;

  if (drawableAnnotations.length === 0) {
    throw new Error('Unable to export annotated PDF because every annotation is invalid.');
  }

  sourcePages.forEach((page, pageIndex) => {
    const sourcePageWidth = page.getWidth();
    const sourcePageHeight = page.getHeight();
    const pageItems = drawableAnnotations.filter(
      (item) => item.pageNumber === pageIndex + 1,
    );

    if (mode === 'note-column') {
      page.setSize(sourcePageWidth + NOTE_COLUMN_WIDTH, sourcePageHeight);
    }

    drawPageAnnotations({
      font: exportFonts.latinBold,
      items: pageItems,
      page,
      pageHeight: sourcePageHeight,
      pageWidth: sourcePageWidth,
    });

    if (mode === 'note-column') {
      drawNoteColumn({
        fonts: exportFonts,
        items: pageItems,
        page,
        pageHeight: sourcePageHeight,
        pageWidth: sourcePageWidth,
      });
    }
  });

  if (mode === 'summary-pages') {
    appendSummaryPages({
      fonts: exportFonts,
      items: drawableAnnotations,
      paperTitle,
      pdfDoc,
    });
  }

  await writeFile(destinationFilePath, await pdfDoc.save());

  return {
    canceled: false,
    filePath: destinationFilePath,
    mode,
    skippedAnnotationCount,
  };
};
