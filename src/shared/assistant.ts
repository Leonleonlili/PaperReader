export const ASSISTANT_TRANSLATE_SELECTION_CHANNEL =
  'assistant:translateSelection';
export const ASSISTANT_ASK_CURRENT_PAPER_CHANNEL =
  'assistant:askCurrentPaper';
export const ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL =
  'assistant:exportConversationMarkdown';

export type AssistantErrorCode =
  | 'settings_required'
  | 'provider_not_available'
  | 'invalid_configuration'
  | 'network_error'
  | 'timeout'
  | 'upstream_error'
  | 'selection_too_long'
  | 'question_empty'
  | 'paper_parse_pending'
  | 'paper_parse_failed';

export interface AssistantFailure {
  code: AssistantErrorCode;
  message: string;
  status: 'error';
}

export interface TranslateSelectionInput {
  paperId: string;
  pageNumber: number | null;
  selectedText: string;
}

export interface AssistantTranslateSelectionSuccess {
  isMock: boolean;
  providerLabel: string;
  status: 'ok';
  translatedText: string;
  warnings: string[];
}

export type AssistantTranslateSelectionResponse =
  | AssistantFailure
  | AssistantTranslateSelectionSuccess;

export interface AskCurrentPaperInput {
  paperId: string;
  question: string;
}

export interface AssistantCitation {
  chunkIndex: number | null;
  excerpt: string;
  pageNumber: number | null;
  sourceRefId: string;
}

export interface AssistantAskCurrentPaperSuccess {
  answerText: string;
  citations: AssistantCitation[];
  isMock: boolean;
  providerLabel: string;
  status: 'ok';
  warnings: string[];
}

export type AssistantAskCurrentPaperResponse =
  | AssistantAskCurrentPaperSuccess
  | AssistantFailure;

export interface ExportAssistantConversationMarkdownInput {
  defaultFileName: string;
  markdownContent: string;
}

export interface ExportAssistantConversationMarkdownResult {
  canceled: boolean;
  filePath: string | null;
}
