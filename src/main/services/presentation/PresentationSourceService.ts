import type { DatabaseSync } from 'node:sqlite';

import type { PresentationSourceRecord } from '../../../shared/presentation';
import {
  getPresentationSourceRecords as defaultGetPresentationSourceRecords,
} from '../../db/getPresentationSourceRecords';

const normalizePaperIds = (paperIds: string[]): string[] => {
  const normalizedIds = Array.from(
    new Set(
      paperIds
        .map((paperId) => paperId.trim())
        .filter((paperId) => paperId.length > 0),
    ),
  );

  if (normalizedIds.length === 0) {
    throw new Error('Select at least one paper to generate a presentation.');
  }

  return normalizedIds;
};

const normalizeWarnings = (warnings: string[]): string[] => {
  return Array.from(
    new Set(
      warnings
        .map((warning) => warning.trim())
        .filter((warning) => warning.length > 0),
    ),
  );
};

export const createPresentationSourceService = ({
  database,
  getPresentationSourceRecords,
}: {
  database?: DatabaseSync;
  getPresentationSourceRecords?: (input: {
    chunkLimitPerPaper: number;
    paperIds: string[];
  }) => PresentationSourceRecord[];
}) => {
  const readSourceRecords =
    getPresentationSourceRecords ??
    ((input: { chunkLimitPerPaper: number; paperIds: string[] }) => {
      if (database === undefined) {
        throw new Error('Presentation source service requires a database.');
      }

      return defaultGetPresentationSourceRecords(database, input);
    });

  return {
    getSourceRecords: ({
      chunkLimitPerPaper = 24,
      paperIds,
    }: {
      chunkLimitPerPaper?: number;
      paperIds: string[];
    }): PresentationSourceRecord[] => {
      const normalizedPaperIds = normalizePaperIds(paperIds);
      const records = readSourceRecords({
        chunkLimitPerPaper,
        paperIds: normalizedPaperIds,
      });

      if (records.length === 0) {
        throw new Error('Selected papers were not found.');
      }

      return records.map((record) => ({
        ...record,
        warnings: normalizeWarnings(record.warnings),
      }));
    },
  };
};
