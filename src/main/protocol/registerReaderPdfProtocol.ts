import { pathToFileURL } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';

import { net, protocol } from 'electron';

import { getReaderPaperRow } from '../db/getReaderPaperDocument';
import {
  PAPER_READER_PDF_HOST,
  PAPER_READER_PROTOCOL_SCHEME,
} from '../../shared/reader';

const getReaderPaperIdFromUrl = (requestUrl: string): string => {
  const url = new URL(requestUrl);

  if (url.protocol !== `${PAPER_READER_PROTOCOL_SCHEME}:`) {
    throw new Error('Unsupported reader protocol request.');
  }

  if (url.hostname !== PAPER_READER_PDF_HOST) {
    throw new Error('Unsupported reader document host.');
  }

  const paperId = decodeURIComponent(url.pathname.slice(1));

  if (paperId.length === 0) {
    throw new Error('Reader document URL is missing a paper id.');
  }

  return paperId;
};

export const resolveReaderPaperPdfFileUrl = (
  database: DatabaseSync,
  requestUrl: string,
): string => {
  const paperId = getReaderPaperIdFromUrl(requestUrl);
  const paper = getReaderPaperRow(database, paperId);

  return pathToFileURL(paper.pdfPath).toString();
};

export const registerReaderPdfProtocol = (database: DatabaseSync): void => {
  protocol.handle(PAPER_READER_PROTOCOL_SCHEME, (request) => {
    return net.fetch(resolveReaderPaperPdfFileUrl(database, request.url));
  });
};
