import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path';

import type {
  CreatePresentationJobInput,
  ExportPresentationDeckInput,
  PresentationDeckExportResult,
  PresentationJobSnapshot,
  PresentationRequest,
  PresentationSourceRecord,
  PptMasterArtifacts,
  PptMasterDesignConfirmation,
  PptMasterSourceImportSummary,
  ReadPresentationSvgPreviewInput,
  ReadPresentationSvgPreviewResult,
} from '../../../../shared/presentation';
import type { AppSettingsSnapshot } from '../../../../shared/settings';
import {
  createEmptyPptMasterArtifacts,
  toSourceImportSummary,
} from './PptMasterArtifactStore';
import type {
  PptMasterMarkdownSource,
  PptMasterSourceVisualAsset,
} from './PptMasterPromptTemplates';
import { sanitizePptMasterSvgForQualityCheck } from './PptMasterSvgSanitizer';
import { readSvgPreview } from './readSvgPreview';
import type {
  PresentationPdfAssetExtractionInput,
  PresentationPdfAssetExtractor,
} from '../PresentationPdfAssetExtractor';

const SOURCE_VISUAL_ASSETS_MANIFEST_FILE_NAME =
  'paperreader_source_visual_assets.json';
const SUPPORTED_SOURCE_IMAGE_EXTENSIONS = new Set([
  '.jpeg',
  '.jpg',
  '.png',
  '.webp',
]);

interface SourceImageDimensions {
  aspectRatio: number;
  height: number;
  width: number;
}

const toErrorMessage = (error: unknown): string => {
  return error instanceof Error ? error.message : String(error);
};

const isPptMasterArtifacts = (
  value: PresentationJobSnapshot['deck'],
): value is PptMasterArtifacts => {
  return (
    value !== null &&
    'projectPath' in value &&
    'sourcesMarkdownPaths' in value
  );
};

const isPptMasterSourceImportSummary = (
  value: PresentationJobSnapshot['researchBrief'],
): value is PptMasterSourceImportSummary => {
  return value !== null && 'markdownPaths' in value;
};

const isPptMasterDesignConfirmation = (
  value: PresentationJobSnapshot['plan'],
): value is PptMasterDesignConfirmation => {
  return value !== null && 'slideOutline' in value && 'canvasFormat' in value;
};

const assertSettingsReady = ({
  apiKey,
  settings,
}: {
  apiKey: string | null;
  settings: AppSettingsSnapshot;
}) => {
  const assistantSettings = settings.assistant;

  if (
    assistantSettings.enabledSource !== 'my-api' ||
    !assistantSettings.hasCompletedOnboarding ||
    !assistantSettings.secretStatus.hasApiKey ||
    apiKey === null
  ) {
    throw new Error('Configure your API key before generating a PPTMaster deck.');
  }

  return {
    apiKey,
    baseUrl: assistantSettings.myApi.baseUrl,
    model: assistantSettings.myApi.model,
    timeoutMs: assistantSettings.myApi.timeoutMs,
  };
};

const getSourceVisualAssetsDirectory = (projectPath: string): string => {
  return join(projectPath, 'images');
};

const getSourceVisualAssetsManifestPath = (projectPath: string): string => {
  return join(
    getSourceVisualAssetsDirectory(projectPath),
    SOURCE_VISUAL_ASSETS_MANIFEST_FILE_NAME,
  );
};

const isNodeErrorWithCode = (
  error: unknown,
  code: string,
): error is NodeJS.ErrnoException => {
  return error instanceof Error && 'code' in error && error.code === code;
};

const isPptMasterSourceVisualAsset = (
  value: unknown,
): value is PptMasterSourceVisualAsset => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Partial<PptMasterSourceVisualAsset>;

  return (
    typeof candidate.assetId === 'string' &&
    typeof candidate.fileName === 'string' &&
    (candidate.kind === 'paper-figure' || candidate.kind === 'paper-table') &&
    typeof candidate.paperId === 'string' &&
    typeof candidate.relativeHref === 'string' &&
    (candidate.caption === null || typeof candidate.caption === 'string') &&
    (candidate.pageNumber === null || typeof candidate.pageNumber === 'number') &&
    (candidate.aspectRatio === undefined ||
      candidate.aspectRatio === null ||
      typeof candidate.aspectRatio === 'number') &&
    (candidate.height === undefined ||
      candidate.height === null ||
      typeof candidate.height === 'number') &&
    (candidate.width === undefined ||
      candidate.width === null ||
      typeof candidate.width === 'number')
  );
};

const readSourceVisualAssetsManifest = async (
  projectPath: string,
): Promise<PptMasterSourceVisualAsset[]> => {
  try {
    const rawManifest = await readFile(
      getSourceVisualAssetsManifestPath(projectPath),
      'utf8',
    );
    const parsedManifest = JSON.parse(rawManifest) as unknown;

    return Array.isArray(parsedManifest)
      ? parsedManifest.filter(isPptMasterSourceVisualAsset)
      : [];
  } catch (error) {
    if (isNodeErrorWithCode(error, 'ENOENT')) {
      return [];
    }

    console.warn(
      `[presentation] PPTMaster source visual asset manifest could not be read: ${toErrorMessage(error)}`,
    );

    return [];
  }
};

const writeSourceVisualAssetsManifest = async ({
  projectPath,
  sourceVisualAssets,
}: {
  projectPath: string;
  sourceVisualAssets: PptMasterSourceVisualAsset[];
}): Promise<void> => {
  const imagesDirectory = getSourceVisualAssetsDirectory(projectPath);
  await mkdir(imagesDirectory, { recursive: true });
  await writeFile(
    getSourceVisualAssetsManifestPath(projectPath),
    JSON.stringify(sourceVisualAssets, null, 2),
    'utf8',
  );
};

const sanitizeFileSegment = (value: string): string => {
  const sanitizedValue = value
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

  return sanitizedValue.length > 0 ? sanitizedValue : 'asset';
};

const createSourceImageDimensions = ({
  height,
  width,
}: {
  height: number;
  width: number;
}): SourceImageDimensions | null => {
  if (width <= 0 || height <= 0) {
    return null;
  }

  return {
    aspectRatio: width / height,
    height,
    width,
  };
};

const readPngDimensions = (buffer: Buffer): SourceImageDimensions | null => {
  const pngSignature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  if (
    buffer.length < 24 ||
    !buffer.subarray(0, pngSignature.length).equals(pngSignature) ||
    buffer.toString('ascii', 12, 16) !== 'IHDR'
  ) {
    return null;
  }

  return createSourceImageDimensions({
    height: buffer.readUInt32BE(20),
    width: buffer.readUInt32BE(16),
  });
};

const JPEG_START_OF_FRAME_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce,
  0xcf,
]);

const readJpegDimensions = (buffer: Buffer): SourceImageDimensions | null => {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }

  let offset = 2;

  while (offset + 3 < buffer.length) {
    while (offset < buffer.length && buffer[offset] !== 0xff) {
      offset += 1;
    }

    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }

    if (offset >= buffer.length) {
      return null;
    }

    const marker = buffer[offset];
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) {
      return null;
    }

    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    if (offset + 2 > buffer.length) {
      return null;
    }

    const segmentLength = buffer.readUInt16BE(offset);

    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      return null;
    }

    if (JPEG_START_OF_FRAME_MARKERS.has(marker)) {
      return createSourceImageDimensions({
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5),
      });
    }

    offset += segmentLength;
  }

  return null;
};

const readUInt24LE = (buffer: Buffer, offset: number): number => {
  return buffer[offset] + (buffer[offset + 1] << 8) + (buffer[offset + 2] << 16);
};

const readWebpDimensions = (buffer: Buffer): SourceImageDimensions | null => {
  if (
    buffer.length < 30 ||
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    return null;
  }

  const chunkType = buffer.toString('ascii', 12, 16);

  if (chunkType === 'VP8X') {
    return createSourceImageDimensions({
      height: readUInt24LE(buffer, 27) + 1,
      width: readUInt24LE(buffer, 24) + 1,
    });
  }

  if (chunkType === 'VP8 ' && buffer.length >= 30) {
    return createSourceImageDimensions({
      height: buffer.readUInt16LE(28) & 0x3fff,
      width: buffer.readUInt16LE(26) & 0x3fff,
    });
  }

  if (chunkType === 'VP8L' && buffer.length >= 25 && buffer[20] === 0x2f) {
    const b1 = buffer[21];
    const b2 = buffer[22];
    const b3 = buffer[23];
    const b4 = buffer[24];

    return createSourceImageDimensions({
      height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)),
      width: 1 + (((b2 & 0x3f) << 8) | b1),
    });
  }

  return null;
};

const readSourceImageDimensions = async (
  filePath: string,
): Promise<SourceImageDimensions | null> => {
  try {
    const buffer = await readFile(filePath);

    return (
      readPngDimensions(buffer) ??
      readJpegDimensions(buffer) ??
      readWebpDimensions(buffer)
    );
  } catch {
    return null;
  }
};

const isPathInside = ({
  candidatePath,
  parentPath,
}: {
  candidatePath: string;
  parentPath: string;
}): boolean => {
  const relativePath = relative(resolve(parentPath), resolve(candidatePath));

  return (
    relativePath.length === 0 ||
    (!relativePath.startsWith('..') && !isAbsolute(relativePath))
  );
};

const normalizeMarkdownImageHref = (value: string): string | null => {
  const trimmedValue = value.trim().replace(/^<|>$/g, '');

  if (
    trimmedValue.length === 0 ||
    /^[a-z][a-z0-9+.-]*:/i.test(trimmedValue)
  ) {
    return null;
  }

  return trimmedValue;
};

const getMarkdownPaperId = ({
  markdownPath,
  records,
}: {
  markdownPath: string;
  records: PresentationSourceRecord[];
}): string | null => {
  const markdownFileName = basename(markdownPath);
  const matchingRecord = records.find((record) =>
    markdownFileName.startsWith(`${record.paperId}-`),
  );

  if (matchingRecord !== undefined) {
    return matchingRecord.paperId;
  }

  return records.length === 1 ? records[0]?.paperId ?? null : null;
};

const normalizeContextLine = (value: string): string => {
  return value
    .replace(/!\[[^\r\n]*?]\([^)]+\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const isCaptionLikeLine = (value: string): boolean => {
  return (
    /\b(?:fig(?:ure)?\.?|table)\s*[0-9]+[a-z]?\b/i.test(value) ||
    /\b(?:die micrograph|summary table|measurement results?|comparison)\b/i.test(
      value,
    )
  );
};

const findNearestImageContext = ({
  lineIndex,
  lines,
}: {
  lineIndex: number;
  lines: string[];
}): string | null => {
  for (let distance = 0; distance <= 8; distance += 1) {
    const candidates = [lineIndex + distance, lineIndex - distance];

    for (const candidateIndex of candidates) {
      const line = lines[candidateIndex];

      if (line === undefined) {
        continue;
      }

      const normalizedLine = normalizeContextLine(line);

      if (normalizedLine.length > 0 && isCaptionLikeLine(normalizedLine)) {
        return normalizedLine.slice(0, 260);
      }
    }
  }

  for (let distance = 1; distance <= 4; distance += 1) {
    const candidates = [lineIndex + distance, lineIndex - distance];

    for (const candidateIndex of candidates) {
      const line = lines[candidateIndex];

      if (line === undefined) {
        continue;
      }

      const normalizedLine = normalizeContextLine(line);

      if (normalizedLine.length > 0) {
        return normalizedLine.slice(0, 260);
      }
    }
  }

  return null;
};

const getSourceImageIdentity = (filePath: string): {
  pageNumber: number | null;
  sourceImageId: string;
} => {
  const fileBaseName = basename(filePath, extname(filePath));
  const pageImageMatch = fileBaseName.match(/(?:^|_)p([0-9]+)_([0-9]+)$/i);

  if (pageImageMatch !== null) {
    return {
      pageNumber: Number(pageImageMatch[1]),
      sourceImageId: `p${pageImageMatch[1]}-${pageImageMatch[2]}`,
    };
  }

  return {
    pageNumber: null,
    sourceImageId: sanitizeFileSegment(fileBaseName),
  };
};

const classifySourceImageKind = (
  caption: string | null,
): PptMasterSourceVisualAsset['kind'] => {
  if (
    caption !== null &&
    /\btable\b/i.test(caption) &&
    !/\bfig(?:ure)?\.?\b/i.test(caption)
  ) {
    return 'paper-table';
  }

  return 'paper-figure';
};

const collectImportedSourceImageAssets = async ({
  markdownPaths,
  projectPath,
  records,
}: {
  markdownPaths: string[];
  projectPath: string;
  records: PresentationSourceRecord[];
}): Promise<PptMasterSourceVisualAsset[]> => {
  const imagesDirectory = getSourceVisualAssetsDirectory(projectPath);
  const sourceVisualAssets: PptMasterSourceVisualAsset[] = [];
  const copiedSourcePaths = new Set<string>();
  await mkdir(imagesDirectory, { recursive: true });

  for (const markdownPath of markdownPaths) {
    const paperId = getMarkdownPaperId({ markdownPath, records });

    if (paperId === null) {
      continue;
    }

    const markdownText = await readFile(markdownPath, 'utf8');
    const lines = markdownText.split(/\r?\n/);
    const markdownDirectory = dirname(markdownPath);

    for (const [lineIndex, line] of lines.entries()) {
      const imageRegex = /!\[[^\r\n]*?]\(([^)\r\n]+)\)/g;
      let match: RegExpExecArray | null;

      while ((match = imageRegex.exec(line)) !== null) {
        const imageHref = normalizeMarkdownImageHref(match[1] ?? '');

        if (imageHref === null) {
          continue;
        }

        const sourceImagePath = resolve(markdownDirectory, imageHref);
        const extension = extname(sourceImagePath).toLowerCase();

        if (
          !SUPPORTED_SOURCE_IMAGE_EXTENSIONS.has(extension) ||
          !isPathInside({
            candidatePath: sourceImagePath,
            parentPath: markdownDirectory,
          }) ||
          copiedSourcePaths.has(sourceImagePath)
        ) {
          continue;
        }

        const { pageNumber, sourceImageId } =
          getSourceImageIdentity(sourceImagePath);
        const targetFileName = `${sanitizeFileSegment(
          paperId,
        )}-source-image-${sanitizeFileSegment(sourceImageId)}${extension}`;
        const targetPath = join(imagesDirectory, targetFileName);

        try {
          await copyFile(sourceImagePath, targetPath);
        } catch (error) {
          console.warn(
            `[presentation] PPTMaster imported source image could not be copied from ${sourceImagePath}: ${toErrorMessage(error)}`,
          );
          continue;
        }

        const caption = findNearestImageContext({ lineIndex, lines });
        const dimensions = await readSourceImageDimensions(targetPath);

        sourceVisualAssets.push({
          aspectRatio: dimensions?.aspectRatio ?? null,
          assetId: `${paperId}:source-image:${sourceImageId}`,
          caption,
          fileName: targetFileName,
          height: dimensions?.height ?? null,
          kind: classifySourceImageKind(caption),
          pageNumber,
          paperId,
          relativeHref: `../images/${targetFileName}`,
          width: dimensions?.width ?? null,
        });
        copiedSourcePaths.add(sourceImagePath);
      }
    }
  }

  return sourceVisualAssets;
};

const buildSourceVisualAssetCandidates = (
  records: PresentationSourceRecord[],
): PresentationPdfAssetExtractionInput[] => [
  ...records.flatMap((record) =>
    record.availableFigures.map((figure) => ({
      assetId: `${record.paperId}:${figure.figureId}`,
      caption: figure.caption,
      kind: 'paper-figure' as const,
      pageNumber: figure.pageNumber,
      paperId: record.paperId,
      pdfPath: record.pdfPath ?? null,
    })),
  ),
  ...records.flatMap((record) =>
    record.availableTables.map((table) => ({
      assetId: `${record.paperId}:${table.tableId}`,
      caption: table.caption,
      kind: 'paper-table' as const,
      pageNumber: table.pageNumber,
      paperId: record.paperId,
      pdfPath: record.pdfPath ?? null,
    })),
  ),
];

const extractPdfCropSourceVisualAssets = async ({
  pdfAssetExtractorFactory,
  projectPath,
  records,
}: {
  pdfAssetExtractorFactory:
    | ((input: { outputDirectory: string }) => PresentationPdfAssetExtractor)
    | undefined;
  projectPath: string;
  records: PresentationSourceRecord[];
}): Promise<PptMasterSourceVisualAsset[]> => {
  const candidates = buildSourceVisualAssetCandidates(records);

  if (pdfAssetExtractorFactory === undefined || candidates.length === 0) {
    return [];
  }

  const imagesDirectory = getSourceVisualAssetsDirectory(projectPath);
  await mkdir(imagesDirectory, { recursive: true });

  let extractor: PresentationPdfAssetExtractor;

  try {
    extractor = pdfAssetExtractorFactory({ outputDirectory: imagesDirectory });
  } catch (error) {
    console.warn(
      `[presentation] PPTMaster source visual asset extractor could not be created: ${toErrorMessage(error)}`,
    );

    return [];
  }

  const sourceVisualAssets: PptMasterSourceVisualAsset[] = [];

  for (const candidate of candidates) {
    try {
      const result = await extractor.extractAsset(candidate);

      if (result === null) {
        continue;
      }

      const fileName = basename(result.filePath);
      const dimensions = await readSourceImageDimensions(result.filePath);

      sourceVisualAssets.push({
        aspectRatio: dimensions?.aspectRatio ?? null,
        assetId: candidate.assetId,
        caption: candidate.caption,
        fileName,
        height: dimensions?.height ?? null,
        kind: candidate.kind,
        pageNumber: result.pageNumber ?? candidate.pageNumber,
        paperId: candidate.paperId,
        relativeHref: `../images/${fileName}`,
        width: dimensions?.width ?? null,
      });
    } catch (error) {
      console.warn(
        `[presentation] PPTMaster source visual asset extraction failed for ${candidate.assetId}: ${toErrorMessage(error)}`,
      );
    }
  }

  return sourceVisualAssets;
};

const buildSourceVisualAssets = async ({
  markdownPaths,
  pdfAssetExtractorFactory,
  projectPath,
  records,
}: {
  markdownPaths: string[];
  pdfAssetExtractorFactory:
    | ((input: { outputDirectory: string }) => PresentationPdfAssetExtractor)
    | undefined;
  projectPath: string;
  records: PresentationSourceRecord[];
}): Promise<PptMasterSourceVisualAsset[]> => {
  const pdfCropSourceVisualAssets = await extractPdfCropSourceVisualAssets({
    pdfAssetExtractorFactory,
    projectPath,
    records,
  });

  if (pdfCropSourceVisualAssets.length > 0) {
    return pdfCropSourceVisualAssets;
  }

  return collectImportedSourceImageAssets({
    markdownPaths,
    projectPath,
    records,
  });
};

const getPageSourceVisualAssets = ({
  page,
  sourceVisualAssets,
}: {
  page: PptMasterDesignConfirmation['slideOutline'][number] | undefined;
  sourceVisualAssets: PptMasterSourceVisualAsset[];
}): PptMasterSourceVisualAsset[] => {
  if (page === undefined || page.sourceHints.length === 0) {
    return [];
  }

  const normalizedHints = page.sourceHints.map((hint) => hint.toLowerCase());

  return sourceVisualAssets.filter((asset) => {
    const normalizedAssetId = asset.assetId.toLowerCase();
    const normalizedFileName = asset.fileName.toLowerCase();

    return normalizedHints.some(
      (hint) =>
        hint === normalizedAssetId ||
        hint.includes(normalizedAssetId) ||
        normalizedAssetId.includes(hint) ||
        hint.includes(normalizedFileName),
    );
  });
};

export const createPptMasterPresentationService = ({
  getCurrentSettings,
  jobStore,
  pdfAssetExtractorFactory,
  presentationSourceService,
  projectService,
  provider,
  readAssistantApiKey,
}: {
  getCurrentSettings: () => AppSettingsSnapshot;
  jobStore: {
    addExportedFile: (input: {
      exportedFile: { filePath: string; format: 'pptx' | 'pdf' };
      jobId: string;
    }) => PresentationJobSnapshot;
    approvePlan: (input: { jobId: string }) => PresentationJobSnapshot;
    createJob: (input: CreatePresentationJobInput) => PresentationJobSnapshot;
    getJobSnapshot: (input: { jobId: string }) => PresentationJobSnapshot;
    markFailed: (input: {
      errorMessage: string;
      jobId: string;
    }) => PresentationJobSnapshot;
    saveDeck: (input: {
      deck: NonNullable<PresentationJobSnapshot['deck']>;
      jobId: string;
      stage?: PresentationJobSnapshot['stage'];
    }) => PresentationJobSnapshot;
    savePlan: (input: {
      jobId: string;
      plan: NonNullable<PresentationJobSnapshot['plan']>;
      stage?: PresentationJobSnapshot['stage'];
    }) => PresentationJobSnapshot;
    saveResearchBrief: (input: {
      jobId: string;
      researchBrief: NonNullable<PresentationJobSnapshot['researchBrief']>;
      stage?: PresentationJobSnapshot['stage'];
    }) => PresentationJobSnapshot;
    updateStage: (input: {
      jobId: string;
      stage: PresentationJobSnapshot['stage'];
    }) => PresentationJobSnapshot;
  };
  pdfAssetExtractorFactory?: (input: {
    outputDirectory: string;
  }) => PresentationPdfAssetExtractor;
  presentationSourceService: {
    getSourceRecords: (input: {
      chunkLimitPerPaper?: number;
      paperIds: string[];
    }) => PresentationSourceRecord[];
  };
  projectService: {
    collectExportedPptxPath: (projectPath: string) => Promise<string | null>;
    collectSvgPreviewPaths: (projectPath: string) => Promise<string[]>;
    prepareProject: (input: {
      jobId: string;
      papers: Array<{
        originalFileName: string;
        paperId: string;
        pdfPath: string;
        title: string;
      }>;
    }) => Promise<{ logsPath: string; markdownPaths: string[]; projectPath: string }>;
    runFinalPipeline: (projectPath: string) => Promise<void>;
  };
  provider: {
    buildDesignConfirmation: (input: {
      apiKey: string;
      baseUrl: string;
      markdownSources: PptMasterMarkdownSource[];
      model: string;
      request: PresentationRequest;
      sourceVisualAssets: PptMasterSourceVisualAsset[];
      timeoutMs: number;
    }) => Promise<PptMasterDesignConfirmation>;
    buildDesignSpec: (input: {
      apiKey: string;
      baseUrl: string;
      confirmation: PptMasterDesignConfirmation;
      markdownSources: PptMasterMarkdownSource[];
      model: string;
      sourceVisualAssets: PptMasterSourceVisualAsset[];
      timeoutMs: number;
    }) => Promise<{ designSpecMarkdown: string; specLockMarkdown: string }>;
    buildSvgPage: (input: {
      apiKey: string;
      baseUrl: string;
      confirmation: PptMasterDesignConfirmation;
      designSpecMarkdown: string;
      markdownSources: PptMasterMarkdownSource[];
      model: string;
      pageIndex: number;
      sourceVisualAssets: PptMasterSourceVisualAsset[];
      specLockMarkdown: string;
      timeoutMs: number;
    }) => Promise<string>;
  };
  readAssistantApiKey: () => string | null;
}) => {
  const runWithFailureCapture = async <T>({
    action,
    jobId,
  }: {
    action: () => Promise<T>;
    jobId: string;
  }): Promise<T> => {
    try {
      return await action();
    } catch (error) {
      jobStore.markFailed({ errorMessage: toErrorMessage(error), jobId });
      throw error;
    }
  };

  const readMarkdownSources = async (
    paths: string[],
  ): Promise<PptMasterMarkdownSource[]> => {
    return Promise.all(
      paths.map(async (path) => ({
        path,
        text: await readFile(path, 'utf8'),
      })),
    );
  };

  const getProviderConfig = () => {
    return assertSettingsReady({
      apiKey: readAssistantApiKey(),
      settings: getCurrentSettings(),
    });
  };

  return {
    createJob: async (
      input: CreatePresentationJobInput,
    ): Promise<PresentationJobSnapshot> => jobStore.createJob(input),

    getJobSnapshot: async (input: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> => jobStore.getJobSnapshot(input),

    readSvgPreview: async ({
      jobId,
      svgPath,
    }: ReadPresentationSvgPreviewInput): Promise<ReadPresentationSvgPreviewResult> => {
      const snapshot = jobStore.getJobSnapshot({ jobId });

      if (!isPptMasterArtifacts(snapshot.deck)) {
        throw new Error('Generate SVG previews before reading them.');
      }

      return {
        content: await readSvgPreview({
          projectPath: snapshot.deck.projectPath,
          svgPath,
        }),
        jobId,
        svgPath,
      };
    },

    buildResearchBrief: async ({
      jobId,
    }: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> =>
      runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.updateStage({
            jobId,
            stage: 'creating-ppt-master-project',
          });
          const records = presentationSourceService.getSourceRecords({
            paperIds: snapshot.request.paperIds,
          });
          const papers = records.map((record) => {
            if (record.pdfPath === null || record.pdfPath === undefined) {
              throw new Error(
                `Selected paper "${record.paperTitle}" does not have a PDF path.`,
              );
            }

            return {
              originalFileName: `${record.paperTitle || record.paperId}.pdf`,
              paperId: record.paperId,
              pdfPath: record.pdfPath,
              title: record.paperTitle,
            };
          });

          jobStore.updateStage({ jobId, stage: 'importing-sources' });

          const project = await projectService.prepareProject({ jobId, papers });
          const sourceVisualAssets = await buildSourceVisualAssets({
            markdownPaths: project.markdownPaths,
            pdfAssetExtractorFactory,
            projectPath: project.projectPath,
            records,
          });
          await writeSourceVisualAssetsManifest({
            projectPath: project.projectPath,
            sourceVisualAssets,
          });
          const artifacts = {
            ...createEmptyPptMasterArtifacts({
              logsPath: project.logsPath,
              projectPath: project.projectPath,
            }),
            sourcesMarkdownPaths: project.markdownPaths,
          };

          jobStore.saveDeck({
            deck: artifacts,
            jobId,
            stage: 'importing-sources',
          });

          return jobStore.saveResearchBrief({
            jobId,
            researchBrief: toSourceImportSummary({
              markdownPaths: project.markdownPaths,
            }),
            stage: 'importing-sources',
          });
        },
        jobId,
      }),

    buildPlan: async ({
      jobId,
    }: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> =>
      runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.updateStage({
            jobId,
            stage: 'building-design-confirmation',
          });
          const config = getProviderConfig();
          const markdownPaths = isPptMasterArtifacts(snapshot.deck)
            ? snapshot.deck.sourcesMarkdownPaths
            : isPptMasterSourceImportSummary(snapshot.researchBrief)
              ? snapshot.researchBrief.markdownPaths
              : [];
          const markdownSources = await readMarkdownSources(markdownPaths);
          const sourceVisualAssets = isPptMasterArtifacts(snapshot.deck)
            ? await readSourceVisualAssetsManifest(snapshot.deck.projectPath)
            : [];
          const confirmation = await provider.buildDesignConfirmation({
            ...config,
            markdownSources,
            request: snapshot.request,
            sourceVisualAssets,
          });

          return jobStore.savePlan({
            jobId,
            plan: confirmation,
            stage: 'awaiting-design-confirmation',
          });
        },
        jobId,
      }),

    approvePlan: async (input: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> => jobStore.approvePlan(input),

    revisePlan: async (): Promise<PresentationJobSnapshot> => {
      throw new Error(
        'PPTMaster design revision is not available in this version. Rebuild the design confirmation instead.',
      );
    },

    buildDeck: async ({
      jobId,
    }: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> =>
      runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.getJobSnapshot({ jobId });

          if (
            !isPptMasterDesignConfirmation(snapshot.plan) ||
            snapshot.plan.reviewStatus !== 'user-approved'
          ) {
            throw new Error(
              'Confirm the PPTMaster design before generating the deck.',
            );
          }

          if (!isPptMasterArtifacts(snapshot.deck)) {
            throw new Error(
              'Prepare PPTMaster sources before generating the deck.',
            );
          }

          const config = getProviderConfig();
          const markdownSources = await readMarkdownSources(
            snapshot.deck.sourcesMarkdownPaths,
          );
          const sourceVisualAssets = await readSourceVisualAssetsManifest(
            snapshot.deck.projectPath,
          );

          jobStore.updateStage({ jobId, stage: 'building-design-spec' });
          let designSpec: {
            designSpecMarkdown: string;
            specLockMarkdown: string;
          };

          try {
            designSpec = await provider.buildDesignSpec({
              ...config,
              confirmation: snapshot.plan,
              markdownSources,
              sourceVisualAssets,
            });
          } catch (error) {
            throw new Error(
              `PPTMaster design spec generation failed: ${toErrorMessage(error)}`,
            );
          }
          const designSpecPath = join(snapshot.deck.projectPath, 'design_spec.md');
          const specLockPath = join(snapshot.deck.projectPath, 'spec_lock.md');
          await writeFile(designSpecPath, designSpec.designSpecMarkdown, 'utf8');
          await writeFile(specLockPath, designSpec.specLockMarkdown, 'utf8');

          jobStore.updateStage({ jobId, stage: 'generating-svg' });
          const svgOutputDir = join(snapshot.deck.projectPath, 'svg_output');
          await mkdir(svgOutputDir, { recursive: true });

          for (
            let pageIndex = 0;
            pageIndex < snapshot.plan.slideOutline.length;
            pageIndex += 1
          ) {
            let svg: string;
            const page = snapshot.plan.slideOutline[pageIndex];

            try {
              svg = await provider.buildSvgPage({
                ...config,
                confirmation: snapshot.plan,
                designSpecMarkdown: designSpec.designSpecMarkdown,
                markdownSources,
                pageIndex,
                sourceVisualAssets: getPageSourceVisualAssets({
                  page,
                  sourceVisualAssets,
                }),
                specLockMarkdown: designSpec.specLockMarkdown,
              });
            } catch (error) {
              throw new Error(
                `PPTMaster SVG generation failed for slide ${String(
                  pageIndex + 1,
                ).padStart(2, '0')}: ${toErrorMessage(error)}`,
              );
            }
            await writeFile(
              join(
                svgOutputDir,
                `slide_${String(pageIndex + 1).padStart(2, '0')}.svg`,
              ),
              sanitizePptMasterSvgForQualityCheck(svg),
              'utf8',
            );
          }

          jobStore.updateStage({ jobId, stage: 'checking-svg-quality' });
          await projectService.runFinalPipeline(snapshot.deck.projectPath);

          const exportedPptxPath = await projectService.collectExportedPptxPath(
            snapshot.deck.projectPath,
          );

          if (exportedPptxPath === null) {
            throw new Error('PPTMaster did not produce an exported PPTX file.');
          }

          const svgPreviewPaths = await projectService.collectSvgPreviewPaths(
            snapshot.deck.projectPath,
          );
          const deck = {
            ...snapshot.deck,
            designSpecPath,
            exportedPptxPath,
            specLockPath,
            svgFinalDir: join(snapshot.deck.projectPath, 'svg_final'),
            svgOutputDir,
            svgPreviewPaths,
          };

          return jobStore.saveDeck({ deck, jobId, stage: 'completed' });
        },
        jobId,
      }),

    exportDeck: async (
      input: ExportPresentationDeckInput & { targetFilePath: string },
    ): Promise<PresentationDeckExportResult> =>
      runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.updateStage({
            jobId: input.jobId,
            stage: 'exporting-pptx',
          });
          const generatedPath = isPptMasterArtifacts(snapshot.deck)
            ? snapshot.deck.exportedPptxPath
            : null;

          if (generatedPath === null) {
            throw new Error('Generate the PPTMaster deck before exporting it.');
          }

          await mkdir(dirname(input.targetFilePath), { recursive: true });
          await copyFile(generatedPath, input.targetFilePath);
          jobStore.addExportedFile({
            exportedFile: {
              filePath: input.targetFilePath,
              format: 'pptx',
            },
            jobId: input.jobId,
          });

          return {
            canceled: false,
            filePath: input.targetFilePath,
            format: 'pptx',
            warnings: [],
          };
        },
        jobId: input.jobId,
      }),
  };
};
