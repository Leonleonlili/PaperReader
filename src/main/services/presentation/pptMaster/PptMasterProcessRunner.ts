import { spawn } from 'node:child_process';

import type { PptMasterCommandResult } from './PptMasterTypes';

type ChildProcessLike = ReturnType<typeof spawn>;

export class PptMasterProcessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PptMasterProcessError';
  }
}

export const createPptMasterProcessRunner = ({
  spawnProcess = spawn,
}: {
  spawnProcess?: typeof spawn;
} = {}) => {
  return {
    run: ({
      args,
      command,
      cwd,
      env,
      timeoutMs,
    }: {
      args: string[];
      command: string;
      cwd?: string;
      env?: NodeJS.ProcessEnv;
      timeoutMs: number;
    }): Promise<PptMasterCommandResult> => {
      return new Promise((resolve, reject) => {
        const child = spawnProcess(command, args, {
          cwd,
          env: {
            ...process.env,
            PYTHONIOENCODING: 'utf-8',
            PYTHONUTF8: '1',
            ...env,
          },
          shell: false,
          windowsHide: true,
        }) as ChildProcessLike;
        const stdoutChunks: Buffer[] = [];
        const stderrChunks: Buffer[] = [];
        let settled = false;

        const timeout = setTimeout(() => {
          if (settled) {
            return;
          }

          settled = true;
          child.kill();
          reject(
            new PptMasterProcessError(
              `PPTMaster command timed out: ${command} ${args.join(' ')}`,
            ),
          );
        }, timeoutMs);

        child.stdout?.on('data', (chunk: Buffer) => {
          stdoutChunks.push(Buffer.from(chunk));
        });
        child.stderr?.on('data', (chunk: Buffer) => {
          stderrChunks.push(Buffer.from(chunk));
        });
        child.on('error', (error) => {
          if (settled) {
            return;
          }

          settled = true;
          clearTimeout(timeout);
          reject(new PptMasterProcessError(error.message));
        });
        child.on('close', (exitCode) => {
          if (settled) {
            return;
          }

          settled = true;
          clearTimeout(timeout);

          const result = {
            exitCode: exitCode ?? 1,
            stderr: Buffer.concat(stderrChunks).toString('utf8'),
            stdout: Buffer.concat(stdoutChunks).toString('utf8'),
          };

          if (result.exitCode !== 0) {
            reject(
              new PptMasterProcessError(
                result.stderr ||
                  result.stdout ||
                  `PPTMaster command failed with exit code ${result.exitCode}.`,
              ),
            );
            return;
          }

          resolve(result);
        });
      });
    },
  };
};
