import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import type {
  PresentationDeck,
  PresentationPlan,
  PresentationSourceRecord,
  ResearchBrief,
} from '../../../../../src/shared/presentation';
import { initializeDatabase } from '../../../../../src/main/db/initializeDatabase';
import { createPresentationJobStore } from '../../../../../src/main/services/presentation/PresentationJobStore';
import { createPresentationService } from '../../../../../src/main/services/presentation/PresentationService';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-presentation-service-'));
};

const sampleSourceRecords = (): PresentationSourceRecord[] => [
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

const sampleResearchBrief = (jobId: string): ResearchBrief => ({
  comparisonAxes: [],
  jobId,
  knownEvidence: [],
  mode: 'single-paper',
  modelSupplementCandidates: [],
  openQuestions: [],
  paperFindings: [
    {
      limitations: 'No hardware measurements.',
      method: 'A memory-aware scheduler.',
      motivation: 'Bandwidth is the bottleneck.',
      paperId: 'paper-1',
      problem: 'Serving is memory bound.',
      results: 'Lower traffic and better throughput.',
      takeaways: 'Scheduling matters.',
    },
  ],
  researchNarrative: 'Start from the bottleneck, then explain the scheduler.',
  sourceMap: [],
  topicSummary: 'A systems paper about memory-efficient serving.',
});

const samplePlan = (jobId: string): PresentationPlan => ({
  generatedAt: '2026-04-23T10:05:00.000Z',
  globalNotes: [],
  jobId,
  outline: {
    sections: [
      {
        pageTitles: ['Motivation'],
        sectionGoal: 'Explain why the paper matters.',
        sectionTitle: 'Motivation',
      },
    ],
    title: 'Paper Report',
  },
  pages: [
    {
      assetPlan: [],
      citations: [],
      contentPoints: ['Bandwidth is the bottleneck.'],
      editableElementPlan: [
        {
          kind: 'title-box',
          purpose: 'Main title',
        },
        {
          kind: 'bullet-column',
          purpose: 'Key argument list',
        },
      ],
      evidenceItems: [],
      keyMessage: 'The paper is motivated by bandwidth pressure.',
      layoutDirection: 'two-column',
      modelSupplementNotes: [],
      pageGoal: 'Explain why the paper matters',
      pageId: 'page-1',
      pageIndex: 0,
      pageTitle: 'Motivation',
      sectionTitle: 'Motivation',
      speakerAngle: 'Open with the workload pain point.',
      visualRecommendation: 'Two-column text and diagram layout',
      warnings: [],
    },
  ],
  reviewStatus: 'draft',
});

const sampleEditablePresentationDeck = ({
  jobId,
}: {
  jobId: string;
}): PresentationDeck => ({
  exportReadiness: {
    hasEditableStructure: true,
    warnings: [],
  },
  generatedAt: '2026-04-23T10:10:00.000Z',
  jobId,
  slides: [
    {
      citations: [],
      elements: [
        {
          content: {
            text: 'Motivation',
          },
          editable: true,
          elementId: 'el-1',
          height: 0.8,
          sourceKind: 'model-generated',
          style: {},
          type: 'text',
          width: 4,
          x: 0.8,
          y: 0.6,
        },
      ],
      notes: '',
      slideId: 'slide-1',
      slideIndex: 0,
      title: 'Motivation',
      warnings: [],
    },
  ],
  theme: {
    template: 'lab-meeting',
  },
  title: 'Paper Report',
});

test('PresentationService runs the job through research brief, plan, approval, deck, and export stages', async () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database } = initializeDatabase({ userDataPath });
    const jobStore = createPresentationJobStore({ database });
    const service = createPresentationService({
      exportService: {
        exportDeck: async ({ destinationFilePath }) => ({
          canceled: false,
          filePath: destinationFilePath,
          format: 'pptx' as const,
          warnings: [],
        }),
      },
      getCurrentSettings: () => ({
        assistant: {
          appApi: {
            displayName: 'PaperReader App API',
            isAvailable: false,
            mockMode: true,
          },
          enabledSource: 'my-api',
          hasCompletedOnboarding: true,
          myApi: {
            baseUrl: 'https://api.openai.com/v1',
            model: 'gpt-5.4',
            timeoutMs: 30000,
          },
          secretStatus: {
            hasApiKey: true,
            storageKind: 'safe-storage',
          },
        },
      }),
      jobStore,
      presentationAssetService: {
        resolvePlanAssets: ({ plan }) => plan,
      },
      presentationDeckBuilder: {
        buildDeck: ({ plan }) =>
          sampleEditablePresentationDeck({ jobId: plan.jobId }),
      },
      presentationProvider: {
        buildDeckDraft: async () => ({
          globalWarnings: [],
          slides: [
            {
              assetPlan: [],
              citations: [],
              layoutHint: 'two-column',
              pageId: 'page-1',
              slideIndex: 0,
              slideTitle: 'Motivation',
              textBlocks: [
                {
                  kind: 'bullets',
                  text: ['Bandwidth is the bottleneck.'],
                },
              ],
              vectorModules: [],
              warnings: [],
            },
          ],
        }),
        buildPlan: async ({ request }) => samplePlan(request.jobId),
        buildResearchBrief: async ({ request }) =>
          sampleResearchBrief(request.jobId),
        revisePlan: async ({ request }) => samplePlan(request.jobId),
      },
      presentationSourceService: {
        getSourceRecords: () => sampleSourceRecords(),
      },
      readAssistantApiKey: () => 'sk-test',
    });

    const created = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'lab-meeting',
    });
    const withBrief = await service.buildResearchBrief({ jobId: created.jobId });
    const withPlan = await service.buildPlan({ jobId: created.jobId });
    const approved = await service.approvePlan({ jobId: created.jobId });
    const withDeck = await service.buildDeck({ jobId: created.jobId });
    const exported = await service.exportDeck({
      format: 'pptx',
      jobId: created.jobId,
      targetFilePath: 'C:\\Exports\\paper-report.pptx',
    });
    const finalSnapshot = await service.getJobSnapshot({ jobId: created.jobId });

    assert.equal(withBrief.stage, 'importing-sources');
    assert.equal(withPlan.stage, 'awaiting-design-confirmation');
    assert.equal(approved.plan?.reviewStatus, 'user-approved');
    assert.equal(withDeck.stage, 'generating-svg');
    assert.equal(exported.filePath, 'C:\\Exports\\paper-report.pptx');
    assert.equal(finalSnapshot.status, 'completed');
    assert.deepEqual(finalSnapshot.exportedFiles, [
      {
        filePath: 'C:\\Exports\\paper-report.pptx',
        format: 'pptx',
      },
    ]);

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('PresentationService falls back to a locally built research brief when the provider times out with status 524', async () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const jobStore = createPresentationJobStore({ database });
    let receivedResearchBrief: ResearchBrief | null = null;
    const service = createPresentationService({
      exportService: {
        exportDeck: async ({ destinationFilePath }) => ({
          canceled: false,
          filePath: destinationFilePath,
          format: 'pptx' as const,
          warnings: [],
        }),
      },
      getCurrentSettings: () => ({
        assistant: {
          appApi: {
            displayName: 'PaperReader App API',
            isAvailable: false,
            mockMode: true,
          },
          enabledSource: 'my-api',
          hasCompletedOnboarding: true,
          myApi: {
            baseUrl: 'https://api.openai.com/v1',
            model: 'gpt-5.4',
            timeoutMs: 30000,
          },
          secretStatus: {
            hasApiKey: true,
            storageKind: 'safe-storage',
          },
        },
      }),
      jobStore,
      presentationAssetService: {
        resolvePlanAssets: ({ plan }) => plan,
      },
      presentationDeckBuilder: {
        buildDeck: ({ plan }) =>
          sampleEditablePresentationDeck({ jobId: plan.jobId }),
      },
      presentationProvider: {
        buildDeckDraft: async () => ({
          globalWarnings: [],
          slides: [],
        }),
        buildPlan: async ({ researchBrief, request }) => {
          receivedResearchBrief = researchBrief;
          return samplePlan(request.jobId);
        },
        buildResearchBrief: async () => {
          throw new Error('Presentation provider request failed with status 524.');
        },
        revisePlan: async ({ request }) => samplePlan(request.jobId),
      },
      presentationSourceService: {
        getSourceRecords: () => [
          {
            abstractText: 'This paper studies bandwidth-aware routing for serving systems.',
            authors: ['A. Author'],
            availableFigures: [],
            availableFormulaCaptures: [],
            availableTables: [],
            introductionText:
              'We focus on serving systems where bandwidth is the main bottleneck and propose a routing strategy.',
            paperId: 'paper-1',
            paperTitle: 'Bandwidth-Aware Routing',
            parseStatus: 'done',
            relevantChunks: [
              {
                chunkId: 'chunk-1',
                pageNumber: 2,
                score: 1,
                sectionLabel: 'method',
                text: 'Our routing strategy reduces bandwidth pressure by selecting cache-friendly paths.',
              },
            ],
            venue: 'ISCA',
            warnings: [],
            year: 2025,
          },
        ],
      },
      readAssistantApiKey: () => 'sk-test',
    });

    const created = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'lab-meeting',
    });

    const withBrief = await service.buildResearchBrief({ jobId: created.jobId });
    const withPlan = await service.buildPlan({ jobId: created.jobId });

    assert.equal(withBrief.stage, 'importing-sources');
    assert.ok(withBrief.researchBrief);
    assert.match(
      withBrief.researchBrief.topicSummary,
      /Bandwidth-Aware Routing/i,
    );
    assert.ok(receivedResearchBrief);
    assert.match(
      receivedResearchBrief.topicSummary,
      /Bandwidth-Aware Routing/i,
    );
    assert.equal(withPlan.stage, 'awaiting-design-confirmation');
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('PresentationService falls back to a locally built research brief when provider research brief normalization fails', async () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const jobStore = createPresentationJobStore({ database });
    const service = createPresentationService({
      exportService: {
        exportDeck: async ({ destinationFilePath }) => ({
          canceled: false,
          filePath: destinationFilePath,
          format: 'pptx' as const,
          warnings: [],
        }),
      },
      getCurrentSettings: () => ({
        assistant: {
          appApi: {
            displayName: 'PaperReader App API',
            isAvailable: false,
            mockMode: true,
          },
          enabledSource: 'my-api',
          hasCompletedOnboarding: true,
          myApi: {
            baseUrl: 'https://api.openai.com/v1',
            model: 'gpt-5.4',
            timeoutMs: 30000,
          },
          secretStatus: {
            hasApiKey: true,
            storageKind: 'safe-storage',
          },
        },
      }),
      jobStore,
      presentationAssetService: {
        resolvePlanAssets: ({ plan }) => plan,
      },
      presentationDeckBuilder: {
        buildDeck: ({ plan }) =>
          sampleEditablePresentationDeck({ jobId: plan.jobId }),
      },
      presentationProvider: {
        buildDeckDraft: async () => ({
          globalWarnings: [],
          slides: [],
        }),
        buildPlan: async ({ request }) => samplePlan(request.jobId),
        buildResearchBrief: async () => {
          throw new Error('Presentation provider must return a JSON object.');
        },
        revisePlan: async ({ request }) => samplePlan(request.jobId),
      },
      presentationSourceService: {
        getSourceRecords: () => [
          {
            abstractText: 'This paper studies bandwidth-aware routing for serving systems.',
            authors: ['A. Author'],
            availableFigures: [],
            availableFormulaCaptures: [],
            availableTables: [],
            introductionText:
              'We focus on serving systems where bandwidth is the main bottleneck and propose a routing strategy.',
            paperId: 'paper-1',
            paperTitle: 'Bandwidth-Aware Routing',
            parseStatus: 'done',
            relevantChunks: [
              {
                chunkId: 'chunk-1',
                pageNumber: 2,
                score: 1,
                sectionLabel: 'method',
                text: 'Our routing strategy reduces bandwidth pressure by selecting cache-friendly paths.',
              },
            ],
            venue: 'ISCA',
            warnings: [],
            year: 2025,
          },
        ],
      },
      readAssistantApiKey: () => 'sk-test',
    });

    const created = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'lab-meeting',
    });

    const withBrief = await service.buildResearchBrief({ jobId: created.jobId });

    assert.equal(withBrief.stage, 'importing-sources');
    assert.ok(withBrief.researchBrief);
    assert.match(
      withBrief.researchBrief.topicSummary,
      /Bandwidth-Aware Routing/i,
    );
    assert.match(
      withBrief.researchBrief.researchNarrative,
      /Start from the motivation/i,
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('PresentationService falls back to a locally built plan when the provider times out with status 524', async () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const jobStore = createPresentationJobStore({ database });
    const service = createPresentationService({
      exportService: {
        exportDeck: async ({ destinationFilePath }) => ({
          canceled: false,
          filePath: destinationFilePath,
          format: 'pptx' as const,
          warnings: [],
        }),
      },
      getCurrentSettings: () => ({
        assistant: {
          appApi: {
            displayName: 'PaperReader App API',
            isAvailable: false,
            mockMode: true,
          },
          enabledSource: 'my-api',
          hasCompletedOnboarding: true,
          myApi: {
            baseUrl: 'https://api.openai.com/v1',
            model: 'gpt-5.4',
            timeoutMs: 30000,
          },
          secretStatus: {
            hasApiKey: true,
            storageKind: 'safe-storage',
          },
        },
      }),
      jobStore,
      presentationAssetService: {
        resolvePlanAssets: ({ plan }) => plan,
      },
      presentationDeckBuilder: {
        buildDeck: ({ plan }) =>
          sampleEditablePresentationDeck({ jobId: plan.jobId }),
      },
      presentationProvider: {
        buildDeckDraft: async () => ({
          globalWarnings: [],
          slides: [],
        }),
        buildPlan: async () => {
          throw new Error('Presentation provider request failed with status 524.');
        },
        buildResearchBrief: async ({ request }) =>
          sampleResearchBrief(request.jobId),
        revisePlan: async ({ request }) => samplePlan(request.jobId),
      },
      presentationSourceService: {
        getSourceRecords: () => [
          {
            abstractText:
              'This paper studies bandwidth-aware routing for serving systems.',
            authors: ['A. Author'],
            availableFigures: [
              {
                caption: 'Routing overview',
                figureId: 'figure-1',
                pageNumber: 4,
              },
            ],
            availableFormulaCaptures: [],
            availableTables: [
              {
                caption: 'Results summary',
                pageNumber: 7,
                tableId: 'table-1',
              },
            ],
            introductionText:
              'We focus on serving systems where bandwidth is the main bottleneck and propose a routing strategy.',
            paperId: 'paper-1',
            paperTitle: 'Bandwidth-Aware Routing',
            parseStatus: 'done',
            relevantChunks: [
              {
                chunkId: 'chunk-1',
                pageNumber: 2,
                score: 1,
                sectionLabel: 'method',
                text: 'Our routing strategy reduces bandwidth pressure by selecting cache-friendly paths.',
              },
              {
                chunkId: 'chunk-2',
                pageNumber: 7,
                score: 0.9,
                sectionLabel: 'results',
                text: 'The evaluation shows lower traffic and higher throughput.',
              },
            ],
            venue: 'ISCA',
            warnings: ['Verify the numeric deltas against the PDF tables.'],
            year: 2025,
          },
        ],
      },
      readAssistantApiKey: () => 'sk-test',
    });

    const created = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'lab-meeting',
    });

    await service.buildResearchBrief({ jobId: created.jobId });
    const withPlan = await service.buildPlan({ jobId: created.jobId });

    assert.equal(withPlan.stage, 'awaiting-design-confirmation');
    assert.ok(withPlan.plan);
    assert.equal(withPlan.plan.pages.length, 4);
    assert.match(
      withPlan.plan.globalNotes.join(' '),
      /timed out/i,
    );
    assert.ok(
      withPlan.plan.pages.some((page) =>
        page.editableElementPlan.some((element) => element.kind === 'figure-slot'),
      ),
    );
    assert.ok(
      withPlan.plan.pages.some((page) => page.citations.length > 0),
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('PresentationService falls back to a locally built plan when provider plan normalization fails', async () => {
  const userDataPath = createTempUserDataPath();
  let database:
    | ReturnType<typeof initializeDatabase>['database']
    | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const jobStore = createPresentationJobStore({ database });
    const service = createPresentationService({
      exportService: {
        exportDeck: async ({ destinationFilePath }) => ({
          canceled: false,
          filePath: destinationFilePath,
          format: 'pptx' as const,
          warnings: [],
        }),
      },
      getCurrentSettings: () => ({
        assistant: {
          appApi: {
            displayName: 'PaperReader App API',
            isAvailable: false,
            mockMode: true,
          },
          enabledSource: 'my-api',
          hasCompletedOnboarding: true,
          myApi: {
            baseUrl: 'https://api.openai.com/v1',
            model: 'gpt-5.4',
            timeoutMs: 30000,
          },
          secretStatus: {
            hasApiKey: true,
            storageKind: 'safe-storage',
          },
        },
      }),
      jobStore,
      presentationAssetService: {
        resolvePlanAssets: ({ plan }) => plan,
      },
      presentationDeckBuilder: {
        buildDeck: ({ plan }) =>
          sampleEditablePresentationDeck({ jobId: plan.jobId }),
      },
      presentationProvider: {
        buildDeckDraft: async () => ({
          globalWarnings: [],
          slides: [],
        }),
        buildPlan: async () => {
          throw new Error('Presentation provider must return a JSON object.');
        },
        buildResearchBrief: async ({ request }) =>
          sampleResearchBrief(request.jobId),
        revisePlan: async ({ request }) => samplePlan(request.jobId),
      },
      presentationSourceService: {
        getSourceRecords: () => sampleSourceRecords(),
      },
      readAssistantApiKey: () => 'sk-test',
    });

    const created = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'lab-meeting',
    });

    await service.buildResearchBrief({ jobId: created.jobId });
    const withPlan = await service.buildPlan({ jobId: created.jobId });

    assert.equal(withPlan.stage, 'awaiting-design-confirmation');
    assert.ok(withPlan.plan);
    assert.match(
      withPlan.plan.globalNotes.join(' '),
      /remote planning step/i,
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
