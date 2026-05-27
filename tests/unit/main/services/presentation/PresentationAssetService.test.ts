import assert from 'node:assert/strict';
import test from 'node:test';

import { createPresentationAssetService } from '../../../../../src/main/services/presentation/PresentationAssetService';
import type {
  PresentationPlan,
  PresentationSourceRecord,
} from '../../../../../src/shared/presentation';

const createPlan = (): PresentationPlan => ({
  generatedAt: '2026-04-24T00:00:00.000Z',
  globalNotes: [],
  jobId: 'job-1',
  outline: {
    sections: [],
    title: 'Flash-MLA Report',
  },
  pages: [
    {
      assetPlan: [],
      citations: [],
      contentPoints: ['Flash-MLA reduces memory traffic during decoding.'],
      editableElementPlan: [
        {
          kind: 'figure-slot',
          purpose: 'Show the Flash-MLA decoding pipeline figure.',
        },
        {
          kind: 'comparison-table',
          purpose: 'Use latency comparison evidence.',
        },
      ],
      evidenceItems: [],
      keyMessage: 'The decoding pipeline is organized around cache reuse.',
      layoutDirection: 'Evidence-first layout with paper visuals.',
      modelSupplementNotes: [],
      pageGoal: 'Explain the method and evidence.',
      pageId: 'page-1',
      pageIndex: 1,
      pageTitle: 'Method And Evidence',
      sectionTitle: 'Core Method',
      speakerAngle: 'Walk through the figure, then quantify the speedup.',
      visualRecommendation: 'Pair the pipeline figure with the latency table.',
      warnings: [],
    },
  ],
  reviewStatus: 'draft',
});

const createSourceRecord = (): PresentationSourceRecord => ({
  abstractText: 'A paper about faster MLA decoding.',
  authors: ['A. Author'],
  availableFigures: [
    {
      caption: 'Figure 2: Overview of the Flash-MLA decoding pipeline.',
      figureId: 'figure-2',
      pageNumber: 4,
    },
  ],
  availableFormulaCaptures: [],
  availableTables: [
    {
      caption: 'Table 1: Latency and memory traffic compared with baseline.',
      pageNumber: 7,
      tableId: 'table-1',
    },
  ],
  introductionText: 'The introduction motivates KV cache pressure.',
  paperId: 'paper-1',
  paperTitle: 'Fast Attention Serving',
  pdfPath: 'C:\\Papers\\fast-attention-serving.pdf',
  parseStatus: 'done',
  relevantChunks: [],
  venue: 'ISCA',
  warnings: [],
  year: 2026,
});

test('resolvePlanAssets binds available paper figures and tables to visual slots', async () => {
  const resolvedPlan = await createPresentationAssetService().resolvePlanAssets({
    plan: createPlan(),
    sourceRecords: [createSourceRecord()],
  });

  assert.deepEqual(resolvedPlan.pages[0]?.assetPlan, [
    {
      assetId: 'paper-1:figure-2',
      caption: 'Figure 2: Overview of the Flash-MLA decoding pipeline.',
      fallbackInstruction:
        'Use an editable SVG schematic that faithfully summarizes this paper figure if the original crop is unavailable.',
      filePath: null,
      kind: 'paper-figure',
      pageId: 'page-1',
      pageNumber: 4,
      paperId: 'paper-1',
      status: 'fallback',
    },
    {
      assetId: 'paper-1:table-1',
      caption: 'Table 1: Latency and memory traffic compared with baseline.',
      fallbackInstruction:
        'Rebuild this paper table as an editable PowerPoint table from the cited values when available.',
      filePath: null,
      kind: 'paper-table',
      pageId: 'page-1',
      pageNumber: 7,
      paperId: 'paper-1',
      status: 'fallback',
    },
  ]);
});

test('resolvePlanAssets writes extracted PDF asset paths when an extractor is available', async () => {
  const extractorCalls: unknown[] = [];
  const resolvedPlan = await createPresentationAssetService({
    pdfAssetExtractor: {
      extractAsset: async (input) => {
        extractorCalls.push(input);

        return {
          filePath: `C:\\Cache\\${input.assetId.replace(':', '-')}.png`,
        };
      },
    },
  }).resolvePlanAssets({
    plan: createPlan(),
    sourceRecords: [createSourceRecord()],
  });

  assert.deepEqual(
    resolvedPlan.pages[0]?.assetPlan.map((asset) => ({
      assetId: asset.assetId,
      filePath: asset.filePath,
      status: asset.status,
    })),
    [
      {
        assetId: 'paper-1:figure-2',
        filePath: 'C:\\Cache\\paper-1-figure-2.png',
        status: 'resolved',
      },
      {
        assetId: 'paper-1:table-1',
        filePath: 'C:\\Cache\\paper-1-table-1.png',
        status: 'resolved',
      },
    ],
  );
  assert.deepEqual(
    extractorCalls.map((call) =>
      typeof call === 'object' && call !== null
        ? {
            assetId: (call as { assetId: string }).assetId,
            kind: (call as { kind: string }).kind,
            pageNumber: (call as { pageNumber: number | null }).pageNumber,
            pdfPath: (call as { pdfPath: string | null }).pdfPath,
          }
        : call,
    ),
    [
      {
        assetId: 'paper-1:figure-2',
        kind: 'paper-figure',
        pageNumber: 4,
        pdfPath: 'C:\\Papers\\fast-attention-serving.pdf',
      },
      {
        assetId: 'paper-1:table-1',
        kind: 'paper-table',
        pageNumber: 7,
        pdfPath: 'C:\\Papers\\fast-attention-serving.pdf',
      },
    ],
  );
});

test('resolvePlanAssets keeps fallback assets when PDF extraction fails', async () => {
  const resolvedPlan = await createPresentationAssetService({
    pdfAssetExtractor: {
      extractAsset: async () => {
        throw new Error('Value is none of these types `String`, `Path`,');
      },
    },
  }).resolvePlanAssets({
    plan: createPlan(),
    sourceRecords: [createSourceRecord()],
  });

  assert.deepEqual(
    resolvedPlan.pages[0]?.assetPlan.map((asset) => ({
      filePath: asset.filePath,
      kind: asset.kind,
      status: asset.status,
    })),
    [
      {
        filePath: null,
        kind: 'paper-figure',
        status: 'fallback',
      },
      {
        filePath: null,
        kind: 'paper-table',
        status: 'fallback',
      },
    ],
  );
});

test('resolvePlanAssets binds paper assets to diagram and results pages even when the model omits explicit slots', async () => {
  const basePlan = createPlan();
  const basePage = basePlan.pages[0];
  assert.ok(basePage);
  const resolvedPlan = await createPresentationAssetService().resolvePlanAssets({
    plan: {
      ...basePlan,
      pages: [
        {
          ...basePage,
          assetPlan: [],
          editableElementPlan: [
            {
              kind: 'svg-diagram-module',
              purpose: 'Explain the paper mechanism with an editable module.',
            },
          ],
          pageId: 'page-diagram',
          pageTitle: 'Method Overview',
          visualRecommendation: 'Show a mechanism diagram for the paper pipeline.',
        },
        {
          ...basePage,
          assetPlan: [],
          contentPoints: [
            'The evaluation table reports latency and memory traffic improvements.',
          ],
          editableElementPlan: [
            {
              kind: 'bullet-column',
              purpose: 'Explain the main result.',
            },
          ],
          pageId: 'page-results',
          pageTitle: 'Results Snapshot',
          visualRecommendation: 'Use an editable results table for latency and traffic metrics.',
        },
      ],
    },
    sourceRecords: [createSourceRecord()],
  });

  assert.deepEqual(
    resolvedPlan.pages[0]?.assetPlan.map((asset) => asset.kind),
    ['paper-figure'],
  );
  assert.deepEqual(
    resolvedPlan.pages[1]?.assetPlan.map((asset) => asset.kind),
    ['paper-table'],
  );
});

test('resolvePlanAssets infers paper figures from visual recommendations when editable element hints are missing', async () => {
  const basePlan = createPlan();
  const basePage = basePlan.pages[0];
  assert.ok(basePage);

  const resolvedPlan = await createPresentationAssetService().resolvePlanAssets({
    plan: {
      ...basePlan,
      pages: [
        {
          ...basePage,
          assetPlan: [],
          contentPoints: [
            'The paper separates LLM inference into prefilling and decoding stages.',
            'The decoding stage is the main bottleneck for edge deployment.',
          ],
          editableElementPlan: [],
          keyMessage:
            'LLM edge inference needs a new decoding accelerator because decoding is memory-bound.',
          pageId: 'page-background',
          pageTitle: 'Research Background',
          visualRecommendation:
            'Use an editable two-stage flowchart to compare prefilling and decoding.',
        },
      ],
    },
    sourceRecords: [createSourceRecord()],
  });

  assert.deepEqual(
    resolvedPlan.pages[0]?.assetPlan.map((asset) => ({
      kind: asset.kind,
      pageId: asset.pageId,
    })),
    [
      {
        kind: 'paper-figure',
        pageId: 'page-background',
      },
    ],
  );
});

test('resolvePlanAssets prefers motivation figures for Chinese motivation and challenge pages', async () => {
  const basePlan = createPlan();
  const basePage = basePlan.pages[0];
  assert.ok(basePage);

  const sourceRecord: PresentationSourceRecord = {
    ...createSourceRecord(),
    availableFigures: [
      {
        caption: 'Fig. 9 Measurement results and SOTA macro comparison.',
        figureId: 'figure-9',
        pageNumber: 4,
      },
      {
        caption:
          'Fig. 1 Illustration of LLM inference and the bottleneck of LLM decoding in previous DCIM macros.',
        figureId: 'figure-1',
        pageNumber: 1,
      },
    ],
    availableTables: [],
  };
  const resolvedPlan = await createPresentationAssetService().resolvePlanAssets({
    plan: {
      ...basePlan,
      pages: [
        {
          ...basePage,
          assetPlan: [],
          contentPoints: [
            '边缘 LLM 推理中 decoding 阶段受带宽和功耗限制。',
            '这页需要解释 motivation 和 challenge。',
          ],
          editableElementPlan: [],
          keyMessage: 'LLM decoding 是边缘部署的关键瓶颈。',
          pageId: 'page-motivation',
          pageTitle: '研究动机与挑战',
          visualRecommendation: '放论文中的瓶颈示意图。',
        },
      ],
    },
    sourceRecords: [sourceRecord],
  });

  assert.equal(resolvedPlan.pages[0]?.assetPlan[0]?.assetId, 'paper-1:figure-1');
});

test('resolvePlanAssets uses table-like figures for Chinese evaluation pages when standalone tables are unavailable', async () => {
  const basePlan = createPlan();
  const basePage = basePlan.pages[0];
  assert.ok(basePage);

  const sourceRecord: PresentationSourceRecord = {
    ...createSourceRecord(),
    availableFigures: [
      {
        caption:
          'Fig. 1 Illustration of LLM inference and the bottleneck of LLM decoding in previous DCIM macros.',
        figureId: 'figure-1',
        pageNumber: 1,
      },
      {
        caption:
          'Fig. 10 Die micrograph, improvement analysis, and summary table.',
        figureId: 'figure-10',
        pageNumber: 4,
      },
    ],
    availableTables: [],
  };
  const resolvedPlan = await createPresentationAssetService().resolvePlanAssets({
    plan: {
      ...basePlan,
      pages: [
        {
          ...basePage,
          assetPlan: [],
          contentPoints: [
            '评估结果展示 53.3 TFLOPS/W 的能效指标。',
            '需要引用论文中的 summary table。',
          ],
          editableElementPlan: [
            {
              kind: 'comparison-table',
              purpose: '展示评估结果和关键指标。',
            },
          ],
          keyMessage: 'D2CIM 在评估结果中展示较高能效。',
          pageId: 'page-results',
          pageTitle: '评估结果与指标',
          visualRecommendation: '放论文中的结果表格或 summary table。',
        },
      ],
    },
    sourceRecords: [sourceRecord],
  });

  assert.equal(resolvedPlan.pages[0]?.assetPlan[0]?.assetId, 'paper-1:figure-10');
  assert.equal(resolvedPlan.pages[0]?.assetPlan[0]?.kind, 'paper-figure');
});
