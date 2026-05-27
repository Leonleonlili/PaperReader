import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { initializeDatabase } from '../../../../../../src/main/db/initializeDatabase';
import { createPresentationJobStore } from '../../../../../../src/main/services/presentation/PresentationJobStore';
import { createPptMasterPresentationService } from '../../../../../../src/main/services/presentation/pptMaster/PptMasterPresentationService';
import type { PptMasterSourceVisualAsset } from '../../../../../../src/main/services/presentation/pptMaster/PptMasterPromptTemplates';
import type { AppSettingsSnapshot } from '../../../../../../src/shared/settings';

const createReadySettings = (): AppSettingsSnapshot => ({
  assistant: {
    appApi: {
      displayName: 'App API',
      isAvailable: true,
      mockMode: false,
    },
    enabledSource: 'my-api',
    hasCompletedOnboarding: true,
    myApi: {
      baseUrl: 'https://example.test',
      model: 'gpt-5.4',
      timeoutMs: 1000,
    },
    secretStatus: {
      hasApiKey: true,
      storageKind: 'safe-storage',
    },
  },
});

test('PPTMaster service blocks deck generation before design confirmation is approved', async () => {
  const root = await mkdtemp(join(tmpdir(), 'paper-reader-pptmaster-service-'));

  try {
    const { database } = initializeDatabase({ userDataPath: root });
    const jobStore = createPresentationJobStore({ database });
    const service = createPptMasterPresentationService({
      getCurrentSettings: createReadySettings,
      jobStore,
      presentationSourceService: {
        getSourceRecords: () => [],
      },
      projectService: {} as never,
      provider: {} as never,
      readAssistantApiKey: () => 'key',
    });
    const job = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'ppt-master-academic',
    });

    await assert.rejects(
      () => service.buildDeck({ jobId: job.jobId }),
      /Confirm the PPTMaster design before generating the deck/,
    );

    database.close();
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('PPTMaster service prepares design confirmation and generates artifacts after approval', async () => {
  const root = await mkdtemp(
    join(tmpdir(), 'paper-reader-pptmaster-service-flow-'),
  );

  try {
    const pdfPath = join(root, 'paper.pdf');
    writeFileSync(pdfPath, '%PDF-1.7');
    const { database } = initializeDatabase({ userDataPath: root });
    const jobStore = createPresentationJobStore({ database });
    const projectPath = join(root, 'job', 'ppt-master-project');
    const sourcesPath = join(projectPath, 'sources');
    const exportsPath = join(projectPath, 'exports');
    const svgPath = join(projectPath, 'svg_final');
    mkdirSync(exportsPath, { recursive: true });
    mkdirSync(sourcesPath, { recursive: true });
    mkdirSync(svgPath, { recursive: true });
    writeFileSync(join(exportsPath, 'deck.pptx'), 'pptx');
    writeFileSync(join(svgPath, 'slide_01.svg'), '<svg viewBox="0 0 1280 720"/>');
    writeFileSync(join(sourcesPath, 'paper.md'), '# Converted Paper');

    const service = createPptMasterPresentationService({
      getCurrentSettings: createReadySettings,
      jobStore,
      presentationSourceService: {
        getSourceRecords: () => [
          {
            abstractText: null,
            authors: [],
            availableFigures: [],
            availableFormulaCaptures: [],
            availableTables: [],
            introductionText: null,
            paperId: 'paper-1',
            paperTitle: 'Paper',
            parseStatus: 'done',
            pdfPath,
            relevantChunks: [],
            venue: null,
            warnings: [],
            year: null,
          },
        ],
      },
      projectService: {
        collectExportedPptxPath: async () => join(exportsPath, 'deck.pptx'),
        collectSvgPreviewPaths: async () => [join(svgPath, 'slide_01.svg')],
        prepareProject: async () => ({
          logsPath: join(root, 'logs'),
          markdownPaths: [join(sourcesPath, 'paper.md')],
          projectPath,
        }),
        runFinalPipeline: async () => undefined,
      },
      provider: {
        buildDesignConfirmation: async () => ({
          canvasFormat: 'ppt169',
          colorScheme: 'white and blue',
          iconUsage: 'minimal',
          imageUsage: 'paper figures',
          pageCountRange: '8-10',
          slideOutline: [
            {
              goal: 'Explain the paper',
              rhythm: 'anchor',
              slideId: 'P01',
              sourceHints: ['abstract'],
              title: 'Overview',
            },
          ],
          styleObjective: 'academic',
          targetAudience: 'lab',
          typographyPlan: 'Microsoft YaHei',
        }),
        buildDesignSpec: async () => ({
          designSpecMarkdown: '# Design',
          specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
        }),
        buildSvgPage: async () =>
          '<svg viewBox="0 0 1280 720"><g opacity="0.2"><path d="M0 0"/></g></svg>',
      },
      readAssistantApiKey: () => 'key',
    });

    const job = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'ppt-master-academic',
    });
    const prepared = await service.buildResearchBrief({ jobId: job.jobId });
    const planned = await service.buildPlan({ jobId: prepared.jobId });
    const approved = await service.approvePlan({ jobId: planned.jobId });
    const built = await service.buildDeck({ jobId: approved.jobId });

    assert.equal(built.stage, 'completed');
    assert.equal(built.status, 'completed');
    assert.equal(built.deck?.exportedPptxPath?.endsWith('deck.pptx'), true);
    assert.equal(built.deck?.svgPreviewPaths.length, 1);
    const savedSvg = readFileSync(
      join(projectPath, 'svg_output', 'slide_01.svg'),
      'utf8',
    );
    assert.doesNotMatch(savedSvg, /<g[^>]*\bopacity=/);
    assert.match(savedSvg, /<path opacity="0\.2" d="M0 0"\/>/);
    database.close();
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('PPTMaster service extracts paper figures and tables as source visual assets', async () => {
  const root = await mkdtemp(
    join(tmpdir(), 'paper-reader-pptmaster-source-assets-'),
  );

  try {
    const pdfPath = join(root, 'paper.pdf');
    writeFileSync(pdfPath, '%PDF-1.7');
    const { database } = initializeDatabase({ userDataPath: root });
    const jobStore = createPresentationJobStore({ database });
    const projectPath = join(root, 'job', 'ppt-master-project');
    const sourcesPath = join(projectPath, 'sources');
    const exportsPath = join(projectPath, 'exports');
    const svgPath = join(projectPath, 'svg_final');
    mkdirSync(exportsPath, { recursive: true });
    mkdirSync(sourcesPath, { recursive: true });
    mkdirSync(svgPath, { recursive: true });
    writeFileSync(join(exportsPath, 'deck.pptx'), 'pptx');
    writeFileSync(join(svgPath, 'slide_01.svg'), '<svg viewBox="0 0 1280 720"/>');
    writeFileSync(join(sourcesPath, 'paper.md'), '# Converted Paper');

    const extractedAssetIds: string[] = [];
    const capturedAssets: Array<PptMasterSourceVisualAsset[] | undefined> = [];
    const service = createPptMasterPresentationService({
      getCurrentSettings: createReadySettings,
      jobStore,
      pdfAssetExtractorFactory: ({ outputDirectory }) => ({
        extractAsset: async (input) => {
          extractedAssetIds.push(input.assetId);
          const filePath = join(
            outputDirectory,
            `${input.assetId.replace(/[^a-zA-Z0-9_-]+/g, '-')}.png`,
          );
          writeFileSync(filePath, 'png');

          return { filePath };
        },
      }),
      presentationSourceService: {
        getSourceRecords: () => [
          {
            abstractText: null,
            authors: [],
            availableFigures: [
              {
                caption: 'Figure 2: Chip micrograph and architecture.',
                figureId: 'figure-2',
                pageNumber: 5,
              },
            ],
            availableFormulaCaptures: [],
            availableTables: [
              {
                caption: 'Table 1: Measurement comparison.',
                pageNumber: 9,
                tableId: 'table-1',
              },
            ],
            introductionText: null,
            paperId: 'paper-1',
            paperTitle: 'Paper',
            parseStatus: 'done',
            pdfPath,
            relevantChunks: [],
            venue: null,
            warnings: [],
            year: null,
          },
        ],
      },
      projectService: {
        collectExportedPptxPath: async () => join(exportsPath, 'deck.pptx'),
        collectSvgPreviewPaths: async () => [join(svgPath, 'slide_01.svg')],
        prepareProject: async () => ({
          logsPath: join(root, 'logs'),
          markdownPaths: [join(sourcesPath, 'paper.md')],
          projectPath,
        }),
        runFinalPipeline: async () => undefined,
      },
      provider: {
        buildDesignConfirmation: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return {
            canvasFormat: 'ppt169',
            colorScheme: 'white and blue',
            iconUsage: 'minimal',
            imageUsage: 'paper figures',
            pageCountRange: '8-10',
            slideOutline: [
              {
                goal: 'Explain the paper',
                rhythm: 'anchor',
                slideId: 'P01',
                sourceHints: ['paper-1:figure-2', 'paper-1:table-1'],
                title: 'Overview',
              },
            ],
            styleObjective: 'academic',
            targetAudience: 'lab',
            typographyPlan: 'Microsoft YaHei',
          };
        },
        buildDesignSpec: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return {
            designSpecMarkdown: '# Design',
            specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
          };
        },
        buildSvgPage: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return '<svg viewBox="0 0 1280 720"></svg>';
        },
      },
      readAssistantApiKey: () => 'key',
    });

    const job = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'ppt-master-academic',
    });
    const prepared = await service.buildResearchBrief({ jobId: job.jobId });
    const planned = await service.buildPlan({ jobId: prepared.jobId });
    const approved = await service.approvePlan({ jobId: planned.jobId });
    await service.buildDeck({ jobId: approved.jobId });

    assert.deepEqual(extractedAssetIds, [
      'paper-1:figure-2',
      'paper-1:table-1',
    ]);
    assert.deepEqual(
      capturedAssets.map((assets) =>
        assets?.map((asset) => ({
          assetId: asset.assetId,
          kind: asset.kind,
          relativeHref: asset.relativeHref,
        })),
      ),
      [
        [
          {
            assetId: 'paper-1:figure-2',
            kind: 'paper-figure',
            relativeHref: '../images/paper-1-figure-2.png',
          },
          {
            assetId: 'paper-1:table-1',
            kind: 'paper-table',
            relativeHref: '../images/paper-1-table-1.png',
          },
        ],
        [
          {
            assetId: 'paper-1:figure-2',
            kind: 'paper-figure',
            relativeHref: '../images/paper-1-figure-2.png',
          },
          {
            assetId: 'paper-1:table-1',
            kind: 'paper-table',
            relativeHref: '../images/paper-1-table-1.png',
          },
        ],
        [
          {
            assetId: 'paper-1:figure-2',
            kind: 'paper-figure',
            relativeHref: '../images/paper-1-figure-2.png',
          },
          {
            assetId: 'paper-1:table-1',
            kind: 'paper-table',
            relativeHref: '../images/paper-1-table-1.png',
          },
        ],
      ],
    );
    database.close();
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('PPTMaster service prefers PDF caption crops over imported image fragments', async () => {
  const root = await mkdtemp(
    join(tmpdir(), 'paper-reader-pptmaster-pdf-crops-first-'),
  );

  try {
    const pdfPath = join(root, 'paper.pdf');
    writeFileSync(pdfPath, '%PDF-1.7');
    const { database } = initializeDatabase({ userDataPath: root });
    const jobStore = createPresentationJobStore({ database });
    const projectPath = join(root, 'job', 'ppt-master-project');
    const sourcesPath = join(projectPath, 'sources');
    const sourceFilesPath = join(sourcesPath, 'paper_files');
    const imagesPath = join(projectPath, 'images');
    const exportsPath = join(projectPath, 'exports');
    const svgPath = join(projectPath, 'svg_final');
    mkdirSync(exportsPath, { recursive: true });
    mkdirSync(sourceFilesPath, { recursive: true });
    mkdirSync(imagesPath, { recursive: true });
    mkdirSync(svgPath, { recursive: true });
    writeFileSync(join(exportsPath, 'deck.pptx'), 'pptx');
    writeFileSync(join(svgPath, 'slide_01.svg'), '<svg viewBox="0 0 1280 720"/>');
    writeFileSync(join(sourceFilesPath, 'paper_p4_24.png'), 'fragment');
    writeFileSync(join(imagesPath, 'paper-1-figure-10.png'), 'crop');
    writeFileSync(
      join(sourcesPath, 'paper.md'),
      [
        '# Converted Paper',
        '',
        '![fragment](paper_files/paper_p4_24.png)',
        '',
        'Fig. 10 Die micrograph, improvement analysis, and summary table.',
      ].join('\n'),
    );

    let didCallPdfCropExtractor = false;
    const capturedAssets: Array<PptMasterSourceVisualAsset[] | undefined> = [];
    const service = createPptMasterPresentationService({
      getCurrentSettings: createReadySettings,
      jobStore,
      pdfAssetExtractorFactory: () => ({
        extractAsset: async () => {
          didCallPdfCropExtractor = true;

          return { filePath: join(imagesPath, 'paper-1-figure-10.png') };
        },
      }),
      presentationSourceService: {
        getSourceRecords: () => [
          {
            abstractText: null,
            authors: [],
            availableFigures: [
              {
                caption: 'Fig. 10 Die micrograph, improvement analysis, and summary table.',
                figureId: 'figure-10',
                pageNumber: 4,
              },
            ],
            availableFormulaCaptures: [],
            availableTables: [],
            introductionText: null,
            paperId: 'paper-1',
            paperTitle: 'Paper',
            parseStatus: 'done',
            pdfPath,
            relevantChunks: [],
            venue: null,
            warnings: [],
            year: null,
          },
        ],
      },
      projectService: {
        collectExportedPptxPath: async () => join(exportsPath, 'deck.pptx'),
        collectSvgPreviewPaths: async () => [join(svgPath, 'slide_01.svg')],
        prepareProject: async () => ({
          logsPath: join(root, 'logs'),
          markdownPaths: [join(sourcesPath, 'paper.md')],
          projectPath,
        }),
        runFinalPipeline: async () => undefined,
      },
      provider: {
        buildDesignConfirmation: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return {
            canvasFormat: 'ppt169',
            colorScheme: 'white and blue',
            iconUsage: 'minimal',
            imageUsage: 'paper figures',
            pageCountRange: '8-10',
            slideOutline: [
              {
                goal: 'Use the original die micrograph and summary table.',
                rhythm: 'anchor',
                slideId: 'P01',
                sourceHints: ['paper-1:figure-10'],
                title: 'Chip And Results',
              },
            ],
            styleObjective: 'academic',
            targetAudience: 'lab',
            typographyPlan: 'Microsoft YaHei',
          };
        },
        buildDesignSpec: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return {
            designSpecMarkdown: '# Design',
            specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
          };
        },
        buildSvgPage: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return '<svg viewBox="0 0 1280 720"></svg>';
        },
      },
      readAssistantApiKey: () => 'key',
    });

    const job = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'ppt-master-academic',
    });
    const prepared = await service.buildResearchBrief({ jobId: job.jobId });
    const planned = await service.buildPlan({ jobId: prepared.jobId });
    const approved = await service.approvePlan({ jobId: planned.jobId });
    await service.buildDeck({ jobId: approved.jobId });

    database.close();

    assert.equal(didCallPdfCropExtractor, true);
    assert.deepEqual(
      capturedAssets.map((assets) =>
        assets?.map((asset) => ({
          assetId: asset.assetId,
          relativeHref: asset.relativeHref,
        })),
      ),
      [
        [
          {
            assetId: 'paper-1:figure-10',
            relativeHref: '../images/paper-1-figure-10.png',
          },
        ],
        [
          {
            assetId: 'paper-1:figure-10',
            relativeHref: '../images/paper-1-figure-10.png',
          },
        ],
        [
          {
            assetId: 'paper-1:figure-10',
            relativeHref: '../images/paper-1-figure-10.png',
          },
        ],
      ],
    );
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('PPTMaster service falls back to imported source images when PDF caption crops fail', async () => {
  const root = await mkdtemp(
    join(tmpdir(), 'paper-reader-pptmaster-imported-source-images-'),
  );

  try {
    const pdfPath = join(root, 'paper.pdf');
    writeFileSync(pdfPath, '%PDF-1.7');
    const { database } = initializeDatabase({ userDataPath: root });
    const jobStore = createPresentationJobStore({ database });
    const projectPath = join(root, 'job', 'ppt-master-project');
    const sourcesPath = join(projectPath, 'sources');
    const sourceFilesPath = join(sourcesPath, 'paper_files');
    const exportsPath = join(projectPath, 'exports');
    const svgPath = join(projectPath, 'svg_final');
    const sourceImagePath = join(sourceFilesPath, 'paper_p4_24.png');
    mkdirSync(exportsPath, { recursive: true });
    mkdirSync(sourceFilesPath, { recursive: true });
    mkdirSync(svgPath, { recursive: true });
    writeFileSync(join(exportsPath, 'deck.pptx'), 'pptx');
    writeFileSync(join(svgPath, 'slide_01.svg'), '<svg viewBox="0 0 1280 720"/>');
    writeFileSync(
      sourceImagePath,
      Buffer.from('89504e470d0a1a0a0000000d494844520000000200000001', 'hex'),
    );
    writeFileSync(
      join(sourcesPath, 'paper.md'),
      [
        '# Converted Paper',
        '',
        '![[Update_clear]_Paper-485_p4_24.png](paper_files/paper_p4_24.png)',
        '',
        'Fig. 10 Die micrograph, improvement analysis, and summary table.',
      ].join('\n'),
    );

    let didCallPdfCropExtractor = false;
    const capturedAssets: Array<PptMasterSourceVisualAsset[] | undefined> = [];
    const service = createPptMasterPresentationService({
      getCurrentSettings: createReadySettings,
      jobStore,
      pdfAssetExtractorFactory: () => ({
        extractAsset: async () => {
          didCallPdfCropExtractor = true;

          return null;
        },
      }),
      presentationSourceService: {
        getSourceRecords: () => [
          {
            abstractText: null,
            authors: [],
            availableFigures: [
              {
                caption: 'Fig. 10 Die micrograph, improvement analysis, and summary table.',
                figureId: 'figure-10',
                pageNumber: 4,
              },
            ],
            availableFormulaCaptures: [],
            availableTables: [],
            introductionText: null,
            paperId: 'paper-1',
            paperTitle: 'Paper',
            parseStatus: 'done',
            pdfPath,
            relevantChunks: [],
            venue: null,
            warnings: [],
            year: null,
          },
        ],
      },
      projectService: {
        collectExportedPptxPath: async () => join(exportsPath, 'deck.pptx'),
        collectSvgPreviewPaths: async () => [join(svgPath, 'slide_01.svg')],
        prepareProject: async () => ({
          logsPath: join(root, 'logs'),
          markdownPaths: [join(sourcesPath, 'paper.md')],
          projectPath,
        }),
        runFinalPipeline: async () => undefined,
      },
      provider: {
        buildDesignConfirmation: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return {
            canvasFormat: 'ppt169',
            colorScheme: 'white and blue',
            iconUsage: 'minimal',
            imageUsage: 'paper figures',
            pageCountRange: '8-10',
            slideOutline: [
              {
                goal: 'Use the original die micrograph and summary table.',
                rhythm: 'anchor',
                slideId: 'P01',
                sourceHints: ['paper-1:source-image:p4-24'],
                title: 'Chip And Results',
              },
            ],
            styleObjective: 'academic',
            targetAudience: 'lab',
            typographyPlan: 'Microsoft YaHei',
          };
        },
        buildDesignSpec: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return {
            designSpecMarkdown: '# Design',
            specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
          };
        },
        buildSvgPage: async (input) => {
          capturedAssets.push(input.sourceVisualAssets);

          return '<svg viewBox="0 0 1280 720"></svg>';
        },
      },
      readAssistantApiKey: () => 'key',
    });

    const job = await service.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'ppt-master-academic',
    });
    const prepared = await service.buildResearchBrief({ jobId: job.jobId });
    const planned = await service.buildPlan({ jobId: prepared.jobId });
    const approved = await service.approvePlan({ jobId: planned.jobId });
    await service.buildDeck({ jobId: approved.jobId });

    database.close();

    assert.equal(didCallPdfCropExtractor, true);
    assert.deepEqual(
      capturedAssets.map((assets) =>
        assets?.map((asset) => ({
          assetId: asset.assetId,
          aspectRatio: asset.aspectRatio,
          caption: asset.caption,
          height: asset.height,
          kind: asset.kind,
          pageNumber: asset.pageNumber,
          relativeHref: asset.relativeHref,
          width: asset.width,
        })),
      ),
      [
        [
          {
            assetId: 'paper-1:source-image:p4-24',
            aspectRatio: 2,
            caption: 'Fig. 10 Die micrograph, improvement analysis, and summary table.',
            height: 1,
            kind: 'paper-figure',
            pageNumber: 4,
            relativeHref: '../images/paper-1-source-image-p4-24.png',
            width: 2,
          },
        ],
        [
          {
            assetId: 'paper-1:source-image:p4-24',
            aspectRatio: 2,
            caption: 'Fig. 10 Die micrograph, improvement analysis, and summary table.',
            height: 1,
            kind: 'paper-figure',
            pageNumber: 4,
            relativeHref: '../images/paper-1-source-image-p4-24.png',
            width: 2,
          },
        ],
        [
          {
            assetId: 'paper-1:source-image:p4-24',
            aspectRatio: 2,
            caption: 'Fig. 10 Die micrograph, improvement analysis, and summary table.',
            height: 1,
            kind: 'paper-figure',
            pageNumber: 4,
            relativeHref: '../images/paper-1-source-image-p4-24.png',
            width: 2,
          },
        ],
      ],
    );
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
