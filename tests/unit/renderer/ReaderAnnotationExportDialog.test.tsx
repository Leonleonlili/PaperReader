import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

import { ReaderAnnotationExportDialog } from '../../../src/renderer/features/reader/ReaderAnnotationExportDialog';

test('ReaderAnnotationExportDialog defaults to note-column and submits the selected mode', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>');
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const submittedModes: string[] = [];

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <ReaderAnnotationExportDialog
          isOpen={true}
          isSubmitting={false}
          onCancel={() => undefined}
          onConfirm={(mode) => {
            submittedModes.push(mode);
          }}
        />,
      );
    });

    const submitButton = dom.window.document.querySelector<HTMLButtonElement>(
      'button[data-confirm-export]',
    );
    assert.ok(submitButton);

    await act(async () => {
      submitButton.click();
    });

    assert.deepEqual(submittedModes, ['note-column']);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});
