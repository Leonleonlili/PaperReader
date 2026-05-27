import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  createEmptyPptMasterArtifacts,
  isPptMasterDesignConfirmation,
  toSourceImportSummary,
} from '../../../../../../src/main/services/presentation/pptMaster/PptMasterArtifactStore';
import { createPptMasterProjectService } from '../../../../../../src/main/services/presentation/pptMaster/PptMasterProjectService';
import type { PptMasterRuntime } from '../../../../../../src/main/services/presentation/pptMaster/PptMasterTypes';

const createRuntime = (): PptMasterRuntime => ({
  finalizeSvgScriptPath: 'finalize_svg.py',
  projectManagerScriptPath: 'project_manager.py',
  pythonArgsPrefix: [],
  pythonCommand: 'python',
  pythonVersion: 'Python 3.12.3',
  requirementsPath: 'requirements.txt',
  skillDir: 'skill',
  sourcePdfToMdScriptPath: 'pdf_to_md.py',
  svgQualityCheckerScriptPath: 'svg_quality_checker.py',
  svgToPptxScriptPath: 'svg_to_pptx.py',
});

test('project service creates isolated project and copies source PDFs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'paper-reader-pptmaster-project-'));

  try {
    const libraryPdf = join(root, 'library.pdf');
    writeFileSync(libraryPdf, '%PDF-1.7 source');
    const runnerCalls: Array<{ args: string[]; command: string }> = [];
    const service = createPptMasterProjectService({
      baseJobsPath: join(root, 'jobs'),
      processRunner: {
        run: async (input) => {
          runnerCalls.push({ args: input.args, command: input.command });

          if (input.args.includes('init')) {
            await mkdir(
              join(
                root,
                'jobs',
                'job-1',
                'ppt-master-project_ppt169_20260504',
                'sources',
              ),
              { recursive: true },
            );
          }

          if (input.args.includes('import-sources')) {
            const projectPath = input.args[2] as string;
            const mdPath = join(projectPath, 'sources', 'library.md');
            await mkdir(join(projectPath, 'sources'), { recursive: true });
            await writeFile(mdPath, '# Converted Paper');
          }

          return { exitCode: 0, stderr: '', stdout: '' };
        },
      },
      runtime: createRuntime(),
    });

    const result = await service.prepareProject({
      jobId: 'job-1',
      papers: [
        {
          originalFileName: 'library.pdf',
          paperId: 'paper-1',
          pdfPath: libraryPdf,
          title: 'Library Paper',
        },
      ],
    });
    const importCall = runnerCalls.find((call) =>
      call.args.includes('import-sources'),
    );

    assert.equal(existsSync(libraryPdf), true);
    assert.equal(result.projectPath.endsWith('ppt-master-project'), true);
    assert.deepEqual(
      result.markdownPaths.map((path) => path.endsWith('library.md')),
      [true],
    );
    assert.equal(importCall?.args.includes('--copy'), true);
    assert.equal(importCall?.args.includes(libraryPdf), false);
    assert.equal(
      importCall?.args.some((arg) => arg.includes('source-staging')),
      true,
    );
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('project service can defer runtime resolution until project preparation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'paper-reader-pptmaster-lazy-runtime-'));

  try {
    const libraryPdf = join(root, 'library.pdf');
    writeFileSync(libraryPdf, '%PDF-1.7 source');
    let resolveCalls = 0;
    const service = createPptMasterProjectService({
      baseJobsPath: join(root, 'jobs'),
      processRunner: {
        run: async (input) => {
          if (input.args.includes('init')) {
            await mkdir(
              join(
                root,
                'jobs',
                'job-1',
                'ppt-master-project_ppt169_20260504',
                'sources',
              ),
              { recursive: true },
            );
          }

          if (input.args.includes('import-sources')) {
            const projectPath = input.args[2] as string;
            await mkdir(join(projectPath, 'sources'), { recursive: true });
            await writeFile(join(projectPath, 'sources', 'library.md'), '# Paper');
          }

          return { exitCode: 0, stderr: '', stdout: '' };
        },
      },
      resolveRuntime: async () => {
        resolveCalls += 1;
        return createRuntime();
      },
    });

    assert.equal(resolveCalls, 0);

    const result = await service.prepareProject({
      jobId: 'job-1',
      papers: [
        {
          originalFileName: 'library.pdf',
          paperId: 'paper-1',
          pdfPath: libraryPdf,
          title: 'Library Paper',
        },
      ],
    });

    assert.equal(resolveCalls, 1);
    assert.deepEqual(
      result.markdownPaths.map((path) => path.endsWith('library.md')),
      [true],
    );
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('project service collects svg_final previews before svg_output previews', async () => {
  const root = await mkdtemp(join(tmpdir(), 'paper-reader-pptmaster-preview-'));

  try {
    const projectPath = join(root, 'ppt-master-project');
    await mkdir(join(projectPath, 'svg_output'), { recursive: true });
    await mkdir(join(projectPath, 'svg_final'), { recursive: true });
    await writeFile(join(projectPath, 'svg_output', 'slide_02.svg'), '<svg/>');
    await writeFile(join(projectPath, 'svg_final', 'slide_01.svg'), '<svg/>');

    const service = createPptMasterProjectService({
      baseJobsPath: join(root, 'jobs'),
      processRunner: {
        run: async () => ({ exitCode: 0, stderr: '', stdout: '' }),
      },
      runtime: createRuntime(),
    });

    assert.deepEqual(await service.collectSvgPreviewPaths(projectPath), [
      join(projectPath, 'svg_final', 'slide_01.svg'),
    ]);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('project service exports PPTX from finalized SVG geometry', async () => {
  const runnerCalls: Array<{ args: string[]; command: string }> = [];
  const service = createPptMasterProjectService({
    baseJobsPath: 'jobs',
    processRunner: {
      run: async (input) => {
        runnerCalls.push({ args: input.args, command: input.command });
        return { exitCode: 0, stderr: '', stdout: '' };
      },
    },
    runtime: createRuntime(),
  });

  await service.runFinalPipeline('project');

  const exportCall = runnerCalls.find((call) =>
    call.args.includes('svg_to_pptx.py'),
  );
  assert.deepEqual(exportCall?.args, [
    'svg_to_pptx.py',
    'project',
    '-s',
    'final',
  ]);
});

test('artifact helpers create empty artifacts and validate design confirmations', () => {
  assert.deepEqual(
    createEmptyPptMasterArtifacts({
      logsPath: 'C:\\jobs\\job-1\\logs',
      projectPath: 'C:\\jobs\\job-1\\ppt-master-project',
    }),
    {
      designSpecPath: null,
      exportedPptxPath: null,
      logsPath: 'C:\\jobs\\job-1\\logs',
      projectPath: 'C:\\jobs\\job-1\\ppt-master-project',
      sourcesMarkdownPaths: [],
      specLockPath: null,
      svgFinalDir: null,
      svgOutputDir: null,
      svgPreviewPaths: [],
    },
  );
  assert.equal(
    isPptMasterDesignConfirmation({
      canvasFormat: 'ppt169',
      pageCountRange: '10-12',
      slideOutline: [],
      targetAudience: 'lab meeting',
    }),
    true,
  );
  assert.deepEqual(toSourceImportSummary({ markdownPaths: ['paper.md'] }), {
    archivedPaths: [],
    markdownPaths: ['paper.md'],
    notes: [],
    skipped: [],
  });
});
