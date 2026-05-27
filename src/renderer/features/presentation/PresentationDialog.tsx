import type { LibraryPaperSummary } from '../../../shared/library';
import type {
  CreatePresentationJobInput,
  PresentationJobSnapshot,
  PptMasterArtifacts,
  PptMasterDesignConfirmation,
} from '../../../shared/presentation';

interface PresentationDialogProps {
  availablePapers: LibraryPaperSummary[];
  currentStep:
    | 'select-sources'
    | 'configure'
    | 'review-plan'
    | 'generate-export';
  draftRequest: CreatePresentationJobInput;
  errorMessage: string | null;
  isBusy: boolean;
  isOpen: boolean;
  jobSnapshot: PresentationJobSnapshot | null;
  onApprovePlan: () => void;
  onBuildPlan: () => void;
  onClose: () => void;
  onDraftChange: (nextDraft: CreatePresentationJobInput) => void;
  onExportDeck: () => void;
  onRevisePlan: (instruction: string) => void;
  onSelectPaper: (paperId: string) => void;
  onSelectSvgPreview: (index: number) => void;
  svgPreviewContent: string | null;
  svgPreviewError: string | null;
  svgPreviewIndex: number;
}

const buildPaperMeta = (paper: LibraryPaperSummary): string => {
  const folderLabel = paper.folderName ?? 'Unfiled';
  return `${folderLabel} - ${paper.parseStatus}`;
};

const isPptMasterDesignConfirmation = (
  plan: PresentationJobSnapshot['plan'],
): plan is PptMasterDesignConfirmation => {
  return plan !== null && 'slideOutline' in plan && 'canvasFormat' in plan;
};

const isPptMasterArtifacts = (
  deck: PresentationJobSnapshot['deck'],
): deck is PptMasterArtifacts => {
  return deck !== null && 'svgPreviewPaths' in deck && 'exportedPptxPath' in deck;
};

const buildSvgPreviewDataUri = (content: string | null): string | null => {
  if (content === null) {
    return null;
  }

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`;
};

export const PresentationDialog = ({
  availablePapers,
  currentStep,
  draftRequest,
  errorMessage,
  isBusy,
  isOpen,
  jobSnapshot,
  onApprovePlan,
  onBuildPlan,
  onClose,
  onDraftChange,
  onExportDeck,
  onSelectPaper,
  onSelectSvgPreview,
  svgPreviewContent,
  svgPreviewError,
  svgPreviewIndex,
}: PresentationDialogProps) => {
  if (!isOpen) {
    return null;
  }

  const hasSelectedPapers = draftRequest.paperIds.length > 0;
  const selectedPaperCount = draftRequest.paperIds.length;
  const selectedSourceSummary = `${selectedPaperCount} ${
    selectedPaperCount === 1 ? 'paper' : 'papers'
  } selected`;
  const pptMasterStage = jobSnapshot?.stage ?? 'draft';
  const planCandidate = jobSnapshot?.plan ?? null;
  const deckCandidate = jobSnapshot?.deck ?? null;
  const designConfirmation = isPptMasterDesignConfirmation(planCandidate)
    ? planCandidate
    : null;
  const pptMasterArtifacts = isPptMasterArtifacts(deckCandidate)
    ? deckCandidate
    : null;
  const previewArtifacts =
    pptMasterArtifacts !== null && pptMasterArtifacts.svgPreviewPaths.length > 0
      ? pptMasterArtifacts
      : null;
  const hasPlan = designConfirmation !== null;
  const hasDeck = pptMasterArtifacts?.exportedPptxPath != null;
  const svgPreviewDataUri = buildSvgPreviewDataUri(svgPreviewContent);

  return (
    <div className="dialog-backdrop" role="presentation">
      <div
        aria-labelledby="presentation-dialog-title"
        aria-modal="true"
        className="presentation-dialog"
        role="dialog"
      >
        <header className="presentation-dialog__header">
          <div>
            <p className="panel__eyebrow">Presentation Workflow</p>
            <h2 className="presentation-dialog__title" id="presentation-dialog-title">
              Generate PPT
            </h2>
          </div>
          <button
            className="dialog-close-button"
            disabled={isBusy}
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </header>
        <div className="presentation-dialog__steps">
          <span data-step-active={currentStep === 'select-sources'}>
            Select Sources
          </span>
          <span data-step-active={currentStep === 'configure'}>
            Configure Deck
          </span>
          <span data-step-active={currentStep === 'review-plan'}>
            Review PPTMaster Design
          </span>
          <span data-step-active={currentStep === 'generate-export'}>
            Preview And Export
          </span>
        </div>
        <div
          aria-label="Presentation status"
          className="presentation-dialog__status-bar"
        >
          <div className="presentation-dialog__status-item">
            <span>Selected Sources</span>
            <strong>{selectedSourceSummary}</strong>
          </div>
          <div className="presentation-dialog__status-item">
            <span>PPTMaster Stage</span>
            <strong>{pptMasterStage}</strong>
          </div>
          <div className="presentation-dialog__status-item">
            <span>Generation Logic</span>
            <strong>Evidence-led</strong>
          </div>
        </div>
        <div className="presentation-dialog__body">
          <section className="presentation-dialog__left">
            <div className="presentation-dialog__section-heading">
              <h3 className="presentation-dialog__section-title">
                Select Papers
              </h3>
            </div>
            <div className="presentation-dialog__config">
              <label className="dialog-field">
                <span className="dialog-field__label">Mode</span>
                <select
                  className="dialog-select"
                  disabled={isBusy}
                  onChange={(event) =>
                    onDraftChange({
                      ...draftRequest,
                      mode: event.target.value as
                        | 'single-paper'
                        | 'multi-paper-review',
                      paperIds: [],
                    })
                  }
                  value={draftRequest.mode}
                >
                  <option value="single-paper">Single Paper</option>
                  <option value="multi-paper-review">Multi-Paper Review</option>
                </select>
              </label>
              <label className="dialog-field">
                <span className="dialog-field__label">Language</span>
                <select
                  className="dialog-select"
                  disabled={isBusy}
                  onChange={(event) =>
                    onDraftChange({
                      ...draftRequest,
                      language: event.target.value as 'zh' | 'en',
                    })
                  }
                  value={draftRequest.language}
                >
                  <option value="zh">Chinese</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="dialog-field">
                <span className="dialog-field__label">Deck Length</span>
                <select
                  className="dialog-select"
                  disabled={isBusy}
                  onChange={(event) =>
                    onDraftChange({
                      ...draftRequest,
                      deckLength: event.target.value as
                        | 'short'
                        | 'standard'
                        | 'deep-dive',
                    })
                  }
                  value={draftRequest.deckLength}
                >
                  <option value="short">Short</option>
                  <option value="standard">Standard</option>
                  <option value="deep-dive">Deep Dive</option>
                </select>
              </label>
            </div>
            <div className="presentation-dialog__paper-list">
              {availablePapers.map((paper) => (
                <label className="presentation-paper-option" key={paper.id}>
                  <input
                    checked={draftRequest.paperIds.includes(paper.id)}
                    disabled={isBusy}
                    name="presentation-paper"
                    onChange={() => onSelectPaper(paper.id)}
                    type={draftRequest.mode === 'single-paper' ? 'radio' : 'checkbox'}
                  />
                  <span className="presentation-paper-option__content">
                    <strong className="presentation-paper-option__title">
                      {paper.title}
                    </strong>
                    <span className="presentation-paper-option__meta">
                      {buildPaperMeta(paper)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </section>
          <section className="presentation-dialog__right">
            <div className="presentation-dialog__section-heading">
              <h3 className="presentation-dialog__section-title">
                Review PPTMaster Design
              </h3>
            </div>
            {designConfirmation === null && pptMasterArtifacts === null ? (
              <div className="presentation-dialog__empty-state">
                <strong className="placeholder-card__title">
                  No design yet
                </strong>
              </div>
            ) : null}
            {designConfirmation !== null ? (
              <div className="presentation-design-review">
                <h3 className="presentation-dialog__section-title">
                  Eight Confirmations
                </h3>
                <dl className="presentation-confirmation-grid">
                  <div>
                    <dt>Canvas</dt>
                    <dd>{designConfirmation.canvasFormat}</dd>
                  </div>
                  <div>
                    <dt>Page Count</dt>
                    <dd>{designConfirmation.pageCountRange}</dd>
                  </div>
                  <div>
                    <dt>Audience</dt>
                    <dd>{designConfirmation.targetAudience}</dd>
                  </div>
                  <div>
                    <dt>Style</dt>
                    <dd>{designConfirmation.styleObjective}</dd>
                  </div>
                  <div>
                    <dt>Colors</dt>
                    <dd>{designConfirmation.colorScheme}</dd>
                  </div>
                  <div>
                    <dt>Icons</dt>
                    <dd>{designConfirmation.iconUsage}</dd>
                  </div>
                  <div>
                    <dt>Typography</dt>
                    <dd>{designConfirmation.typographyPlan}</dd>
                  </div>
                  <div>
                    <dt>Images</dt>
                    <dd>{designConfirmation.imageUsage}</dd>
                  </div>
                </dl>
                <h3 className="presentation-dialog__section-title">
                  Slide Outline
                </h3>
                <div className="presentation-dialog__page-list">
                  {designConfirmation.slideOutline.map((slide) => (
                    <article
                      className="presentation-page-card"
                      key={slide.slideId}
                    >
                      <strong className="presentation-page-card__title">
                        {slide.slideId}. {slide.title}
                      </strong>
                      <p className="presentation-page-card__goal">
                        {slide.goal}
                      </p>
                      <p className="presentation-page-card__label">
                        {slide.rhythm}
                      </p>
                      <p className="presentation-page-card__goal">
                        {slide.sourceHints.join(', ')}
                      </p>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}
            {previewArtifacts !== null ? (
              <div className="presentation-svg-preview">
                <div className="presentation-svg-preview__header">
                  <h3 className="presentation-dialog__section-title">
                    SVG Preview
                  </h3>
                  <span>
                    {svgPreviewIndex + 1} /{' '}
                    {previewArtifacts.svgPreviewPaths.length}
                  </span>
                </div>
                <div className="presentation-svg-preview__controls">
                  {previewArtifacts.svgPreviewPaths.map((_, index) => (
                    <button
                      aria-label={`Preview slide ${index + 1}`}
                      className="dialog-secondary-button"
                      data-preview-active={index === svgPreviewIndex}
                      disabled={isBusy}
                      key={index}
                      onClick={() => onSelectSvgPreview(index)}
                      type="button"
                    >
                      {String(index + 1).padStart(2, '0')}
                    </button>
                  ))}
                </div>
                <div
                  className="presentation-svg-preview__canvas"
                >
                  {svgPreviewDataUri !== null ? (
                    <img
                      alt="PPTMaster SVG preview"
                      aria-label="PPTMaster SVG preview"
                      src={svgPreviewDataUri}
                    />
                  ) : null}
                </div>
                {svgPreviewError !== null ? (
                  <p className="presentation-dialog__error">{svgPreviewError}</p>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
        {errorMessage !== null ? (
          <p className="presentation-dialog__error">{errorMessage}</p>
        ) : null}
        <footer className="presentation-dialog__footer">
          <button
            className="dialog-secondary-button"
            disabled={isBusy || !hasSelectedPapers}
            onClick={onBuildPlan}
            type="button"
          >
            Prepare Design
          </button>
          <button
            className="dialog-primary-button"
            disabled={isBusy || !hasPlan}
            onClick={onApprovePlan}
            type="button"
          >
            Confirm Design And Generate
          </button>
          <button
            className="dialog-primary-button"
            disabled={isBusy || !hasDeck}
            onClick={onExportDeck}
            type="button"
          >
            Export PPTX
          </button>
        </footer>
      </div>
    </div>
  );
};
