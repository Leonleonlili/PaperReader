import assert from 'node:assert/strict';
import test from 'node:test';

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import type { PresentationJobSnapshot } from '../../../src/shared/presentation';
import { PresentationDialog } from '../../../src/renderer/features/presentation/PresentationDialog';

const samplePresentationJobSnapshotWithPlan = (): PresentationJobSnapshot => ({
  createdAt: '2026-04-23T10:00:00.000Z',
  deck: null,
  errorMessage: null,
  exportedFiles: [],
  jobId: 'job-1',
  plan: {
    canvasFormat: 'ppt169',
    colorScheme: 'white and blue',
    iconUsage: 'minimal',
    imageUsage: 'paper figures',
    pageCountRange: '8-10',
    reviewStatus: 'draft',
    slideOutline: [
      {
        goal: 'Explain why the paper matters.',
        rhythm: 'anchor',
        slideId: 'P01',
        sourceHints: ['abstract'],
        title: 'Motivation',
      },
    ],
    styleObjective: 'academic report',
    targetAudience: 'lab meeting',
    typographyPlan: 'Microsoft YaHei',
  },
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
    template: 'ppt-master-academic',
    updatedAt: '2026-04-23T10:00:00.000Z',
  },
  researchBrief: null,
  stage: 'awaiting-design-confirmation',
  status: 'active',
  updatedAt: '2026-04-23T10:05:00.000Z',
});

test('PresentationDialog renders source selection, review plan, and approval actions', () => {
  const markup = renderToStaticMarkup(
    <PresentationDialog
      availablePapers={[
        {
          folderId: 'folder-1',
          folderName: 'Systems',
          id: 'paper-1',
          parseErrorMessage: null,
          parseStatus: 'done',
          sourceType: 'imported',
          title: 'Paper One',
        },
      ]}
      currentStep="review-plan"
      draftRequest={{
        deckLength: 'standard',
        language: 'zh',
        mode: 'single-paper',
        paperIds: ['paper-1'],
        template: 'ppt-master-academic',
      }}
      errorMessage={null}
      isBusy={false}
      isOpen={true}
      jobSnapshot={samplePresentationJobSnapshotWithPlan()}
      onApprovePlan={() => undefined}
      onBuildPlan={() => undefined}
      onClose={() => undefined}
      onDraftChange={() => undefined}
      onExportDeck={() => undefined}
      onRevisePlan={() => undefined}
      onSelectPaper={() => undefined}
      onSelectSvgPreview={() => undefined}
      svgPreviewContent={null}
      svgPreviewError={null}
      svgPreviewIndex={0}
    />,
  );

  assert.match(markup, /Generate PPT/i);
  assert.match(markup, /Select Sources/i);
  assert.match(markup, /Review PPTMaster Design/i);
  assert.match(markup, /Confirm Design And Generate/i);
  assert.match(markup, /Eight Confirmations/i);
});

test('PresentationDialog renders PPTMaster design confirmation', () => {
  const markup = renderToStaticMarkup(
    <PresentationDialog
      availablePapers={[]}
      currentStep="review-plan"
      draftRequest={{
        deckLength: 'standard',
        language: 'zh',
        mode: 'single-paper',
        paperIds: ['paper-1'],
        template: 'ppt-master-academic',
      }}
      errorMessage={null}
      isBusy={false}
      isOpen={true}
      jobSnapshot={{
        createdAt: '2026-05-04T00:00:00.000Z',
        deck: null,
        errorMessage: null,
        exportedFiles: [],
        jobId: 'job-1',
        plan: {
          canvasFormat: 'ppt169',
          colorScheme: 'white and blue',
          iconUsage: 'minimal',
          imageUsage: 'paper figures',
          pageCountRange: '8-10',
          reviewStatus: 'draft',
          slideOutline: [
            {
              goal: 'Explain the paper problem',
              rhythm: 'anchor',
              slideId: 'P01',
              sourceHints: ['abstract'],
              title: 'Problem',
            },
          ],
          styleObjective: 'academic report',
          targetAudience: 'lab meeting',
          typographyPlan: 'Microsoft YaHei',
        },
        request: {
          allowModelSupplement: true,
          assetPolicy: 'extract-or-fallback',
          citationPolicy: 'page-level-when-possible',
          createdAt: '2026-05-04T00:00:00.000Z',
          deckLength: 'standard',
          jobId: 'job-1',
          language: 'zh',
          mode: 'single-paper',
          paperIds: ['paper-1'],
          template: 'ppt-master-academic',
          updatedAt: '2026-05-04T00:00:00.000Z',
        },
        researchBrief: null,
        stage: 'awaiting-design-confirmation',
        status: 'active',
        updatedAt: '2026-05-04T00:00:00.000Z',
      }}
      onApprovePlan={() => undefined}
      onBuildPlan={() => undefined}
      onClose={() => undefined}
      onDraftChange={() => undefined}
      onExportDeck={() => undefined}
      onRevisePlan={() => undefined}
      onSelectPaper={() => undefined}
      onSelectSvgPreview={() => undefined}
      svgPreviewContent={null}
      svgPreviewError={null}
      svgPreviewIndex={0}
    />,
  );

  assert.match(markup, /Eight Confirmations/);
  assert.match(markup, /academic report/);
  assert.match(markup, /Problem/);
});

test('PresentationDialog renders generation status and selected source summary', () => {
  const markup = renderToStaticMarkup(
    <PresentationDialog
      availablePapers={[
        {
          folderId: 'folder-1',
          folderName: 'Systems',
          id: 'paper-1',
          parseErrorMessage: null,
          parseStatus: 'done',
          sourceType: 'imported',
          title: 'Paper One',
        },
      ]}
      currentStep="review-plan"
      draftRequest={{
        deckLength: 'standard',
        language: 'zh',
        mode: 'single-paper',
        paperIds: ['paper-1'],
        template: 'ppt-master-academic',
      }}
      errorMessage={null}
      isBusy={false}
      isOpen={true}
      jobSnapshot={samplePresentationJobSnapshotWithPlan()}
      onApprovePlan={() => undefined}
      onBuildPlan={() => undefined}
      onClose={() => undefined}
      onDraftChange={() => undefined}
      onExportDeck={() => undefined}
      onRevisePlan={() => undefined}
      onSelectPaper={() => undefined}
      onSelectSvgPreview={() => undefined}
      svgPreviewContent={null}
      svgPreviewError={null}
      svgPreviewIndex={0}
    />,
  );

  assert.match(markup, /Selected Sources/i);
  assert.match(markup, /1 paper selected/i);
  assert.match(markup, /PPTMaster Stage/i);
  assert.match(markup, /awaiting-design-confirmation/i);
  assert.match(markup, /Evidence-led/i);
});

test('PresentationDialog labels active SVG preview page controls', () => {
  const markup = renderToStaticMarkup(
    <PresentationDialog
      availablePapers={[]}
      currentStep="generate-export"
      draftRequest={{
        deckLength: 'standard',
        language: 'zh',
        mode: 'single-paper',
        paperIds: ['paper-1'],
        template: 'ppt-master-academic',
      }}
      errorMessage={null}
      isBusy={false}
      isOpen={true}
      jobSnapshot={{
        createdAt: '2026-05-04T00:00:00.000Z',
        deck: {
          designSpecPath: 'C:\\jobs\\job-1\\design_spec.md',
          exportedPptxPath: 'C:\\jobs\\job-1\\exports\\deck.pptx',
          logsPath: 'C:\\jobs\\job-1\\logs',
          projectPath: 'C:\\jobs\\job-1',
          sourcesMarkdownPaths: [],
          specLockPath: 'C:\\jobs\\job-1\\spec_lock.md',
          svgFinalDir: 'C:\\jobs\\job-1\\svg_final',
          svgOutputDir: 'C:\\jobs\\job-1\\svg_output',
          svgPreviewPaths: [
            'C:\\jobs\\job-1\\svg_final\\slide_01.svg',
            'C:\\jobs\\job-1\\svg_final\\slide_02.svg',
          ],
        },
        errorMessage: null,
        exportedFiles: [],
        jobId: 'job-1',
        plan: null,
        request: {
          allowModelSupplement: true,
          assetPolicy: 'extract-or-fallback',
          citationPolicy: 'page-level-when-possible',
          createdAt: '2026-05-04T00:00:00.000Z',
          deckLength: 'standard',
          jobId: 'job-1',
          language: 'zh',
          mode: 'single-paper',
          paperIds: ['paper-1'],
          template: 'ppt-master-academic',
          updatedAt: '2026-05-04T00:00:00.000Z',
        },
        researchBrief: null,
        stage: 'completed',
        status: 'completed',
        updatedAt: '2026-05-04T00:00:00.000Z',
      }}
      onApprovePlan={() => undefined}
      onBuildPlan={() => undefined}
      onClose={() => undefined}
      onDraftChange={() => undefined}
      onExportDeck={() => undefined}
      onRevisePlan={() => undefined}
      onSelectPaper={() => undefined}
      onSelectSvgPreview={() => undefined}
      svgPreviewContent="<svg viewBox=&quot;0 0 1280 720&quot;></svg>"
      svgPreviewError={null}
      svgPreviewIndex={1}
    />,
  );

  assert.match(markup, /aria-label="Preview slide 2"/);
  assert.match(markup, /data-preview-active="true"/);
});

test('PresentationDialog renders read-only SVG preview after generation', () => {
  const markup = renderToStaticMarkup(
    <PresentationDialog
      availablePapers={[]}
      currentStep="generate-export"
      draftRequest={{
        deckLength: 'standard',
        language: 'zh',
        mode: 'single-paper',
        paperIds: ['paper-1'],
        template: 'ppt-master-academic',
      }}
      errorMessage={null}
      isBusy={false}
      isOpen={true}
      jobSnapshot={{
        createdAt: '2026-05-04T00:00:00.000Z',
        deck: {
          designSpecPath: 'C:\\jobs\\job-1\\design_spec.md',
          exportedPptxPath: 'C:\\jobs\\job-1\\exports\\deck.pptx',
          logsPath: 'C:\\jobs\\job-1\\logs',
          projectPath: 'C:\\jobs\\job-1',
          sourcesMarkdownPaths: [],
          specLockPath: 'C:\\jobs\\job-1\\spec_lock.md',
          svgFinalDir: 'C:\\jobs\\job-1\\svg_final',
          svgOutputDir: 'C:\\jobs\\job-1\\svg_output',
          svgPreviewPaths: ['C:\\jobs\\job-1\\svg_final\\slide_01.svg'],
        },
        errorMessage: null,
        exportedFiles: [],
        jobId: 'job-1',
        plan: null,
        request: {
          allowModelSupplement: true,
          assetPolicy: 'extract-or-fallback',
          citationPolicy: 'page-level-when-possible',
          createdAt: '2026-05-04T00:00:00.000Z',
          deckLength: 'standard',
          jobId: 'job-1',
          language: 'zh',
          mode: 'single-paper',
          paperIds: ['paper-1'],
          template: 'ppt-master-academic',
          updatedAt: '2026-05-04T00:00:00.000Z',
        },
        researchBrief: null,
        stage: 'completed',
        status: 'completed',
        updatedAt: '2026-05-04T00:00:00.000Z',
      }}
      onApprovePlan={() => undefined}
      onBuildPlan={() => undefined}
      onClose={() => undefined}
      onDraftChange={() => undefined}
      onExportDeck={() => undefined}
      onRevisePlan={() => undefined}
      onSelectPaper={() => undefined}
      onSelectSvgPreview={() => undefined}
      svgPreviewContent="<svg viewBox=&quot;0 0 1280 720&quot;></svg>"
      svgPreviewError={null}
      svgPreviewIndex={0}
    />,
  );

  assert.match(markup, /SVG Preview/);
  assert.match(markup, /aria-label="PPTMaster SVG preview"/);
  assert.match(markup, /<img[^>]+src="data:image\/svg\+xml/);
  assert.doesNotMatch(markup, /<svg viewBox/);
});

test('PresentationDialog hides SVG preview when PPTMaster has not produced SVG paths', () => {
  const markup = renderToStaticMarkup(
    <PresentationDialog
      availablePapers={[]}
      currentStep="review-plan"
      draftRequest={{
        deckLength: 'standard',
        language: 'zh',
        mode: 'single-paper',
        paperIds: ['paper-1'],
        template: 'ppt-master-academic',
      }}
      errorMessage={null}
      isBusy={false}
      isOpen={true}
      jobSnapshot={{
        ...samplePresentationJobSnapshotWithPlan(),
        deck: {
          designSpecPath: null,
          exportedPptxPath: null,
          logsPath: 'C:\\jobs\\job-1\\logs',
          projectPath: 'C:\\jobs\\job-1',
          sourcesMarkdownPaths: ['C:\\jobs\\job-1\\sources\\paper.md'],
          specLockPath: null,
          svgFinalDir: null,
          svgOutputDir: null,
          svgPreviewPaths: [],
        },
      }}
      onApprovePlan={() => undefined}
      onBuildPlan={() => undefined}
      onClose={() => undefined}
      onDraftChange={() => undefined}
      onExportDeck={() => undefined}
      onRevisePlan={() => undefined}
      onSelectPaper={() => undefined}
      onSelectSvgPreview={() => undefined}
      svgPreviewContent={null}
      svgPreviewError={null}
      svgPreviewIndex={0}
    />,
  );

  assert.doesNotMatch(markup, /SVG Preview/);
  assert.doesNotMatch(markup, /1 \/ 0/);
});
