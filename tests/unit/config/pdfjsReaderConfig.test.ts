import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import forgeConfig from '../../../forge.config';

test('pdfjs reader config declares the dependency, worker helper, and reader CSP allowance', async () => {
  const packageJsonPath = join(__dirname, '..', '..', '..', 'package.json');
  const pdfJsHelperPath = join(
    __dirname,
    '..',
    '..',
    '..',
    'src',
    'renderer',
    'features',
    'reader',
    'pdfjs',
    'pdfjs.ts',
  );
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
    dependencies?: Record<string, string>;
  };
  const pdfJsHelperSource = readFileSync(pdfJsHelperPath, 'utf8');
  const pdfjsModule = (await import(
    '../../../src/renderer/features/reader/pdfjs/pdfjs'
  )) as {
    PDF_JS_DISPLAY_MODULE_SPECIFIER: string;
    PDF_JS_WORKER_SRC: string;
    configurePdfJsWorker: (module: {
      GlobalWorkerOptions: {
        workerSrc?: string;
      };
    }) => Promise<void>;
  };
  const webpackPlugin = forgeConfig.plugins.find((plugin) => {
    return (
      typeof plugin === 'object' &&
      plugin !== null &&
      'name' in plugin &&
      plugin.name === 'webpack'
    );
  }) as
    | {
        config?: {
          devContentSecurityPolicy?: string;
        };
      }
    | undefined;
  const fakePdfJsModule = {
    GlobalWorkerOptions: {},
  };

  assert.ok(packageJson.dependencies?.['pdfjs-dist']);
  assert.match(pdfjsModule.PDF_JS_DISPLAY_MODULE_SPECIFIER, /legacy\/build\/pdf\.mjs/i);
  assert.match(pdfjsModule.PDF_JS_WORKER_SRC, /legacy\/build\/pdf\.worker(\.min)?\.mjs/i);
  assert.doesNotMatch(pdfJsHelperSource, /import\(PDF_JS_DISPLAY_MODULE_SPECIFIER\)/);
  await pdfjsModule.configurePdfJsWorker(fakePdfJsModule);
  assert.equal(fakePdfJsModule.GlobalWorkerOptions.workerSrc, pdfjsModule.PDF_JS_WORKER_SRC);
  assert.match(
    webpackPlugin?.config?.devContentSecurityPolicy ?? '',
    /frame-src[^;]*paperreader:/i,
  );
});
