import assert from 'node:assert/strict';
import test from 'node:test';

import type { ReaderAnnotationRect } from '../../../src/shared/readerAnnotations';
import {
  buildPageParagraphAnchors,
  findParagraphAnchor,
  type PageParagraphAnchor,
} from '../../../src/renderer/features/reader/pdfjs/searchAnchorLayout';

const RECT: ReaderAnnotationRect = {
  height: 0.1,
  width: 0.8,
  x: 0.1,
  y: 0.1,
};

const createAnchor = (
  input: Pick<PageParagraphAnchor, 'chunkIndex' | 'pageNumber' | 'textContent'>,
): PageParagraphAnchor => {
  return {
    chunkIndex: input.chunkIndex,
    pageNumber: input.pageNumber,
    rects: [RECT],
    textContent: input.textContent,
  };
};

test('findParagraphAnchor prefers text similarity over a mismatched chunk index', () => {
  const anchors: PageParagraphAnchor[] = [
    createAnchor({
      chunkIndex: 0,
      pageNumber: 5,
      textContent: 'Architecture overview and baseline configuration.',
    }),
    createAnchor({
      chunkIndex: 1,
      pageNumber: 5,
      textContent: 'CIM support is explained in the coherence controller.',
    }),
  ];

  const matchedAnchor = findParagraphAnchor({
    anchorText: 'CIM support is explained in the coherence controller',
    anchors,
    chunkIndex: 0,
  });

  assert.equal(
    matchedAnchor?.textContent,
    'CIM support is explained in the coherence controller.',
  );
});

test('findParagraphAnchor does not highlight an unrelated paragraph by chunk index alone', () => {
  const anchors: PageParagraphAnchor[] = [
    createAnchor({
      chunkIndex: 0,
      pageNumber: 5,
      textContent: 'Architecture overview and baseline configuration.',
    }),
    createAnchor({
      chunkIndex: 1,
      pageNumber: 5,
      textContent: 'Projection details and runtime scheduling decisions.',
    }),
  ];

  const matchedAnchor = findParagraphAnchor({
    anchorText: 'CIM support appears in the memory controller.',
    anchors,
    chunkIndex: 0,
  });

  assert.equal(matchedAnchor, null);
});

test('findParagraphAnchor matches a contiguous snippet against a longer paragraph', () => {
  const anchors: PageParagraphAnchor[] = [
    createAnchor({
      chunkIndex: 4,
      pageNumber: 3,
      textContent:
        'By introducing a post-rescaling method, an overflow-detected SoftMax unit (OD-SFU) is implemented for fully pipelined operation with parallel MLM operations in CIM array.',
    }),
    createAnchor({
      chunkIndex: 5,
      pageNumber: 3,
      textContent:
        'The standard dataflow processes Q in the first loop and CKV tiles in the second loop.',
    }),
  ];

  const matchedAnchor = findParagraphAnchor({
    anchorText:
      'overflow-detected SoftMax unit (OD-SFU) is implemented for fully pipelined',
    anchors,
    chunkIndex: 99,
  });

  assert.equal(
    matchedAnchor?.textContent,
    'By introducing a post-rescaling method, an overflow-detected SoftMax unit (OD-SFU) is implemented for fully pipelined operation with parallel MLM operations in CIM array.',
  );
});

test('buildPageParagraphAnchors converts PDF-space text coordinates into page-space highlights', async () => {
  const anchors = await buildPageParagraphAnchors({
    page: {
      getTextContent: async () => ({
        items: [
          {
            height: 12,
            str: 'CIM support is',
            transform: [12, 0, 0, 12, 40, 668],
            width: 90,
          },
          {
            height: 12,
            str: 'explained in the coherence controller.',
            transform: [12, 0, 0, 12, 145, 668],
            width: 235,
          },
          {
            height: 12,
            str: 'The scheduler coordinates memory and compute.',
            transform: [12, 0, 0, 12, 40, 650],
            width: 260,
          },
        ],
      }),
    },
    pageHeight: 800,
    pageNumber: 2,
    pageWidth: 600,
  });

  assert.equal(anchors.length, 1);
  assert.equal(
    anchors[0]?.textContent,
    'CIM support is explained in the coherence controller. The scheduler coordinates memory and compute.',
  );
  assert.equal(anchors[0]?.rects.length, 2);
  assert.ok(Math.abs((anchors[0]?.rects[0]?.y ?? 0) - 0.15) < 1e-9);
  assert.ok(Math.abs((anchors[0]?.rects[1]?.y ?? 0) - 0.1725) < 1e-9);
});

test('findParagraphAnchor narrows a mixed paragraph anchor down to the matching line window', () => {
  const firstRect: ReaderAnnotationRect = {
    height: 0.012,
    width: 0.6,
    x: 0.03,
    y: 0.62,
  };
  const secondRect: ReaderAnnotationRect = {
    height: 0.012,
    width: 0.45,
    x: 0.03,
    y: 0.654,
  };
  const thirdRect: ReaderAnnotationRect = {
    height: 0.012,
    width: 0.7,
    x: 0.03,
    y: 0.69,
  };
  const anchors: PageParagraphAnchor[] = [
    {
      chunkIndex: 5,
      lineTexts: [
        'dynamic KV growth, respectively.',
        'is eliminated; By introducing a post-rescaling method, an overflow-',
        'detected SoftMax unit (OD-SFU) is implemented for fully pipelined',
        'operation with parallel MLM operations in CIM array.',
      ],
      pageNumber: 3,
      rects: [firstRect, secondRect, thirdRect, RECT],
      textContent:
        'dynamic KV growth, respectively. is eliminated; By introducing a post-rescaling method, an overflow- detected SoftMax unit (OD-SFU) is implemented for fully pipelined operation with parallel MLM operations in CIM array.',
    },
  ];

  const matchedAnchor = findParagraphAnchor({
    anchorText:
      'overflow-detected SoftMax unit (OD-SFU) is implemented for fully pipelined',
    anchors,
    chunkIndex: 5,
  });

  assert.deepEqual(matchedAnchor?.rects, [secondRect, thirdRect]);
  assert.equal(
    matchedAnchor?.textContent,
    'is eliminated; By introducing a post-rescaling method, an overflow- detected SoftMax unit (OD-SFU) is implemented for fully pipelined',
  );
});

test('buildPageParagraphAnchors keeps left and right column rows separate even when their gap is narrow', async () => {
  const anchors = await buildPageParagraphAnchors({
    page: {
      getTextContent: async () => ({
        items: [
          {
            height: 12,
            str: 'dynamic KV growth, respectively.',
            transform: [12, 0, 0, 12, 18, 668],
            width: 282,
          },
          {
            height: 12,
            str: 'The tiled CKV data stays stationary in CIM.',
            transform: [12, 0, 0, 12, 18, 650],
            width: 220,
          },
          {
            height: 12,
            str: 'detected SoftMax unit (OD-SFU) is implemented for fully pipelined',
            transform: [12, 0, 0, 12, 315, 668],
            width: 278,
          },
          {
            height: 12,
            str: 'operation with parallel MLM operations in CIM array.',
            transform: [12, 0, 0, 12, 315, 650],
            width: 250,
          },
        ],
      }),
    },
    pageHeight: 800,
    pageNumber: 3,
    pageWidth: 612,
  });

  const matchedAnchor = findParagraphAnchor({
    anchorText:
      'detected SoftMax unit (OD-SFU) is implemented for fully pipelined',
    anchors,
    chunkIndex: null,
  });

  assert.equal(
    matchedAnchor?.textContent,
    'detected SoftMax unit (OD-SFU) is implemented for fully pipelined',
  );
  assert.equal(matchedAnchor?.rects.length, 1);
});

test('buildPageParagraphAnchors and findParagraphAnchor prefer the left-column paragraph for a mixed two-column snippet', async () => {
  const anchors = await buildPageParagraphAnchors({
    page: {
      getTextContent: async () => ({
        items: [
          {
            height: 12,
            str: 'This work proposes a D',
            transform: [12, 0, 0, 12, 37.92, 376.08],
            width: 106.22,
          },
          {
            height: 8,
            str: '2',
            transform: [8, 0, 0, 8, 144.6, 379.8],
            width: 4.1,
          },
          {
            height: 12,
            str: 'CIM macro, aiming at accelerating',
            transform: [12, 0, 0, 12, 147.36, 376.08],
            width: 149.69,
          },
          {
            height: 12,
            str: 'mismatch from CIM updates and non-linear operations, CIM-friendly',
            transform: [12, 0, 0, 12, 315, 377.4],
            width: 278.86,
          },
          {
            height: 12,
            str: 'FlashMLA-based LLM decoding in Digital CIM (Fig. 3). The macro',
            transform: [12, 0, 0, 12, 18, 365.16],
            width: 278.96,
          },
          {
            height: 12,
            str: 'operations can proceed with retained CKV tiles in the DCIM array.',
            transform: [12, 0, 0, 12, 315, 365.16],
            width: 260,
          },
        ],
      }),
    },
    pageHeight: 792,
    pageNumber: 2,
    pageWidth: 612,
  });

  const matchedAnchor = findParagraphAnchor({
    anchorText:
      'This work proposes a D2CIM macro, aiming at accelerating mismatch from CIM updates and non-linear operations, CIM',
    anchors,
    chunkIndex: 1,
  });

  assert.equal(
    matchedAnchor?.textContent,
    'This work proposes a D2CIM macro, aiming at accelerating FlashMLA-based LLM decoding in Digital CIM (Fig. 3). The macro',
  );
  assert.equal(matchedAnchor?.rects.length, 2);
});
