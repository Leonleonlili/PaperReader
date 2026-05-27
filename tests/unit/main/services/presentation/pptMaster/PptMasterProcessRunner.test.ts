import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import {
  createPptMasterProcessRunner,
  PptMasterProcessError,
} from '../../../../../../src/main/services/presentation/pptMaster/PptMasterProcessRunner';

class FakeChildProcess extends EventEmitter {
  isKilled = false;
  stderr = new EventEmitter();
  stdout = new EventEmitter();

  kill(): boolean {
    this.isKilled = true;
    return true;
  }
}

test('process runner captures stdout and stderr on success', async () => {
  const child = new FakeChildProcess();
  const runner = createPptMasterProcessRunner({
    spawnProcess: () => child as never,
  });
  const resultPromise = runner.run({
    args: ['script.py', 'project'],
    command: 'python',
    timeoutMs: 500,
  });

  child.stdout.emit('data', Buffer.from('ok'));
  child.stderr.emit('data', Buffer.from('warn'));
  child.emit('close', 0);

  assert.deepEqual(await resultPromise, {
    exitCode: 0,
    stderr: 'warn',
    stdout: 'ok',
  });
});

test('process runner forces UTF-8 output for Python subprocesses', async () => {
  const child = new FakeChildProcess();
  let capturedEnv: NodeJS.ProcessEnv | undefined;
  const runner = createPptMasterProcessRunner({
    spawnProcess: (_command, _args, options) => {
      capturedEnv = options?.env;
      return child as never;
    },
  });
  const resultPromise = runner.run({
    args: ['svg_quality_checker.py'],
    command: 'python',
    timeoutMs: 500,
  });

  child.emit('close', 0);
  await resultPromise;

  assert.equal(capturedEnv?.PYTHONIOENCODING, 'utf-8');
  assert.equal(capturedEnv?.PYTHONUTF8, '1');
});

test('process runner rejects nonzero exits with script output', async () => {
  const child = new FakeChildProcess();
  const runner = createPptMasterProcessRunner({
    spawnProcess: () => child as never,
  });
  const resultPromise = runner.run({
    args: ['script.py'],
    command: 'python',
    timeoutMs: 500,
  });

  child.stderr.emit('data', Buffer.from('boom'));
  child.emit('close', 1);

  await assert.rejects(
    () => resultPromise,
    (error) =>
      error instanceof PptMasterProcessError &&
      /boom/.test(error.message),
  );
});

test('process runner kills timed out commands', async () => {
  const child = new FakeChildProcess();
  const runner = createPptMasterProcessRunner({
    spawnProcess: () => child as never,
  });

  await assert.rejects(
    () =>
      runner.run({
        args: ['slow.py'],
        command: 'python',
        timeoutMs: 1,
      }),
    (error) =>
      error instanceof PptMasterProcessError &&
      /timed out/.test(error.message),
  );

  assert.equal(child.isKilled, true);
});
