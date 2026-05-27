import { useState } from 'react';

import type {
  CreatePresentationJobInput,
  PresentationJobSnapshot,
} from '../../../shared/presentation';
import type { AssistantSettingsSnapshot } from '../../../shared/settings';

const createInitialDraftRequest = (): CreatePresentationJobInput => ({
  deckLength: 'standard',
  language: 'zh',
  mode: 'single-paper',
  paperIds: [],
  template: 'ppt-master-academic',
});

const areDraftRequestsEqual = (
  left: CreatePresentationJobInput,
  right: CreatePresentationJobInput,
): boolean => {
  return (
    left.deckLength === right.deckLength &&
    left.language === right.language &&
    left.mode === right.mode &&
    left.template === right.template &&
    left.paperIds.length === right.paperIds.length &&
    left.paperIds.every((paperId, index) => paperId === right.paperIds[index])
  );
};

const getStepForSnapshot = (
  snapshot: PresentationJobSnapshot | null,
):
  | 'select-sources'
  | 'configure'
  | 'review-plan'
  | 'generate-export' => {
  if (snapshot?.deck !== null && snapshot?.deck !== undefined) {
    return 'generate-export';
  }

  if (snapshot?.plan !== null && snapshot?.plan !== undefined) {
    return 'review-plan';
  }

  return 'select-sources';
};

const getDraftValidationError = (
  draftRequest: CreatePresentationJobInput,
): string | null => {
  if (draftRequest.paperIds.length === 0) {
    return draftRequest.mode === 'single-paper'
      ? 'Select one paper before building the presentation plan.'
      : 'Select one or more papers before building the review plan.';
  }

  if (
    draftRequest.mode === 'single-paper' &&
    draftRequest.paperIds.length !== 1
  ) {
    return 'Single-paper mode requires exactly one selected paper.';
  }

  return null;
};

export const usePresentationState = ({
  onRequireSettings,
  settings,
}: {
  onRequireSettings: () => void;
  settings: AssistantSettingsSnapshot;
}) => {
  const [currentStep, setCurrentStep] = useState<
    'select-sources' | 'configure' | 'review-plan' | 'generate-export'
  >('select-sources');
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [jobSnapshot, setJobSnapshot] = useState<PresentationJobSnapshot | null>(
    null,
  );
  const [draftRequest, setDraftRequest] = useState<CreatePresentationJobInput>(
    createInitialDraftRequest,
  );
  const [svgPreviewContent, setSvgPreviewContent] = useState<string | null>(null);
  const [svgPreviewError, setSvgPreviewError] = useState<string | null>(null);
  const [svgPreviewIndex, setSvgPreviewIndex] = useState(0);

  const loadSvgPreview = async (
    snapshot: PresentationJobSnapshot,
    index: number,
  ): Promise<void> => {
    const svgPath =
      snapshot.deck !== null &&
      'svgPreviewPaths' in snapshot.deck
        ? snapshot.deck.svgPreviewPaths[index]
        : undefined;

    if (svgPath === undefined) {
      setSvgPreviewContent(null);
      setSvgPreviewError(null);
      return;
    }

    try {
      const result = await window.paperReader.presentation.readSvgPreview({
        jobId: snapshot.jobId,
        svgPath,
      });
      setSvgPreviewContent(result.content);
      setSvgPreviewError(null);
      setSvgPreviewIndex(index);
    } catch (error) {
      setSvgPreviewContent(null);
      setSvgPreviewError((error as Error).message);
      setSvgPreviewIndex(index);
    }
  };

  const ensureReady = (): boolean => {
    if (
      settings.enabledSource !== 'my-api' ||
      !settings.hasCompletedOnboarding ||
      !settings.secretStatus.hasApiKey
    ) {
      setErrorMessage(
        'Generate PPT requires My API settings with a saved API key. The built-in App API only supports Translate and Ask This Paper.',
      );
      onRequireSettings();
      return false;
    }

    return true;
  };

  const resetJobForDraftChange = (nextDraft: CreatePresentationJobInput) => {
    if (areDraftRequestsEqual(draftRequest, nextDraft)) {
      return;
    }

    setDraftRequest(nextDraft);
    setJobSnapshot(null);
    setCurrentStep('select-sources');
    setErrorMessage(null);
    setSvgPreviewContent(null);
    setSvgPreviewError(null);
    setSvgPreviewIndex(0);
  };

  const ensureJob = async (): Promise<PresentationJobSnapshot | null> => {
    if (!ensureReady()) {
      return null;
    }

    const validationError = getDraftValidationError(draftRequest);

    if (validationError !== null) {
      setErrorMessage(validationError);
      return null;
    }

    if (
      jobSnapshot !== null &&
      areDraftRequestsEqual(
        {
          deckLength: jobSnapshot.request.deckLength,
          language: jobSnapshot.request.language,
          mode: jobSnapshot.request.mode,
          paperIds: jobSnapshot.request.paperIds,
          template: jobSnapshot.request.template,
        },
        draftRequest,
      )
    ) {
      return jobSnapshot;
    }

    const createdJob = await window.paperReader.presentation.createJob(draftRequest);
    setJobSnapshot(createdJob);
    return createdJob;
  };

  return {
    buildDeck: async () => {
      const ensuredJob = await ensureJob();

      if (ensuredJob === null) {
        return;
      }

      setIsBusy(true);
      setErrorMessage(null);

      try {
        const approvedJob = await window.paperReader.presentation.approvePlan({
          jobId: ensuredJob.jobId,
        });
        const builtDeckJob = await window.paperReader.presentation.buildDeck({
          jobId: approvedJob.jobId,
        });
        setJobSnapshot(builtDeckJob);
        setCurrentStep('generate-export');
        await loadSvgPreview(builtDeckJob, 0);
      } catch (error) {
        setErrorMessage((error as Error).message);
      } finally {
        setIsBusy(false);
      }
    },
    buildPlan: async () => {
      const ensuredJob = await ensureJob();

      if (ensuredJob === null) {
        return;
      }

      setIsBusy(true);
      setErrorMessage(null);

      try {
        await window.paperReader.presentation.buildResearchBrief({
          jobId: ensuredJob.jobId,
        });
        const plannedJob = await window.paperReader.presentation.buildPlan({
          jobId: ensuredJob.jobId,
        });
        setJobSnapshot(plannedJob);
        setCurrentStep('review-plan');
      } catch (error) {
        setErrorMessage((error as Error).message);
      } finally {
        setIsBusy(false);
      }
    },
    close: () => {
      setIsOpen(false);
    },
    currentStep,
    draftRequest,
    errorMessage,
    exportDeck: async () => {
      if (jobSnapshot === null) {
        return;
      }

      setIsBusy(true);
      setErrorMessage(null);

      try {
        const exportResult = await window.paperReader.presentation.exportDeck({
          alsoExportPdf: false,
          format: 'pptx',
          jobId: jobSnapshot.jobId,
        });

        if (!exportResult.canceled) {
          const refreshedSnapshot = await window.paperReader.presentation.getJobSnapshot({
            jobId: jobSnapshot.jobId,
          });
          setJobSnapshot(refreshedSnapshot);
          setCurrentStep(getStepForSnapshot(refreshedSnapshot));
        }
      } catch (error) {
        setErrorMessage((error as Error).message);
      } finally {
        setIsBusy(false);
      }
    },
    isBusy,
    isOpen,
    jobSnapshot,
    open: () => {
      setCurrentStep(getStepForSnapshot(jobSnapshot));
      setErrorMessage(null);
      setIsOpen(true);
    },
    revisePlan: async (instruction: string) => {
      if (jobSnapshot === null) {
        return;
      }

      setIsBusy(true);
      setErrorMessage(null);

      try {
        const revisedJob = await window.paperReader.presentation.revisePlan({
          instruction,
          jobId: jobSnapshot.jobId,
        });
        setJobSnapshot(revisedJob);
        setCurrentStep('review-plan');
      } catch (error) {
        setErrorMessage((error as Error).message);
      } finally {
        setIsBusy(false);
      }
    },
    selectSvgPreview: async (index: number) => {
      if (jobSnapshot !== null) {
        await loadSvgPreview(jobSnapshot, index);
      }
    },
    svgPreviewContent,
    svgPreviewError,
    svgPreviewIndex,
    togglePaperSelection: (paperId: string) => {
      const nextPaperIds =
        draftRequest.mode === 'single-paper'
          ? [paperId]
          : draftRequest.paperIds.includes(paperId)
            ? draftRequest.paperIds.filter((candidate) => candidate !== paperId)
            : [...draftRequest.paperIds, paperId];

      resetJobForDraftChange({
        ...draftRequest,
        paperIds: nextPaperIds,
      });
    },
    updateDraftRequest: (nextDraft: CreatePresentationJobInput) => {
      resetJobForDraftChange(nextDraft);
    },
  };
};
