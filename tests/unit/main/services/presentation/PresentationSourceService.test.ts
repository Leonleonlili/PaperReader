import assert from 'node:assert/strict';
import test from 'node:test';

import { createPresentationSourceService } from '../../../../../src/main/services/presentation/PresentationSourceService';

test('PresentationSourceService rejects empty paper selection and returns normalized source records', () => {
  let capturedChunkLimit: number | null = null;
  const service = createPresentationSourceService({
    getPresentationSourceRecords: (input) => {
      capturedChunkLimit = input.chunkLimitPerPaper;

      return [
        {
          abstractText: 'Paper abstract',
          authors: ['A. Author'],
          availableFigures: [],
          availableFormulaCaptures: [],
          availableTables: [],
          introductionText: 'Paper intro',
          paperId: 'paper-1',
          paperTitle: 'Paper One',
          parseStatus: 'done',
          relevantChunks: [],
          venue: 'ISCA',
          warnings: [],
          year: 2025,
        },
      ];
    },
  });

  assert.throws(
    () =>
      service.getSourceRecords({
        paperIds: [],
      }),
    /Select at least one paper/i,
  );

  const records = service.getSourceRecords({
    paperIds: ['paper-1'],
  });

  assert.equal(records[0]?.paperTitle, 'Paper One');
  assert.equal(capturedChunkLimit, 24);
});
