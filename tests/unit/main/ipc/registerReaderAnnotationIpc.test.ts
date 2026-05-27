import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { PDFDocument } from 'pdf-lib';

import {
  createReaderInkAnnotation,
  createReaderTextAnnotation,
} from '../../../../src/main/db/manageReaderAnnotations';
import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';
import {
  READER_CREATE_INK_ANNOTATION_CHANNEL,
  READER_CREATE_TEXT_ANNOTATION_CHANNEL,
  READER_DELETE_INK_ANNOTATION_CHANNEL,
  READER_DELETE_TEXT_ANNOTATION_CHANNEL,
  READER_EXPORT_ANNOTATED_PDF_CHANNEL,
  READER_LIST_ANNOTATIONS_CHANNEL,
  READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
  READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
} from '../../../../src/shared/readerAnnotations';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-reader-annotation-ipc-'));
};

const insertPaper = (
  database: ReturnType<typeof initializeDatabase>['database'],
  userDataPath: string,
  paperId: string,
) => {
  const managedPdfPath = join(userDataPath, `${paperId}.pdf`);
  writeFileSync(managedPdfPath, '%PDF-1.7 annotation ipc test');

  database
    .prepare(
      `
        INSERT INTO papers (
          id,
          folder_id,
          source_type,
          title,
          authors_json,
          abstract_text,
          introduction_text,
          pdf_path,
          original_file_name,
          file_hash,
          file_size_bytes,
          doi,
          arxiv_id,
          publication_year,
          venue,
          import_status,
          parse_status,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      paperId,
      null,
      'imported',
      `Paper ${paperId}`,
      '[]',
      '',
      null,
      managedPdfPath,
      `${paperId}.pdf`,
      `hash-${paperId}`,
      2048,
      null,
      null,
      2026,
      'ISCA',
      'ready',
      'pending',
      '2026-04-20T01:00:00.000Z',
      '2026-04-20T01:00:00.000Z',
    );
};

test('registerReaderAnnotationIpc removes old handlers and routes note updates through the database helpers', async () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    insertPaper(database, userDataPath, 'paper-1');

    const textAnnotation = createReaderTextAnnotation(database, {
      color: '#f6e27a',
      noteText: 'draft text note',
      pageNumber: 1,
      paperId: 'paper-1',
      rects: [{ height: 0.05, width: 0.2, x: 0.2, y: 0.3 }],
      selectedText: 'Key sentence',
    });
    const inkAnnotation = createReaderInkAnnotation(database, {
      color: '#2b6cb0',
      noteText: null,
      pageNumber: 1,
      paperId: 'paper-1',
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.4, y: 0.4 },
      ],
      strokeWidth: 4,
    });
    const removedChannels: string[] = [];
    const registeredHandlers = new Map<string, (...args: unknown[]) => unknown>();
    const { registerReaderAnnotationIpc } = await import(
      '../../../../src/main/ipc/registerReaderAnnotationIpc'
    );

    registerReaderAnnotationIpc({
      database,
      ipcMainModule: {
        handle: (channel, handler) => {
          registeredHandlers.set(channel, handler);
        },
        removeHandler: (channel) => {
          removedChannels.push(channel);
        },
      },
    });

    const updateTextHandler = registeredHandlers.get(
      READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
    );
    const updateInkHandler = registeredHandlers.get(
      READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
    );

    assert.deepEqual(removedChannels, [
      READER_LIST_ANNOTATIONS_CHANNEL,
      READER_CREATE_TEXT_ANNOTATION_CHANNEL,
      READER_DELETE_TEXT_ANNOTATION_CHANNEL,
      READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
      READER_CREATE_INK_ANNOTATION_CHANNEL,
      READER_DELETE_INK_ANNOTATION_CHANNEL,
      READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
      READER_EXPORT_ANNOTATED_PDF_CHANNEL,
    ]);
    assert.ok(updateTextHandler);
    assert.ok(updateInkHandler);

    const updatedTextAnnotation = await updateTextHandler?.({}, {
      annotationId: textAnnotation.id,
      noteText: '  polished text note  ',
      paperId: 'paper-1',
    });
    const updatedInkAnnotation = await updateInkHandler?.({}, {
      annotationId: inkAnnotation.id,
      noteText: '  circle this result  ',
      paperId: 'paper-1',
    });

    assert.equal(
      (updatedTextAnnotation as { noteText: string | null }).noteText,
      'polished text note',
    );
    assert.equal(
      (updatedInkAnnotation as { noteText: string | null }).noteText,
      'circle this result',
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('registerReaderAnnotationIpc routes annotated-pdf export through the save dialog and export service', async () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    insertPaper(database, userDataPath, 'paper-export');

    createReaderTextAnnotation(database, {
      color: '#f6e27a',
      noteText: 'Need to revisit this result',
      pageNumber: 1,
      paperId: 'paper-export',
      rects: [{ height: 0.05, width: 0.2, x: 0.2, y: 0.3 }],
      selectedText: 'Key sentence',
    });

    const sourcePdfBytes = await PDFDocument.create().then(async (pdf) => {
      pdf.addPage([400, 600]);
      return pdf.save();
    });
    const registeredHandlers = new Map<string, (...args: unknown[]) => unknown>();
    const { registerReaderAnnotationIpc } = await import(
      '../../../../src/main/ipc/registerReaderAnnotationIpc'
    );
    const exportCalls: Array<{
      annotationCount: number;
      destinationFilePath: string;
      mode: string;
      paperTitle: string;
    }> = [];

    registerReaderAnnotationIpc({
      browserWindowModule: {
        fromWebContents: () => ({ id: 1 }) as unknown as Electron.BrowserWindow,
      },
      database,
      dialogModule: {
        showSaveDialog: async () => ({
          canceled: false,
          filePath: 'C:\\Exports\\paper-export-annotated.pdf',
        }),
      },
      exportAnnotatedPdfFn: async (input) => {
        exportCalls.push({
          annotationCount: input.annotations.length,
          destinationFilePath: input.destinationFilePath,
          mode: input.mode,
          paperTitle: input.paperTitle,
        });

        return {
          canceled: false,
          filePath: input.destinationFilePath,
          mode: input.mode,
          skippedAnnotationCount: 0,
        };
      },
      ipcMainModule: {
        handle: (channel, handler) => {
          registeredHandlers.set(channel, handler);
        },
        removeHandler: () => undefined,
      },
      readFileFn: async () => sourcePdfBytes,
    });

    const exportHandler = registeredHandlers.get(READER_EXPORT_ANNOTATED_PDF_CHANNEL);

    assert.ok(exportHandler);

    const exportResult = await exportHandler?.(
      { sender: {} },
      {
        mode: 'note-column',
        paperId: 'paper-export',
      },
    );

    assert.deepEqual(exportCalls, [
      {
        annotationCount: 1,
        destinationFilePath: 'C:\\Exports\\paper-export-annotated.pdf',
        mode: 'note-column',
        paperTitle: 'Paper paper-export',
      },
    ]);
    assert.deepEqual(exportResult, {
      canceled: false,
      filePath: 'C:\\Exports\\paper-export-annotated.pdf',
      mode: 'note-column',
      skippedAnnotationCount: 0,
    });
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
