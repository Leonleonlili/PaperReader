import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createMainWindowOptions,
  shouldOpenDevToolsOnStartup,
} from '../../../../src/main/windows/createMainWindow';

test('createMainWindowOptions enables plugins for inline PDF viewing', () => {
  const options = createMainWindowOptions({
    preloadEntry: 'preload-entry.js',
  });

  assert.equal(options.webPreferences?.plugins, true);
  assert.equal(options.webPreferences?.contextIsolation, true);
  assert.equal(options.webPreferences?.nodeIntegration, false);
  assert.equal(options.webPreferences?.preload, 'preload-entry.js');
});

test('createMainWindow does not open DevTools unless explicitly requested', () => {
  assert.equal(shouldOpenDevToolsOnStartup(), false);
  assert.equal(shouldOpenDevToolsOnStartup(''), false);
  assert.equal(shouldOpenDevToolsOnStartup('1'), true);
});
