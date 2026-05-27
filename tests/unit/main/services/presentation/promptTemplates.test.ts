import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildDeckDraftPrompt,
  buildResearchBriefPrompt,
} from '../../../../../src/main/services/presentation/promptTemplates';
import type {
  PresentationPlan,
  PresentationRequest,
  PresentationSourceRecord,
} from '../../../../../src/shared/presentation';

const request: PresentationRequest = {
  allowModelSupplement: true,
  assetPolicy: 'extract-or-fallback',
  citationPolicy: 'page-level-when-possible',
  createdAt: '2026-04-24T00:00:00.000Z',
  deckLength: 'standard',
  jobId: 'job-1',
  language: 'zh',
  mode: 'single-paper',
  paperIds: ['paper-1'],
  template: 'lab-meeting',
  updatedAt: '2026-04-24T00:00:00.000Z',
};

const plan: PresentationPlan = {
  generatedAt: '2026-04-24T00:00:00.000Z',
  globalNotes: [],
  jobId: 'job-1',
  outline: {
    sections: [],
    title: 'Flash-MLA Paper Report',
  },
  pages: [
    {
      assetPlan: [],
      citations: [],
      contentPoints: ['The method reorganizes decoding around cache reuse.'],
      editableElementPlan: [
        {
          kind: 'figure-slot',
          purpose: 'Show the decoding pipeline.',
        },
      ],
      evidenceItems: [],
      keyMessage: 'Cache reuse drives the reported speedup.',
      layoutDirection: 'Claim plus visual evidence.',
      modelSupplementNotes: [],
      pageGoal: 'Explain the method.',
      pageId: 'page-1',
      pageIndex: 1,
      pageTitle: 'Core Method',
      sectionTitle: 'Method',
      speakerAngle: 'Walk through the pipeline.',
      visualRecommendation: 'Use an editable pipeline diagram.',
      warnings: [],
    },
  ],
  reviewStatus: 'draft',
};

test('buildDeckDraftPrompt requires dense paper-specific editable slides', () => {
  const prompt = buildDeckDraftPrompt({ plan, request });

  assert.match(prompt, /3-5 paper-specific bullets/i);
  assert.match(prompt, /Do not use generic placeholders/i);
  assert.match(prompt, /vectorModules prompt must be non-empty/i);
  assert.match(prompt, /Preserve and reuse page assetPlan/i);
  assert.match(prompt, /Do not expose chain-of-thought/i);
  assert.match(prompt, /final audience-facing slide copy/i);
});

test('buildResearchBriefPrompt omits local PDF paths from model grounding', () => {
  const sourceRecord: PresentationSourceRecord = {
    abstractText: 'Paper abstract.',
    authors: ['A. Author'],
    availableFigures: [],
    availableFormulaCaptures: [],
    availableTables: [],
    introductionText: null,
    paperId: 'paper-1',
    paperTitle: 'Paper One',
    pdfPath: 'C:\\Users\\LT\\Papers\\paper-one.pdf',
    parseStatus: 'done',
    relevantChunks: [],
    venue: 'ISCA',
    warnings: [],
    year: 2026,
  };
  const prompt = buildResearchBriefPrompt({
    request,
    sourceRecords: [sourceRecord],
  });

  assert.doesNotMatch(prompt, /C:\\Users\\LT\\Papers/i);
  assert.doesNotMatch(prompt, /pdfPath/i);
});
