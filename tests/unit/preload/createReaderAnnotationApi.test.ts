import assert from 'node:assert/strict';
import test from 'node:test';

import { createPaperReaderApi } from '../../../src/preload/createPaperReaderApi';
import {
  READER_CREATE_INK_ANNOTATION_CHANNEL,
  READER_CREATE_TEXT_ANNOTATION_CHANNEL,
  READER_DELETE_INK_ANNOTATION_CHANNEL,
  READER_DELETE_TEXT_ANNOTATION_CHANNEL,
  READER_EXPORT_ANNOTATED_PDF_CHANNEL,
  READER_LIST_ANNOTATIONS_CHANNEL,
  READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
  READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
  type ExportAnnotatedPdfResult,
  type ReaderAnnotationSnapshot,
  type ReaderInkAnnotationRecord,
  type ReaderTextAnnotationRecord,
} from '../../../src/shared/readerAnnotations';

test('createPaperReaderApi routes reader annotation IPC calls through the shared channels', async () => {
  const invokedCalls: Array<{ channel: string; args: unknown[] }> = [];
  const snapshot: ReaderAnnotationSnapshot = {
    pages: [],
    paperId: 'paper-1',
  };
  const textAnnotation: ReaderTextAnnotationRecord = {
    color: '#f6e27a',
    createdAt: '2026-04-20T01:00:00.000Z',
    id: 'text-1',
    noteText: 'Important detail',
    pageNumber: 2,
    paperId: 'paper-1',
    rects: [
      {
        height: 0.05,
        width: 0.2,
        x: 0.11,
        y: 0.42,
      },
    ],
    selectedText: 'Important detail',
    updatedAt: '2026-04-20T01:00:00.000Z',
  };
  const inkAnnotation: ReaderInkAnnotationRecord = {
    color: '#2b6cb0',
    createdAt: '2026-04-20T01:00:00.000Z',
    id: 'ink-1',
    noteText: 'Margin note',
    pageNumber: 2,
    paperId: 'paper-1',
    points: [
      { x: 0.2, y: 0.15 },
      { x: 0.26, y: 0.19 },
    ],
    strokeWidth: 4,
    updatedAt: '2026-04-20T01:00:00.000Z',
  };
  const updatedTextAnnotation: ReaderTextAnnotationRecord = {
    ...textAnnotation,
    noteText: 'Updated detail',
  };
  const updatedInkAnnotation: ReaderInkAnnotationRecord = {
    ...inkAnnotation,
    noteText: 'Updated margin note',
  };
  const exportResult: ExportAnnotatedPdfResult = {
    canceled: false,
    filePath: 'C:\\Exports\\paper-1-annotated.pdf',
    mode: 'note-column',
    skippedAnnotationCount: 1,
  };
  const responses = new Map<string, unknown>([
    [READER_LIST_ANNOTATIONS_CHANNEL, snapshot],
    [READER_CREATE_TEXT_ANNOTATION_CHANNEL, textAnnotation],
    [READER_CREATE_INK_ANNOTATION_CHANNEL, inkAnnotation],
    [READER_DELETE_TEXT_ANNOTATION_CHANNEL, undefined],
    [READER_DELETE_INK_ANNOTATION_CHANNEL, undefined],
    [READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL, updatedTextAnnotation],
    [READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL, updatedInkAnnotation],
    [READER_EXPORT_ANNOTATED_PDF_CHANNEL, exportResult],
  ]);
  const api = createPaperReaderApi(async (channel, ...args) => {
    invokedCalls.push({ channel, args });
    return responses.get(channel);
  });

  const listed = await api.readerAnnotations.listForPaper({
    paperId: 'paper-1',
  });
  const createdTextAnnotation = await api.readerAnnotations.createTextAnnotation({
    color: '#f6e27a',
    noteText: 'Important detail',
    pageNumber: 2,
    paperId: 'paper-1',
    rects: [
      {
        height: 0.05,
        width: 0.2,
        x: 0.11,
        y: 0.42,
      },
    ],
    selectedText: 'Important detail',
  });
  const createdInkAnnotation = await api.readerAnnotations.createInkAnnotation({
    color: '#2b6cb0',
    noteText: 'Margin note',
    pageNumber: 2,
    paperId: 'paper-1',
    points: [
      { x: 0.2, y: 0.15 },
      { x: 0.26, y: 0.19 },
    ],
    strokeWidth: 4,
  });
  const deletedTextAnnotation = await api.readerAnnotations.deleteTextAnnotation({
    annotationId: 'text-1',
    paperId: 'paper-1',
  });
  const deletedInkAnnotation = await api.readerAnnotations.deleteInkAnnotation({
    annotationId: 'ink-1',
    paperId: 'paper-1',
  });
  const changedTextAnnotation = await api.readerAnnotations.updateTextAnnotationNote({
    annotationId: 'text-1',
    noteText: 'Updated detail',
    paperId: 'paper-1',
  });
  const changedInkAnnotation = await api.readerAnnotations.updateInkAnnotationNote({
    annotationId: 'ink-1',
    noteText: 'Updated margin note',
    paperId: 'paper-1',
  });
  const exportedAnnotatedPdf = await api.readerAnnotations.exportAnnotatedPdf({
    mode: 'note-column',
    paperId: 'paper-1',
  });

  assert.deepEqual(invokedCalls, [
    {
      channel: READER_LIST_ANNOTATIONS_CHANNEL,
      args: [{ paperId: 'paper-1' }],
    },
    {
      channel: READER_CREATE_TEXT_ANNOTATION_CHANNEL,
      args: [
        {
          color: '#f6e27a',
          noteText: 'Important detail',
          pageNumber: 2,
          paperId: 'paper-1',
          rects: [
            {
              height: 0.05,
              width: 0.2,
              x: 0.11,
              y: 0.42,
            },
          ],
          selectedText: 'Important detail',
        },
      ],
    },
    {
      channel: READER_CREATE_INK_ANNOTATION_CHANNEL,
      args: [
        {
          color: '#2b6cb0',
          noteText: 'Margin note',
          pageNumber: 2,
          paperId: 'paper-1',
          points: [
            { x: 0.2, y: 0.15 },
            { x: 0.26, y: 0.19 },
          ],
          strokeWidth: 4,
        },
      ],
    },
    {
      channel: READER_DELETE_TEXT_ANNOTATION_CHANNEL,
      args: [{ annotationId: 'text-1', paperId: 'paper-1' }],
    },
    {
      channel: READER_DELETE_INK_ANNOTATION_CHANNEL,
      args: [{ annotationId: 'ink-1', paperId: 'paper-1' }],
    },
    {
      channel: READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
      args: [
        {
          annotationId: 'text-1',
          noteText: 'Updated detail',
          paperId: 'paper-1',
        },
      ],
    },
    {
      channel: READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
      args: [
        {
          annotationId: 'ink-1',
          noteText: 'Updated margin note',
          paperId: 'paper-1',
        },
      ],
    },
    {
      channel: READER_EXPORT_ANNOTATED_PDF_CHANNEL,
      args: [{ mode: 'note-column', paperId: 'paper-1' }],
    },
  ]);
  assert.deepEqual(listed, snapshot);
  assert.deepEqual(createdTextAnnotation, textAnnotation);
  assert.deepEqual(createdInkAnnotation, inkAnnotation);
  assert.equal(deletedTextAnnotation, undefined);
  assert.equal(deletedInkAnnotation, undefined);
  assert.deepEqual(changedTextAnnotation, updatedTextAnnotation);
  assert.deepEqual(changedInkAnnotation, updatedInkAnnotation);
  assert.deepEqual(exportedAnnotatedPdf, exportResult);
});
