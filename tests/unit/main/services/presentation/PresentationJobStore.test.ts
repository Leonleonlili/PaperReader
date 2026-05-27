import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { initializeDatabase } from '../../../../../src/main/db/initializeDatabase';
import { createPresentationJobStore } from '../../../../../src/main/services/presentation/PresentationJobStore';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-user-data-'));
};

test('PresentationJobStore creates, reloads, and updates a presentation job snapshot', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database } = initializeDatabase({ userDataPath });
    const store = createPresentationJobStore({ database });

    const snapshot = store.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'lab-meeting',
    });

    assert.equal(snapshot.stage, 'idle');
    assert.equal(snapshot.plan, null);

    const withBrief = store.saveResearchBrief({
      jobId: snapshot.jobId,
      researchBrief: {
        comparisonAxes: [],
        jobId: snapshot.jobId,
        knownEvidence: [],
        mode: 'single-paper',
        modelSupplementCandidates: [],
        openQuestions: [],
        paperFindings: [],
        researchNarrative: 'Explain the paper in a lab meeting style.',
        sourceMap: [],
        topicSummary: 'Paper summary',
      },
    });

    assert.equal(withBrief.stage, 'importing-sources');
    assert.equal(withBrief.researchBrief?.topicSummary, 'Paper summary');
    assert.equal(
      store.getJobSnapshot({ jobId: snapshot.jobId }).researchBrief?.topicSummary,
      'Paper summary',
    );

    database.close();
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('PresentationJobStore saves PPTMaster design confirmation and artifacts', () => {
  const userDataPath = mkdtempSync(join(tmpdir(), 'paper-reader-pptmaster-store-'));
  let database: ReturnType<typeof initializeDatabase>['database'] | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const store = createPresentationJobStore({ database });
    const created = store.createJob({
      deckLength: 'standard',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'ppt-master-academic',
    });
    const design = {
      canvasFormat: 'ppt169',
      colorScheme: 'white background with blue academic accents',
      iconUsage: 'minimal outline icons for section markers',
      imageUsage: 'use paper figures and generated SVG diagrams',
      pageCountRange: '10-12',
      slideOutline: [
        {
          goal: 'Introduce the paper problem',
          rhythm: 'anchor' as const,
          slideId: 'P01',
          sourceHints: ['abstract'],
          title: 'Problem and Motivation',
        },
      ],
      styleObjective: 'academic conference report',
      targetAudience: 'graduate lab meeting',
      typographyPlan: 'Microsoft YaHei for CJK text and Arial for Latin text',
    };
    const savedPlan = store.savePlan({
      jobId: created.jobId,
      plan: design,
      stage: 'awaiting-design-confirmation',
    });
    const artifacts = {
      designSpecPath: 'C:\\jobs\\job-1\\ppt-master-project\\design_spec.md',
      exportedPptxPath: 'C:\\jobs\\job-1\\ppt-master-project\\exports\\deck.pptx',
      logsPath: 'C:\\jobs\\job-1\\logs',
      projectPath: 'C:\\jobs\\job-1\\ppt-master-project',
      sourcesMarkdownPaths: ['C:\\jobs\\job-1\\ppt-master-project\\sources\\paper.md'],
      specLockPath: 'C:\\jobs\\job-1\\ppt-master-project\\spec_lock.md',
      svgFinalDir: 'C:\\jobs\\job-1\\ppt-master-project\\svg_final',
      svgOutputDir: 'C:\\jobs\\job-1\\ppt-master-project\\svg_output',
      svgPreviewPaths: ['C:\\jobs\\job-1\\ppt-master-project\\svg_final\\slide_01.svg'],
    };
    const savedDeck = store.saveDeck({
      deck: artifacts,
      jobId: created.jobId,
      stage: 'completed',
    });

    assert.deepEqual(savedPlan.plan, design);
    assert.deepEqual(savedDeck.deck, artifacts);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
