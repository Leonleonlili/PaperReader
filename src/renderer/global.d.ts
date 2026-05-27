import type { PaperReaderApi } from '../shared/paperReaderApi';

declare global {
  interface Window {
    paperReader: PaperReaderApi;
  }
}

export {};
