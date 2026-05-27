import {
  copyFile,
  mkdir,
  readdir,
  rename,
  stat,
} from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { PptMasterCommandResult, PptMasterRuntime } from './PptMasterTypes';

interface PaperSource {
  originalFileName: string;
  paperId: string;
  pdfPath: string;
  title: string;
}

const RESERVED_FILE_NAME_CHARS = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);

const sanitizeFileName = (value: string): string => {
  const safe = value
    .split('')
    .map((character) =>
      character.charCodeAt(0) <= 31 || RESERVED_FILE_NAME_CHARS.has(character)
        ? '_'
        : character,
    )
    .join('')
    .replace(/\s+/g, '_')
    .slice(0, 140);

  return safe.trim() === '' ? 'source.pdf' : safe;
};

const listFilesByExtension = async (
  dir: string,
  extension: string,
): Promise<string[]> => {
  try {
    const names = await readdir(dir);

    return names
      .filter((name) => name.toLowerCase().endsWith(extension))
      .sort((left, right) => left.localeCompare(right))
      .map((name) => join(dir, name));
  } catch {
    return [];
  }
};

const normalizeInitializedProjectPath = async ({
  jobPath,
  projectPath,
}: {
  jobPath: string;
  projectPath: string;
}): Promise<void> => {
  try {
    await stat(projectPath);
    return;
  } catch {
    // PPTMaster's init command appends canvas format and date. PaperReader keeps
    // a stable per-job artifact path after the script has created the project.
  }

  const entries = await readdir(jobPath, { withFileTypes: true });
  const generatedProject = entries
    .filter(
      (entry) =>
        entry.isDirectory() && entry.name.startsWith('ppt-master-project_'),
    )
    .map((entry) => entry.name)
    .sort((left, right) => right.localeCompare(left))[0];

  if (generatedProject === undefined) {
    throw new Error('PPTMaster project initialization did not create a project.');
  }

  await rename(join(jobPath, generatedProject), projectPath);
};

export const createPptMasterProjectService = ({
  baseJobsPath,
  processRunner,
  resolveRuntime,
  runtime,
}: {
  baseJobsPath: string;
  processRunner: {
    run: (input: {
      args: string[];
      command: string;
      cwd?: string;
      timeoutMs: number;
    }) => Promise<PptMasterCommandResult>;
  };
  resolveRuntime?: () => Promise<PptMasterRuntime>;
  runtime?: PptMasterRuntime;
}) => {
  const getJobPath = (jobId: string): string => join(baseJobsPath, jobId);
  const getProjectPath = (jobId: string): string =>
    join(getJobPath(jobId), 'ppt-master-project');
  const getLogsPath = (jobId: string): string => join(getJobPath(jobId), 'logs');
  let runtimePromise: Promise<PptMasterRuntime> | null =
    runtime === undefined ? null : Promise.resolve(runtime);
  const getRuntime = (): Promise<PptMasterRuntime> => {
    if (runtimePromise !== null) {
      return runtimePromise;
    }

    if (resolveRuntime === undefined) {
      throw new Error('PPTMaster runtime resolver is not configured.');
    }

    runtimePromise = resolveRuntime().catch((error: unknown) => {
      runtimePromise = null;
      throw error;
    });

    return runtimePromise;
  };

  return {
    collectExportedPptxPath: async (
      projectPath: string,
    ): Promise<string | null> => {
      const exportsDir = join(projectPath, 'exports');
      const files = await listFilesByExtension(exportsDir, '.pptx');

      if (files.length === 0) {
        return null;
      }

      const stats = await Promise.all(
        files.map(async (filePath) => ({
          filePath,
          modifiedMs: (await stat(filePath)).mtimeMs,
        })),
      );
      stats.sort((left, right) => right.modifiedMs - left.modifiedMs);

      return stats[0]?.filePath ?? null;
    },

    collectSvgPreviewPaths: async (projectPath: string): Promise<string[]> => {
      const finalPaths = await listFilesByExtension(
        join(projectPath, 'svg_final'),
        '.svg',
      );

      if (finalPaths.length > 0) {
        return finalPaths;
      }

      return listFilesByExtension(join(projectPath, 'svg_output'), '.svg');
    },

    getArtifactsBase: (jobId: string) => ({
      logsPath: getLogsPath(jobId),
      projectPath: getProjectPath(jobId),
    }),

    prepareProject: async ({
      jobId,
      papers,
    }: {
      jobId: string;
      papers: PaperSource[];
    }) => {
      const jobPath = getJobPath(jobId);
      const projectPath = getProjectPath(jobId);
      const stagingPath = join(jobPath, 'source-staging');
      const logsPath = getLogsPath(jobId);

      await mkdir(stagingPath, { recursive: true });
      await mkdir(logsPath, { recursive: true });

      const resolvedRuntime = await getRuntime();

      await processRunner.run({
        args: [
          ...resolvedRuntime.pythonArgsPrefix,
          resolvedRuntime.projectManagerScriptPath,
          'init',
          'ppt-master-project',
          '--format',
          'ppt169',
          '--dir',
          jobPath,
        ],
        command: resolvedRuntime.pythonCommand,
        timeoutMs: 30_000,
      });
      await normalizeInitializedProjectPath({ jobPath, projectPath });

      const stagedPdfPaths = await Promise.all(
        papers.map(async (paper) => {
          const sourceName = paper.originalFileName || basename(paper.pdfPath);
          const safeName = sanitizeFileName(`${paper.paperId}-${sourceName}`);
          const targetPath = join(
            stagingPath,
            safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`,
          );

          await copyFile(paper.pdfPath, targetPath);

          return targetPath;
        }),
      );

      await processRunner.run({
        args: [
          ...resolvedRuntime.pythonArgsPrefix,
          resolvedRuntime.projectManagerScriptPath,
          'import-sources',
          projectPath,
          ...stagedPdfPaths,
          '--copy',
        ],
        command: resolvedRuntime.pythonCommand,
        timeoutMs: 120_000,
      });

      const markdownPaths = await listFilesByExtension(
        join(projectPath, 'sources'),
        '.md',
      );

      return {
        logsPath,
        markdownPaths,
        projectPath,
      };
    },

    runFinalPipeline: async (projectPath: string): Promise<void> => {
      const resolvedRuntime = await getRuntime();

      await processRunner.run({
        args: [
          ...resolvedRuntime.pythonArgsPrefix,
          resolvedRuntime.svgQualityCheckerScriptPath,
          projectPath,
        ],
        command: resolvedRuntime.pythonCommand,
        timeoutMs: 60_000,
      });
      await processRunner.run({
        args: [
          ...resolvedRuntime.pythonArgsPrefix,
          resolvedRuntime.finalizeSvgScriptPath,
          projectPath,
        ],
        command: resolvedRuntime.pythonCommand,
        timeoutMs: 120_000,
      });
      await processRunner.run({
        args: [
          ...resolvedRuntime.pythonArgsPrefix,
          resolvedRuntime.svgToPptxScriptPath,
          projectPath,
          '-s',
          'final',
        ],
        command: resolvedRuntime.pythonCommand,
        timeoutMs: 180_000,
      });
    },
  };
};
