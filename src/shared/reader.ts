export const PAPER_READER_PROTOCOL_SCHEME = 'paperreader';
export const PAPER_READER_PDF_HOST = 'pdf';
export const READER_GET_PAPER_DOCUMENT_CHANNEL = 'reader:getPaperDocument';

export interface GetReaderPaperDocumentInput {
  paperId: string;
}

export const createReaderPaperDocumentUrl = (paperId: string): string => {
  return `${PAPER_READER_PROTOCOL_SCHEME}://${PAPER_READER_PDF_HOST}/${encodeURIComponent(paperId)}`;
};

export interface ReaderPaperDocument {
  paperId: string;
  title: string;
  originalFileName: string;
  documentUrl: string;
}
