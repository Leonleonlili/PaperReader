import assert from 'node:assert/strict';
import test from 'node:test';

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
  type PresentationJobSnapshot,
} from '../../../../src/shared/presentation';
import { registerPresentationIpc } from '../../../../src/main/ipc/registerPresentationIpc';

const samplePresentationJobSnapshot = (): PresentationJobSnapshot => ({
  createdAt: '2026-04-23T10:00:00.000Z',
  deck: null,
  errorMessage: null,
  exportedFiles: [],
  jobId: 'job-1',
  plan: null,
  request: {
    allowModelSupplement: true,
    assetPolicy: 'extract-or-fallback',
    citationPolicy: 'page-level-when-possible',
    createdAt: '2026-04-23T10:00:00.000Z',
    deckLength: 'standard',
    jobId: 'job-1',
    language: 'zh',
    mode: 'single-paper',
    paperIds: ['paper-1'],
    template: 'lab-meeting',
    updatedAt: '2026-04-23T10:00:00.000Z',
  },
  researchBrief: null,
  stage: 'idle',
  status: 'active',
  updatedAt: '2026-04-23T10:00:00.000Z',
});

test('registerPresentationIpc removes old handlers and routes the workflow plus export dialog', async () => {
  const removedChannels: string[] = [];
  const registeredHandlers = new Map<
    string,
    (event: unknown, input: unknown) => Promise<unknown>
  >();
  const serviceCalls: string[] = [];

  registerPresentationIpc({
    browserWindowModule: {
      fromWebContents: () => ({ id: 1 }) as never,
    },
    dialogModule: {
      showSaveDialog: async () => ({
        canceled: false,
        filePath: 'C:\\Exports\\paper-report.pptx',
      }),
    },
    ipcMainModule: {
      handle: (channel, handler) => {
        registeredHandlers.set(channel, handler);
      },
      removeHandler: (channel) => {
        removedChannels.push(channel);
      },
    },
    presentationService: {
      approvePlan: async () => {
        serviceCalls.push('approvePlan');
        return samplePresentationJobSnapshot();
      },
      buildDeck: async () => {
        serviceCalls.push('buildDeck');
        return samplePresentationJobSnapshot();
      },
      buildPlan: async () => {
        serviceCalls.push('buildPlan');
        return samplePresentationJobSnapshot();
      },
      buildResearchBrief: async () => {
        serviceCalls.push('buildResearchBrief');
        return samplePresentationJobSnapshot();
      },
      createJob: async () => {
        serviceCalls.push('createJob');
        return samplePresentationJobSnapshot();
      },
      exportDeck: async (input) => {
        serviceCalls.push(`exportDeck:${input.targetFilePath}`);
        return {
          canceled: false,
          filePath: 'C:\\Exports\\paper-report.pptx',
          format: 'pptx' as const,
          warnings: [],
        };
      },
      getJobSnapshot: async () => {
        serviceCalls.push('getJobSnapshot');
        return samplePresentationJobSnapshot();
      },
      readSvgPreview: async () => {
        serviceCalls.push('readSvgPreview');
        return {
          content: '<svg/>',
          jobId: 'job-1',
          svgPath: 'C:\\jobs\\job-1\\ppt-master-project\\svg_final\\slide_01.svg',
        };
      },
      revisePlan: async () => {
        serviceCalls.push('revisePlan');
        return samplePresentationJobSnapshot();
      },
    },
  });

  assert.deepEqual(removedChannels, [
    PRESENTATION_CREATE_JOB_CHANNEL,
    PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL,
    PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL,
    PRESENTATION_BUILD_PLAN_CHANNEL,
    PRESENTATION_REVISE_PLAN_CHANNEL,
    PRESENTATION_APPROVE_PLAN_CHANNEL,
    PRESENTATION_BUILD_DECK_CHANNEL,
    PRESENTATION_EXPORT_DECK_CHANNEL,
    PRESENTATION_READ_SVG_PREVIEW_CHANNEL,
  ]);
  assert.ok(registeredHandlers.has(PRESENTATION_EXPORT_DECK_CHANNEL));
  assert.ok(registeredHandlers.has(PRESENTATION_BUILD_PLAN_CHANNEL));

  await registeredHandlers.get(PRESENTATION_BUILD_PLAN_CHANNEL)?.(
    {},
    { jobId: 'job-1' },
  );
  await registeredHandlers.get(PRESENTATION_EXPORT_DECK_CHANNEL)?.(
    { sender: {} },
    { format: 'pptx', jobId: 'job-1' },
  );

  assert.deepEqual(serviceCalls, [
    'buildPlan',
    'exportDeck:C:\\Exports\\paper-report.pptx',
  ]);
});

test('registerPresentationIpc reads SVG preview content through presentation service', async () => {
  const handled = new Map<
    string,
    (event: unknown, input: unknown) => Promise<unknown>
  >();

  registerPresentationIpc({
    ipcMainModule: {
      handle: (channel, listener) => {
        handled.set(channel, listener);
      },
      removeHandler: () => undefined,
    },
    presentationService: {
      approvePlan: async () => samplePresentationJobSnapshot(),
      buildDeck: async () => samplePresentationJobSnapshot(),
      buildPlan: async () => samplePresentationJobSnapshot(),
      buildResearchBrief: async () => samplePresentationJobSnapshot(),
      createJob: async () => samplePresentationJobSnapshot(),
      exportDeck: async () => ({
        canceled: false,
        filePath: null,
        format: 'pptx',
        warnings: [],
      }),
      getJobSnapshot: async () => samplePresentationJobSnapshot(),
      readSvgPreview: async ({ jobId, svgPath }) => ({
        content: '<svg/>',
        jobId,
        svgPath,
      }),
      revisePlan: async () => samplePresentationJobSnapshot(),
    },
  });

  const result = await handled.get(PRESENTATION_READ_SVG_PREVIEW_CHANNEL)?.(
    {},
    {
      jobId: 'job-1',
      svgPath: 'C:\\jobs\\job-1\\ppt-master-project\\svg_final\\slide_01.svg',
    },
  );

  assert.deepEqual(result, {
    content: '<svg/>',
    jobId: 'job-1',
    svgPath: 'C:\\jobs\\job-1\\ppt-master-project\\svg_final\\slide_01.svg',
  });
});
