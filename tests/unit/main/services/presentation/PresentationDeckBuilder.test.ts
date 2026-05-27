import assert from 'node:assert/strict';
import test from 'node:test';

import { createPresentationDeckBuilder } from '../../../../../src/main/services/presentation/PresentationDeckBuilder';
import type { PresentationDeckDraft } from '../../../../../src/main/services/presentation/types';
import type {
  PresentationDeckElement,
  PresentationPlan,
  PresentationRequest,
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
      assetPlan: [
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
      ],
      citations: [
        {
          citationId: 'cite-1',
          claimType: 'paper-derived',
          chunkId: 'chunk-5',
          excerpt:
            'The evaluation shows lower latency and higher throughput.',
          pageNumber: 8,
          paperId: 'paper-1',
          paperTitle: 'Fast Attention Serving',
          sectionLabel: 'results',
        },
      ],
      contentPoints: [
        'Flash-MLA maps CKV/CV computation into a cache-aware decoding pipeline.',
        'The evaluation reports lower latency and higher throughput.',
      ],
      editableElementPlan: [
        {
          kind: 'bullet-column',
          purpose: 'Explain the technical contribution with paper-specific bullets.',
        },
        {
          kind: 'figure-slot',
          purpose: 'Show the Flash-MLA decoding pipeline.',
        },
        {
          kind: 'comparison-table',
          purpose: 'Summarize latency and memory traffic evidence.',
        },
      ],
      evidenceItems: [
        {
          claimType: 'paper-derived',
          label: 'Evaluation shows lower latency and higher throughput.',
        },
      ],
      keyMessage:
        'Flash-MLA improves decoding by reorganizing attention around cache reuse.',
      layoutDirection:
        'Dense academic report slide: claim and bullets on the left, editable figure/table evidence on the right.',
      modelSupplementNotes: [],
      pageGoal: 'Explain method and evidence.',
      pageId: 'page-1',
      pageIndex: 1,
      pageTitle: 'Flash-MLA 方法与证据',
      sectionTitle: 'Core Method',
      speakerAngle: 'Use the figure first, then connect it to the table.',
      visualRecommendation:
        'Use an editable pipeline schematic and a compact evidence table.',
      warnings: [],
    },
  ],
  reviewStatus: 'draft',
};

const sparseDeckDraft: PresentationDeckDraft = {
  globalWarnings: [],
  slides: [
    {
      assetPlan: [],
      citations: [],
      layoutHint: 'two-column',
      pageId: 'page-1',
      slideIndex: 1,
      slideTitle: 'Flash-MLA 方法与证据',
      textBlocks: [
        {
          kind: 'paragraph',
          text: 'Flash-MLA improves decoding.',
        },
      ],
      vectorModules: [
        {
          kind: 'none',
          prompt: '',
        },
      ],
      warnings: [],
    },
  ],
};

const findElement = (
  elements: PresentationDeckElement[],
  type: PresentationDeckElement['type'],
): PresentationDeckElement | undefined => {
  return elements.find((element) => element.type === type);
};

const findElements = (
  elements: PresentationDeckElement[],
  type: PresentationDeckElement['type'],
): PresentationDeckElement[] => {
  return elements.filter((element) => element.type === type);
};

test('buildDeck enriches sparse drafts with editable academic slide elements', () => {
  const deck = createPresentationDeckBuilder().buildDeck({
    deckDraft: sparseDeckDraft,
    plan,
    request,
  });

  const slide = deck.slides[0];
  assert.ok(slide);

  const bulletList = findElement(slide.elements, 'bullet-list');
  assert.ok(bulletList);
  assert.deepEqual(bulletList.content.items, [
    'Flash-MLA maps CKV/CV computation into a cache-aware decoding pipeline.',
    'The evaluation reports lower latency and higher throughput.',
  ]);

  assert.equal(findElement(slide.elements, 'svg-diagram'), undefined);
  assert.equal(findElement(slide.elements, 'table'), undefined);
  assert.doesNotMatch(JSON.stringify(slide.elements), /Paper asset|Caption|Page/);
});

test('buildDeck renders unresolved paper assets as visible fallback placeholders', () => {
  const deck = createPresentationDeckBuilder().buildDeck({
    deckDraft: sparseDeckDraft,
    plan,
    request,
  });

  const slide = deck.slides[0];
  assert.ok(slide);

  const paperImageElements = findElements(slide.elements, 'image-figure');
  const fallbackAssetElements = findElements(slide.elements, 'shape').filter(
    (element) => Array.isArray(element.content.assets),
  );

  assert.deepEqual(paperImageElements, []);
  assert.deepEqual(
    fallbackAssetElements.flatMap((element) =>
      (element.content.assets as Array<{ kind: string }>).map((asset) => asset.kind),
    ),
    ['paper-figure', 'paper-table'],
  );
});

test('buildDeck prioritizes extracted paper assets and removes planning copy from visible slide text', () => {
  const figurePath = 'C:\\PaperReader\\cache\\flash-mla-figure.png';
  const tablePath = 'C:\\PaperReader\\cache\\flash-mla-table.png';
  const planPage = plan.pages[0];
  assert.ok(planPage);
  const figureAsset = planPage.assetPlan[0];
  const tableAsset = planPage.assetPlan[1];
  assert.ok(figureAsset);
  assert.ok(tableAsset);
  const deck = createPresentationDeckBuilder().buildDeck({
    deckDraft: {
      globalWarnings: [],
      slides: [
        {
          assetPlan: [],
          citations: [],
          layoutHint: 'two-column',
          pageId: 'page-1',
          slideIndex: 1,
          slideTitle: '方法与证据',
          textBlocks: [
            {
              kind: 'bullets',
              text: [
                'Flash-MLA 将动态 CKV/CV 形状映射到 D2CIM/FlashMLA 加速路径。',
                '它把固定阵列资源与随请求变化的 KV 维度分开处理。',
                '当前研究简报中的论文细节仍不完整，演示需求采用“已知事实+待确认问题”结构。',
              ],
            },
          ],
          vectorModules: [
            {
              kind: 'pipeline',
              prompt: '已知事实 -> 待确认问题',
            },
          ],
          warnings: [],
        },
      ],
    },
    plan: {
      ...plan,
      pages: [
        {
          ...planPage,
          assetPlan: [
            {
              ...figureAsset,
              filePath: figurePath,
              status: 'resolved',
            },
            {
              ...tableAsset,
              filePath: tablePath,
              status: 'resolved',
            },
          ],
          contentPoints: [
            '该论文聚焦于面向动态矩阵形状工作负载的 D2CIM/FlashMLA 加速设计。',
            '当前证据仅足以确认部分核心问题与微结构线索。',
            '使用“已知事实+待确认问题”结构组织演示。',
          ],
          evidenceItems: [
            {
              claimType: 'paper-derived',
              label: '用户提供的开放问题集中于 D2CIM 定义、图4 实现与图9/图10 指标。',
            },
          ],
          keyMessage:
            '当前研究简报中的论文细节仍不完整，演示需求采用“已知事实+待确认问题”结构。',
        },
      ],
    },
    request,
  });

  const slide = deck.slides[0];
  assert.ok(slide);

  const bulletList = findElement(slide.elements, 'bullet-list');
  assert.ok(bulletList);
  assert.deepEqual(bulletList.content.items, [
    'Flash-MLA 将动态 CKV/CV 形状映射到 D2CIM/FlashMLA 加速路径。',
    '它把固定阵列资源与随请求变化的 KV 维度分开处理。',
  ]);

  const paperImages = findElements(slide.elements, 'image-figure');
  assert.deepEqual(
    paperImages.map((element) => element.content.filePath),
    [figurePath, tablePath],
  );
  assert.equal(findElement(slide.elements, 'svg-diagram'), undefined);
  assert.doesNotMatch(
    JSON.stringify(slide.elements),
    /Evidence:|已知事实|待确认问题|研究简报|用户提供/,
  );
});
