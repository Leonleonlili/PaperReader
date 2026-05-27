import type { DatabaseSync } from 'node:sqlite';

import {
  getPaperParseSource,
  listPendingPaperIds,
  markPaperParseFailed,
  persistPaperParseSuccess,
  type MarkPaperParseFailedInput,
  type PaperParseSource,
  type PersistPaperParseSuccessInput,
} from '../../db/managePaperParsing';
import { createPaperTextExtractor } from './extractPaperTextWithPdfJs';
import { parsePaperDocument } from './parsePaperDocument';
import type { ParsedPaperDocument } from './types';

export interface PaperParsingServiceDependencies {
  extractAndParse: (
    source: PaperParseSource,
  ) => Promise<ParsedPaperDocument> | ParsedPaperDocument;
  getPaperParseSource: (
    paperId: string,
  ) => Promise<PaperParseSource> | PaperParseSource;
  listPendingPaperIds: () => string[];
  persistFailure: (
    input: MarkPaperParseFailedInput,
  ) => Promise<void> | void;
  persistSuccess: (
    input: PersistPaperParseSuccessInput,
  ) => Promise<void> | void;
  rebuildSearchProjection?: (
    paperId: string,
  ) => Promise<void> | void;
}

const toErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return String(error);
};

export class PaperParsingService {
  private activePaperId: string | null = null;

  private drainPromise: Promise<void> | null = null;

  private readonly queue: string[] = [];

  private readonly queuedPaperIds = new Set<string>();

  public constructor(
    private readonly dependencies: PaperParsingServiceDependencies,
  ) {}

  enqueue(paperId: string): void {
    if (
      paperId.trim().length === 0 ||
      this.queuedPaperIds.has(paperId) ||
      this.activePaperId === paperId
    ) {
      return;
    }

    this.queue.push(paperId);
    this.queuedPaperIds.add(paperId);
    this.kick();
  }

  enqueueMany(paperIds: string[]): void {
    paperIds.forEach((paperId) => this.enqueue(paperId));
  }

  async recoverPending(): Promise<void> {
    this.enqueueMany(this.dependencies.listPendingPaperIds());
    await this.whenIdle();
  }

  whenIdle(): Promise<void> {
    return this.drainPromise ?? Promise.resolve();
  }

  private kick(): void {
    if (this.drainPromise !== null) {
      return;
    }

    this.drainPromise = this.drain().finally(() => {
      this.drainPromise = null;

      if (this.queue.length > 0) {
        this.kick();
      }
    });
  }

  private async drain(): Promise<void> {
    while (this.queue.length > 0) {
      const paperId = this.queue.shift();

      if (paperId === undefined) {
        continue;
      }

      this.queuedPaperIds.delete(paperId);
      this.activePaperId = paperId;

      try {
        await this.processPaper(paperId);
      } finally {
        this.activePaperId = null;
      }
    }
  }

  private async processPaper(paperId: string): Promise<void> {
    try {
      const source = await this.dependencies.getPaperParseSource(paperId);
      const parsedDocument = await this.dependencies.extractAndParse(source);

      if (parsedDocument.chunks.length === 0) {
        throw new Error('No readable text content was extracted from the PDF.');
      }

      await this.dependencies.persistSuccess({
        abstractText: parsedDocument.abstractText,
        chunks: parsedDocument.chunks.map((chunk) => ({
          bboxJson: chunk.bboxJson,
          charEnd: chunk.charEnd,
          charStart: chunk.charStart,
          chunkIndex: chunk.chunkIndex,
          pageNumber: chunk.pageNumber,
          sectionType: chunk.sectionType,
          textContent: chunk.textContent,
        })),
        introductionText: parsedDocument.introductionText,
        paperId,
        sections: parsedDocument.sections,
      });
      await this.dependencies.rebuildSearchProjection?.(paperId);
    } catch (error) {
      try {
        await this.dependencies.persistFailure({
          message: toErrorMessage(error),
          paperId,
        });
      } catch (persistFailureError) {
        console.error(
          `[paperParsing] failed to persist parsing failure for ${paperId}: ${toErrorMessage(
            persistFailureError,
          )}`,
        );
      }
    }
  }
}

export const createPaperParsingService = ({
  database,
  rebuildSearchProjection,
}: {
  database: DatabaseSync;
  rebuildSearchProjection?: (
    paperId: string,
  ) => Promise<void> | void;
}): PaperParsingService => {
  const extractor = createPaperTextExtractor();

  return new PaperParsingService({
    extractAndParse: async (source) => {
      const items = await extractor.extract(source);
      return parsePaperDocument(items);
    },
    getPaperParseSource: (paperId) => getPaperParseSource(database, paperId),
    listPendingPaperIds: () => listPendingPaperIds(database),
    persistFailure: (input) => markPaperParseFailed(database, input),
    persistSuccess: (input) => persistPaperParseSuccess(database, input),
    rebuildSearchProjection,
  });
};
