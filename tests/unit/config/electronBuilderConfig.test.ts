import assert from 'node:assert/strict';
import test from 'node:test';

import electronBuilderConfig = require('../../../electron-builder.config.cjs');

test('electron-builder config creates a traditional NSIS installer wizard', () => {
  assert.equal(electronBuilderConfig.productName, 'PaperReader');
  assert.deepEqual(electronBuilderConfig.win.target, [
    {
      arch: ['x64'],
      target: 'nsis',
    },
  ]);
  assert.equal(electronBuilderConfig.nsis.oneClick, false);
  assert.equal(electronBuilderConfig.nsis.allowToChangeInstallationDirectory, true);
  assert.equal(electronBuilderConfig.nsis.createDesktopShortcut, 'always');
  assert.equal(electronBuilderConfig.nsis.createStartMenuShortcut, true);
});
