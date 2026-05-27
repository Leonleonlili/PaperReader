import { access } from 'node:fs/promises';
import { join } from 'node:path';

import type {
  PptMasterCommandResult,
  PptMasterPythonCommand,
  PptMasterRuntime,
} from './PptMasterTypes';

export class PptMasterRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PptMasterRuntimeError';
  }
}

const REQUIRED_IMPORTS = ['fitz', 'pptx', 'PIL', 'numpy'];

const createRuntimePaths = (skillDir: string) => {
  const scriptsDir = join(skillDir, 'scripts');

  return {
    finalizeSvgScriptPath: join(scriptsDir, 'finalize_svg.py'),
    projectManagerScriptPath: join(scriptsDir, 'project_manager.py'),
    requirementsPath: join(skillDir, 'requirements.txt'),
    sourcePdfToMdScriptPath: join(scriptsDir, 'source_to_md', 'pdf_to_md.py'),
    svgQualityCheckerScriptPath: join(scriptsDir, 'svg_quality_checker.py'),
    svgToPptxScriptPath: join(scriptsDir, 'svg_to_pptx.py'),
  };
};

const toErrorMessage = (error: unknown): string => {
  return error instanceof Error ? error.message : String(error);
};

const parsePythonVersion = (
  value: string,
): { major: number; minor: number; raw: string } | null => {
  const match = value.match(/Python\s+(\d+)\.(\d+)(?:\.\d+)?/i);

  if (match === null) {
    return null;
  }

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    raw: match[0],
  };
};

const isSupportedPythonVersion = (version: {
  major: number;
  minor: number;
}): boolean => {
  return version.major > 3 || (version.major === 3 && version.minor >= 10);
};

const resolveEmbeddedPythonCandidate = async ({
  accessFile,
  runtimePath,
}: {
  accessFile: (path: string) => Promise<void>;
  runtimePath: string;
}): Promise<PptMasterPythonCommand | null> => {
  const candidateCommands = [
    join(runtimePath, 'python.exe'),
    join(runtimePath, 'Scripts', 'python.exe'),
  ];

  for (const command of candidateCommands) {
    try {
      await accessFile(command);

      return {
        args: ['--version'],
        command,
      };
    } catch {
      // Keep probing; missing bundled runtime should fall back to system Python.
    }
  }

  return null;
};

export const createPptMasterRuntimeResolver = ({
  accessFile = access,
  commandRunner,
  embeddedPythonRuntimePath,
  pptMasterRootPath,
  pythonCandidates,
}: {
  accessFile?: (path: string) => Promise<void>;
  commandRunner: (input: {
    args: string[];
    command: string;
  }) => Promise<PptMasterCommandResult>;
  embeddedPythonRuntimePath?: string | null;
  pptMasterRootPath: string;
  pythonCandidates: PptMasterPythonCommand[];
}) => {
  return {
    resolve: async (): Promise<PptMasterRuntime> => {
      let runtimePaths: ReturnType<typeof createRuntimePaths> | null = null;
      let skillDir: string | null = null;
      let lastAccessError: unknown = null;

      for (const candidateSkillDir of [
        join(pptMasterRootPath, 'skills', 'ppt-master'),
        pptMasterRootPath,
      ]) {
        const candidateRuntimePaths = createRuntimePaths(candidateSkillDir);

        try {
          for (const path of Object.values(candidateRuntimePaths)) {
            await accessFile(path);
          }

          runtimePaths = candidateRuntimePaths;
          skillDir = candidateSkillDir;
          break;
        } catch (error) {
          lastAccessError = error;
        }
      }

      if (runtimePaths === null || skillDir === null) {
        const expectedPath = join(
          pptMasterRootPath,
          'skills',
          'ppt-master',
          'scripts',
          'project_manager.py',
        );

        throw new PptMasterRuntimeError(
          `PPTMaster runtime file is missing or unreadable: ${expectedPath}. ${toErrorMessage(lastAccessError)}`,
        );
      }

      const embeddedPythonCandidate =
        embeddedPythonRuntimePath === undefined || embeddedPythonRuntimePath === null
          ? null
          : await resolveEmbeddedPythonCandidate({
              accessFile,
              runtimePath: embeddedPythonRuntimePath,
            });
      const candidateCommands =
        embeddedPythonCandidate === null
          ? pythonCandidates
          : [embeddedPythonCandidate, ...pythonCandidates];
      const failures: string[] = [];

      for (const candidate of candidateCommands) {
        const versionResult = await commandRunner({
          args: candidate.args,
          command: candidate.command,
        });
        const parsedVersion = parsePythonVersion(
          `${versionResult.stdout}\n${versionResult.stderr}`,
        );

        if (versionResult.exitCode !== 0 || parsedVersion === null) {
          failures.push(`${candidate.command}: could not read Python version`);
          continue;
        }

        if (!isSupportedPythonVersion(parsedVersion)) {
          failures.push(
            `${candidate.command}: ${parsedVersion.raw} found; Python 3.10 or newer is required`,
          );
          continue;
        }

        const pythonArgsPrefix = candidate.args.slice(0, -1);
        const importResult = await commandRunner({
          args: [
            ...pythonArgsPrefix,
            '-c',
            `import ${REQUIRED_IMPORTS.join(', ')}`,
          ],
          command: candidate.command,
        });

        if (importResult.exitCode !== 0) {
          throw new PptMasterRuntimeError(
            [
              'PPTMaster Python dependencies are missing.',
              `Failed import check for ${REQUIRED_IMPORTS.join(', ')}.`,
              `Install packages from ${runtimePaths.requirementsPath}.`,
              importResult.stderr || importResult.stdout,
            ]
              .filter((part) => part.trim() !== '')
              .join(' '),
          );
        }

        return {
          ...runtimePaths,
          pythonArgsPrefix,
          pythonCommand: candidate.command,
          pythonVersion: parsedVersion.raw,
          skillDir,
        };
      }

      throw new PptMasterRuntimeError(
        `PPTMaster requires Python 3.10 or newer. Tried: ${failures.join('; ')}`,
      );
    },
  };
};
