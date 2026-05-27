import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import type { PresentationAssetPlanItem } from '../../../shared/presentation';

type ExtractableAssetKind = Extract<
  PresentationAssetPlanItem['kind'],
  'paper-figure' | 'paper-table'
>;

interface PdfJsTextItemLike {
  height?: number;
  str?: string;
  transform?: number[];
  width?: number;
}

interface PdfJsTextContentLike {
  items: unknown[];
}

interface PdfJsViewportLike {
  height: number;
  width: number;
}

interface PdfJsPageLike {
  getTextContent: () => Promise<PdfJsTextContentLike>;
  getViewport: (input: { scale: number }) => PdfJsViewportLike;
  render: (input: {
    canvasContext: CanvasContextLike;
    viewport: PdfJsViewportLike;
  }) => {
    promise: Promise<void>;
  };
}

interface PdfJsDocumentLike {
  destroy: () => Promise<void> | void;
  getPage: (pageNumber: number) => Promise<PdfJsPageLike>;
  numPages: number;
}

interface PdfJsLoadingTaskLike {
  promise: Promise<PdfJsDocumentLike>;
}

interface PdfJsModuleLike {
  getDocument: (source: {
    CanvasFactory?: new (options: { enableHWA?: boolean }) => PdfJsCanvasFactoryLike;
    data: Uint8Array;
    disableWorker: boolean;
  }) => PdfJsLoadingTaskLike;
}

interface PdfJsWorkerModuleLike {
  WorkerMessageHandler: unknown;
}

interface CanvasContextLike {
  drawImage?: (...args: unknown[]) => void;
  fillRect?: (x: number, y: number, width: number, height: number) => void;
  getImageData?: (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ) => {
    data: Uint8Array | Uint8ClampedArray;
    height: number;
    width: number;
  };
  [key: string]: unknown;
}

interface CanvasLike {
  getContext: (contextType: '2d') => CanvasContextLike | null;
  height: number;
  toBuffer: (mime: 'image/png') => Buffer;
  width: number;
}

interface PdfJsCanvasFactoryEntry {
  canvas: CanvasLike | null;
  context: CanvasContextLike | null;
}

interface PdfJsCanvasFactoryLike {
  create: (width: number, height: number) => PdfJsCanvasFactoryEntry;
  destroy: (canvasAndContext: PdfJsCanvasFactoryEntry) => void;
  reset: (
    canvasAndContext: PdfJsCanvasFactoryEntry,
    width: number,
    height: number,
  ) => void;
}

type GlobalPdfJsWorker = typeof globalThis & {
  pdfjsWorker?: {
    WorkerMessageHandler: unknown;
  };
};

export interface PresentationPdfAssetExtractionInput {
  assetId: string;
  caption: string | null;
  kind: ExtractableAssetKind;
  pageNumber: number | null;
  paperId: string;
  pdfPath: string | null;
}

export interface PresentationPdfAssetExtractionResult {
  filePath: string;
  pageNumber?: number;
}

export interface PresentationPdfAssetExtractor {
  extractAsset: (
    input: PresentationPdfAssetExtractionInput,
  ) => Promise<PresentationPdfAssetExtractionResult | null>;
}

const RENDER_SCALE = 6;
const CANVAS_TEXT_METHOD_NAMES = ['fillText', 'measureText', 'strokeText'] as const;
const CANVAS_PATH_METHOD_NAMES = ['clip', 'fill', 'stroke'] as const;
const requireFromHere = createRequire(__filename);

const installPdfJsWorkerModule = (workerModule: PdfJsWorkerModuleLike): void => {
  const globalWithPdfJsWorker = globalThis as GlobalPdfJsWorker;

  if (
    globalWithPdfJsWorker.pdfjsWorker?.WorkerMessageHandler ===
    workerModule.WorkerMessageHandler
  ) {
    return;
  }

  globalWithPdfJsWorker.pdfjsWorker = {
    WorkerMessageHandler: workerModule.WorkerMessageHandler,
  };
};

const isPdfJsTextItemLike = (value: unknown): value is PdfJsTextItemLike => {
  return typeof value === 'object' && value !== null && 'str' in value;
};

const coerceCanvasTextValue = (value: unknown): string => {
  if (typeof value === 'string') {
    return value;
  }

  if (value === null || value === undefined) {
    return '';
  }

  try {
    return String(value);
  } catch {
    return '';
  }
};

const isInvalidCanvasPathArgumentError = (error: unknown): boolean => {
  return (
    error instanceof Error &&
    (/Value is none of these types [`']?String[`']?, [`']?Path[`']?/i.test(
      error.message,
    ) ||
      /Failed to recover [`']?Path[`']? type from napi value/i.test(
        error.message,
      ))
  );
};

const createRenderSafeCanvasContext = (
  context: CanvasContextLike,
): CanvasContextLike => {
  return new Proxy(context, {
    get(target, property, receiver) {
      if (
        CANVAS_TEXT_METHOD_NAMES.some((methodName) => methodName === property)
      ) {
        const canvasTextMethod = Reflect.get(target, property, receiver);

        if (typeof canvasTextMethod === 'function') {
          return (value: unknown, ...args: unknown[]) =>
            canvasTextMethod.call(target, coerceCanvasTextValue(value), ...args);
        }
      }

      if (
        CANVAS_PATH_METHOD_NAMES.some((methodName) => methodName === property)
      ) {
        const canvasPathMethod = Reflect.get(target, property, receiver);

        if (typeof canvasPathMethod === 'function') {
          return (...args: unknown[]) => {
            try {
              return canvasPathMethod.call(target, ...args);
            } catch (error) {
              if (args.length > 0 && isInvalidCanvasPathArgumentError(error)) {
                return canvasPathMethod.call(target);
              }

              throw error;
            }
          };
        }
      }

      const value = Reflect.get(target, property, receiver);

      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, property, value, receiver) {
      return Reflect.set(target, property, value, receiver);
    },
  });
};

const isPromiseLike = <T>(
  value: T | Promise<T>,
): value is Promise<T> => {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof (value as { then?: unknown }).then === 'function'
  );
};

const assertValidCanvasSize = (width: number, height: number): void => {
  if (width <= 0 || height <= 0) {
    throw new Error('Invalid canvas size');
  }
};

const createRenderSafeCanvasFactory = (
  createCanvas: (width: number, height: number) => CanvasLike | Promise<CanvasLike>,
) => {
  return class RenderSafeCanvasFactory implements PdfJsCanvasFactoryLike {
    create(width: number, height: number): PdfJsCanvasFactoryEntry {
      assertValidCanvasSize(width, height);

      const canvas = createCanvas(width, height);

      if (isPromiseLike(canvas)) {
        throw new Error(
          'PDF.js internal canvas factory requires a synchronous canvas creator.',
        );
      }

      const context = canvas.getContext('2d');

      if (context === null) {
        throw new Error('Canvas 2D context is unavailable.');
      }

      return {
        canvas,
        context: createRenderSafeCanvasContext(context),
      };
    }

    reset(
      canvasAndContext: PdfJsCanvasFactoryEntry,
      width: number,
      height: number,
    ): void {
      if (canvasAndContext.canvas === null) {
        throw new Error('Canvas is not specified');
      }

      assertValidCanvasSize(width, height);
      canvasAndContext.canvas.width = width;
      canvasAndContext.canvas.height = height;
    }

    destroy(canvasAndContext: PdfJsCanvasFactoryEntry): void {
      if (canvasAndContext.canvas === null) {
        throw new Error('Canvas is not specified');
      }

      canvasAndContext.canvas.width = 0;
      canvasAndContext.canvas.height = 0;
      canvasAndContext.canvas = null;
      canvasAndContext.context = null;
    }
  };
};

const normalizeSearchText = (value: string): string => {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const buildCaptionNeedles = ({
  caption,
  kind,
}: {
  caption: string | null;
  kind: ExtractableAssetKind;
}): string[] => {
  const fallbackPrefix = kind === 'paper-figure' ? 'figure' : 'table';
  const normalizedCaption = normalizeSearchText(caption ?? '');
  const labelMatch = normalizedCaption.match(/\b(?:fig(?:ure)?|table)\s+([0-9]+[a-z]?)\b/i);
  const needles = [
    labelMatch === null ? null : `${fallbackPrefix} ${labelMatch[1]}`,
    normalizedCaption.split(' ').slice(0, 6).join(' '),
    fallbackPrefix,
  ].filter((needle): needle is string => needle !== null && needle.length > 0);

  return Array.from(new Set(needles));
};

interface CaptionMatchArea {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

interface TextLineCandidate extends CaptionMatchArea {
  normalizedText: string;
  text: string;
}

const getTextItemArea = ({
  rawItem,
  scale,
  viewport,
}: {
  rawItem: unknown;
  scale: number;
  viewport: PdfJsViewportLike;
}): (CaptionMatchArea & { text: string }) | null => {
  if (!isPdfJsTextItemLike(rawItem) || rawItem.str?.trim().length === 0) {
    return null;
  }

  const transform = rawItem.transform ?? [0, 0, 0, 0, 0, 0];
  const baselineY = Number(transform[5] ?? 0) * scale;
  const left = Math.max(0, Number(transform[4] ?? 0) * scale);
  const itemWidth = Math.max(
    Number(rawItem.width ?? 0),
    normalizeSearchText(rawItem.str ?? '').length * 4,
  ) * scale;
  const itemHeight =
    Math.max(
      Number(rawItem.height ?? 0),
      Math.abs(Number(transform[3] ?? 0)),
      10,
    ) * scale;
  const top = Math.max(0, viewport.height - baselineY - itemHeight);

  return {
    bottom: Math.min(viewport.height, top + itemHeight),
    left,
    right: Math.min(viewport.width, left + itemWidth),
    text: rawItem.str ?? '',
    top,
  };
};

const buildTextLineCandidates = ({
  scale,
  textContent,
  viewport,
}: {
  scale: number;
  textContent: PdfJsTextContentLike;
  viewport: PdfJsViewportLike;
}): TextLineCandidate[] => {
  const itemAreas = textContent.items
    .map((rawItem) => getTextItemArea({ rawItem, scale, viewport }))
    .filter((area): area is CaptionMatchArea & { text: string } => area !== null)
    .sort((left, right) => {
      const verticalDelta = left.top - right.top;

      return Math.abs(verticalDelta) > viewport.height * 0.004
        ? verticalDelta
        : left.left - right.left;
    });
  const lineTolerance = viewport.height * 0.006;
  const lines: Array<Array<CaptionMatchArea & { text: string }>> = [];

  for (const area of itemAreas) {
    const centerY = (area.top + area.bottom) / 2;
    const existingLine = lines.find((line) => {
      const reference = line[0];

      if (reference === undefined) {
        return false;
      }

      const referenceCenterY = (reference.top + reference.bottom) / 2;

      return Math.abs(centerY - referenceCenterY) <= lineTolerance;
    });

    if (existingLine === undefined) {
      lines.push([area]);
    } else {
      existingLine.push(area);
    }
  }

  const lineSegmentGap = viewport.width * 0.02;

  return lines.flatMap((line) => {
    const sortedLine = [...line].sort((left, right) => left.left - right.left);

    const segments: Array<Array<CaptionMatchArea & { text: string }>> = [];
    let currentSegment: Array<CaptionMatchArea & { text: string }> = [];

    for (const area of sortedLine) {
      const previousArea = currentSegment[currentSegment.length - 1];

      if (
        previousArea !== undefined &&
        area.left - previousArea.right > lineSegmentGap
      ) {
        segments.push(currentSegment);
        currentSegment = [];
      }

      currentSegment.push(area);
    }

    if (currentSegment.length > 0) {
      segments.push(currentSegment);
    }

    return segments.map((segment) => {
      const text = segment.map((area) => area.text).join('');

      return {
        bottom: Math.max(...segment.map((area) => area.bottom)),
        left: Math.min(...segment.map((area) => area.left)),
        normalizedText: normalizeSearchText(text),
        right: Math.max(...segment.map((area) => area.right)),
        text,
        top: Math.min(...segment.map((area) => area.top)),
      };
    });
  });
};

const getCaptionLabelVariants = ({
  caption,
  kind,
}: {
  caption: string | null;
  kind: ExtractableAssetKind;
}): string[] => {
  const normalizedCaption = normalizeSearchText(caption ?? '');
  const labelMatch = normalizedCaption.match(/\b(?:fig(?:ure)?|table)\s+([0-9]+[a-z]?)\b/i);

  if (labelMatch === null) {
    return [];
  }

  const labelNumber = labelMatch[1];

  return kind === 'paper-table'
    ? [`table ${labelNumber}`]
    : [`fig ${labelNumber}`, `figure ${labelNumber}`];
};

interface CaptionAreaCandidate extends CaptionMatchArea {
  matchRank: number;
  normalizedText: string;
  referencePenalty: number;
  text: string;
}

interface CropArea {
  height: number;
  width: number;
  x: number;
  y: number;
}

interface HorizontalBand {
  end: number;
  start: number;
}

const getBodyReferencePenalty = ({
  labelVariants,
  normalizedText,
}: {
  labelVariants: string[];
  normalizedText: string;
}): number => {
  const matchingLabel = labelVariants.find((label) =>
    normalizedText.startsWith(label),
  );

  if (matchingLabel === undefined) {
    return 0;
  }

  const afterLabel = normalizedText.slice(matchingLabel.length).trim();

  return /^(?:illustrates?|presents?|shows?|shown|depicts?|demonstrates?|describes?|compares?|is|are)\b/.test(
    afterLabel,
  )
    ? 80
    : 0;
};

const toCaptionAreaCandidate = ({
  labelVariants,
  line,
  matchRank,
}: {
  labelVariants: string[];
  line: TextLineCandidate;
  matchRank: number;
}): CaptionAreaCandidate => ({
  bottom: line.bottom,
  left: line.left,
  matchRank,
  normalizedText: line.normalizedText,
  referencePenalty: getBodyReferencePenalty({
    labelVariants,
    normalizedText: line.normalizedText,
  }),
  right: line.right,
  text: line.text,
  top: line.top,
});

const findCaptionAreaCandidates = ({
  caption,
  kind,
  scale,
  textContent,
  viewport,
}: {
  caption: string | null;
  kind: ExtractableAssetKind;
  scale: number;
  textContent: PdfJsTextContentLike;
  viewport: PdfJsViewportLike;
}): CaptionAreaCandidate[] => {
  const needles = buildCaptionNeedles({ caption, kind });
  const labelVariants = getCaptionLabelVariants({ caption, kind });
  const lineCandidates = buildTextLineCandidates({
    scale,
    textContent,
    viewport,
  });
  const captionPrefix = normalizeSearchText(caption ?? '')
    .split(' ')
    .slice(0, 8)
    .join(' ');

  const labelMatches = lineCandidates
    .filter((line) =>
      labelVariants.some((label) => line.normalizedText.startsWith(label)),
    )
    .map((line) =>
      toCaptionAreaCandidate({
        labelVariants,
        line,
        matchRank: 0,
      }),
    );

  if (labelMatches.length > 0) {
    return labelMatches;
  }

  const prefixMatches = lineCandidates
    .filter(
      (line) =>
        captionPrefix.length > 0 &&
        line.normalizedText.includes(captionPrefix),
    )
    .map((line) =>
      toCaptionAreaCandidate({
        labelVariants,
        line,
        matchRank: 1,
      }),
    );

  if (prefixMatches.length > 0) {
    return prefixMatches;
  }

  for (const rawItem of textContent.items) {
    if (!isPdfJsTextItemLike(rawItem)) {
      continue;
    }

    const normalizedItemText = normalizeSearchText(rawItem.str ?? '');
    const matchesCaption = needles.some((needle) =>
      normalizedItemText.includes(needle),
    );

    if (!matchesCaption) {
      continue;
    }

    const transform = rawItem.transform ?? [0, 0, 0, 0, 0, 0];
    const baselineY = Number(transform[5] ?? 0) * scale;
    const left = Math.max(0, Number(transform[4] ?? 0) * scale);
    const itemWidth = Math.max(
      Number(rawItem.width ?? 0),
      normalizedItemText.length * 4,
    ) * scale;
    const itemHeight =
      Math.max(
        Number(rawItem.height ?? 0),
        Math.abs(Number(transform[3] ?? 0)),
        10,
      ) * scale;
    const top = Math.max(0, viewport.height - baselineY - itemHeight);

    return [
      {
        bottom: Math.min(viewport.height, top + itemHeight),
        left,
        matchRank: 2,
        normalizedText: normalizedItemText,
        referencePenalty: getBodyReferencePenalty({
          labelVariants,
          normalizedText: normalizedItemText,
        }),
        right: Math.min(viewport.width, left + itemWidth),
        text: rawItem.str ?? '',
        top,
      },
    ];
  }

  return [];
};

const clampCrop = ({
  height,
  width,
  x,
  y,
}: {
  height: number;
  width: number;
  x: number;
  y: number;
}): CropArea => ({
  height: Math.max(1, Math.round(height)),
  width: Math.max(1, Math.round(width)),
  x: Math.max(0, Math.round(x)),
  y: Math.max(0, Math.round(y)),
});

const clampCropToViewport = ({
  crop,
  viewport,
}: {
  crop: CropArea;
  viewport: PdfJsViewportLike;
}): CropArea => {
  const x = Math.min(
    Math.max(0, crop.x),
    Math.max(0, Math.floor(viewport.width) - 1),
  );
  const y = Math.min(
    Math.max(0, crop.y),
    Math.max(0, Math.floor(viewport.height) - 1),
  );
  const width = Math.min(
    crop.width,
    Math.max(1, Math.floor(viewport.width) - x),
  );
  const height = Math.min(
    crop.height,
    Math.max(1, Math.floor(viewport.height) - y),
  );

  return {
    height,
    width,
    x,
    y,
  };
};

const isNearlyWhiteRow = ({
  data,
  row,
  width,
}: {
  data: Uint8Array | Uint8ClampedArray;
  row: number;
  width: number;
}): boolean => {
  let whitePixels = 0;

  for (let x = 0; x < width; x += 1) {
    const offset = (row * width + x) * 4;
    const red = data[offset] ?? 255;
    const green = data[offset + 1] ?? 255;
    const blue = data[offset + 2] ?? 255;
    const alpha = data[offset + 3] ?? 255;

    if (alpha <= 16 || (red >= 248 && green >= 248 && blue >= 248)) {
      whitePixels += 1;
    }
  }

  return whitePixels / Math.max(1, width) >= 0.985;
};

const findInternalWhiteBands = ({
  data,
  height,
  width,
}: {
  data: Uint8Array | Uint8ClampedArray;
  height: number;
  width: number;
}): HorizontalBand[] => {
  const minimumBandHeight = Math.max(4, Math.floor(height * 0.008));
  const internalTop = Math.floor(height * 0.06);
  const internalBottom = Math.ceil(height * 0.94);
  const bands: HorizontalBand[] = [];
  let activeStart: number | null = null;

  for (let y = internalTop; y < internalBottom; y += 1) {
    if (isNearlyWhiteRow({ data, row: y, width })) {
      activeStart ??= y;
      continue;
    }

    if (activeStart !== null && y - activeStart >= minimumBandHeight) {
      bands.push({ end: y - 1, start: activeStart });
    }
    activeStart = null;
  }

  if (
    activeStart !== null &&
    internalBottom - activeStart >= minimumBandHeight
  ) {
    bands.push({ end: internalBottom - 1, start: activeStart });
  }

  return bands;
};

const compactOversizedInternalWhiteBands = async ({
  canvas,
  context,
  createCanvas,
}: {
  canvas: CanvasLike;
  context: CanvasContextLike;
  createCanvas: (width: number, height: number) => CanvasLike | Promise<CanvasLike>;
}): Promise<CanvasLike> => {
  if (context.getImageData === undefined || context.drawImage === undefined) {
    return canvas;
  }

  let imageData: ReturnType<NonNullable<CanvasContextLike['getImageData']>>;

  try {
    imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return canvas;
  }

  const bands = findInternalWhiteBands({
    data: imageData.data,
    height: imageData.height,
    width: imageData.width,
  });
  const keptBandHeight = Math.max(2, Math.floor(canvas.height * 0.006));
  const removableBands = bands
    .map((band) => ({
      ...band,
      removeRows: Math.max(0, band.end - band.start + 1 - keptBandHeight),
    }))
    .filter((band) => band.removeRows > 0);

  if (removableBands.length === 0) {
    return canvas;
  }

  const compactHeight =
    canvas.height -
    removableBands.reduce((total, band) => total + band.removeRows, 0);
  const compactCanvas = await createCanvas(canvas.width, compactHeight);
  const compactContext = compactCanvas.getContext('2d');

  if (compactContext === null || compactContext.drawImage === undefined) {
    return canvas;
  }

  compactContext.fillStyle = '#ffffff';
  compactContext.fillRect?.(0, 0, compactCanvas.width, compactCanvas.height);

  let sourceY = 0;
  let targetY = 0;

  for (const band of removableBands) {
    const sourceEnd = band.start + keptBandHeight;
    const copyHeight = sourceEnd - sourceY;

    if (copyHeight > 0) {
      compactContext.drawImage(
        canvas,
        0,
        sourceY,
        canvas.width,
        copyHeight,
        0,
        targetY,
        canvas.width,
        copyHeight,
      );
      targetY += copyHeight;
    }

    sourceY = band.end + 1;
  }

  const remainingHeight = canvas.height - sourceY;

  if (remainingHeight > 0) {
    compactContext.drawImage(
      canvas,
      0,
      sourceY,
      canvas.width,
      remainingHeight,
      0,
      targetY,
      canvas.width,
      remainingHeight,
    );
  }

  return compactCanvas;
};

const getCaptionColumn = ({
  captionArea,
  viewport,
}: {
  captionArea: CaptionMatchArea | null;
  viewport: PdfJsViewportLike;
}): {
  width: number;
  x: number;
} => {
  const pageMargin = viewport.width * 0.06;
  const columnGap = viewport.width * 0.04;
  const halfWidth = (viewport.width - pageMargin * 2 - columnGap) / 2;

  if (captionArea === null) {
    return {
      width: viewport.width - pageMargin * 2,
      x: pageMargin,
    };
  }

  const captionCenter = (captionArea.left + captionArea.right) / 2;

  if (captionCenter < viewport.width * 0.45) {
    return {
      width: halfWidth,
      x: pageMargin,
    };
  }

  if (captionCenter > viewport.width * 0.55) {
    return {
      width: halfWidth,
      x: pageMargin + halfWidth + columnGap,
    };
  }

  return {
    width: viewport.width - pageMargin * 2,
    x: pageMargin,
  };
};

const findFigureClusterTop = ({
  captionArea,
  column,
  scale,
  textContent,
  viewport,
}: {
  captionArea: CaptionMatchArea;
  column: { width: number; x: number };
  scale: number;
  textContent: PdfJsTextContentLike;
  viewport: PdfJsViewportLike;
}): number | null => {
  const columnPadding = viewport.width * 0.03;
  const sameColumnAreas = textContent.items
    .map((rawItem) => getTextItemArea({ rawItem, scale, viewport }))
    .filter((area): area is CaptionMatchArea & { text: string } => {
      if (area === null || area.bottom >= captionArea.top) {
        return false;
      }

      const centerX = (area.left + area.right) / 2;

      return (
        centerX >= column.x - columnPadding &&
        centerX <= column.x + column.width + columnPadding
      );
    })
    .sort((left, right) => right.bottom - left.bottom);

  let clusterTop = captionArea.top;
  let previousTop = captionArea.top;
  let hasClusterItem = false;
  const continuationGap = viewport.height * 0.028;
  const firstClusterGap = viewport.height * 0.08;

  for (const area of sameColumnAreas) {
    const gap = previousTop - area.bottom;

    if (
      (hasClusterItem && gap > continuationGap) ||
      (!hasClusterItem && gap > firstClusterGap)
    ) {
      break;
    }

    clusterTop = Math.min(clusterTop, area.top);
    previousTop = area.top;
    hasClusterItem = true;
  }

  return hasClusterItem
    ? Math.max(0, clusterTop - viewport.height * 0.012)
    : null;
};

const findPreviousCaptionSearchTop = ({
  captionArea,
  column,
  scale,
  textContent,
  viewport,
}: {
  captionArea: CaptionMatchArea;
  column: { width: number; x: number };
  scale: number;
  textContent: PdfJsTextContentLike;
  viewport: PdfJsViewportLike;
}): number => {
  const columnPadding = viewport.width * 0.02;
  const captionGap = viewport.height * 0.008;
  const previousCaption = buildTextLineCandidates({
    scale,
    textContent,
    viewport,
  })
    .filter((line) => {
      if (
        line.bottom >= captionArea.top - captionGap ||
        !/^(?:fig|figure|table)\s+[0-9]+[a-z]?\b/i.test(line.normalizedText)
      ) {
        return false;
      }

      const centerX = (line.left + line.right) / 2;

      return (
        centerX >= column.x - columnPadding &&
        centerX <= column.x + column.width + columnPadding
      );
    })
    .sort((left, right) => right.bottom - left.bottom)[0];

  return previousCaption === undefined
    ? 0
    : Math.min(captionArea.top, previousCaption.bottom + captionGap);
};

const hasTerminalPunctuation = (value: string): boolean => {
  return /[.!?。！？]\s*$/.test(value.trim());
};

const unionAreas = (
  left: CaptionMatchArea,
  right: CaptionMatchArea,
): CaptionMatchArea => ({
  bottom: Math.max(left.bottom, right.bottom),
  left: Math.min(left.left, right.left),
  right: Math.max(left.right, right.right),
  top: Math.min(left.top, right.top),
});

const findCaptionBlockArea = ({
  captionArea,
  column,
  scale,
  textContent,
  viewport,
}: {
  captionArea: CaptionMatchArea;
  column: { width: number; x: number };
  scale: number;
  textContent: PdfJsTextContentLike;
  viewport: PdfJsViewportLike;
}): CaptionMatchArea => {
  const columnPadding = viewport.width * 0.02;
  const verticalTolerance = viewport.height * 0.004;
  const lineGap = viewport.height * 0.012;
  const maxCaptionHeight = viewport.height * 0.07;
  const captionLines = buildTextLineCandidates({
    scale,
    textContent,
    viewport,
  })
    .filter((line) => {
      const centerX = (line.left + line.right) / 2;

      return (
        centerX >= column.x - columnPadding &&
        centerX <= column.x + column.width + columnPadding
      );
    })
    .sort((left, right) => left.top - right.top);
  const startingLine = captionLines.find(
    (line) =>
      line.bottom >= captionArea.top - verticalTolerance &&
      line.top <= captionArea.bottom + verticalTolerance,
  );

  if (startingLine === undefined) {
    return captionArea;
  }

  let captionBlock = unionAreas(captionArea, startingLine);
  let captionText = startingLine.text;

  for (const line of captionLines) {
    if (line.top <= startingLine.top + verticalTolerance) {
      continue;
    }

    const gap = line.top - captionBlock.bottom;

    if (
      gap > lineGap ||
      line.bottom - captionBlock.top > maxCaptionHeight ||
      hasTerminalPunctuation(captionText)
    ) {
      break;
    }

    captionBlock = unionAreas(captionBlock, line);
    captionText = `${captionText} ${line.text}`;
  }

  return captionBlock;
};

interface VisualInkCluster {
  bottom: number;
  colorPixels: number;
  inkPixels: number;
  left: number;
  right: number;
  top: number;
}

interface VisualCropResult {
  crop: CropArea;
  visualScore: number;
}

const isInkPixel = ({
  alpha,
  blue,
  green,
  red,
}: {
  alpha: number;
  blue: number;
  green: number;
  red: number;
}): boolean => {
  return alpha > 16 && (red < 245 || green < 245 || blue < 245);
};

const isColorInkPixel = ({
  blue,
  green,
  red,
}: {
  blue: number;
  green: number;
  red: number;
}): boolean => {
  return Math.max(red, green, blue) - Math.min(red, green, blue) > 24;
};

const unionVisualClusters = (
  left: VisualInkCluster,
  right: VisualInkCluster,
): VisualInkCluster => ({
  bottom: Math.max(left.bottom, right.bottom),
  colorPixels: left.colorPixels + right.colorPixels,
  inkPixels: left.inkPixels + right.inkPixels,
  left: Math.min(left.left, right.left),
  right: Math.max(left.right, right.right),
  top: Math.min(left.top, right.top),
});

const computeRenderedVisualFigureCrop = ({
  captionBlockArea,
  captionArea,
  column,
  pageContext,
  searchTop,
  viewport,
}: {
  captionBlockArea: CaptionMatchArea;
  captionArea: CaptionMatchArea;
  column: { width: number; x: number };
  pageContext: CanvasContextLike;
  searchTop: number;
  viewport: PdfJsViewportLike;
}): VisualCropResult | null => {
  if (pageContext.getImageData === undefined) {
    return null;
  }

  const captionGap = viewport.height * 0.012;
  const horizontalSearchPadding = viewport.width * 0.05;
  const columnCenter = column.x + column.width / 2;
  const isLeftColumn = columnCenter < viewport.width * 0.45;
  const isRightColumn = columnCenter > viewport.width * 0.55;
  const searchX = isLeftColumn
    ? Math.max(0, column.x - horizontalSearchPadding)
    : column.x;
  const searchRight = isRightColumn
    ? Math.min(
        viewport.width,
        column.x + column.width + horizontalSearchPadding,
      )
    : column.x + column.width;
  const searchCrop = clampCropToViewport({
    crop: clampCrop({
      height: Math.max(1, captionArea.top - captionGap - searchTop),
      width: searchRight - searchX,
      x: searchX,
      y: searchTop,
    }),
    viewport,
  });

  if (searchCrop.height <= 1 || searchCrop.width <= 1) {
    return null;
  }

  let imageData: ReturnType<NonNullable<CanvasContextLike['getImageData']>>;

  try {
    imageData = pageContext.getImageData(
      searchCrop.x,
      searchCrop.y,
      searchCrop.width,
      searchCrop.height,
    );
  } catch {
    return null;
  }

  const rowStats = Array.from({ length: imageData.height }, () => ({
    colorPixels: 0,
    inkPixels: 0,
    left: Number.POSITIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
  }));

  for (let y = 0; y < imageData.height; y += 1) {
    const row = rowStats[y];

    for (let x = 0; x < imageData.width; x += 1) {
      const offset = (y * imageData.width + x) * 4;
      const red = imageData.data[offset] ?? 255;
      const green = imageData.data[offset + 1] ?? 255;
      const blue = imageData.data[offset + 2] ?? 255;
      const alpha = imageData.data[offset + 3] ?? 255;

      if (!isInkPixel({ alpha, blue, green, red })) {
        continue;
      }

      row.inkPixels += 1;
      row.left = Math.min(row.left, x);
      row.right = Math.max(row.right, x);

      if (isColorInkPixel({ blue, green, red })) {
        row.colorPixels += 1;
      }
    }
  }

  const minimumRowInkPixels = Math.max(4, Math.floor(imageData.width * 0.008));
  const rowGapTolerance = Math.max(3, Math.floor(viewport.height * 0.004));
  const clusters: VisualInkCluster[] = [];
  let activeCluster: VisualInkCluster | null = null;
  let emptyRows = 0;

  rowStats.forEach((row, y) => {
    if (row.inkPixels >= minimumRowInkPixels) {
      const rowCluster: VisualInkCluster = {
        bottom: y + 1,
        colorPixels: row.colorPixels,
        inkPixels: row.inkPixels,
        left: row.left,
        right: row.right + 1,
        top: y,
      };

      activeCluster =
        activeCluster === null
          ? rowCluster
          : unionVisualClusters(activeCluster, rowCluster);
      emptyRows = 0;
      return;
    }

    if (activeCluster === null) {
      return;
    }

    emptyRows += 1;

    if (emptyRows > rowGapTolerance) {
      clusters.push(activeCluster);
      activeCluster = null;
      emptyRows = 0;
    }
  });

  if (activeCluster !== null) {
    clusters.push(activeCluster);
  }

  const meaningfulClusters = clusters.filter((cluster) => {
    const width = cluster.right - cluster.left;
    const height = cluster.bottom - cluster.top;
    const area = Math.max(1, width * height);
    const density = cluster.inkPixels / area;
    const colorRatio = cluster.colorPixels / Math.max(1, cluster.inkPixels);

    return (
      width >= Math.max(36, searchCrop.width * 0.18) &&
      height >= Math.max(10, viewport.height * 0.01) &&
      (height >= viewport.height * 0.022 || colorRatio > 0.04 || density > 0.08)
    );
  });

  const nearestCluster = meaningfulClusters
    .sort((left, right) => right.bottom - left.bottom)[0];

  if (nearestCluster === undefined) {
    return null;
  }

  let selectedCluster = nearestCluster;
  const mergeGap = Math.max(10, viewport.height * 0.012);
  const maximumCropHeight = viewport.height * 0.62;

  for (const cluster of meaningfulClusters.sort(
    (left, right) => right.bottom - left.bottom,
  )) {
    if (cluster === nearestCluster || cluster.bottom > selectedCluster.top) {
      continue;
    }

    const gap = selectedCluster.top - cluster.bottom;
    const mergedHeight = selectedCluster.bottom - cluster.top;

    if (gap > mergeGap || mergedHeight > maximumCropHeight) {
      continue;
    }

    selectedCluster = unionVisualClusters(selectedCluster, cluster);
  }

  const paddingX = viewport.width * 0.008;
  const paddingY = viewport.height * 0.006;
  const visualLeft = searchCrop.x + selectedCluster.left;
  const visualRight = searchCrop.x + selectedCluster.right;
  const visualTop = searchCrop.y + selectedCluster.top;
  const visualBottom = searchCrop.y + selectedCluster.bottom;
  const objectBottom = Math.max(visualBottom, captionBlockArea.bottom);
  const crop = clampCropToViewport({
    crop: clampCrop({
      height: objectBottom - visualTop + paddingY * 2,
      width: visualRight - visualLeft + paddingX * 2,
      x: visualLeft - paddingX,
      y: visualTop - paddingY,
    }),
    viewport,
  });
  const visualScore =
    Math.min(
      60,
      ((selectedCluster.right - selectedCluster.left) / viewport.width) * 50,
    ) +
    Math.min(
      60,
      ((selectedCluster.bottom - selectedCluster.top) / viewport.height) * 80,
    ) +
    Math.min(30, selectedCluster.colorPixels / 120);

  return {
    crop,
    visualScore,
  };
};

const computeCropArea = ({
  captionArea,
  kind,
  pageContext,
  scale,
  textContent,
  viewport,
}: {
  captionArea: CaptionMatchArea | null;
  kind: ExtractableAssetKind;
  pageContext?: CanvasContextLike;
  scale: number;
  textContent: PdfJsTextContentLike;
  viewport: PdfJsViewportLike;
}): VisualCropResult => {
  const column = getCaptionColumn({ captionArea, viewport });

  if (captionArea === null) {
    return {
      crop: clampCropToViewport({
        crop: clampCrop({
          height: viewport.height * 0.42,
          width: column.width,
          x: column.x,
          y: viewport.height * 0.18,
        }),
        viewport,
      }),
      visualScore: 0,
    };
  }

  if (kind === 'paper-table') {
    const y = Math.min(
      viewport.height - 1,
      captionArea.bottom + viewport.height * 0.015,
    );

    return {
      crop: clampCropToViewport({
        crop: clampCrop({
          height: Math.min(viewport.height - y, viewport.height * 0.34),
          width: column.width,
          x: column.x,
          y,
        }),
        viewport,
      }),
      visualScore: 0,
    };
  }

  if (pageContext !== undefined) {
    const captionBlockArea = findCaptionBlockArea({
      captionArea,
      column,
      scale,
      textContent,
      viewport,
    });
    const searchTop = findPreviousCaptionSearchTop({
      captionArea,
      column,
      scale,
      textContent,
      viewport,
    });
    const renderedVisualCrop = computeRenderedVisualFigureCrop({
      captionBlockArea,
      captionArea,
      column,
      pageContext,
      searchTop,
      viewport,
    });

    if (renderedVisualCrop !== null) {
      return renderedVisualCrop;
    }
  }

  const visualBottom = Math.max(0, captionArea.top - viewport.height * 0.015);
  const captionBlockArea = findCaptionBlockArea({
    captionArea,
    column,
    scale,
    textContent,
    viewport,
  });
  const clusterTop = findFigureClusterTop({
    captionArea,
    column,
    scale,
    textContent,
    viewport,
  });
  const y = clusterTop ?? Math.max(0, visualBottom - viewport.height * 0.34);

  return {
    crop: clampCropToViewport({
      crop: clampCrop({
        height: Math.min(
          Math.max(visualBottom, captionBlockArea.bottom + viewport.height * 0.006) -
            y,
          viewport.height * 0.42,
        ),
        width: column.width,
        x: column.x,
        y,
      }),
      viewport,
    }),
    visualScore: 0,
  };
};

const buildPageSearchOrder = ({
  pageNumber,
  totalPages,
}: {
  pageNumber: number;
  totalPages: number;
}): number[] => {
  const orderedPages: number[] = [];
  const addPage = (candidatePageNumber: number) => {
    if (
      candidatePageNumber >= 1 &&
      candidatePageNumber <= totalPages &&
      !orderedPages.includes(candidatePageNumber)
    ) {
      orderedPages.push(candidatePageNumber);
    }
  };

  addPage(pageNumber);
  addPage(pageNumber + 1);
  addPage(pageNumber - 1);

  return orderedPages;
};

const scoreCaptionCandidate = ({
  candidate,
  caption,
  pageDistance,
  visualScore,
}: {
  candidate: CaptionAreaCandidate;
  caption: string | null;
  pageDistance: number;
  visualScore: number;
}): number => {
  const captionPrefix = normalizeSearchText(caption ?? '')
    .split(' ')
    .slice(0, 8)
    .join(' ');
  const captionPrefixBonus =
    captionPrefix.length > 0 && candidate.normalizedText.includes(captionPrefix)
      ? 24
      : 0;

  return (
    120 +
    visualScore +
    captionPrefixBonus -
    candidate.matchRank * 20 -
    candidate.referencePenalty -
    pageDistance * 8
  );
};

const isHighConfidenceCaptionCandidate = (
  candidate: CaptionAreaCandidate,
): boolean => candidate.matchRank <= 1 && candidate.referencePenalty === 0;

const sanitizeFileSegment = (value: string): string => {
  const sanitizedValue = value
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

  return sanitizedValue.length > 0 ? sanitizedValue : 'asset';
};

const createStableFileName = (input: PresentationPdfAssetExtractionInput): string => {
  const humanSegment = sanitizeFileSegment(input.assetId);

  return `${humanSegment}.png`;
};

const defaultCreateCanvas = (
  width: number,
  height: number,
): CanvasLike => {
  const canvasModule = requireFromHere('@napi-rs/canvas') as unknown as {
    createCanvas: (width: number, height: number) => CanvasLike;
  };

  return canvasModule.createCanvas(width, height);
};

export const createPresentationPdfAssetExtractor = ({
  createCanvas = defaultCreateCanvas,
  loadPdfJsModule = async () =>
    ((await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJsModuleLike),
  loadPdfJsWorkerModule = async () =>
    ((await import(
      'pdfjs-dist/legacy/build/pdf.worker.mjs'
    )) as unknown as PdfJsWorkerModuleLike),
  outputDirectory,
}: {
  createCanvas?: (width: number, height: number) => CanvasLike | Promise<CanvasLike>;
  loadPdfJsModule?: () => Promise<PdfJsModuleLike>;
  loadPdfJsWorkerModule?: () => Promise<PdfJsWorkerModuleLike>;
  outputDirectory: string;
}): PresentationPdfAssetExtractor => {
  return {
    async extractAsset(
      input: PresentationPdfAssetExtractionInput,
    ): Promise<PresentationPdfAssetExtractionResult | null> {
      if (
        input.pdfPath === null ||
        input.pageNumber === null ||
        input.pageNumber <= 0 ||
        !existsSync(input.pdfPath)
      ) {
        return null;
      }

      const [pdfJsModule, workerModule] = await Promise.all([
        loadPdfJsModule(),
        loadPdfJsWorkerModule(),
      ]);

      installPdfJsWorkerModule(workerModule);

      const loadingTask = pdfJsModule.getDocument({
        CanvasFactory: createRenderSafeCanvasFactory(createCanvas),
        data: new Uint8Array(readFileSync(input.pdfPath)),
        disableWorker: true,
      });
      const document = await loadingTask.promise;

      try {
        if (input.pageNumber > document.numPages) {
          return null;
        }

        let bestCrop:
          | {
              crop: CropArea;
              pageCanvas: CanvasLike;
              pageNumber: number;
              score: number;
            }
          | null = null;
        const pageSearchOrder = buildPageSearchOrder({
          pageNumber: input.pageNumber,
          totalPages: document.numPages,
        });

        for (const candidatePageNumber of pageSearchOrder) {
          const page = await document.getPage(candidatePageNumber);
          const viewport = page.getViewport({ scale: RENDER_SCALE });
          const textContent = await page.getTextContent();
          const captionCandidates = findCaptionAreaCandidates({
            caption: input.caption,
            kind: input.kind,
            scale: RENDER_SCALE,
            textContent,
            viewport,
          });
          const areasToEvaluate: Array<CaptionAreaCandidate | null> =
            captionCandidates.length > 0
              ? captionCandidates
              : candidatePageNumber === input.pageNumber
                ? [null]
                : [];

          if (areasToEvaluate.length === 0) {
            continue;
          }

          const hasHighConfidenceRequestedPageCaption =
            candidatePageNumber === input.pageNumber &&
            captionCandidates.some(isHighConfidenceCaptionCandidate);

          const pageCanvas = await createCanvas(
            Math.ceil(viewport.width),
            Math.ceil(viewport.height),
          );
          const pageContext = pageCanvas.getContext('2d');

          if (pageContext === null) {
            continue;
          }

          pageContext.fillStyle = '#ffffff';
          pageContext.fillRect?.(0, 0, pageCanvas.width, pageCanvas.height);

          await page.render({
            canvasContext: createRenderSafeCanvasContext(pageContext),
            viewport,
          }).promise;

          for (const captionCandidate of areasToEvaluate) {
            const { crop, visualScore } = computeCropArea({
              captionArea: captionCandidate,
              kind: input.kind,
              pageContext,
              scale: RENDER_SCALE,
              textContent,
              viewport,
            });
            const score =
              captionCandidate === null
                ? -100
                : scoreCaptionCandidate({
                    candidate: captionCandidate,
                    caption: input.caption,
                    pageDistance: Math.abs(
                      candidatePageNumber - input.pageNumber,
                    ),
                    visualScore,
                  });

            if (bestCrop === null || score > bestCrop.score) {
              bestCrop = {
                crop,
                pageCanvas,
                pageNumber: candidatePageNumber,
                score,
              };
            }
          }

          if (hasHighConfidenceRequestedPageCaption && bestCrop !== null) {
            break;
          }
        }

        if (bestCrop === null) {
          return null;
        }

        const { crop } = bestCrop;
        const cropCanvas = await createCanvas(crop.width, crop.height);
        const cropContext = cropCanvas.getContext('2d');

        if (cropContext === null || cropContext.drawImage === undefined) {
          return null;
        }

        cropContext.fillStyle = '#ffffff';
        cropContext.fillRect?.(0, 0, crop.width, crop.height);
        cropContext.drawImage(
          bestCrop.pageCanvas,
          crop.x,
          crop.y,
          crop.width,
          crop.height,
          0,
          0,
          crop.width,
          crop.height,
        );
        const outputCanvas = await compactOversizedInternalWhiteBands({
          canvas: cropCanvas,
          context: cropContext,
          createCanvas,
        });

        await mkdir(outputDirectory, { recursive: true });

        const filePath = join(outputDirectory, createStableFileName(input));
        await writeFile(filePath, outputCanvas.toBuffer('image/png'));

        return {
          filePath,
          pageNumber: bestCrop.pageNumber,
        };
      } finally {
        await document.destroy();
      }
    },
  };
};
