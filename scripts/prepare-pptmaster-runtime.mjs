import { createWriteStream } from 'node:fs';
import {
  access,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { get } from 'node:https';
import { fileURLToPath } from 'node:url';
import { basename, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultTargetDir = resolve(
  appRoot,
  'vendor',
  'ppt-master-runtime',
  'win32-x64',
);
const defaultRequirementsPath = resolve(
  appRoot,
  '..',
  'ppt-master',
  'skills',
  'ppt-master',
  'requirements.txt',
);

const parseArgs = () => {
  const parsed = new Map();
  const args = process.argv.slice(2);

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (!arg.startsWith('--')) {
      continue;
    }

    const key = arg.slice(2);
    const value = args[index + 1];

    if (value === undefined || value.startsWith('--')) {
      parsed.set(key, 'true');
      continue;
    }

    parsed.set(key, value);
    index += 1;
  }

  return {
    hostPython: parsed.get('host-python') ?? process.env.PYTHON,
    pipIndexUrl:
      parsed.get('pip-index-url') ??
      process.env.PAPER_READER_PIP_INDEX_URL ??
      'https://pypi.tuna.tsinghua.edu.cn/simple',
    pipProxy: parsed.get('pip-proxy') ?? process.env.PAPER_READER_PIP_PROXY,
    pythonEmbedUrl: parsed.get('python-embed-url') ?? process.env.PYTHON_EMBED_URL,
    pythonEmbedZip: parsed.get('python-embed-zip') ?? process.env.PYTHON_EMBED_ZIP,
    requirementsPath: resolve(
      parsed.get('requirements') ?? defaultRequirementsPath,
    ),
    targetDir: resolve(parsed.get('target-dir') ?? defaultTargetDir),
  };
};

const parseCommandSpec = (value) => {
  const parts = value.match(/"[^"]+"|'[^']+'|\S+/g) ?? [];

  if (parts.length === 0) {
    throw new Error(`Invalid command: ${value}`);
  }

  return {
    args: parts.slice(1).map((part) => part.replace(/^['"]|['"]$/g, '')),
    command: parts[0].replace(/^['"]|['"]$/g, ''),
  };
};

const parsePythonVersionText = (value) => {
  const match = value.match(/^(\d+)\.(\d+)\.(\d+)/);

  if (match === null) {
    return null;
  }

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    raw: match[0],
  };
};

const isSupportedHostPythonVersion = ({ major, minor }) => {
  return major > 3 || (major === 3 && minor >= 9);
};

const assertWindows = () => {
  if (process.platform !== 'win32') {
    throw new Error('The embedded PPTMaster Python runtime is Windows-only.');
  }
};

const assertSafeTarget = (targetDir) => {
  const vendorRoot = resolve(appRoot, 'vendor', 'ppt-master-runtime');

  if (!targetDir.startsWith(`${vendorRoot}\\`)) {
    throw new Error(
      `Refusing to overwrite a target outside ${vendorRoot}: ${targetDir}`,
    );
  }
};

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    windowsHide: true,
    ...options,
  });

  if (result.error !== undefined) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed.`);
  }
};

const createPipEnv = ({ pipProxy }) => {
  const env = { ...process.env };

  if (pipProxy === undefined || pipProxy.trim() === '') {
    for (const key of [
      'ALL_PROXY',
      'HTTPS_PROXY',
      'HTTP_PROXY',
      'NO_PROXY',
      'PIP_PROXY',
      'all_proxy',
      'https_proxy',
      'http_proxy',
      'no_proxy',
      'pip_proxy',
    ]) {
      delete env[key];
    }
  }

  return env;
};

const readCommandOutput = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
    ...options,
  });

  if (result.error !== undefined) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      result.stderr || result.stdout || `${command} ${args.join(' ')} failed.`,
    );
  }

  return `${result.stdout}${result.stderr}`.trim();
};

const readPythonVersion = ({ args, command }) => {
  const output = readCommandOutput(command, [
    ...args,
    '-c',
    'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}")',
  ]);
  const parsed = parsePythonVersionText(output);

  if (parsed === null) {
    throw new Error(`Could not parse Python version from ${command}: ${output}`);
  }

  return parsed;
};

const resolveHostPythonCommand = ({ explicitHostPython }) => {
  const candidates =
    explicitHostPython === undefined
      ? [
          { args: ['-3.11'], command: 'py', label: 'py -3.11' },
          { args: ['-3.12'], command: 'py', label: 'py -3.12' },
          { args: [], command: 'python', label: 'python' },
        ]
      : [
          {
            ...parseCommandSpec(explicitHostPython),
            label: explicitHostPython,
          },
        ];
  const failures = [];

  for (const candidate of candidates) {
    try {
      const version = readPythonVersion(candidate);

      if (!isSupportedHostPythonVersion(version)) {
        failures.push(
          `${candidate.label}: Python ${version.raw} found; Python 3.9 or newer is required to install PPTMaster wheels`,
        );
        continue;
      }

      return {
        ...candidate,
        version,
      };
    } catch (error) {
      failures.push(
        `${candidate.label}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  throw new Error(
    [
      'Could not find a suitable host Python for preparing the embedded runtime.',
      'Install Python 3.11+ or pass --host-python "C:\\path\\to\\python.exe".',
      `Tried: ${failures.join('; ')}`,
    ].join(' '),
  );
};

const downloadFile = (url, targetPath) =>
  new Promise((resolveDownload, rejectDownload) => {
    const request = get(url, (response) => {
      if (
        response.statusCode !== undefined &&
        response.statusCode >= 300 &&
        response.statusCode < 400 &&
        response.headers.location !== undefined
      ) {
        response.resume();
        downloadFile(response.headers.location, targetPath)
          .then(resolveDownload)
          .catch(rejectDownload);
        return;
      }

      if (response.statusCode !== 200) {
        response.resume();
        rejectDownload(
          new Error(`Download failed with status ${response.statusCode}: ${url}`),
        );
        return;
      }

      const file = createWriteStream(targetPath);
      response.pipe(file);
      file.on('finish', () => {
        file.close(resolveDownload);
      });
      file.on('error', rejectDownload);
    });

    request.on('error', rejectDownload);
  });

const resolvePythonEmbedZip = async ({ pythonEmbedUrl, pythonEmbedZip }) => {
  if (pythonEmbedZip !== undefined) {
    const zipPath = resolve(pythonEmbedZip);
    await access(zipPath);
    return zipPath;
  }

  if (pythonEmbedUrl !== undefined) {
    const downloadsDir = resolve(appRoot, 'tmp', 'ppt-master-runtime');
    const zipPath = resolve(downloadsDir, basename(new URL(pythonEmbedUrl).pathname));
    await mkdir(downloadsDir, { recursive: true });
    await downloadFile(pythonEmbedUrl, zipPath);
    return zipPath;
  }

  throw new Error(
    [
      'Provide a Windows embeddable Python ZIP before preparing the runtime.',
      'Use --python-embed-zip C:\\path\\to\\python-3.12.x-embed-amd64.zip',
      'or --python-embed-url https://www.python.org/ftp/python/.../python-...-embed-amd64.zip.',
    ].join(' '),
  );
};

const configurePythonPathFile = async (targetDir) => {
  const entries = await readdir(targetDir);
  const pthFileName = entries.find((entry) => /^python\d+\._pth$/i.test(entry));

  if (pthFileName === undefined) {
    throw new Error(`Could not find python*._pth in ${targetDir}.`);
  }

  const pthPath = resolve(targetDir, pthFileName);
  const rawText = await readFile(pthPath, 'utf8');
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => (line.trim() === '#import site' ? 'import site' : line));
  const normalizedLines = new Set(lines.map((line) => line.trim()));

  if (!normalizedLines.has('Lib/site-packages')) {
    lines.splice(Math.max(lines.length - 1, 0), 0, 'Lib/site-packages');
  }

  if (!normalizedLines.has('import site')) {
    lines.push('import site');
  }

  await writeFile(pthPath, `${lines.join('\n').trim()}\n`, 'utf8');
};

const createPipSafeRequirementsFile = async ({
  requirementsPath,
  targetDir,
}) => {
  const rawText = await readFile(requirementsPath, 'utf8');
  const dependencyLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
  const pipSafeRequirementsPath = resolve(
    targetDir,
    'paperreader-pip-requirements.txt',
  );

  await writeFile(
    pipSafeRequirementsPath,
    `${dependencyLines.join('\n')}\n`,
    'ascii',
  );

  return pipSafeRequirementsPath;
};

const getEmbeddedPythonTag = (embeddedPythonPath) => {
  const version = readCommandOutput(embeddedPythonPath, [
    '-c',
    'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")',
  ]);
  const match = version.match(/^(\d+)\.(\d+)$/);

  if (match === null) {
    throw new Error(`Could not read embedded Python version: ${version}`);
  }

  return {
    abi: `cp${match[1]}${match[2]}`,
    version,
  };
};

const main = async () => {
  assertWindows();

  const {
    hostPython,
    pipIndexUrl,
    pipProxy,
    pythonEmbedUrl,
    pythonEmbedZip,
    requirementsPath,
    targetDir,
  } = parseArgs();
  assertSafeTarget(targetDir);
  await access(requirementsPath);

  const zipPath = await resolvePythonEmbedZip({
    pythonEmbedUrl,
    pythonEmbedZip,
  });

  await rm(targetDir, { force: true, recursive: true });
  await mkdir(targetDir, { recursive: true });
  run('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${targetDir.replace(/'/g, "''")}' -Force`,
  ]);

  await configurePythonPathFile(targetDir);

  const sitePackagesPath = resolve(targetDir, 'Lib', 'site-packages');
  await mkdir(sitePackagesPath, { recursive: true });
  const embeddedPythonPath = resolve(targetDir, 'python.exe');
  const embeddedPython = getEmbeddedPythonTag(embeddedPythonPath);
  const resolvedHostPython = resolveHostPythonCommand({
    explicitHostPython: hostPython,
  });
  const pipSafeRequirementsPath = await createPipSafeRequirementsFile({
    requirementsPath,
    targetDir,
  });
  console.log(
    `Using host Python ${resolvedHostPython.version.raw}: ${[
      resolvedHostPython.command,
      ...resolvedHostPython.args,
    ].join(' ')}`,
  );
  run(resolvedHostPython.command, [
    ...resolvedHostPython.args,
    '-m',
    'pip',
    '--isolated',
    'install',
    '--upgrade',
    '--index-url',
    pipIndexUrl,
    ...(pipProxy === undefined || pipProxy.trim() === ''
      ? []
      : ['--proxy', pipProxy]),
    '--only-binary',
    ':all:',
    '--platform',
    'win_amd64',
    '--implementation',
    'cp',
    '--python-version',
    embeddedPython.version,
    '--abi',
    embeddedPython.abi,
    '--target',
    sitePackagesPath,
    '-r',
    pipSafeRequirementsPath,
  ], {
    env: createPipEnv({ pipProxy }),
  });

  run(embeddedPythonPath, [
    '-c',
    'import fitz, pptx, PIL, numpy; print("PPTMaster runtime import check passed")',
  ]);
  await writeFile(
    resolve(targetDir, 'paperreader-runtime.json'),
    `${JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        requirementsPath,
        sourceZip: zipPath,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
