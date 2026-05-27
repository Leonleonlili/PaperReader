import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

import type {
  CreatePresentationJobInput,
  PresentationDeckExportedFile,
  PresentationJobDeck,
  PresentationJobPlan,
  PresentationJobResearchBrief,
  PresentationJobSnapshot,
  PresentationJobStage,
  PresentationJobStatus,
} from '../../../shared/presentation';

interface PresentationJobRow {
  created_at: string;
  deck_json: string | null;
  error_message: string | null;
  exported_files_json: string;
  id: string;
  plan_json: string | null;
  request_json: string;
  research_brief_json: string | null;
  stage: PresentationJobStage;
  status: PresentationJobStatus;
  updated_at: string;
}

const parseJson = <T>(value: string): T => {
  return JSON.parse(value) as T;
};

const parseOptionalJson = <T>(value: string | null): T | null => {
  return value === null ? null : parseJson<T>(value);
};

const readSnapshotRow = (
  database: DatabaseSync,
  jobId: string,
): PresentationJobRow => {
  const row = database
    .prepare(
      `
        SELECT
          id,
          status,
          stage,
          request_json,
          research_brief_json,
          plan_json,
          deck_json,
          exported_files_json,
          error_message,
          created_at,
          updated_at
        FROM presentation_jobs
        WHERE id = ?
      `,
    )
    .get(jobId) as unknown as PresentationJobRow | undefined;

  if (row === undefined) {
    throw new Error('Presentation job not found.');
  }

  return row;
};

const mapSnapshot = (row: PresentationJobRow): PresentationJobSnapshot => {
  return {
    createdAt: row.created_at,
    deck: parseOptionalJson<PresentationJobDeck>(row.deck_json),
    errorMessage: row.error_message,
    exportedFiles: parseJson<PresentationDeckExportedFile[]>(
      row.exported_files_json,
    ),
    jobId: row.id,
    plan: parseOptionalJson<PresentationJobPlan>(row.plan_json),
    request: parseJson(row.request_json),
    researchBrief: parseOptionalJson<PresentationJobResearchBrief>(
      row.research_brief_json,
    ),
    stage: row.stage,
    status: row.status,
    updatedAt: row.updated_at,
  };
};

const updateJobRecord = ({
  database,
  deck,
  errorMessage,
  exportedFiles,
  jobId,
  plan,
  researchBrief,
  stage,
  status,
}: {
  database: DatabaseSync;
  deck?: PresentationJobDeck | null;
  errorMessage?: string | null;
  exportedFiles?: PresentationDeckExportedFile[];
  jobId: string;
  plan?: PresentationJobPlan | null;
  researchBrief?: PresentationJobResearchBrief | null;
  stage?: PresentationJobStage;
  status?: PresentationJobStatus;
}): PresentationJobSnapshot => {
  const current = mapSnapshot(readSnapshotRow(database, jobId));
  const nextUpdatedAt = new Date().toISOString();

  database
    .prepare(
      `
        UPDATE presentation_jobs
        SET
          status = ?,
          stage = ?,
          research_brief_json = ?,
          plan_json = ?,
          deck_json = ?,
          exported_files_json = ?,
          error_message = ?,
          updated_at = ?
        WHERE id = ?
      `,
    )
    .run(
      status ?? current.status,
      stage ?? current.stage,
      JSON.stringify(researchBrief ?? current.researchBrief),
      JSON.stringify(plan ?? current.plan),
      JSON.stringify(deck ?? current.deck),
      JSON.stringify(exportedFiles ?? current.exportedFiles),
      errorMessage ?? current.errorMessage,
      nextUpdatedAt,
      jobId,
    );

  return mapSnapshot(readSnapshotRow(database, jobId));
};

export const createPresentationJobStore = ({
  database,
}: {
  database: DatabaseSync;
}) => {
  return {
    createJob: (input: CreatePresentationJobInput): PresentationJobSnapshot => {
      const now = new Date().toISOString();
      const jobId = randomUUID();
      const request = {
        allowModelSupplement: true,
        assetPolicy: 'extract-or-fallback' as const,
        citationPolicy: 'page-level-when-possible' as const,
        createdAt: now,
        deckLength: input.deckLength,
        jobId,
        language: input.language,
        mode: input.mode,
        paperIds: input.paperIds,
        template: input.template,
        updatedAt: now,
      };

      database
        .prepare(
          `
            INSERT INTO presentation_jobs (
              id,
              status,
              stage,
              request_json,
              research_brief_json,
              plan_json,
              deck_json,
              exported_files_json,
              error_message,
              created_at,
              updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
        )
        .run(
          jobId,
          'active',
          'idle',
          JSON.stringify(request),
          null,
          null,
          null,
          '[]',
          null,
          now,
          now,
        );

      return mapSnapshot(readSnapshotRow(database, jobId));
    },

    getJobSnapshot: ({ jobId }: { jobId: string }): PresentationJobSnapshot => {
      return mapSnapshot(readSnapshotRow(database, jobId));
    },

    updateStage: ({
      jobId,
      stage,
    }: {
      jobId: string;
      stage: PresentationJobStage;
    }): PresentationJobSnapshot => {
      return updateJobRecord({ database, jobId, stage });
    },

    saveResearchBrief: ({
      jobId,
      researchBrief,
      stage = 'importing-sources',
    }: {
      jobId: string;
      researchBrief: PresentationJobResearchBrief;
      stage?: PresentationJobStage;
    }): PresentationJobSnapshot => {
      return updateJobRecord({ database, jobId, researchBrief, stage });
    },

    savePlan: ({
      jobId,
      plan,
      stage = 'awaiting-design-confirmation',
    }: {
      jobId: string;
      plan: PresentationJobPlan;
      stage?: PresentationJobStage;
    }): PresentationJobSnapshot => {
      return updateJobRecord({ database, jobId, plan, stage });
    },

    approvePlan: ({ jobId }: { jobId: string }): PresentationJobSnapshot => {
      const current = mapSnapshot(readSnapshotRow(database, jobId));

      if (current.plan === null) {
        throw new Error('Presentation plan not found.');
      }

      return updateJobRecord({
        database,
        jobId,
        plan: {
          ...current.plan,
          reviewStatus: 'user-approved',
        },
      });
    },

    saveDeck: ({
      deck,
      jobId,
      stage = 'generating-svg',
    }: {
      deck: PresentationJobDeck;
      jobId: string;
      stage?: PresentationJobStage;
    }): PresentationJobSnapshot => {
      return updateJobRecord({
        database,
        deck,
        jobId,
        stage,
        status: stage === 'completed' ? 'completed' : undefined,
      });
    },

    addExportedFile: ({
      exportedFile,
      jobId,
    }: {
      exportedFile: PresentationDeckExportedFile;
      jobId: string;
    }): PresentationJobSnapshot => {
      const current = mapSnapshot(readSnapshotRow(database, jobId));

      return updateJobRecord({
        database,
        exportedFiles: [...current.exportedFiles, exportedFile],
        jobId,
        stage: exportedFile.format === 'pptx' ? 'completed' : current.stage,
        status: exportedFile.format === 'pptx' ? 'completed' : current.status,
      });
    },

    markFailed: ({
      errorMessage,
      jobId,
    }: {
      errorMessage: string;
      jobId: string;
    }): PresentationJobSnapshot => {
      return updateJobRecord({
        database,
        errorMessage,
        jobId,
        stage: 'failed',
        status: 'failed',
      });
    },
  };
};
