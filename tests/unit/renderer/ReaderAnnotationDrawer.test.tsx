import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

import { ReaderAnnotationDrawer } from '../../../src/renderer/features/reader/ReaderAnnotationDrawer';

test('ReaderAnnotationDrawer edits notes and routes save/delete actions for the selected item', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const noteDrafts: string[] = [];
  let saveCount = 0;
  let deleteCount = 0;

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
        <ReaderAnnotationDrawer
          isSavingNote={false}
          item={{
            annotation: {
              color: '#f6e27a',
              createdAt: '2026-04-21T01:00:00.000Z',
              id: 'text-1',
              noteText: 'needs follow-up',
              pageNumber: 1,
              paperId: 'paper-1',
              rects: [{ height: 0.05, width: 0.2, x: 0.2, y: 0.3 }],
              selectedText: 'Key sentence',
              updatedAt: '2026-04-21T01:00:00.000Z',
            },
            id: 'text-1',
            kind: 'text',
            number: 1,
            pageNumber: 1,
            sortLeft: 0.2,
            sortTop: 0.3,
          }}
          noteDraft="needs follow-up"
          onDelete={() => {
            deleteCount += 1;
          }}
          onNoteDraftChange={(value) => {
            noteDrafts.push(value);
          }}
          onSave={() => {
            saveCount += 1;
          }}
          saveErrorMessage={null}
        />,
      );
    });

    const noteInput = rootElement.querySelector<HTMLTextAreaElement>('textarea');
    const saveButton = rootElement.querySelector<HTMLButtonElement>(
      'button[data-save-annotation-note]',
    );
    const deleteButton = rootElement.querySelector<HTMLButtonElement>(
      'button[data-delete-annotation]',
    );

    assert.ok(noteInput);
    assert.ok(saveButton);
    assert.ok(deleteButton);

    const textareaValueSetter = Object.getOwnPropertyDescriptor(
      dom.window.HTMLTextAreaElement.prototype,
      'value',
    )?.set;
    assert.ok(textareaValueSetter);

    await act(async () => {
      textareaValueSetter.call(noteInput, 'revised note');
      noteInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      saveButton.click();
      deleteButton.click();
    });

    assert.deepEqual(noteDrafts, ['revised note']);
    assert.equal(saveCount, 1);
    assert.equal(deleteCount, 1);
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
