interface AssistantSidebarProps {
  conversationActionErrorMessage?: string | null;
  conversationExchanges: Array<{
    answer: {
      citations?: Array<{
        chunkIndex: number | null;
        excerpt: string;
        pageNumber: number | null;
        sourceRefId: string;
      }>;
      id: string;
      kind: 'assistant';
      providerLabel?: string;
      text: string;
    } | null;
    id: string;
    question: {
      id: string;
      kind: 'user';
      text: string;
    } | null;
  }>;
  currentSelection: {
    pageNumber: number | null;
    selectedText: string;
  } | null;
  onAskQuestion: () => void;
  onCollapse?: () => void;
  onDeleteConversationExchange: (exchangeId: string) => void;
  onDeleteConversationThread: () => void;
  onExportConversationExchange: (exchangeId: string) => void;
  onExportConversationThread: () => void;
  onOpenSettings: () => void;
  onQuestionDraftChange: (value: string) => void;
  onSelectionTranslate: () => void;
  questionDraft: string;
  selectionTranslationState: {
    errorMessage: string | null;
    isLoading: boolean;
    providerLabel: string | null;
    translatedText: string | null;
  };
  systemStatus: string;
  workflowState: 'locked' | 'ready';
}

export const AssistantSidebar = ({
  conversationActionErrorMessage = null,
  conversationExchanges,
  currentSelection,
  onAskQuestion,
  onCollapse = () => undefined,
  onDeleteConversationExchange,
  onDeleteConversationThread,
  onExportConversationExchange,
  onExportConversationThread,
  onOpenSettings,
  onQuestionDraftChange,
  onSelectionTranslate,
  questionDraft,
  selectionTranslationState,
  systemStatus,
  workflowState,
}: AssistantSidebarProps) => {
  return (
    <aside className="panel panel--assistant">
      <div className="panel__header">
        <div className="panel__header-row">
          <div>
            <p className="panel__eyebrow">Right Panel</p>
            <h2 className="panel__title">Assistant</h2>
          </div>
          <div className="panel__header-actions">
            <button
              aria-label="Open Settings"
              className="panel-action-button"
              onClick={onOpenSettings}
              type="button"
            >
              Settings
            </button>
            <button
              aria-label="Collapse Assistant panel"
              className="panel-action-button"
              onClick={onCollapse}
              type="button"
            >
              Hide
            </button>
          </div>
        </div>
      </div>
      <div className="panel__body panel__body--stack">
        {workflowState === 'locked' ? (
          <section className="assistant-card assistant-card--locked">
            <strong className="assistant-card__title">Assistant Setup Required</strong>
            <p className="assistant-card__text">
              Open Settings and finish Assistant setup before using translation
              or Q&amp;A.
            </p>
            <button
              className="inline-action-button"
              onClick={onOpenSettings}
              type="button"
            >
              Open Settings
            </button>
          </section>
        ) : null}
        <section className="assistant-card assistant-card--translation">
          <strong className="assistant-card__title">Selected Text</strong>
          <p className="assistant-card__text">
            {currentSelection?.selectedText ??
              'Select text in the Reader to translate it here.'}
          </p>
          <button
            className="inline-action-button"
            disabled={currentSelection === null || selectionTranslationState.isLoading}
            onClick={onSelectionTranslate}
            type="button"
          >
            {selectionTranslationState.isLoading ? 'Translating...' : 'Translate'}
          </button>
          {selectionTranslationState.providerLabel !== null ? (
            <p className="assistant-card__meta">
              {selectionTranslationState.providerLabel}
            </p>
          ) : null}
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
        <section className="assistant-card assistant-card--conversation">
          <div className="assistant-card__header-row">
            <strong className="assistant-card__title">Ask This Paper</strong>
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
          <div className="assistant-thread">
            {conversationExchanges.length === 0 ? (
              <p className="assistant-card__text">
                Ask a question about the current paper and the Assistant will
                answer only from the paper context.
              </p>
            ) : (
              conversationExchanges.map((exchange, index) => (
                <article
                  className="assistant-thread__exchange"
                  key={exchange.id}
                >
                  <div className="assistant-thread__exchange-header">
                    <strong className="assistant-thread__exchange-title">
                      Record {index + 1}
                    </strong>
                    <div className="assistant-thread__exchange-actions">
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
                      {exchange.answer.providerLabel !== undefined ? (
                        <p className="assistant-thread__meta">
                          {exchange.answer.providerLabel}
                        </p>
                      ) : null}
                      {exchange.answer.citations?.map((citation) => (
                        <div
                          className="assistant-citation"
                          key={`${exchange.id}-${citation.sourceRefId}`}
                        >
                          <strong className="assistant-citation__source">
                            {citation.sourceRefId}
                          </strong>
                          <span className="assistant-citation__page">
                            {citation.pageNumber === null
                              ? 'Page unknown'
                              : `Page ${citation.pageNumber}`}
                          </span>
                          <p className="assistant-citation__excerpt">
                            {citation.excerpt}
                          </p>
                        </div>
                      ))}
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
            id="assistant-question-input"
            onChange={(event) => {
              onQuestionDraftChange(event.currentTarget.value);
            }}
            placeholder="Ask about the current paper's method, findings, or evidence."
            value={questionDraft}
          />
          <button
            className="inline-action-button"
            disabled={questionDraft.trim().length === 0}
            onClick={onAskQuestion}
            type="button"
          >
            Send Question
          </button>
        </section>
        <section className="status-card">
          <strong className="status-card__title">IPC Status</strong>
          <span className="status-card__text">{systemStatus}</span>
        </section>
      </div>
    </aside>
  );
};
