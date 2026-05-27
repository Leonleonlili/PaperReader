import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createPaperTextExtractor } from '../../../../../src/main/services/paperParsing/extractPaperTextWithPdfJs';

test('extractPaperTextWithPdfJs normalizes page text items from PDF.js content', async () => {
  const tempDirectory = mkdtempSync(join(tmpdir(), 'paper-reader-extractor-'));
  const pdfPath = join(tempDirectory, 'paper.pdf');
  const globalWithPdfJsWorker = globalThis as typeof globalThis & {
    pdfjsWorker?: {
      WorkerMessageHandler: unknown;
    };
  };
  const originalPdfJsWorker = globalWithPdfJsWorker.pdfjsWorker;
  let receivedSource:
    | {
        cMapPacked?: boolean;
        cMapUrl?: string;
        data: Uint8Array;
        disableWorker: boolean;
        standardFontDataUrl?: string;
        useSystemFonts?: boolean;
        wasmUrl?: string;
      }
    | undefined;
  const workerMessageHandler = {
    setup: () => undefined,
  };

  writeFileSync(pdfPath, Buffer.from('fake-pdf'));

  try {
    const extractor = createPaperTextExtractor({
      loadPdfJsModule: async () => ({
        getDocument: (source: {
          cMapPacked?: boolean;
          cMapUrl?: string;
          data: Uint8Array;
          disableWorker: boolean;
          standardFontDataUrl?: string;
          useSystemFonts?: boolean;
          wasmUrl?: string;
        }) => {
          receivedSource = source;

          return {
            promise: Promise.resolve({
              destroy: async () => undefined,
              getPage: async () => ({
                getTextContent: async () => ({
                  items: [
                    {
                      height: 10,
                      str: 'Abstract',
                      transform: [10, 0, 0, 10, 40, 80],
                      width: 50,
                    },
                    {
                      height: 10,
                      str: ' ',
                      transform: [10, 0, 0, 10, 90, 80],
                      width: 5,
                    },
                    {
                      height: 12,
                      str: 'We propose a new system.',
                      transform: [12, 0, 0, 12, 40, 100],
                      width: 150,
                    },
                  ],
                }),
              }),
              numPages: 1,
            }),
          };
        },
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: workerMessageHandler,
      }),
    });

    const items = await extractor.extract({
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(receivedSource);
    assert.equal(receivedSource.disableWorker, true);
    assert.ok(receivedSource.data instanceof Uint8Array);
    assert.equal(receivedSource.cMapPacked, true);
    assert.match(receivedSource.cMapUrl ?? '', /\/cmaps\/$/);
    assert.match(
      receivedSource.standardFontDataUrl ?? '',
      /\/standard_fonts\/$/,
    );
    assert.equal(receivedSource.useSystemFonts, true);
    assert.match(receivedSource.wasmUrl ?? '', /\/wasm\/$/);
    assert.equal(
      globalWithPdfJsWorker.pdfjsWorker?.WorkerMessageHandler,
      workerMessageHandler,
    );
    assert.deepEqual(items, [
      {
        fontSize: 10,
        height: 10,
        itemIndex: 0,
        pageNumber: 1,
        text: 'Abstract',
        width: 50,
        x: 40,
        y: -80,
      },
      {
        fontSize: 12,
        height: 12,
        itemIndex: 2,
        pageNumber: 1,
        text: 'We propose a new system.',
        width: 150,
        x: 40,
        y: -100,
      },
    ]);
  } finally {
    if (originalPdfJsWorker === undefined) {
      delete globalWithPdfJsWorker.pdfjsWorker;
    } else {
      globalWithPdfJsWorker.pdfjsWorker = originalPdfJsWorker;
    }
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});
