import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import test from 'node:test';

import { PDFDocument } from 'pdf-lib';

import { exportAnnotatedPdf } from '../../../../../src/main/services/readerAnnotations/exportAnnotatedPdf';
import type { ReaderAnnotationListItem } from '../../../../../src/shared/readerAnnotationPresentation';

const createTempExportPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-annotated-pdf-'));
};

const decodeDrawnPageText = (pdfDoc: PDFDocument, pageIndex: number): string[] => {
  const page = pdfDoc.getPage(pageIndex);
  const contents = (
    page.node as {
      normalizedEntries: () => {
        Contents: {
          get: (index: number) => unknown;
          size: () => number;
        };
      };
    }
  ).normalizedEntries().Contents;
  const decodedText: string[] = [];

  for (let contentIndex = 0; contentIndex < contents.size(); contentIndex += 1) {
    const contentRef = contents.get(contentIndex);
    const contentStream = pdfDoc.context.lookup(contentRef) as {
      constructor?: {
        name?: string;
      };
      getContents?: () => Uint8Array;
    };

    if (
      contentStream.constructor?.name !== 'PDFRawStream' ||
      typeof contentStream.getContents !== 'function'
    ) {
      continue;
    }

    let streamSource = '';

    try {
      streamSource = inflateSync(Buffer.from(contentStream.getContents())).toString(
        'latin1',
      );
    } catch {
      continue;
    }

    for (const match of streamSource.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
      decodedText.push(Buffer.from(match[1] ?? '', 'hex').toString('latin1'));
    }
  }

  return decodedText;
};

const createSampleAnnotations = (): ReaderAnnotationListItem[] => {
  return [
    {
      annotation: {
        color: '#f6e27a',
        createdAt: '2026-04-21T01:00:00.000Z',
        id: 'text-1',
        noteText: '\u8fd9\u91cc\u9700\u8981\u91cd\u65b0\u9605\u8bfb',
        pageNumber: 1,
        paperId: 'paper-1',
        rects: [{ height: 0.05, width: 0.2, x: 0.1, y: 0.2 }],
        selectedText: 'Important sentence',
        updatedAt: '2026-04-21T01:00:00.000Z',
      },
      id: 'text-1',
      kind: 'text',
      number: 1,
      pageNumber: 1,
      sortLeft: 0.1,
      sortTop: 0.2,
    },
  ];
};

test('exportAnnotatedPdf writes readable labels and annotation numbers in both export modes', async () => {
  const tempPath = createTempExportPath();
  const noteColumnPath = join(tempPath, 'paper-1-note-column.pdf');
  const summaryPath = join(tempPath, 'paper-1-summary.pdf');
  const longPaperTitle =
    'Paper One With A Very Long Title That Should Wrap Cleanly Across The Summary Header';

  try {
    const sourcePdf = await PDFDocument.create();
    sourcePdf.addPage([400, 600]);
    const sourcePdfBytes = await sourcePdf.save();
    const annotations = createSampleAnnotations();

    const noteColumnResult = await exportAnnotatedPdf({
      annotations,
      destinationFilePath: noteColumnPath,
      mode: 'note-column',
      paperTitle: longPaperTitle,
      sourcePdfBytes,
    });
    const summaryResult = await exportAnnotatedPdf({
      annotations,
      destinationFilePath: summaryPath,
      mode: 'summary-pages',
      paperTitle: longPaperTitle,
      sourcePdfBytes,
    });

    const noteColumnPdf = await PDFDocument.load(readFileSync(noteColumnPath));
    const summaryPdf = await PDFDocument.load(readFileSync(summaryPath));
    const noteColumnText = decodeDrawnPageText(noteColumnPdf, 0).join(' ');
    const summarySourcePageText = decodeDrawnPageText(summaryPdf, 0).join(' ');
    const summaryPageText = decodeDrawnPageText(summaryPdf, 1).join(' ');
    const collapsedNoteColumnText = noteColumnText.replace(/\s+/g, '');
    const collapsedSummarySourcePageText = summarySourcePageText.replace(/\s+/g, '');
    const collapsedSummaryPageText = summaryPageText.replace(/\s+/g, '');

    assert.equal(noteColumnResult.skippedAnnotationCount, 0);
    assert.equal(summaryResult.skippedAnnotationCount, 0);
    assert.ok(noteColumnPdf.getPage(0)?.getWidth() > 400);
    assert.equal(summaryPdf.getPageCount(), 2);
    assert.match(collapsedNoteColumnText, /Annotations/i);
    assert.match(collapsedNoteColumnText, /#1TextHighlight/i);
    assert.match(collapsedNoteColumnText, /Excerpt:Importantsentence/i);
    assert.match(collapsedSummarySourcePageText, /#1/i);
    assert.match(collapsedSummaryPageText, /PaperOneWithAVeryLongTitle/i);
    assert.match(collapsedSummaryPageText, /AnnotationSummary/i);
    assert.match(collapsedSummaryPageText, /#1Page1-TextHighlight/i);
    assert.match(collapsedSummaryPageText, /Excerpt:Importantsentence/i);
  } finally {
    rmSync(tempPath, { force: true, recursive: true });
  }
});

test('exportAnnotatedPdf still writes a file when summary-pages include Chinese note text', async () => {
  const tempPath = createTempExportPath();
  const destinationPath = join(tempPath, 'paper-1-summary-chinese.pdf');

  try {
    const sourcePdf = await PDFDocument.create();
    sourcePdf.addPage([400, 600]);
    const sourcePdfBytes = await sourcePdf.save();

    const result = await exportAnnotatedPdf({
      annotations: createSampleAnnotations(),
      destinationFilePath: destinationPath,
      mode: 'summary-pages',
      paperTitle: 'Paper One',
      sourcePdfBytes,
    });

    assert.equal(result.canceled, false);
    assert.equal(existsSync(destinationPath), true);
  } finally {
    rmSync(tempPath, { force: true, recursive: true });
  }
});

test('exportAnnotatedPdf skips invalid annotations but still writes valid output', async () => {
  const tempPath = createTempExportPath();
  const destinationPath = join(tempPath, 'paper-1-partial-invalid.pdf');

  try {
    const sourcePdf = await PDFDocument.create();
    sourcePdf.addPage([400, 600]);
    const sourcePdfBytes = await sourcePdf.save();

    const result = await exportAnnotatedPdf({
      annotations: [
        {
          annotation: {
            color: '#f6e27a',
            createdAt: '2026-04-21T01:00:00.000Z',
            id: 'text-valid',
            noteText: 'Valid note',
            pageNumber: 1,
            paperId: 'paper-1',
            rects: [{ height: 0.05, width: 0.2, x: 0.1, y: 0.2 }],
            selectedText: 'Important sentence',
            updatedAt: '2026-04-21T01:00:00.000Z',
          },
          id: 'text-valid',
          kind: 'text',
          number: 1,
          pageNumber: 1,
          sortLeft: 0.1,
          sortTop: 0.2,
        },
        {
          annotation: {
            color: '#2b6cb0',
            createdAt: '2026-04-21T01:00:00.000Z',
            id: 'ink-invalid',
            noteText: 'Broken stroke',
            pageNumber: 1,
            paperId: 'paper-1',
            points: [{ x: Number.NaN, y: 0.2 }],
            strokeWidth: 4,
            updatedAt: '2026-04-21T01:00:00.000Z',
          },
          id: 'ink-invalid',
          kind: 'ink',
          number: 2,
          pageNumber: 1,
          sortLeft: 0.3,
          sortTop: 0.3,
        } as ReaderAnnotationListItem,
      ],
      destinationFilePath: destinationPath,
      mode: 'summary-pages',
      paperTitle: 'Paper One',
      sourcePdfBytes,
    });

    assert.equal(result.skippedAnnotationCount, 1);
    assert.equal(existsSync(destinationPath), true);
  } finally {
    rmSync(tempPath, { force: true, recursive: true });
  }
});
