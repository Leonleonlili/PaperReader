import assert from 'node:assert/strict';
import test from 'node:test';

import {
  convertHighlightRectToPdfSpace,
  convertInkPointToPdfSpace,
} from '../../../../../src/main/services/readerAnnotations/exportAnnotationGeometry';

test('convertHighlightRectToPdfSpace flips the y-axis and scales normalized coordinates', () => {
  assert.deepEqual(
    convertHighlightRectToPdfSpace(
      { height: 0.2, width: 0.4, x: 0.1, y: 0.25 },
      { height: 1000, width: 800 },
    ),
    {
      height: 200,
      width: 320,
      x: 80,
      y: 550,
    },
  );
});

test('convertInkPointToPdfSpace flips the y-axis for normalized points', () => {
  assert.deepEqual(
    convertInkPointToPdfSpace(
      { x: 0.25, y: 0.4 },
      { height: 1000, width: 800 },
    ),
    {
      x: 200,
      y: 600,
    },
  );
});
