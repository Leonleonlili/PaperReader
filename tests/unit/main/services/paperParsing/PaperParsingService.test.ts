import assert from 'node:assert/strict';
import test from 'node:test';

import { PaperParsingService } from '../../../../../src/main/services/paperParsing/PaperParsingService';

const createParsedDocument = () => {
  return {
    abstractText: '',
    chunks: [
      {
        bboxJson: null,
        charEnd: null,
        charStart: null,
        chunkIndex: 0,
        isHeadingLike: false,
        pageNumber: 1,
        sectionType: null,
        textContent: 'Body text',
      },
    ],
    introductionText: null,
    sections: [],
  };
};

test('PaperParsingService de-duplicates repeated enqueue requests', async () => {
  const calls: string[] = [];
  const service = new PaperParsingService({
    extractAndParse: async ({ paperId }) => {
      calls.push(paperId);
      return createParsedDocument();
    },
    getPaperParseSource: (paperId) => ({
      paperId,
      pdfPath: `C:\\managed\\${paperId}.pdf`,
    }),
    listPendingPaperIds: () => [],
    persistFailure: () => undefined,
    persistSuccess: () => undefined,
  });

  service.enqueue('paper-1');
  service.enqueue('paper-1');

  await service.whenIdle();

  assert.deepEqual(calls, ['paper-1']);
});

test('PaperParsingService recovers pending papers on startup and processes them serially', async () => {
  const calls: string[] = [];
  let releaseFirstPaper: (() => void) | null = null;
  const firstPaperDone = new Promise<void>((resolve) => {
    releaseFirstPaper = resolve;
  });
  const service = new PaperParsingService({
    extractAndParse: async ({ paperId }) => {
      calls.push(`start:${paperId}`);

      if (paperId === 'paper-1') {
        await firstPaperDone;
      }

      calls.push(`finish:${paperId}`);
      return createParsedDocument();
    },
    getPaperParseSource: (paperId) => ({
      paperId,
      pdfPath: `C:\\managed\\${paperId}.pdf`,
    }),
    listPendingPaperIds: () => ['paper-1', 'paper-2'],
    persistFailure: () => undefined,
    persistSuccess: () => undefined,
  });

  const recoveryPromise = service.recoverPending();
  await Promise.resolve();

  assert.deepEqual(calls, ['start:paper-1']);

  releaseFirstPaper?.();
  await recoveryPromise;
  await service.whenIdle();

  assert.deepEqual(calls, [
    'start:paper-1',
    'finish:paper-1',
    'start:paper-2',
    'finish:paper-2',
  ]);
});

test('PaperParsingService marks failures and continues with later papers', async () => {
  const calls: string[] = [];
  const failures: Array<{ message: string; paperId: string }> = [];
  const successes: string[] = [];
  const service = new PaperParsingService({
    extractAndParse: async ({ paperId }) => {
      calls.push(`start:${paperId}`);

      if (paperId === 'paper-1') {
        throw new Error('Managed PDF file is missing.');
      }

      calls.push(`finish:${paperId}`);
      return createParsedDocument();
    },
    getPaperParseSource: (paperId) => ({
      paperId,
      pdfPath: `C:\\managed\\${paperId}.pdf`,
    }),
    listPendingPaperIds: () => [],
    persistFailure: (input) => {
      failures.push(input);
    },
    persistSuccess: (input) => {
      successes.push(input.paperId);
    },
  });

  service.enqueueMany(['paper-1', 'paper-2']);
  await service.whenIdle();

  assert.deepEqual(calls, [
    'start:paper-1',
    'start:paper-2',
    'finish:paper-2',
  ]);
  assert.deepEqual(failures, [
    {
      message: 'Managed PDF file is missing.',
      paperId: 'paper-1',
    },
  ]);
  assert.deepEqual(successes, ['paper-2']);
});

test('PaperParsingService rebuilds the search projection after parse success', async () => {
  const callOrder: string[] = [];
  const service = new PaperParsingService({
    extractAndParse: async ({ paperId }) => {
      callOrder.push(`extract:${paperId}`);
      return createParsedDocument();
    },
    getPaperParseSource: (paperId) => ({
      paperId,
      pdfPath: `C:\\managed\\${paperId}.pdf`,
    }),
    listPendingPaperIds: () => [],
    persistFailure: () => undefined,
    persistSuccess: (input) => {
      callOrder.push(`persist:${input.paperId}`);
    },
    rebuildSearchProjection: (paperId) => {
      callOrder.push(`rebuild:${paperId}`);
    },
  });

  service.enqueue('paper-1');
  await service.whenIdle();

  assert.deepEqual(callOrder, [
    'extract:paper-1',
    'persist:paper-1',
    'rebuild:paper-1',
  ]);
});
