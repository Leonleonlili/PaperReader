import { BrowserWindow, dialog, ipcMain } from 'electron';

import type {
  CreatePresentationJobInput,
  ExportPresentationDeckInput,
  PresentationDeckExportResult,
  PresentationJobSnapshot,
  ReadPresentationSvgPreviewInput,
  ReadPresentationSvgPreviewResult,
  RevisePresentationPlanInput,
} from '../../shared/presentation';
import {
  PRESENTATION_APPROVE_PLAN_CHANNEL,
  PRESENTATION_BUILD_DECK_CHANNEL,
  PRESENTATION_BUILD_PLAN_CHANNEL,
  PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL,
  PRESENTATION_CREATE_JOB_CHANNEL,
  PRESENTATION_EXPORT_DECK_CHANNEL,
  PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL,
  PRESENTATION_READ_SVG_PREVIEW_CHANNEL,
  PRESENTATION_REVISE_PLAN_CHANNEL,
} from '../../shared/presentation';

interface PresentationIpcMainModule {
  handle: (
    channel: string,
    listener: (event: unknown, input: unknown) => Promise<unknown>,
  ) => void;
  removeHandler: (channel: string) => void;
}

interface BrowserWindowModule {
  fromWebContents: (webContents: unknown) => BrowserWindow | null;
}

export const registerPresentationIpc = ({
  browserWindowModule = BrowserWindow,
  dialogModule = dialog,
  ipcMainModule = ipcMain,
  presentationService,
}: {
  browserWindowModule?: BrowserWindowModule;
  dialogModule?: Pick<typeof dialog, 'showSaveDialog'>;
  ipcMainModule?: PresentationIpcMainModule;
  presentationService: {
    approvePlan: (input: { jobId: string }) => Promise<PresentationJobSnapshot>;
    buildDeck: (input: { jobId: string }) => Promise<PresentationJobSnapshot>;
    buildPlan: (input: { jobId: string }) => Promise<PresentationJobSnapshot>;
    buildResearchBrief: (input: {
      jobId: string;
    }) => Promise<PresentationJobSnapshot>;
    createJob: (
      input: CreatePresentationJobInput,
    ) => Promise<PresentationJobSnapshot>;
    exportDeck: (input: {
      alsoExportPdf?: boolean;
      format: 'pptx';
      jobId: string;
      targetFilePath: string;
    }) => Promise<PresentationDeckExportResult>;
    getJobSnapshot: (input: {
      jobId: string;
    }) => Promise<PresentationJobSnapshot>;
    readSvgPreview: (
      input: ReadPresentationSvgPreviewInput,
    ) => Promise<ReadPresentationSvgPreviewResult>;
    revisePlan: (
      input: RevisePresentationPlanInput,
    ) => Promise<PresentationJobSnapshot>;
  };
}): void => {
  [
    PRESENTATION_CREATE_JOB_CHANNEL,
    PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL,
    PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL,
    PRESENTATION_BUILD_PLAN_CHANNEL,
    PRESENTATION_REVISE_PLAN_CHANNEL,
    PRESENTATION_APPROVE_PLAN_CHANNEL,
    PRESENTATION_BUILD_DECK_CHANNEL,
    PRESENTATION_EXPORT_DECK_CHANNEL,
    PRESENTATION_READ_SVG_PREVIEW_CHANNEL,
  ].forEach((channel) => {
    ipcMainModule.removeHandler(channel);
  });

  ipcMainModule.handle(
    PRESENTATION_CREATE_JOB_CHANNEL,
    async (_, input: CreatePresentationJobInput) =>
      presentationService.createJob(input),
  );
  ipcMainModule.handle(
    PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL,
    async (_, input: { jobId: string }) =>
      presentationService.getJobSnapshot(input),
  );
  ipcMainModule.handle(
    PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL,
    async (_, input: { jobId: string }) =>
      presentationService.buildResearchBrief(input),
  );
  ipcMainModule.handle(
    PRESENTATION_BUILD_PLAN_CHANNEL,
    async (_, input: { jobId: string }) =>
      presentationService.buildPlan(input),
  );
  ipcMainModule.handle(
    PRESENTATION_REVISE_PLAN_CHANNEL,
    async (_, input: RevisePresentationPlanInput) =>
      presentationService.revisePlan(input),
  );
  ipcMainModule.handle(
    PRESENTATION_APPROVE_PLAN_CHANNEL,
    async (_, input: { jobId: string }) =>
      presentationService.approvePlan(input),
  );
  ipcMainModule.handle(
    PRESENTATION_BUILD_DECK_CHANNEL,
    async (_, input: { jobId: string }) =>
      presentationService.buildDeck(input),
  );
  ipcMainModule.handle(
    PRESENTATION_EXPORT_DECK_CHANNEL,
    async (event, input: ExportPresentationDeckInput) => {
      const ownerWindow =
        'sender' in (event as { sender?: unknown })
          ? browserWindowModule.fromWebContents(
              (event as { sender: unknown }).sender,
            )
          : null;
      const saveResult = await dialogModule.showSaveDialog(
        ownerWindow ?? undefined,
        {
          defaultPath: 'paper-report.pptx',
          filters: [
            {
              extensions: ['pptx'],
              name: 'PowerPoint Files',
            },
          ],
        },
      );

      if (saveResult.canceled || saveResult.filePath === undefined) {
        return {
          canceled: true,
          filePath: null,
          format: input.format,
          warnings: [],
        } satisfies PresentationDeckExportResult;
      }

      return presentationService.exportDeck({
        alsoExportPdf: input.alsoExportPdf,
        format: input.format,
        jobId: input.jobId,
        targetFilePath: saveResult.filePath,
      });
    },
  );
  ipcMainModule.handle(
    PRESENTATION_READ_SVG_PREVIEW_CHANNEL,
    async (
      _,
      input: ReadPresentationSvgPreviewInput,
    ): Promise<ReadPresentationSvgPreviewResult> =>
      presentationService.readSvgPreview(input),
  );
};
