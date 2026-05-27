import { useRef, useState } from 'react';

import type {
  AssistantAskCurrentPaperResponse,
  AssistantCitation,
  AssistantTranslateSelectionResponse,
} from '../../../shared/assistant';
import type { LibraryPaperSummary } from '../../../shared/library';
import type { AssistantSettingsSnapshot } from '../../../shared/settings';

export interface AssistantThreadItem {
  citations?: AssistantCitation[];
  id: string;
  kind: 'assistant';
  providerLabel?: string;
  text: string;
}

export interface AssistantQuestionThreadItem {
  id: string;
  kind: 'user';
  text: string;
}

export type AssistantConversationThreadItem =
  | AssistantThreadItem
  | AssistantQuestionThreadItem;

export interface AssistantConversationExchange {
  answer: AssistantThreadItem | null;
  id: string;
  question: AssistantQuestionThreadItem | null;
}

export interface AssistantFolderSummaryEntry {
  paperId: string;
  paperTitle: string;
  skippedReason: string | null;
  status: 'completed' | 'skipped';
  summaryText: string | null;
}

const FOLDER_SUMMARY_PROMPT =
  '阅读一下这篇文章，给我详细地介绍一下他的motivation以及提出的瓶颈和挑战，针对他提出的挑战，他设计了什么方案去解决，并详细介绍一下他的解决方案，叙述中的一些专用名词在第一次出现时给我用中文解释一下';

const deriveConversationExchanges = (
  items: AssistantConversationThreadItem[],
): AssistantConversationExchange[] => {
  const exchanges: AssistantConversationExchange[] = [];
  let pendingQuestion: AssistantQuestionThreadItem | null = null;

  for (const item of items) {
    if (item.kind === 'user') {
      if (pendingQuestion !== null) {
        exchanges.push({
          answer: null,
          id: pendingQuestion.id,
          question: pendingQuestion,
        });
      }

      pendingQuestion = item;
      continue;
    }

    if (pendingQuestion === null) {
      exchanges.push({
        answer: item,
        id: item.id,
        question: null,
      });
      continue;
    }

    exchanges.push({
      answer: item,
      id: pendingQuestion.id,
      question: pendingQuestion,
    });
    pendingQuestion = null;
  }

  if (pendingQuestion !== null) {
    exchanges.push({
      answer: null,
      id: pendingQuestion.id,
      question: pendingQuestion,
    });
  }

  return exchanges;
};

const sanitizeFileNameSegment = (value: string): string => {
  const normalizedValue = value
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return normalizedValue.length === 0 ? 'paper' : normalizedValue;
};

const formatCitationMarkdown = (citation: AssistantCitation): string => {
  const pageLabel =
    citation.pageNumber === null ? 'Page unknown' : `Page ${citation.pageNumber}`;

  return `- \`${citation.sourceRefId}\` (${pageLabel}): ${citation.excerpt}`;
};

const formatExchangeMarkdown = (
  exchange: AssistantConversationExchange,
  recordNumber: number,
): string => {
  const sections = [`## Record ${recordNumber}`];

  if (exchange.question !== null) {
    sections.push('### Question', exchange.question.text);
  }

  if (exchange.answer !== null) {
    sections.push('### Answer', exchange.answer.text);

    if (exchange.answer.providerLabel !== undefined) {
      sections.push(`Provider: ${exchange.answer.providerLabel}`);
    }

    if ((exchange.answer.citations ?? []).length > 0) {
      sections.push(
        '### Citations',
        (exchange.answer.citations ?? []).map(formatCitationMarkdown).join('\n'),
      );
    }
  }

  return sections.join('\n\n');
};

const buildConversationMarkdown = ({
  exchanges,
  paperTitle,
}: {
  exchanges: AssistantConversationExchange[];
  paperTitle: string;
}): string => {
  const body = exchanges
    .map((exchange, index) => formatExchangeMarkdown(exchange, index + 1))
    .join('\n\n---\n\n');

  return `# ${paperTitle}\n\nExported from PaperReader Assistant.\n\n${body}\n`;
};

const buildFolderSummaryMarkdown = ({
  entries,
  folderName,
}: {
  entries: AssistantFolderSummaryEntry[];
  folderName: string;
}): string => {
  const body = entries
    .map((entry) => {
      const sections = [`## ${entry.paperTitle}`];

      if (entry.status === 'completed') {
        sections.push(entry.summaryText ?? '');
      } else {
        sections.push(`Skipped: ${entry.skippedReason ?? 'Unknown reason.'}`);
      }

      return sections.join('\n\n');
    })
    .join('\n\n---\n\n');

  return `# ${folderName} Summary\n\nExported from PaperReader Assistant.\n\n${body}\n`;
};

const getSkippedReasonForPaper = (paper: LibraryPaperSummary): string | null => {
  if (paper.parseStatus === 'pending') {
    return 'Paper parsing is still pending.';
  }

  if (paper.parseStatus === 'failed') {
    const parseErrorMessage = paper.parseErrorMessage?.trim();
    return parseErrorMessage && parseErrorMessage.length > 0
      ? parseErrorMessage
      : 'Paper parsing failed.';
  }

  return null;
};

export const useAssistantState = ({
  currentSelection,
  onRequireSettings,
  paperId,
  paperTitle,
  selectedFolder = null,
  selectedFolderPapers = [],
  settings,
}: {
  currentSelection: {
    pageNumber: number | null;
    selectedText: string;
  } | null;
  onRequireSettings: () => void;
  paperId: string | null;
  paperTitle?: string | null;
  selectedFolder?: {
    id: string;
    name: string;
  } | null;
  selectedFolderPapers?: LibraryPaperSummary[];
  settings: AssistantSettingsSnapshot;
}) => {
  const activeSummaryFolderIdRef = useRef<string | null>(null);
  const isAskingCurrentPaperRef = useRef(false);
  const [questionDraft, setQuestionDraft] = useState('');
  const [isAskingCurrentPaper, setIsAskingCurrentPaper] = useState(false);
  const [activeSummaryFolderId, setActiveSummaryFolderId] = useState<string | null>(
    null,
  );
  const [pendingIntent, setPendingIntent] = useState<
    'ask' | 'summary' | 'translate' | null
  >(null);
  const [selectionTranslationState, setSelectionTranslationState] = useState({
    errorMessage: null as string | null,
    isLoading: false,
    providerLabel: null as string | null,
    translatedText: null as string | null,
  });
  const [conversationActionErrorMessage, setConversationActionErrorMessage] =
    useState<string | null>(null);
  const [folderSummaryActionErrorMessage, setFolderSummaryActionErrorMessage] =
    useState<string | null>(null);
  const [folderSummariesByFolderId, setFolderSummariesByFolderId] = useState<
    Record<string, AssistantFolderSummaryEntry[]>
  >({});
  const [folderSummaryProgressByFolderId, setFolderSummaryProgressByFolderId] =
    useState<Record<string, { completed: number; total: number }>>({});
  const [threadsByPaperId, setThreadsByPaperId] = useState<
    Record<string, AssistantConversationThreadItem[]>
  >({});

  const threadItems = paperId === null ? [] : (threadsByPaperId[paperId] ?? []);
  const conversationExchanges = deriveConversationExchanges(threadItems);
  const folderSummaryEntries =
    selectedFolder === null ? [] : (folderSummariesByFolderId[selectedFolder.id] ?? []);
  const folderSummaryProgress =
    selectedFolder === null
      ? null
      : (folderSummaryProgressByFolderId[selectedFolder.id] ?? null);
  const folderSummaryProgressLabel =
    folderSummaryProgress === null
      ? null
      : `Processed ${folderSummaryProgress.completed} / ${folderSummaryProgress.total} papers`;
  const isSummarizingFolder =
    selectedFolder !== null && activeSummaryFolderId === selectedFolder.id;
  const isConfigured =
    settings.hasCompletedOnboarding && settings.enabledSource !== 'unset';

  const appendThreadItems = (
    paperKey: string,
    items: AssistantConversationThreadItem[],
  ) => {
    setThreadsByPaperId((currentValue) => ({
      ...currentValue,
      [paperKey]: [...(currentValue[paperKey] ?? []), ...items],
    }));
  };

  const appendFolderSummaryEntry = (
    folderId: string,
    entry: AssistantFolderSummaryEntry,
  ) => {
    setFolderSummariesByFolderId((currentValue) => ({
      ...currentValue,
      [folderId]: [...(currentValue[folderId] ?? []), entry],
    }));
  };

  const deleteConversationExchange = (exchangeId: string) => {
    if (paperId === null) {
      return;
    }

    setConversationActionErrorMessage(null);
    setThreadsByPaperId((currentValue) => {
      const currentItems = currentValue[paperId] ?? [];
      const exchange = deriveConversationExchanges(currentItems).find(
        (candidate) => candidate.id === exchangeId,
      );

      if (exchange === undefined) {
        return currentValue;
      }

      const itemIdsToRemove = new Set(
        [exchange.question?.id, exchange.answer?.id].filter(
          (value): value is string => value !== undefined,
        ),
      );

      return {
        ...currentValue,
        [paperId]: currentItems.filter((item) => !itemIdsToRemove.has(item.id)),
      };
    });
  };

  const deleteConversationThread = () => {
    if (paperId === null) {
      return;
    }

    setConversationActionErrorMessage(null);
    setThreadsByPaperId((currentValue) => {
      if (!(paperId in currentValue)) {
        return currentValue;
      }

      const nextValue = { ...currentValue };
      delete nextValue[paperId];
      return nextValue;
    });
  };

  const exportConversationMarkdown = async ({
    defaultFileName,
    exchanges,
  }: {
    defaultFileName: string;
    exchanges: AssistantConversationExchange[];
  }) => {
    if (paperId === null || exchanges.length === 0) {
      return;
    }

    try {
      setConversationActionErrorMessage(null);
      await window.paperReader.assistant.exportConversationMarkdown({
        defaultFileName,
        markdownContent: buildConversationMarkdown({
          exchanges,
          paperTitle:
            paperTitle !== undefined &&
            paperTitle !== null &&
            paperTitle.trim().length > 0
              ? paperTitle
              : paperId,
        }),
      });
    } catch (error) {
      setConversationActionErrorMessage(
        `Unable to export conversation: ${(error as Error).message}`,
      );
    }
  };

  const exportMarkdownFile = async ({
    defaultFileName,
    markdownContent,
    onError,
  }: {
    defaultFileName: string;
    markdownContent: string;
    onError: (message: string) => void;
  }) => {
    try {
      await window.paperReader.assistant.exportConversationMarkdown({
        defaultFileName,
        markdownContent,
      });
    } catch (error) {
      onError(`Unable to export summary: ${(error as Error).message}`);
    }
  };

  const exportConversationExchange = async (exchangeId: string) => {
    const exchangeIndex = conversationExchanges.findIndex(
      (exchange) => exchange.id === exchangeId,
    );

    if (exchangeIndex < 0) {
      return;
    }

    const exportStem = sanitizeFileNameSegment(paperTitle ?? paperId ?? 'paper');
    await exportConversationMarkdown({
      defaultFileName: `${exportStem}-assistant-record-${exchangeIndex + 1}.md`,
      exchanges: [conversationExchanges[exchangeIndex]!],
    });
  };

  const exportConversationThread = async () => {
    const exportStem = sanitizeFileNameSegment(paperTitle ?? paperId ?? 'paper');

    await exportConversationMarkdown({
      defaultFileName: `${exportStem}-assistant-conversation.md`,
      exchanges: conversationExchanges,
    });
  };

  const exportFolderSummary = async () => {
    if (selectedFolder === null || folderSummaryEntries.length === 0) {
      return;
    }

    const exportStem = sanitizeFileNameSegment(selectedFolder.name);
    setFolderSummaryActionErrorMessage(null);
    await exportMarkdownFile({
      defaultFileName: `${exportStem}-assistant-summary.md`,
      markdownContent: buildFolderSummaryMarkdown({
        entries: folderSummaryEntries,
        folderName: selectedFolder.name,
      }),
      onError: setFolderSummaryActionErrorMessage,
    });
  };

  const runSelectionTranslation = async () => {
    if (paperId === null || currentSelection === null) {
      return;
    }

    if (!isConfigured) {
      setPendingIntent('translate');
      onRequireSettings();
      return;
    }

    setSelectionTranslationState((currentValue) => ({
      ...currentValue,
      errorMessage: null,
      isLoading: true,
    }));

    const response: AssistantTranslateSelectionResponse =
      await window.paperReader.assistant.translateSelection({
        pageNumber: currentSelection.pageNumber,
        paperId,
        selectedText: currentSelection.selectedText,
      });

    if (response.status === 'error') {
      setSelectionTranslationState({
        errorMessage: response.message,
        isLoading: false,
        providerLabel: null,
        translatedText: null,
      });
      return;
    }

    setSelectionTranslationState({
      errorMessage: null,
      isLoading: false,
      providerLabel: response.providerLabel,
      translatedText: response.translatedText,
    });
  };

  const runAskCurrentPaper = async () => {
    if (paperId === null) {
      return;
    }

    if (isAskingCurrentPaperRef.current || isAskingCurrentPaper) {
      return;
    }

    const trimmedQuestion = questionDraft.trim();

    if (trimmedQuestion.length === 0) {
      return;
    }

    if (!isConfigured) {
      setPendingIntent('ask');
      onRequireSettings();
      return;
    }

    setConversationActionErrorMessage(null);
    isAskingCurrentPaperRef.current = true;
    setIsAskingCurrentPaper(true);
    appendThreadItems(paperId, [
      {
        id: `user-${Date.now()}`,
        kind: 'user',
        text: trimmedQuestion,
      },
    ]);

    try {
      const response: AssistantAskCurrentPaperResponse =
        await window.paperReader.assistant.askCurrentPaper({
          paperId,
          question: trimmedQuestion,
        });

      if (response.status === 'error') {
        appendThreadItems(paperId, [
          {
            id: `assistant-error-${Date.now()}`,
            kind: 'assistant',
            text: response.message,
          },
        ]);
        return;
      }

      appendThreadItems(paperId, [
        {
          citations: response.citations,
          id: `assistant-${Date.now()}`,
          kind: 'assistant',
          providerLabel: response.providerLabel,
          text: response.answerText,
        },
      ]);
      setQuestionDraft('');
    } finally {
      isAskingCurrentPaperRef.current = false;
      setIsAskingCurrentPaper(false);
    }
  };

  const runFolderSummary = async () => {
    if (
      activeSummaryFolderIdRef.current !== null ||
      activeSummaryFolderId !== null
    ) {
      return;
    }

    if (selectedFolder === null) {
      setFolderSummaryActionErrorMessage(
        'Select a folder in the Library before running Summary.',
      );
      return;
    }

    const folderIdAtStart = selectedFolder.id;
    const folderNameAtStart = selectedFolder.name;
    const papersAtStart = selectedFolderPapers.filter(
      (paper) => paper.folderId === folderIdAtStart,
    );

    if (papersAtStart.length === 0) {
      setFolderSummaryActionErrorMessage(
        'This folder does not contain any papers yet.',
      );
      return;
    }

    if (!isConfigured) {
      setPendingIntent('summary');
      onRequireSettings();
      return;
    }

    setFolderSummaryActionErrorMessage(null);
    setFolderSummariesByFolderId((currentValue) => ({
      ...currentValue,
      [folderIdAtStart]: [],
    }));
    setFolderSummaryProgressByFolderId((currentValue) => ({
      ...currentValue,
      [folderIdAtStart]: {
        completed: 0,
        total: papersAtStart.length,
      },
    }));
    activeSummaryFolderIdRef.current = folderIdAtStart;
    setActiveSummaryFolderId(folderIdAtStart);

    let completedCount = 0;

    try {
      for (const paper of papersAtStart) {
        const skippedReason = getSkippedReasonForPaper(paper);

        if (skippedReason !== null) {
          appendFolderSummaryEntry(folderIdAtStart, {
            paperId: paper.id,
            paperTitle: paper.title,
            skippedReason,
            status: 'skipped',
            summaryText: null,
          });
        } else {
          const response: AssistantAskCurrentPaperResponse =
            await window.paperReader.assistant.askCurrentPaper({
              paperId: paper.id,
              question: FOLDER_SUMMARY_PROMPT,
            });

          if (response.status === 'error') {
            appendFolderSummaryEntry(folderIdAtStart, {
              paperId: paper.id,
              paperTitle: paper.title,
              skippedReason: response.message,
              status: 'skipped',
              summaryText: null,
            });
          } else {
            appendFolderSummaryEntry(folderIdAtStart, {
              paperId: paper.id,
              paperTitle: paper.title,
              skippedReason: null,
              status: 'completed',
              summaryText: response.answerText,
            });
          }
        }

        completedCount += 1;
        setFolderSummaryProgressByFolderId((currentValue) => ({
          ...currentValue,
          [folderIdAtStart]: {
            completed: completedCount,
            total: papersAtStart.length,
          },
        }));
      }
    } finally {
      activeSummaryFolderIdRef.current = null;
      setActiveSummaryFolderId((currentValue) =>
        currentValue === folderIdAtStart ? null : currentValue,
      );
      if (completedCount === 0) {
        setFolderSummaryActionErrorMessage(
          `No summary results were generated for ${folderNameAtStart}.`,
        );
      }
    }
  };

  const resumePendingIntent = async () => {
    if (pendingIntent === 'translate') {
      setPendingIntent(null);
      await runSelectionTranslation();
      return;
    }

    if (pendingIntent === 'ask') {
      setPendingIntent(null);
      await runAskCurrentPaper();
      return;
    }

    if (pendingIntent === 'summary') {
      setPendingIntent(null);
      await runFolderSummary();
    }
  };

  return {
    appendThreadItems,
    conversationActionErrorMessage,
    conversationExchanges,
    currentSelection,
    deleteConversationExchange,
    deleteConversationThread,
    exportConversationExchange,
    exportFolderSummary,
    exportConversationThread,
    folderSummaryActionErrorMessage,
    folderSummaryEntries,
    folderSummaryProgressLabel,
    isAskingCurrentPaper,
    isSummarizingFolder,
    questionDraft,
    resumePendingIntent,
    runAskCurrentPaper,
    runFolderSummary,
    runSelectionTranslation,
    selectionTranslationState,
    setQuestionDraft,
    threadItems,
    workflowState: isConfigured ? ('ready' as const) : ('locked' as const),
  };
};
