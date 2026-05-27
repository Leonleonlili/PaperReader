import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { PaperTextItem } from './types';

interface PdfJsTextItemLike {
  height?: number;
  str?: string;
  transform?: number[];
  width?: number;
}

interface PdfJsTextContentLike {
  items: unknown[];
}

interface PdfJsPageLike {
  getTextContent: () => Promise<PdfJsTextContentLike>;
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
    cMapPacked?: boolean;
    cMapUrl?: string;
    data: Uint8Array;
    disableWorker: boolean;
    standardFontDataUrl?: string;
    useSystemFonts?: boolean;
    wasmUrl?: string;
  }) => PdfJsLoadingTaskLike;
}

interface PdfJsWorkerModuleLike {
  WorkerMessageHandler: unknown;
}

export interface PaperParseSourceInput {
  paperId: string;
  pdfPath: string;
}

export interface PaperTextExtractor {
  extract: (input: PaperParseSourceInput) => Promise<PaperTextItem[]>;
}

type GlobalPdfJsWorker = typeof globalThis & {
  pdfjsWorker?: {
    WorkerMessageHandler: unknown;
  };
};

interface PdfJsAuxiliaryAssetPaths {
  cMapPacked: boolean;
  cMapUrl: string;
  standardFontDataUrl: string;
  useSystemFonts: boolean;
  wasmUrl: string;
}

const resolveCreateRequirePath = (): string => {
  if (typeof __filename === 'string') {
    return __filename;
  }

  const cwdPackagePath = join(process.cwd(), 'package.json');

  if (existsSync(cwdPackagePath)) {
    return cwdPackagePath;
  }

  return join(process.cwd(), 'app', 'package.json');
};

const requireFromHere = createRequire(resolveCreateRequirePath());

const isPdfJsTextItemLike = (value: unknown): value is PdfJsTextItemLike => {
  return typeof value === 'object' && value !== null && 'str' in value;
};

const withTrailingSeparator = (path: string): string => {
  return path.endsWith(sep) ? path : `${path}${sep}`;
};

const toTrailingSlashFileUrl = (path: string): string => {
  return pathToFileURL(withTrailingSeparator(path)).href;
};

const hasPdfJsAuxiliaryAssets = (rootPath: string): boolean => {
  return (
    existsSync(join(rootPath, 'cmaps')) &&
    existsSync(join(rootPath, 'standard_fonts')) &&
    existsSync(join(rootPath, 'wasm'))
  );
};

const resolvePdfJsAuxiliaryAssetRoot = (): string | null => {
  const processWithResourcesPath = process as typeof process & {
    resourcesPath?: string;
  };
  const resourcesPath =
    typeof processWithResourcesPath.resourcesPath === 'string'
      ? processWithResourcesPath.resourcesPath
      : null;

  if (resourcesPath !== null && hasPdfJsAuxiliaryAssets(resourcesPath)) {
    return resourcesPath;
  }

  try {
    return dirname(requireFromHere.resolve('pdfjs-dist/package.json'));
  } catch {
    return null;
  }
};

const resolvePdfJsAuxiliaryAssetPaths = (): PdfJsAuxiliaryAssetPaths | null => {
  const rootPath = resolvePdfJsAuxiliaryAssetRoot();

  if (rootPath === null || !hasPdfJsAuxiliaryAssets(rootPath)) {
    return null;
  }

  return {
    cMapPacked: true,
    cMapUrl: toTrailingSlashFileUrl(join(rootPath, 'cmaps')),
    standardFontDataUrl: toTrailingSlashFileUrl(join(rootPath, 'standard_fonts')),
    useSystemFonts: true,
    wasmUrl: toTrailingSlashFileUrl(join(rootPath, 'wasm')),
  };
};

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

export const createPaperTextExtractor = ({
  loadPdfJsModule = async () =>
    (import('pdfjs-dist/legacy/build/pdf.mjs') as Promise<PdfJsModuleLike>),
  loadPdfJsWorkerModule = async () =>
    (import('pdfjs-dist/legacy/build/pdf.worker.mjs') as Promise<PdfJsWorkerModuleLike>),
}: {
  loadPdfJsModule?: () => Promise<PdfJsModuleLike>;
  loadPdfJsWorkerModule?: () => Promise<PdfJsWorkerModuleLike>;
} = {}): PaperTextExtractor => {
  return {
    async extract({ pdfPath }: PaperParseSourceInput): Promise<PaperTextItem[]> {
      const [pdfJsModule, pdfJsWorkerModule] = await Promise.all([
        loadPdfJsModule(),
        loadPdfJsWorkerModule(),
      ]);
      const pdfBytes = new Uint8Array(readFileSync(pdfPath));
      const auxiliaryAssetPaths = resolvePdfJsAuxiliaryAssetPaths();

      installPdfJsWorkerModule(pdfJsWorkerModule);

      const loadingTask = pdfJsModule.getDocument({
        ...(auxiliaryAssetPaths ?? {}),
        data: pdfBytes,
        disableWorker: true,
      });
      const document = await loadingTask.promise;

      try {
        const items: PaperTextItem[] = [];

        for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
          const page = await document.getPage(pageNumber);
          const textContent = await page.getTextContent();

          textContent.items.forEach((rawItem, itemIndex) => {
            if (!isPdfJsTextItemLike(rawItem) || rawItem.str?.trim().length === 0) {
              return;
            }

            const transform = rawItem.transform ?? [0, 0, 0, 0, 0, 0];

            items.push({
              fontSize: Math.max(
                Math.abs(Number(transform[0] ?? 0)),
                Math.abs(Number(transform[3] ?? 0)),
                Number(rawItem.height ?? 0),
              ),
              height: Number(rawItem.height ?? 0),
              itemIndex,
              pageNumber,
              text: rawItem.str ?? '',
              width: Number(rawItem.width ?? 0),
              x: Number(transform[4] ?? 0),
              // Normalize PDF.js bottom-left coordinates into a consistent
              // top-to-bottom axis for downstream reading-order heuristics.
              y: -Number(transform[5] ?? 0),
            });
          });
        }

        return items;
      } finally {
        await document.destroy();
      }
    },
  };
};
