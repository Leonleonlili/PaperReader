import * as pdfJsDisplayModule from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfJsWorkerUrl from './pdfjsWorkerUrl.mjs';

export const PDF_JS_DISPLAY_MODULE_SPECIFIER = 'pdfjs-dist/legacy/build/pdf.mjs';

export type PdfJsDisplayModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

type PdfJsWorkerConfigModule = Pick<PdfJsDisplayModule, 'GlobalWorkerOptions'>;

export const PDF_JS_WORKER_SRC = pdfJsWorkerUrl;

export const configurePdfJsWorker = async (
  pdfJsModule?: PdfJsWorkerConfigModule,
): Promise<PdfJsDisplayModule> => {
  const resolvedPdfJsModule =
    (pdfJsModule ?? pdfJsDisplayModule) as PdfJsDisplayModule;

  resolvedPdfJsModule.GlobalWorkerOptions.workerSrc = PDF_JS_WORKER_SRC;

  return resolvedPdfJsModule;
};

export const loadPdfJs = async (): Promise<PdfJsDisplayModule> => {
  return configurePdfJsWorker();
};
