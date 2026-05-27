import assert from 'node:assert/strict';
import test from 'node:test';

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { ImportPdfsDialog } from '../../../src/renderer/features/library/ImportPdfsDialog';
import type { PdfImportResult } from '../../../src/shared/library';

const sampleImportResult: PdfImportResult = {
  canceled: false,
  destinationFolderId: 'folder-vision',
  destinationFolderName: 'Computer Vision',
  duplicates: [
    {
      destinationFolderId: 'folder-vision',
      originalFileName: 'duplicate.pdf',
      reason: 'A paper with this filename already exists in this folder.',
      sourceFilePath: 'C:\\Users\\tester\\Downloads\\duplicate.pdf',
    },
  ],
  failed: [
    {
      destinationFolderId: 'folder-vision',
      errorMessage: 'ENOENT: no such file or directory',
      originalFileName: 'missing.pdf',
      sourceFilePath: 'C:\\Users\\tester\\Downloads\\missing.pdf',
    },
  ],
  imported: [
    {
      destinationFolderId: 'folder-vision',
      originalFileName: 'dense-scene-tokens.pdf',
      paperId: 'paper-1',
      sourceFilePath: 'C:\\Users\\tester\\Downloads\\dense-scene-tokens.pdf',
    },
  ],
  snapshot: {
    folders: [],
    papers: [],
  },
};

test('ImportPdfsDialog renders folder selection and inline folder creation controls', () => {
  const markup = renderToStaticMarkup(
    <ImportPdfsDialog
      errorMessage={null}
      importResult={null}
      isSubmitting={false}
      newFolderName="New Papers"
      onCancel={() => undefined}
      onConfirm={() => undefined}
      onCreateFolder={() => undefined}
      onFolderChange={() => undefined}
      onNewFolderNameChange={() => undefined}
      onRetryFailed={() => undefined}
      selectedFolderId="folder-vision"
      showRetryAction={false}
      state={{ isOpen: true, pendingFileCount: 0 }}
      folders={[
        {
          color: null,
          id: 'folder-vision',
          name: 'Computer Vision',
          paperCount: 3,
        },
      ]}
    />,
  );

  assert.match(markup, /Import PDFs/i);
  assert.match(markup, /Destination Folder/i);
  assert.match(markup, /Computer Vision/i);
  assert.match(markup, /Create New Folder/i);
  assert.match(markup, /value="New Papers"/i);
  assert.match(markup, /Choose PDFs/i);
});

test('ImportPdfsDialog renders retry affordance when the latest import had failures', () => {
  const markup = renderToStaticMarkup(
    <ImportPdfsDialog
      errorMessage={null}
      importResult={sampleImportResult}
      isSubmitting={false}
      newFolderName=""
      onCancel={() => undefined}
      onConfirm={() => undefined}
      onCreateFolder={() => undefined}
      onFolderChange={() => undefined}
      onNewFolderNameChange={() => undefined}
      onRetryFailed={() => undefined}
      selectedFolderId="folder-vision"
      showRetryAction={true}
      state={{ isOpen: true, pendingFileCount: 2 }}
      folders={[
        {
          color: null,
          id: 'folder-vision',
          name: 'Computer Vision',
          paperCount: 3,
        },
      ]}
    />,
  );

  assert.match(markup, /2 dropped PDFs ready/i);
  assert.match(markup, /Imported 1 PDF/i);
  assert.match(markup, /1 duplicate/i);
  assert.match(markup, /1 failed/i);
  assert.match(markup, /Retry Failed/i);
  assert.match(markup, /ENOENT: no such file or directory/i);
});

test('ImportPdfsDialog renders an empty-folder prompt when the library has no folders yet', () => {
  const markup = renderToStaticMarkup(
    <ImportPdfsDialog
      errorMessage={null}
      importResult={null}
      isSubmitting={false}
      newFolderName=""
      onCancel={() => undefined}
      onConfirm={() => undefined}
      onCreateFolder={() => undefined}
      onFolderChange={() => undefined}
      onNewFolderNameChange={() => undefined}
      onRetryFailed={() => undefined}
      selectedFolderId=""
      showRetryAction={false}
      state={{ isOpen: true, pendingFileCount: 0 }}
      folders={[]}
    />,
  );

  assert.match(markup, /Create a folder to start importing PDFs/i);
  assert.match(markup, /Create New Folder/i);
});
