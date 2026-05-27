import assert from 'node:assert/strict';
import test from 'node:test';

import { groupLinesIntoParagraphChunks } from '../../../../../src/main/services/paperParsing/groupLinesIntoParagraphChunks';
import type { PaperTextLine } from '../../../../../src/main/services/paperParsing/types';

test('groupLinesIntoParagraphChunks starts new chunks on spacing and indentation changes', () => {
  const lines: PaperTextLine[] = [
    {
      bottom: 110,
      fontSize: 10,
      maxX: 180,
      minX: 40,
      pageNumber: 1,
      text: 'We propose a system',
      top: 100,
    },
    {
      bottom: 122,
      fontSize: 10,
      maxX: 200,
      minX: 40,
      pageNumber: 1,
      text: 'for reading papers quickly.',
      top: 112,
    },
    {
      bottom: 134,
      fontSize: 10,
      maxX: 220,
      minX: 64,
      pageNumber: 1,
      text: 'The implementation uses PDF.js.',
      top: 124,
    },
    {
      bottom: 158,
      fontSize: 10,
      maxX: 190,
      minX: 40,
      pageNumber: 1,
      text: 'Experiments show strong recall.',
      top: 148,
    },
  ];

  const chunks = groupLinesIntoParagraphChunks(lines);

  assert.deepEqual(
    chunks.map((chunk) => chunk.textContent),
    [
      'We propose a system for reading papers quickly.',
      'The implementation uses PDF.js.',
      'Experiments show strong recall.',
    ],
  );
});

test('groupLinesIntoParagraphChunks keeps heading-like lines as separate chunks', () => {
  const lines: PaperTextLine[] = [
    {
      bottom: 90,
      fontSize: 14,
      maxX: 140,
      minX: 40,
      pageNumber: 1,
      text: 'Abstract',
      top: 78,
    },
    {
      bottom: 108,
      fontSize: 10,
      maxX: 260,
      minX: 40,
      pageNumber: 1,
      text: 'We propose a new system.',
      top: 98,
    },
    {
      bottom: 132,
      fontSize: 14,
      maxX: 180,
      minX: 40,
      pageNumber: 1,
      text: '1 Introduction',
      top: 120,
    },
    {
      bottom: 150,
      fontSize: 10,
      maxX: 280,
      minX: 40,
      pageNumber: 1,
      text: 'The problem matters in practice.',
      top: 140,
    },
  ];

  const chunks = groupLinesIntoParagraphChunks(lines);

  assert.deepEqual(
    chunks.map((chunk) => ({
      isHeadingLike: chunk.isHeadingLike,
      textContent: chunk.textContent,
    })),
    [
      {
        isHeadingLike: true,
        textContent: 'Abstract',
      },
      {
        isHeadingLike: false,
        textContent: 'We propose a new system.',
      },
      {
        isHeadingLike: true,
        textContent: '1 Introduction',
      },
      {
        isHeadingLike: false,
        textContent: 'The problem matters in practice.',
      },
    ],
  );
});

test('groupLinesIntoParagraphChunks preserves same-page reading order from the input lines', () => {
  const lines: PaperTextLine[] = [
    {
      bottom: 110,
      fontSize: 10,
      maxX: 250,
      minX: 40,
      pageNumber: 1,
      text: 'Left column first line',
      top: 100,
    },
    {
      bottom: 122,
      fontSize: 10,
      maxX: 260,
      minX: 40,
      pageNumber: 1,
      text: 'Left column second line',
      top: 112,
    },
    {
      bottom: 110,
      fontSize: 10,
      maxX: 520,
      minX: 320,
      pageNumber: 1,
      text: 'Right column first line',
      top: 100,
    },
    {
      bottom: 122,
      fontSize: 10,
      maxX: 530,
      minX: 320,
      pageNumber: 1,
      text: 'Right column second line',
      top: 112,
    },
  ];

  const chunks = groupLinesIntoParagraphChunks(lines);

  assert.deepEqual(
    chunks.map((chunk) => chunk.textContent),
    [
      'Left column first line Left column second line',
      'Right column first line Right column second line',
    ],
  );
});
