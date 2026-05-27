import assert from 'node:assert/strict';
import test from 'node:test';

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FolderDialog } from '../../../src/renderer/features/library/FolderDialog';

test('FolderDialog renders a text-entry modal for creating folders', () => {
  const markup = renderToStaticMarkup(
    <FolderDialog
      errorMessage={null}
      isSubmitting={false}
      onCancel={() => undefined}
      onConfirm={() => undefined}
      onNameChange={() => undefined}
      state={{
        mode: 'create',
        name: 'Vision',
      }}
    />,
  );

  assert.match(markup, /Create Folder/i);
  assert.match(markup, /Folder name/i);
  assert.match(markup, /value="Vision"/i);
  assert.match(markup, /Cancel/i);
});

test('FolderDialog renders a confirmation modal for deleting folders', () => {
  const markup = renderToStaticMarkup(
    <FolderDialog
      errorMessage={null}
      isSubmitting={false}
      onCancel={() => undefined}
      onConfirm={() => undefined}
      onNameChange={() => undefined}
      state={{
        mode: 'delete',
        folder: {
          color: null,
          id: 'folder-vision',
          name: 'Computer Vision',
          paperCount: 0,
        },
      }}
    />,
  );

  assert.match(markup, /Delete Folder/i);
  assert.match(markup, /Computer Vision/i);
  assert.match(markup, /Delete Folder/i);
});

test('FolderDialog renders nothing when no dialog is active', () => {
  const markup = renderToStaticMarkup(
    <FolderDialog
      errorMessage={null}
      isSubmitting={false}
      onCancel={() => undefined}
      onConfirm={() => undefined}
      onNameChange={() => undefined}
      state={null}
    />,
  );

  assert.equal(markup, '');
});
