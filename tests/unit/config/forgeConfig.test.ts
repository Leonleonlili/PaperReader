import assert from 'node:assert/strict';
import test from 'node:test';

import forgeConfig from '../../../forge.config';

test('forge webpack config allows the custom reader protocol in the dev CSP', () => {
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

  assert.ok(webpackPlugin);
  assert.match(
    webpackPlugin.config?.devContentSecurityPolicy ?? '',
    /frame-src[^;]*paperreader:/i,
  );
});

test('forge config packages the PPTMaster runtime skill assets', () => {
  assert.deepEqual(forgeConfig.packagerConfig.extraResource, [
    '../ppt-master/skills/ppt-master',
    'vendor/ppt-master-runtime',
    'node_modules/pdfjs-dist/cmaps',
    'node_modules/pdfjs-dist/standard_fonts',
    'node_modules/pdfjs-dist/wasm',
  ]);
});
