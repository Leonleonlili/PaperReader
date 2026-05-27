import assert from 'node:assert/strict';
import test from 'node:test';

import {
  flattenReaderAnnotations,
  getInkAnnotationBounds,
} from '../../../src/shared/readerAnnotationPresentation';
import type { ReaderAnnotationSnapshot } from '../../../src/shared/readerAnnotations';

test('getInkAnnotationBounds returns the normalized top-left position of an ink annotation', () => {
  const bounds = getInkAnnotationBounds({
    color: '#2b6cb0',
    createdAt: '2026-04-21T01:01:00.000Z',
    id: 'ink-top',
    noteText: 'top stroke',
    pageNumber: 2,
    paperId: 'paper-1',
    points: [
      { x: 0.25, y: 0.12 },
      { x: 0.2, y: 0.1 },
      { x: 0.32, y: 0.2 },
    ],
    strokeWidth: 4,
    updatedAt: '2026-04-21T01:01:00.000Z',
  });

  assert.deepEqual(bounds, {
    left: 0.2,
    top: 0.1,
  });
});

test('flattenReaderAnnotations sorts text and ink annotations by page then visual position', () => {
  const snapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [
          {
            color: '#2b6cb0',
            createdAt: '2026-04-21T01:01:00.000Z',
            id: 'ink-top',
            noteText: 'top stroke',
            pageNumber: 2,
            paperId: 'paper-1',
            points: [
              { x: 0.2, y: 0.1 },
              { x: 0.25, y: 0.12 },
            ],
            strokeWidth: 4,
            updatedAt: '2026-04-21T01:01:00.000Z',
          },
        ],
        pageNumber: 2,
        textAnnotations: [
          {
            color: '#f6e27a',
            createdAt: '2026-04-21T01:00:00.000Z',
            id: 'text-low',
            noteText: null,
            pageNumber: 2,
            paperId: 'paper-1',
            rects: [{ height: 0.04, width: 0.2, x: 0.4, y: 0.5 }],
            selectedText: 'Later text',
            updatedAt: '2026-04-21T01:00:00.000Z',
          },
        ],
      },
      {
        inkAnnotations: [],
        pageNumber: 1,
        textAnnotations: [
          {
            color: '#f6e27a',
            createdAt: '2026-04-21T00:59:00.000Z',
            id: 'text-first-page',
            noteText: 'intro note',
            pageNumber: 1,
            paperId: 'paper-1',
            rects: [{ height: 0.03, width: 0.18, x: 0.15, y: 0.22 }],
            selectedText: 'Earlier text',
            updatedAt: '2026-04-21T00:59:00.000Z',
          },
        ],
      },
    ],
    paperId: 'paper-1',
  };

  const items = flattenReaderAnnotations(snapshot);

  assert.deepEqual(
    items.map((item) => ({ id: item.id, kind: item.kind, number: item.number })),
    [
      { id: 'text-first-page', kind: 'text', number: 1 },
      { id: 'ink-top', kind: 'ink', number: 2 },
      { id: 'text-low', kind: 'text', number: 3 },
    ],
  );
});
