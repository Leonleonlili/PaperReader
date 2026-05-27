import assert from 'node:assert/strict';
import test from 'node:test';

import { detectSections } from '../../../../../src/main/services/paperParsing/detectSections';
import type { PaperParagraphChunk } from '../../../../../src/main/services/paperParsing/types';

const createChunk = (
  overrides: Partial<PaperParagraphChunk>,
): PaperParagraphChunk => {
  return {
    bboxJson: null,
    charEnd: null,
    charStart: null,
    chunkIndex: 0,
    isHeadingLike: false,
    pageNumber: 1,
    sectionType: null,
    textContent: '',
    ...overrides,
  };
};

test('detectSections captures Abstract and Introduction blocks conservatively', () => {
  const sections = detectSections([
    createChunk({
      chunkIndex: 0,
      isHeadingLike: true,
      textContent: 'Abstract',
    }),
    createChunk({
      chunkIndex: 1,
      textContent: 'We propose a new system.',
    }),
    createChunk({
      chunkIndex: 2,
      isHeadingLike: true,
      textContent: '1 Introduction',
    }),
    createChunk({
      chunkIndex: 3,
      pageNumber: 2,
      textContent: 'The problem is important.',
    }),
  ]);

  assert.deepEqual(
    sections.map((section) => ({
      content: section.content,
      pageEnd: section.pageEnd,
      pageStart: section.pageStart,
      sectionType: section.sectionType,
      sectionTitle: section.sectionTitle,
    })),
    [
      {
        content: 'We propose a new system.',
        pageEnd: 1,
        pageStart: 1,
        sectionType: 'abstract',
        sectionTitle: 'Abstract',
      },
      {
        content: 'The problem is important.',
        pageEnd: 2,
        pageStart: 1,
        sectionType: 'introduction',
        sectionTitle: '1 Introduction',
      },
    ],
  );
});

test('detectSections ignores heading-like chunks that are not Abstract or Introduction', () => {
  const sections = detectSections([
    createChunk({
      chunkIndex: 0,
      isHeadingLike: true,
      textContent: 'Background and Motivation',
    }),
    createChunk({
      chunkIndex: 1,
      textContent: 'This should not be labeled as a tracked section.',
    }),
  ]);

  assert.equal(sections.length, 0);
});
