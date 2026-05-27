import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createPptMasterRuntimeResolver,
  PptMasterRuntimeError,
} from '../../../../../../src/main/services/presentation/pptMaster/PptMasterRuntime';

test('runtime resolver rejects Python versions older than 3.10', async () => {
  const resolver = createPptMasterRuntimeResolver({
    accessFile: async () => undefined,
    commandRunner: async () => ({
      exitCode: 0,
      stderr: '',
      stdout: 'Python 3.7.9',
    }),
    pptMasterRootPath: 'K:\\Codex\\PaperReader\\ppt-master',
    pythonCandidates: [{ args: ['--version'], command: 'python' }],
  });

  await assert.rejects(
    () => resolver.resolve(),
    (error) =>
      error instanceof PptMasterRuntimeError &&
      /Python 3\.10 or newer/.test(error.message),
  );
});

test('runtime resolver reports missing packages by import name', async () => {
  const resolver = createPptMasterRuntimeResolver({
    accessFile: async () => undefined,
    commandRunner: async ({ args }) => ({
      exitCode: args.includes('-c') ? 1 : 0,
      stderr: args.includes('-c') ? 'ModuleNotFoundError: fitz' : '',
      stdout: args.includes('-c') ? '' : 'Python 3.12.3',
    }),
    pptMasterRootPath: 'K:\\Codex\\PaperReader\\ppt-master',
    pythonCandidates: [{ args: ['--version'], command: 'python' }],
  });

  await assert.rejects(
    () => resolver.resolve(),
    (error) =>
      error instanceof PptMasterRuntimeError &&
      /fitz/.test(error.message) &&
      /requirements\.txt/.test(error.message),
  );
});

test('runtime resolver reports missing PPTMaster script paths', async () => {
  const resolver = createPptMasterRuntimeResolver({
    accessFile: async (path) => {
      if (path.endsWith('svg_to_pptx.py')) {
        throw new Error(`Missing file: ${path}`);
      }
    },
    commandRunner: async () => ({
      exitCode: 0,
      stderr: '',
      stdout: 'Python 3.12.3',
    }),
    pptMasterRootPath: 'K:\\Codex\\PaperReader\\ppt-master',
    pythonCandidates: [{ args: ['--version'], command: 'python' }],
  });

  await assert.rejects(
    () => resolver.resolve(),
    (error) =>
      error instanceof PptMasterRuntimeError &&
    /svg_to_pptx\.py/.test(error.message),
  );
});

test('runtime resolver accepts a packaged direct PPTMaster skill directory', async () => {
  const accessedPaths: string[] = [];
  const resolver = createPptMasterRuntimeResolver({
    accessFile: async (path) => {
      accessedPaths.push(path);

      if (path.includes('resources\\ppt-master\\skills\\ppt-master')) {
        throw new Error(`Missing nested file: ${path}`);
      }
    },
    commandRunner: async ({ args }) => ({
      exitCode: 0,
      stderr: '',
      stdout: args.includes('-c') ? '' : 'Python 3.12.3',
    }),
    pptMasterRootPath: 'C:\\Users\\tester\\AppData\\Local\\PaperReader\\resources\\ppt-master',
    pythonCandidates: [{ args: ['--version'], command: 'python' }],
  });

  const runtime = await resolver.resolve();

  assert.equal(
    runtime.skillDir,
    'C:\\Users\\tester\\AppData\\Local\\PaperReader\\resources\\ppt-master',
  );
  assert.ok(
    accessedPaths.some((path) =>
      path.endsWith('resources\\ppt-master\\scripts\\project_manager.py'),
    ),
  );
});

test('runtime resolver prefers the bundled PPTMaster Python runtime when it is packaged', async () => {
  const embeddedPythonPath =
    'C:\\Program Files\\PaperReader\\resources\\ppt-master-runtime\\win32-x64\\python.exe';
  const commands: string[] = [];
  const resolver = createPptMasterRuntimeResolver({
    accessFile: async () => undefined,
    commandRunner: async ({ args, command }) => {
      commands.push(command);

      return {
        exitCode: 0,
        stderr: '',
        stdout: args.includes('-c') ? '' : 'Python 3.12.8',
      };
    },
    embeddedPythonRuntimePath:
      'C:\\Program Files\\PaperReader\\resources\\ppt-master-runtime\\win32-x64',
    pptMasterRootPath: 'C:\\Program Files\\PaperReader\\resources\\ppt-master',
    pythonCandidates: [{ args: ['--version'], command: 'python' }],
  });

  const runtime = await resolver.resolve();

  assert.equal(runtime.pythonCommand, embeddedPythonPath);
  assert.deepEqual(runtime.pythonArgsPrefix, []);
  assert.equal(commands[0], embeddedPythonPath);
  assert.ok(!commands.includes('python'));
});

test('runtime resolver falls back to system Python when bundled runtime is absent', async () => {
  const commands: string[] = [];
  const resolver = createPptMasterRuntimeResolver({
    accessFile: async (path) => {
      if (path.includes('ppt-master-runtime')) {
        throw new Error(`Missing bundled runtime file: ${path}`);
      }
    },
    commandRunner: async ({ args, command }) => {
      commands.push(command);

      return {
        exitCode: 0,
        stderr: '',
        stdout: args.includes('-c') ? '' : 'Python 3.12.8',
      };
    },
    embeddedPythonRuntimePath:
      'C:\\Program Files\\PaperReader\\resources\\ppt-master-runtime\\win32-x64',
    pptMasterRootPath: 'C:\\Program Files\\PaperReader\\resources\\ppt-master',
    pythonCandidates: [{ args: ['--version'], command: 'python' }],
  });

  const runtime = await resolver.resolve();

  assert.equal(runtime.pythonCommand, 'python');
  assert.deepEqual(commands, ['python', 'python']);
});
