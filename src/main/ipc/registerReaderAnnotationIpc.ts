import type { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';

import { BrowserWindow, dialog, ipcMain } from 'electron';

import { getReaderPaperRow } from '../db/getReaderPaperDocument';
import {
  createReaderInkAnnotation,
  createReaderTextAnnotation,
  deleteReaderInkAnnotation,
  deleteReaderTextAnnotation,
  listReaderAnnotations,
  updateReaderInkAnnotationNote,
  updateReaderTextAnnotationNote,
} from '../db/manageReaderAnnotations';
import { exportAnnotatedPdf } from '../services/readerAnnotations/exportAnnotatedPdf';
import { flattenReaderAnnotations } from '../../shared/readerAnnotationPresentation';
import {
  READER_CREATE_INK_ANNOTATION_CHANNEL,
  READER_CREATE_TEXT_ANNOTATION_CHANNEL,
  READER_DELETE_INK_ANNOTATION_CHANNEL,
  READER_DELETE_TEXT_ANNOTATION_CHANNEL,
  READER_EXPORT_ANNOTATED_PDF_CHANNEL,
  READER_LIST_ANNOTATIONS_CHANNEL,
  READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
  READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
  type CreateReaderInkAnnotationInput,
  type CreateReaderTextAnnotationInput,
  type DeleteReaderInkAnnotationInput,
  type DeleteReaderTextAnnotationInput,
  type ExportAnnotatedPdfInput,
  type ExportAnnotatedPdfResult,
  type ListReaderAnnotationsInput,
  type UpdateReaderInkAnnotationNoteInput,
  type UpdateReaderTextAnnotationNoteInput,
} from '../../shared/readerAnnotations';

interface RegisterReaderAnnotationIpcInput {
  browserWindowModule?: Pick<typeof BrowserWindow, 'fromWebContents'>;
  database: DatabaseSync;
  dialogModule?: Pick<typeof dialog, 'showSaveDialog'>;
  exportAnnotatedPdfFn?: typeof exportAnnotatedPdf;
  ipcMainModule?: Pick<typeof ipcMain, 'handle' | 'removeHandler'>;
  readFileFn?: typeof readFile;
}

export const registerReaderAnnotationIpc = (
  input: DatabaseSync | RegisterReaderAnnotationIpcInput,
): void => {
  const database = 'database' in input ? input.database : input;
  const ipcMainModule = 'database' in input ? (input.ipcMainModule ?? ipcMain) : ipcMain;
  const browserWindowModule =
    'database' in input ? (input.browserWindowModule ?? BrowserWindow) : BrowserWindow;
  const dialogModule = 'database' in input ? (input.dialogModule ?? dialog) : dialog;
  const exportAnnotatedPdfFn =
    'database' in input ? (input.exportAnnotatedPdfFn ?? exportAnnotatedPdf) : exportAnnotatedPdf;
  const readFileFn = 'database' in input ? (input.readFileFn ?? readFile) : readFile;

  ipcMainModule.removeHandler(READER_LIST_ANNOTATIONS_CHANNEL);
  ipcMainModule.removeHandler(READER_CREATE_TEXT_ANNOTATION_CHANNEL);
  ipcMainModule.removeHandler(READER_DELETE_TEXT_ANNOTATION_CHANNEL);
  ipcMainModule.removeHandler(READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL);
  ipcMainModule.removeHandler(READER_CREATE_INK_ANNOTATION_CHANNEL);
  ipcMainModule.removeHandler(READER_DELETE_INK_ANNOTATION_CHANNEL);
  ipcMainModule.removeHandler(READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL);
  ipcMainModule.removeHandler(READER_EXPORT_ANNOTATED_PDF_CHANNEL);

  ipcMainModule.handle(
    READER_LIST_ANNOTATIONS_CHANNEL,
    async (_, input: ListReaderAnnotationsInput) => listReaderAnnotations(database, input),
  );
  ipcMainModule.handle(
    READER_CREATE_TEXT_ANNOTATION_CHANNEL,
    async (_, input: CreateReaderTextAnnotationInput) =>
      createReaderTextAnnotation(database, input),
  );
  ipcMainModule.handle(
    READER_DELETE_TEXT_ANNOTATION_CHANNEL,
    async (_, input: DeleteReaderTextAnnotationInput) =>
      deleteReaderTextAnnotation(database, input),
  );
  ipcMainModule.handle(
    READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
    async (_, input: UpdateReaderTextAnnotationNoteInput) =>
      updateReaderTextAnnotationNote(database, input),
  );
  ipcMainModule.handle(
    READER_CREATE_INK_ANNOTATION_CHANNEL,
    async (_, input: CreateReaderInkAnnotationInput) =>
      createReaderInkAnnotation(database, input),
  );
  ipcMainModule.handle(
    READER_DELETE_INK_ANNOTATION_CHANNEL,
    async (_, input: DeleteReaderInkAnnotationInput) =>
      deleteReaderInkAnnotation(database, input),
  );
  ipcMainModule.handle(
    READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
    async (_, input: UpdateReaderInkAnnotationNoteInput) =>
      updateReaderInkAnnotationNote(database, input),
  );
  ipcMainModule.handle(
    READER_EXPORT_ANNOTATED_PDF_CHANNEL,
    async (event, input: ExportAnnotatedPdfInput) => {
      const ownerWindow = browserWindowModule.fromWebContents(event.sender);
      const saveResult = await dialogModule.showSaveDialog(ownerWindow ?? undefined, {
        defaultPath: `${input.paperId}-annotated.pdf`,
        filters: [
          {
            extensions: ['pdf'],
            name: 'PDF Files',
          },
        ],
      });

      if (saveResult.canceled || saveResult.filePath === undefined) {
        return {
          canceled: true,
          filePath: null,
          mode: input.mode,
          skippedAnnotationCount: 0,
        } satisfies ExportAnnotatedPdfResult;
      }

      const paper = getReaderPaperRow(database, input.paperId);
      const annotations = flattenReaderAnnotations(
        listReaderAnnotations(database, { paperId: input.paperId }),
      );

      return exportAnnotatedPdfFn({
        annotations,
        destinationFilePath: saveResult.filePath,
        mode: input.mode,
        paperTitle: paper.title,
        sourcePdfBytes: await readFileFn(paper.pdfPath),
      });
    },
  );
};
