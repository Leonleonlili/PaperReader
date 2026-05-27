import type {
  AssistantConversationExchange,
  AssistantFolderSummaryEntry,
} from './useAssistantState';

export interface AssistantSelectionTranslationViewState {
  errorMessage: string | null;
  isLoading: boolean;
  providerLabel: string | null;
  translatedText: string | null;
}

const AssistantSetupRequired = ({
  onOpenSettings,
}: {
  onOpenSettings: () => void;
}) => {
  return (
    <section className="assistant-card assistant-card--locked">
      <strong className="assistant-card__title">Assistant Setup Required</strong>
      <p className="assistant-card__text">
        Open Settings and finish Assistant setup before using translation or
        Q&amp;A.
      </p>
      <button
        className="inline-action-button"
        onClick={onOpenSettings}
        type="button"
      >
        Open Settings
      </button>
    </section>
  );
};

export const AssistantTranslationDrawer = ({
  currentSelection,
  isOpen,
  onOpenSettings,
  onToggle,
  onTranslate,
  selectionTranslationState,
  workflowState,
}: {
  currentSelection: {
    pageNumber: number | null;
    selectedText: string;
  } | null;
  isOpen: boolean;
  onOpenSettings: () => void;
  onToggle: () => void;
  onTranslate: () => void;
  selectionTranslationState: AssistantSelectionTranslationViewState;
  workflowState: 'locked' | 'ready';
}) => {
  if (!isOpen) {
    return null;
  }

  return (
    <section aria-label="Translate drawer" className="assistant-drawer-panel">
      <div className="assistant-drawer-panel__header">
        <strong className="assistant-drawer-panel__title">Translate Selection</strong>
        <button
          aria-label="Close Translate drawer"
          className="inline-action-button"
          onClick={onToggle}
          type="button"
        >
          Hide
        </button>
      </div>
      <div className="assistant-drawer-panel__body">
        {workflowState === 'locked' ? (
          <AssistantSetupRequired onOpenSettings={onOpenSettings} />
        ) : (
          <section className="assistant-card assistant-card--translation">
            <strong className="assistant-card__title">Selected Text</strong>
            <p className="assistant-card__text">
              {currentSelection?.selectedText ??
                'Select text in the Reader to translate it here.'}
            </p>
            <button
              className="inline-action-button"
              disabled={currentSelection === null || selectionTranslationState.isLoading}
              onClick={onTranslate}
              type="button"
            >
              {selectionTranslationState.isLoading ? 'Translating...' : 'Translate'}
            </button>
            {selectionTranslationState.translatedText !== null ? (
              <p className="assistant-card__translation">
                {selectionTranslationState.translatedText}
              </p>
            ) : null}
            {selectionTranslationState.errorMessage !== null ? (
              <p className="assistant-card__error">
                {selectionTranslationState.errorMessage}
              </p>
            ) : null}
          </section>
        )}
      </div>
    </section>
  );
};

export const AssistantConversationDrawer = ({
  conversationActionErrorMessage = null,
  conversationExchanges,
  isAskingCurrentPaper,
  isOpen,
  onAskQuestion,
  onDeleteConversationExchange,
  onDeleteConversationThread,
  onExportConversationExchange,
  onExportConversationThread,
  onOpenSettings,
  onQuestionDraftChange,
  onToggle,
  questionDraft,
  workflowState,
}: {
  conversationActionErrorMessage?: string | null;
  conversationExchanges: AssistantConversationExchange[];
  isAskingCurrentPaper: boolean;
  isOpen: boolean;
  onAskQuestion: () => void;
  onDeleteConversationExchange: (exchangeId: string) => void;
  onDeleteConversationThread: () => void;
  onExportConversationExchange: (exchangeId: string) => void;
  onExportConversationThread: () => void;
  onOpenSettings: () => void;
  onQuestionDraftChange: (value: string) => void;
  onToggle: () => void;
  questionDraft: string;
  workflowState: 'locked' | 'ready';
}) => {
  if (!isOpen) {
    return null;
  }

  return (
    <section aria-label="Ask drawer" className="assistant-drawer-panel">
      <div className="assistant-drawer-panel__header">
        <strong className="assistant-drawer-panel__title">Ask This Paper</strong>
        <button
          aria-label="Close Ask drawer"
          className="inline-action-button"
          onClick={onToggle}
          type="button"
        >
          Hide
        </button>
      </div>
      <div className="assistant-drawer-panel__body">
        {workflowState === 'locked' ? (
          <AssistantSetupRequired onOpenSettings={onOpenSettings} />
        ) : (
          <section className="assistant-card assistant-card--conversation">
            <div className="assistant-card__header-row">
              <strong className="assistant-card__title">Conversation</strong>
              <div className="assistant-card__action-group">
                <button
                  className="inline-action-button"
                  disabled={conversationExchanges.length === 0}
                  onClick={onExportConversationThread}
                  type="button"
                >
                  Export All
                </button>
                <button
                  className="inline-action-button inline-action-button--danger"
                  disabled={conversationExchanges.length === 0}
                  onClick={onDeleteConversationThread}
                  type="button"
                >
                  Delete All
                </button>
              </div>
            </div>
            <div className="assistant-thread assistant-thread--drawer">
              {conversationExchanges.length === 0 ? (
                <p className="assistant-card__text">
                  Ask a question about the current paper and the Assistant will
                  answer only from the paper context.
                </p>
              ) : (
                conversationExchanges.map((exchange) => (
                  <article className="assistant-thread__exchange" key={exchange.id}>
                    <div className="assistant-thread__exchange-actions assistant-thread__exchange-actions--solo">
                      <button
                        className="inline-action-button"
                        onClick={() => {
                          onExportConversationExchange(exchange.id);
                        }}
                        type="button"
                      >
                        Export Record
                      </button>
                      <button
                        className="inline-action-button inline-action-button--danger"
                        onClick={() => {
                          onDeleteConversationExchange(exchange.id);
                        }}
                        type="button"
                      >
                        Delete Record
                      </button>
                    </div>
                    {exchange.question !== null ? (
                      <div className="assistant-thread__message assistant-thread__message--question">
                        <span className="assistant-thread__label">Question</span>
                        <p className="assistant-thread__text">{exchange.question.text}</p>
                      </div>
                    ) : null}
                    {exchange.answer !== null ? (
                      <div className="assistant-thread__message assistant-thread__message--answer">
                        <span className="assistant-thread__label">Answer</span>
                        <p className="assistant-thread__text">{exchange.answer.text}</p>
                      </div>
                    ) : (
                      <p className="assistant-thread__pending">Awaiting answer...</p>
                    )}
                  </article>
                ))
              )}
            </div>
            {conversationActionErrorMessage !== null ? (
              <p className="assistant-card__error">{conversationActionErrorMessage}</p>
            ) : null}
            <label className="assistant-card__label" htmlFor="assistant-question-input">
              Question
            </label>
            <textarea
              aria-label="Ask This Paper"
              className="assistant-question-input"
              disabled={isAskingCurrentPaper}
              id="assistant-question-input"
              onChange={(event) => {
                onQuestionDraftChange(event.currentTarget.value);
              }}
              placeholder="Ask about the current paper's method, findings, or evidence."
              value={questionDraft}
            />
            <button
              className="inline-action-button"
              disabled={isAskingCurrentPaper || questionDraft.trim().length === 0}
              onClick={onAskQuestion}
              type="button"
            >
              {isAskingCurrentPaper ? 'Sending...' : 'Send Question'}
            </button>
          </section>
        )}
      </div>
    </section>
  );
};

export const AssistantSummaryDrawer = ({
  folderName,
  folderSummaryEntries,
  folderSummaryErrorMessage = null,
  folderSummaryProgressLabel,
  isOpen,
  isSummarizingFolder,
  onExportFolderSummary,
  onOpenSettings,
  onRunFolderSummary,
  onToggle,
  workflowState,
}: {
  folderName: string | null;
  folderSummaryEntries: AssistantFolderSummaryEntry[];
  folderSummaryErrorMessage?: string | null;
  folderSummaryProgressLabel: string | null;
  isOpen: boolean;
  isSummarizingFolder: boolean;
  onExportFolderSummary: () => void;
  onOpenSettings: () => void;
  onRunFolderSummary: () => void;
  onToggle: () => void;
  workflowState: 'locked' | 'ready';
}) => {
  if (!isOpen) {
    return null;
  }

  return (
    <section aria-label="Summary drawer" className="assistant-drawer-panel">
      <div className="assistant-drawer-panel__header">
        <strong className="assistant-drawer-panel__title">Folder Summary</strong>
        <button
          aria-label="Close Summary drawer"
          className="inline-action-button"
          onClick={onToggle}
          type="button"
        >
          Hide
        </button>
      </div>
      <div className="assistant-drawer-panel__body">
        {workflowState === 'locked' ? (
          <AssistantSetupRequired onOpenSettings={onOpenSettings} />
        ) : (
          <section className="assistant-card assistant-card--summary">
            <div className="assistant-card__header-row">
              <strong className="assistant-card__title">Current Folder</strong>
              <div className="assistant-card__action-group">
                <button
                  className="inline-action-button"
                  disabled={folderSummaryEntries.length === 0}
                  onClick={onExportFolderSummary}
                  type="button"
                >
                  Export All
                </button>
              </div>
            </div>
            <p className="assistant-card__text assistant-card__text--strong">
              {folderName ?? 'Select a folder in the Library to summarize it.'}
            </p>
            {folderSummaryProgressLabel !== null ? (
              <p className="assistant-card__meta">{folderSummaryProgressLabel}</p>
            ) : null}
            <button
              className="inline-action-button"
              disabled={folderName === null || isSummarizingFolder}
              onClick={onRunFolderSummary}
              type="button"
            >
              {isSummarizingFolder ? 'Summarizing...' : 'Summarize Folder'}
            </button>
            {folderSummaryErrorMessage !== null ? (
              <p className="assistant-card__error">{folderSummaryErrorMessage}</p>
            ) : null}
            <div className="assistant-summary-list">
              {folderSummaryEntries.length === 0 ? (
                <p className="assistant-card__text">
                  Generate detailed summaries for every paper in the selected
                  folder. Papers that cannot be summarized will be skipped with
                  a reason.
                </p>
              ) : (
                folderSummaryEntries.map((entry) => (
                  <article className="assistant-summary-item" key={entry.paperId}>
                    <strong className="assistant-summary-item__title">
                      {entry.paperTitle}
                    </strong>
                    {entry.status === 'completed' ? (
                      <p className="assistant-summary-item__text">
                        {entry.summaryText}
                      </p>
                    ) : (
                      <p className="assistant-summary-item__text assistant-summary-item__text--skipped">
                        {`Skipped: ${entry.skippedReason}`}
                      </p>
                    )}
                  </article>
                ))
              )}
            </div>
          </section>
        )}
      </div>
    </section>
  );
};
