import type { DatabaseSync } from 'node:sqlite';

import { ipcMain } from 'electron';

import { getReaderPaperDocument } from '../db/getReaderPaperDocument';
import {
  READER_GET_PAPER_DOCUMENT_CHANNEL,
  type GetReaderPaperDocumentInput,
} from '../../shared/reader';

export const registerReaderIpc = (database: DatabaseSync): void => {
  ipcMain.removeHandler(READER_GET_PAPER_DOCUMENT_CHANNEL);

  ipcMain.handle(
    READER_GET_PAPER_DOCUMENT_CHANNEL,
    async (_, input: GetReaderPaperDocumentInput) =>
      getReaderPaperDocument(database, input),
  );
};
