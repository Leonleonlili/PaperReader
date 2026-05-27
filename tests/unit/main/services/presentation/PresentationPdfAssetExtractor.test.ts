import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createPresentationPdfAssetExtractor } from '../../../../../src/main/services/presentation/PresentationPdfAssetExtractor';

const createTempDirectory = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-presentation-pdf-assets-'));
};

const EXPECTED_RENDER_SCALE = 6;
const LEGACY_TEST_RENDER_SCALE = 1.8;
const PDF_PAGE_WIDTH = 612;
const toExpectedRenderPixels = (value: number): number =>
  value * (EXPECTED_RENDER_SCALE / LEGACY_TEST_RENDER_SCALE);

test('PresentationPdfAssetExtractor renders a caption-near PDF page crop to PNG', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const renderCalls: unknown[] = [];
    const drawImageCalls: unknown[] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Figure 2: Overview of the Flash-MLA decoding pipeline.',
                    transform: [12, 0, 0, 12, 72, 164],
                    width: 280,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: (input: unknown) => {
                renderCalls.push(input);

                return {
                  promise: Promise.resolve(),
                };
              },
            }),
            numPages: 3,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-2',
      caption: 'Figure 2: Overview of the Flash-MLA decoding pipeline.',
      kind: 'paper-figure',
      pageNumber: 2,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    assert.match(result.filePath, /paper-1-figure-2\.png$/);
    assert.match(readFileSync(result.filePath, 'utf8'), /^png \d+x\d+$/);
    assert.equal(renderCalls.length, 1);
    assert.equal(drawImageCalls.length, 1);
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor renders PDF crops at presentation-quality resolution', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const renderedViewportWidths: number[] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: () => undefined,
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Fig. 2 Proposed design challenges.',
                    transform: [12, 0, 0, 12, 72, 164],
                    width: 220,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: ({ viewport }: { viewport: { width: number } }) => {
                renderedViewportWidths.push(viewport.width);

                return {
                  promise: Promise.resolve(),
                };
              },
            }),
            numPages: 1,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    await extractor.extractAsset({
      assetId: 'paper-1:figure-2',
      caption: 'Fig. 2 Proposed design challenges.',
      kind: 'paper-figure',
      pageNumber: 1,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(
      (renderedViewportWidths[0] ?? 0) >= 3600,
      `Expected rendered page width to be at least 3600px, got ${renderedViewportWidths[0]}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor compacts oversized internal white bands in source crops', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    let createCanvasCallCount = 0;
    let cropCanvasHeight = 0;

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => {
        createCanvasCallCount += 1;
        const callIndex = createCanvasCallCount;

        if (callIndex === 2) {
          cropCanvasHeight = height;
        }

        return {
          getContext: () => ({
            drawImage: () => undefined,
            fillRect: () => undefined,
            getImageData:
              callIndex === 2
                ? () => {
                    const data = new Uint8ClampedArray(width * height * 4);
                    const bandTop = Math.floor(height * 0.36);
                    const bandBottom = Math.floor(height * 0.62);

                    for (let y = 0; y < height; y += 1) {
                      for (let x = 0; x < width; x += 1) {
                        const offset = (y * width + x) * 4;
                        const isWhiteBand = y >= bandTop && y <= bandBottom;
                        data[offset] = isWhiteBand ? 255 : 40;
                        data[offset + 1] = isWhiteBand ? 255 : 90;
                        data[offset + 2] = isWhiteBand ? 255 : 180;
                        data[offset + 3] = 255;
                      }
                    }

                    return { data, height, width };
                  }
                : undefined,
          }),
          height,
          toBuffer: () => Buffer.from(`png ${width}x${height}`),
          width,
        };
      },
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Fig. 2 Proposed design challenges.',
                    transform: [12, 0, 0, 12, 72, 164],
                    width: 220,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 1,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-2',
      caption: 'Fig. 2 Proposed design challenges.',
      kind: 'paper-figure',
      pageNumber: 1,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const output = readFileSync(result.filePath, 'utf8');
    const outputHeight = Number(output.match(/x(\d+)$/)?.[1] ?? '0');

    assert.ok(cropCanvasHeight > 0);
    assert.ok(
      outputHeight < cropCanvasHeight,
      `Expected compacted crop height to be less than ${cropCanvasHeight}, got ${outputHeight}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor coerces non-string canvas text during PDF render', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const renderedTextValues: unknown[] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: () => undefined,
          fillRect: () => undefined,
          fillText: (value: unknown) => {
            if (typeof value !== 'string') {
              throw new Error('Value is none of these types `String`, `Path`,');
            }

            renderedTextValues.push(value);
          },
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Figure 2: Overview.',
                    transform: [12, 0, 0, 12, 72, 164],
                    width: 180,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: ({ canvasContext }: { canvasContext: { fillText: (value: unknown) => void } }) => ({
                promise: Promise.resolve(canvasContext.fillText(undefined)),
              }),
            }),
            numPages: 3,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-2',
      caption: 'Figure 2: Overview.',
      kind: 'paper-figure',
      pageNumber: 2,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    assert.deepEqual(renderedTextValues, ['']);
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor tolerates incompatible canvas path fills during PDF render', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const fillCalls: string[] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: () => undefined,
          fill: (path?: unknown) => {
            if (path !== undefined) {
              throw new Error('Value is none of these types `String`, `Path`,');
            }

            fillCalls.push('fallback-fill');
          },
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Figure 10. Die breakdown.',
                    transform: [12, 0, 0, 12, 72, 164],
                    width: 180,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: ({ canvasContext }: { canvasContext: { fill: (path?: unknown) => void } }) => ({
                promise: Promise.resolve(canvasContext.fill({ incompatiblePath: true })),
              }),
            }),
            numPages: 4,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-10',
      caption: 'Figure 10. Die breakdown.',
      kind: 'paper-figure',
      pageNumber: 4,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    assert.deepEqual(fillCalls, ['fallback-fill']);
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor provides render-safe PDF.js internal canvas contexts', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const internalFillCalls: string[] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: () => undefined,
          fill: (path?: unknown) => {
            if (path !== undefined) {
              throw new Error('Value is none of these types `String`, `Path`,');
            }

            internalFillCalls.push('fallback-fill');
          },
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: (source) => {
          const sourceWithCanvasFactory = source as typeof source & {
            CanvasFactory?: new (options: { enableHWA?: boolean }) => {
              create: (width: number, height: number) => {
                canvas: { height: number; width: number };
                context: { fill: (path?: unknown) => void };
              };
              destroy: (canvasAndContext: {
                canvas: { height: number; width: number } | null;
                context: unknown;
              }) => void;
              reset: (
                canvasAndContext: {
                  canvas: { height: number; width: number };
                },
                width: number,
                height: number,
              ) => void;
            };
          };

          assert.equal(typeof sourceWithCanvasFactory.CanvasFactory, 'function');

          const canvasFactory = new sourceWithCanvasFactory.CanvasFactory({
            enableHWA: false,
          });
          const internalCanvas = canvasFactory.create(20, 12);

          internalCanvas.context.fill({ incompatiblePath: true });
          canvasFactory.reset(internalCanvas, 12, 8);
          assert.equal(internalCanvas.canvas.width, 12);
          assert.equal(internalCanvas.canvas.height, 8);
          canvasFactory.destroy(internalCanvas);

          return {
            promise: Promise.resolve({
              destroy: () => undefined,
              getPage: async () => ({
                getTextContent: async () => ({
                  items: [
                    {
                      height: 12,
                      str: 'Figure 8. Internal canvas compatibility.',
                      transform: [12, 0, 0, 12, 72, 164],
                      width: 180,
                    },
                  ],
                }),
                getViewport: ({ scale }: { scale: number }) => ({
                  height: 792 * scale,
                  width: 612 * scale,
                }),
                render: () => ({
                  promise: Promise.resolve(),
                }),
              }),
              numPages: 8,
            }),
          };
        },
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-8',
      caption: 'Figure 8. Internal canvas compatibility.',
      kind: 'paper-figure',
      pageNumber: 8,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    assert.deepEqual(internalFillCalls, ['fallback-fill']);
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor tolerates incompatible canvas path strokes during PDF render', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const strokeCalls: string[] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: () => undefined,
          fillRect: () => undefined,
          stroke: (path?: unknown) => {
            if (path !== undefined) {
              throw new Error('Failed to recover `Path` type from napi value');
            }

            strokeCalls.push('fallback-stroke');
          },
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Figure 3. Stroke fallback.',
                    transform: [12, 0, 0, 12, 72, 164],
                    width: 180,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: ({ canvasContext }: { canvasContext: { stroke: (path?: unknown) => void } }) => ({
                promise: Promise.resolve(canvasContext.stroke({ incompatiblePath: true })),
              }),
            }),
            numPages: 4,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-3',
      caption: 'Figure 3. Stroke fallback.',
      kind: 'paper-figure',
      pageNumber: 3,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    assert.deepEqual(strokeCalls, ['fallback-stroke']);
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor crops the caption column instead of the whole PDF page', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const drawImageCalls: unknown[][] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Fig. 10 Die micrograph, improvement analysis, and summary table.',
                    transform: [12, 0, 0, 12, 340, 420],
                    width: 240,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 4,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-10',
      caption: 'Fig. 10 Die micrograph, improvement analysis, and summary table.',
      kind: 'paper-figure',
      pageNumber: 4,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const cropDrawCall = drawImageCalls[0];
    assert.ok(cropDrawCall);
    const [, sourceX, , sourceWidth] = cropDrawCall;

    assert.equal(typeof sourceX, 'number');
    assert.equal(typeof sourceWidth, 'number');
    assert.ok(
      sourceX > PDF_PAGE_WIDTH * EXPECTED_RENDER_SCALE * 0.45,
      `Expected right-column crop, got sourceX=${sourceX}`,
    );
    assert.ok(
      sourceWidth < PDF_PAGE_WIDTH * EXPECTED_RENDER_SCALE * 0.5,
      `Expected narrower-than-page crop, got sourceWidth=${sourceWidth}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor matches split caption lines before body references', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const drawImageCalls: unknown[][] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'As shown in Fig. 8, the optimized dataflow reduces traffic.',
                    transform: [12, 0, 0, 12, 72, 650],
                    width: 280,
                  },
                  {
                    height: 12,
                    str: 'diagram label inside the real figure',
                    transform: [12, 0, 0, 12, 360, 500],
                    width: 180,
                  },
                  {
                    height: 12,
                    str: 'Fig. ',
                    transform: [12, 0, 0, 12, 340, 420],
                    width: 24,
                  },
                  {
                    height: 12,
                    str: '8 ',
                    transform: [12, 0, 0, 12, 365, 420],
                    width: 8,
                  },
                  {
                    height: 12,
                    str: 'Dataflow optimization for SoftMax post-rescaling.',
                    transform: [12, 0, 0, 12, 378, 420],
                    width: 220,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 3,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-8',
      caption: 'Fig. 8 Dataflow optimization for SoftMax post-rescaling.',
      kind: 'paper-figure',
      pageNumber: 3,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const cropDrawCall = drawImageCalls[0];
    assert.ok(cropDrawCall);
    const [, sourceX, sourceY] = cropDrawCall;

    assert.equal(typeof sourceX, 'number');
    assert.equal(typeof sourceY, 'number');
    assert.ok(
      sourceX > PDF_PAGE_WIDTH * EXPECTED_RENDER_SCALE * 0.45,
      `Expected right-column crop from split caption, got sourceX=${sourceX}`,
    );
    assert.ok(
      sourceY > 400,
      `Expected crop near the real caption, got sourceY=${sourceY}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor avoids unrelated text above the figure cluster', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const drawImageCalls: unknown[][] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Paper title that should not be included',
                    transform: [12, 0, 0, 12, 340, 685],
                    width: 220,
                  },
                  {
                    height: 12,
                    str: 'Large Language Model Inference',
                    transform: [12, 0, 0, 12, 340, 496],
                    width: 220,
                  },
                  {
                    height: 12,
                    str: 'Fig. 1 Illustration of LLM inference and the bottleneck.',
                    transform: [12, 0, 0, 12, 340, 419],
                    width: 240,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 1,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-1',
      caption: 'Fig. 1 Illustration of LLM inference and the bottleneck.',
      kind: 'paper-figure',
      pageNumber: 1,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const cropDrawCall = drawImageCalls[0];
    assert.ok(cropDrawCall);
    const [, , sourceY] = cropDrawCall;

    assert.equal(typeof sourceY, 'number');
    assert.ok(
      sourceY > 400,
      `Expected crop to start near the figure cluster, got sourceY=${sourceY}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor keeps same-baseline text from the opposite column out of caption bounds', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const drawImageCalls: unknown[][] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Fig. 3 Architecture overview of proposed D2CIM.',
                    transform: [12, 0, 0, 12, 18, 500],
                    width: 210,
                  },
                  {
                    height: 12,
                    str: 'SoftMax operation in D2CIM macro to enable attention flow.',
                    transform: [12, 0, 0, 12, 330, 500],
                    width: 260,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 2,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-3',
      caption: 'Fig. 3 Architecture overview of proposed D2CIM.',
      kind: 'paper-figure',
      pageNumber: 2,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const cropDrawCall = drawImageCalls[0];
    assert.ok(cropDrawCall);
    const [, , , sourceWidth] = cropDrawCall;

    assert.equal(typeof sourceWidth, 'number');
    assert.ok(
      sourceWidth < PDF_PAGE_WIDTH * EXPECTED_RENDER_SCALE * 0.5,
      `Expected a single-column crop, got sourceWidth=${sourceWidth}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor searches nearby pages when the requested page only has a body reference', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const requestedPages: number[] = [];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: () => undefined,
          fillRect: () => undefined,
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async (pageNumber: number) => {
              requestedPages.push(pageNumber);

              return {
                getTextContent: async () => ({
                  items:
                    pageNumber === 2
                      ? [
                          {
                            height: 12,
                            str: 'Fig. 5 illustrates the fully pipelined MMs computation with the hybrid AT-ACC MAC circuit.',
                            transform: [12, 0, 0, 12, 340, 470],
                            width: 260,
                          },
                        ]
                      : [
                          {
                            height: 12,
                            str: 'Fig. 5 Fully pipelined MMs with the hybrid AT-ACC MAC circuit for LoRA and dynamic KV workloads.',
                            transform: [12, 0, 0, 12, 18, 540],
                            width: 280,
                          },
                        ],
                }),
                getViewport: ({ scale }: { scale: number }) => ({
                  height: 792 * scale,
                  width: 612 * scale,
                }),
                render: () => ({
                  promise: Promise.resolve(),
                }),
              };
            },
            numPages: 3,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-5',
      caption:
        'Fig. 5 illustrates the fully pipelined MMs computation with the hybrid AT-ACC MAC circuit.',
      kind: 'paper-figure',
      pageNumber: 2,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    assert.deepEqual(requestedPages, [2, 3, 1]);
    assert.equal((result as { pageNumber?: number }).pageNumber, 3);
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor tightens figure crops to rendered visual ink bounds', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const drawImageCalls: unknown[][] = [];
    const visualBounds = {
      bottom: toExpectedRenderPixels(650),
      left: toExpectedRenderPixels(170),
      right: toExpectedRenderPixels(360),
      top: toExpectedRenderPixels(330),
    };

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
          getImageData: (sx: number, sy: number, sw: number, sh: number) => {
            const data = new Uint8ClampedArray(sw * sh * 4);

            for (let y = 0; y < sh; y += 1) {
              for (let x = 0; x < sw; x += 1) {
                const globalX = sx + x;
                const globalY = sy + y;
                const offset = (y * sw + x) * 4;
                const isVisualInk =
                  globalX >= visualBounds.left &&
                  globalX <= visualBounds.right &&
                  globalY >= visualBounds.top &&
                  globalY <= visualBounds.bottom;

                data[offset] = isVisualInk ? 20 : 255;
                data[offset + 1] = isVisualInk ? 80 : 255;
                data[offset + 2] = isVisualInk ? 160 : 255;
                data[offset + 3] = 255;
              }
            }

            return { data, height: sh, width: sw };
          },
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Fig. 4 Three design solutions for implementing FlashMLA-based LLM decoding.',
                    transform: [12, 0, 0, 12, 18, 335],
                    width: 260,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 2,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-4',
      caption: 'Fig. 4 Three design solutions for implementing FlashMLA-based LLM decoding.',
      kind: 'paper-figure',
      pageNumber: 2,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const cropDrawCall = drawImageCalls[0];
    assert.ok(cropDrawCall);
    const [, sourceX, , sourceWidth] = cropDrawCall;

    assert.equal(typeof sourceX, 'number');
    assert.equal(typeof sourceWidth, 'number');
    assert.ok(
      sourceX > toExpectedRenderPixels(120),
      `Expected crop to move toward visual ink, got ${sourceX}`,
    );
    assert.ok(
      sourceWidth < toExpectedRenderPixels(260),
      `Expected crop width near visual ink bounds, got ${sourceWidth}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor does not merge the previous figure above an intervening caption', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const drawImageCalls: unknown[][] = [];
    const inkBounds = [
      {
        bottom: toExpectedRenderPixels(230),
        left: toExpectedRenderPixels(170),
        right: toExpectedRenderPixels(360),
        top: toExpectedRenderPixels(80),
      },
      {
        bottom: toExpectedRenderPixels(258),
        left: toExpectedRenderPixels(170),
        right: toExpectedRenderPixels(360),
        top: toExpectedRenderPixels(242),
      },
      {
        bottom: toExpectedRenderPixels(520),
        left: toExpectedRenderPixels(170),
        right: toExpectedRenderPixels(360),
        top: toExpectedRenderPixels(264),
      },
    ];

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
          getImageData: (sx: number, sy: number, sw: number, sh: number) => {
            const data = new Uint8ClampedArray(sw * sh * 4);

            for (let y = 0; y < sh; y += 1) {
              for (let x = 0; x < sw; x += 1) {
                const globalX = sx + x;
                const globalY = sy + y;
                const offset = (y * sw + x) * 4;
                const isInk = inkBounds.some(
                  (bounds) =>
                    globalX >= bounds.left &&
                    globalX <= bounds.right &&
                    globalY >= bounds.top &&
                    globalY <= bounds.bottom,
                );

                data[offset] = isInk ? 30 : 255;
                data[offset + 1] = isInk ? 90 : 255;
                data[offset + 2] = isInk ? 170 : 255;
                data[offset + 3] = 255;
              }
            }

            return { data, height: sh, width: sw };
          },
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Fig. 1 Earlier figure caption.',
                    transform: [12, 0, 0, 12, 72, 657],
                    width: 180,
                  },
                  {
                    height: 12,
                    str: 'Fig. 2 Proposed design challenges.',
                    transform: [12, 0, 0, 12, 72, 335],
                    width: 190,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 1,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-2',
      caption: 'Fig. 2 Proposed design challenges.',
      kind: 'paper-figure',
      pageNumber: 1,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const cropDrawCall = drawImageCalls[0];
    assert.ok(cropDrawCall);
    const [, , sourceY] = cropDrawCall;

    assert.equal(typeof sourceY, 'number');
    assert.ok(
      sourceY > toExpectedRenderPixels(250),
      `Expected crop to start below the previous caption, got ${sourceY}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor allows figure ink that extends into the page margin', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const drawImageCalls: unknown[][] = [];
    const visualBounds = {
      bottom: toExpectedRenderPixels(520),
      left: toExpectedRenderPixels(24),
      right: toExpectedRenderPixels(360),
      top: toExpectedRenderPixels(250),
    };

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
          getImageData: (sx: number, sy: number, sw: number, sh: number) => {
            const data = new Uint8ClampedArray(sw * sh * 4);

            for (let y = 0; y < sh; y += 1) {
              for (let x = 0; x < sw; x += 1) {
                const globalX = sx + x;
                const globalY = sy + y;
                const offset = (y * sw + x) * 4;
                const isInk =
                  globalX >= visualBounds.left &&
                  globalX <= visualBounds.right &&
                  globalY >= visualBounds.top &&
                  globalY <= visualBounds.bottom;

                data[offset] = isInk ? 30 : 255;
                data[offset + 1] = isInk ? 90 : 255;
                data[offset + 2] = isInk ? 170 : 255;
                data[offset + 3] = 255;
              }
            }

            return { data, height: sh, width: sw };
          },
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Fig. 3 Architecture overview of proposed D2CIM.',
                    transform: [12, 0, 0, 12, 18, 335],
                    width: 220,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 1,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-3',
      caption: 'Fig. 3 Architecture overview of proposed D2CIM.',
      kind: 'paper-figure',
      pageNumber: 1,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const cropDrawCall = drawImageCalls[0];
    assert.ok(cropDrawCall);
    const [, sourceX] = cropDrawCall;

    assert.equal(typeof sourceX, 'number');
    assert.ok(
      sourceX < toExpectedRenderPixels(50),
      `Expected crop to include margin ink, got ${sourceX}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});

test('PresentationPdfAssetExtractor includes the figure caption below the visual crop', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const pdfPath = join(tempDirectory, 'paper.pdf');
    const outputDirectory = join(tempDirectory, 'assets');
    const drawImageCalls: unknown[][] = [];
    const visualBounds = {
      bottom: toExpectedRenderPixels(520),
      left: toExpectedRenderPixels(110),
      right: toExpectedRenderPixels(390),
      top: toExpectedRenderPixels(250),
    };

    writeFileSync(pdfPath, '%PDF-1.7 fake');

    const extractor = createPresentationPdfAssetExtractor({
      createCanvas: (width, height) => ({
        getContext: () => ({
          drawImage: (...args: unknown[]) => {
            drawImageCalls.push(args);
          },
          fillRect: () => undefined,
          getImageData: (sx: number, sy: number, sw: number, sh: number) => {
            const data = new Uint8ClampedArray(sw * sh * 4);

            for (let y = 0; y < sh; y += 1) {
              for (let x = 0; x < sw; x += 1) {
                const globalX = sx + x;
                const globalY = sy + y;
                const offset = (y * sw + x) * 4;
                const isInk =
                  globalX >= visualBounds.left &&
                  globalX <= visualBounds.right &&
                  globalY >= visualBounds.top &&
                  globalY <= visualBounds.bottom;

                data[offset] = isInk ? 30 : 255;
                data[offset + 1] = isInk ? 90 : 255;
                data[offset + 2] = isInk ? 170 : 255;
                data[offset + 3] = 255;
              }
            }

            return { data, height: sh, width: sw };
          },
        }),
        height,
        toBuffer: () => Buffer.from(`png ${width}x${height}`),
        width,
      }),
      loadPdfJsModule: async () => ({
        getDocument: () => ({
          promise: Promise.resolve({
            destroy: () => undefined,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  {
                    height: 12,
                    str: 'Fig. 3 Architecture overview of proposed D2CIM.',
                    transform: [12, 0, 0, 12, 72, 480],
                    width: 220,
                  },
                ],
              }),
              getViewport: ({ scale }: { scale: number }) => ({
                height: 792 * scale,
                width: 612 * scale,
              }),
              render: () => ({
                promise: Promise.resolve(),
              }),
            }),
            numPages: 1,
          }),
        }),
      }),
      loadPdfJsWorkerModule: async () => ({
        WorkerMessageHandler: {},
      }),
      outputDirectory,
    });

    const result = await extractor.extractAsset({
      assetId: 'paper-1:figure-3',
      caption: 'Fig. 3 Architecture overview of proposed D2CIM.',
      kind: 'paper-figure',
      pageNumber: 1,
      paperId: 'paper-1',
      pdfPath,
    });

    assert.ok(result);
    const cropDrawCall = drawImageCalls[0];
    assert.ok(cropDrawCall);
    const [, , sourceY, , sourceHeight] = cropDrawCall;

    assert.equal(typeof sourceY, 'number');
    assert.equal(typeof sourceHeight, 'number');
    assert.ok(
      sourceY + sourceHeight > toExpectedRenderPixels(560),
      `Expected crop bottom to include caption, got ${sourceY + sourceHeight}`,
    );
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});
