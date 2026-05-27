import assert from 'node:assert/strict';
import test from 'node:test';

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  AssistantConversationDrawer,
  AssistantSummaryDrawer,
  AssistantTranslationDrawer,
} from '../../../src/renderer/features/assistant/AssistantDrawers';

test('AssistantTranslationDrawer renders selected text and translated output inside the drawer', () => {
  const markup = renderToStaticMarkup(
    <AssistantTranslationDrawer
      currentSelection={{
        pageNumber: 2,
        selectedText: 'compact vision-language architecture',
      }}
      isOpen={true}
      onOpenSettings={() => undefined}
      onToggle={() => undefined}
      onTranslate={() => undefined}
      selectionTranslationState={{
        errorMessage: null,
        isLoading: false,
        providerLabel: 'App API',
        translatedText: 'Built-in translation: compact vision-language architecture',
      }}
      workflowState="ready"
    />,
  );

  assert.match(markup, /Selected Text/i);
  assert.match(markup, /compact vision-language architecture/i);
  assert.match(markup, /Built-in translation/i);
});

test('AssistantConversationDrawer renders only questions and answers in conversation records', () => {
  const markup = renderToStaticMarkup(
    <AssistantConversationDrawer
      conversationActionErrorMessage={null}
      conversationExchanges={[
        {
          answer: {
            citations: [
              {
                chunkIndex: 0,
                excerpt: 'The model fuses image tokens with instruction tokens.',
                pageNumber: 1,
                sourceRefId: 'chunk-1',
              },
            ],
            id: 'assistant-1',
            kind: 'assistant',
            providerLabel: 'My API',
            text: 'The paper fuses image tokens with instruction tokens.',
          },
          id: 'record-1',
          question: {
            id: 'user-1',
            kind: 'user',
            text: 'What is the contribution?',
          },
        },
      ]}
      isAskingCurrentPaper={false}
      isOpen={true}
      onAskQuestion={() => undefined}
      onDeleteConversationExchange={() => undefined}
      onDeleteConversationThread={() => undefined}
      onExportConversationExchange={() => undefined}
      onExportConversationThread={() => undefined}
      onOpenSettings={() => undefined}
      onQuestionDraftChange={() => undefined}
      onToggle={() => undefined}
      questionDraft="What is the contribution?"
      workflowState="ready"
    />,
  );

  assert.match(markup, /What is the contribution\?/i);
  assert.match(markup, /The paper fuses image tokens with instruction tokens\./i);
  assert.match(markup, /Delete Record/i);
  assert.match(markup, /Export Record/i);
  assert.match(markup, /Delete All/i);
  assert.match(markup, /Export All/i);
  assert.doesNotMatch(markup, /My API/i);
  assert.doesNotMatch(markup, /chunk-1/i);
  assert.doesNotMatch(markup, /page 1/i);
});

test('AssistantConversationDrawer shows the locked state copy when Assistant setup is incomplete', () => {
  const markup = renderToStaticMarkup(
    <AssistantConversationDrawer
      conversationExchanges={[]}
      isAskingCurrentPaper={false}
      isOpen={true}
      onAskQuestion={() => undefined}
      onDeleteConversationExchange={() => undefined}
      onDeleteConversationThread={() => undefined}
      onExportConversationExchange={() => undefined}
      onExportConversationThread={() => undefined}
      onOpenSettings={() => undefined}
      onQuestionDraftChange={() => undefined}
      onToggle={() => undefined}
      questionDraft=""
      workflowState="locked"
    />,
  );

  assert.match(markup, /Assistant Setup Required/i);
  assert.match(markup, /Open Settings and finish Assistant setup/i);
});

test('AssistantSummaryDrawer renders folder summary results and skip reasons', () => {
  const markup = renderToStaticMarkup(
    <AssistantSummaryDrawer
      folderName="Edge Folder"
      folderSummaryEntries={[
        {
          paperId: 'paper-1',
          paperTitle: 'Paper One',
          skippedReason: null,
          status: 'completed',
          summaryText: 'Paper One summary text.',
        },
        {
          paperId: 'paper-2',
          paperTitle: 'Paper Two',
          skippedReason: 'Parser crashed.',
          status: 'skipped',
          summaryText: null,
        },
      ]}
      folderSummaryErrorMessage={null}
      folderSummaryProgressLabel="Processed 2 / 2 papers"
      isOpen={true}
      isSummarizingFolder={false}
      onExportFolderSummary={() => undefined}
      onOpenSettings={() => undefined}
      onRunFolderSummary={() => undefined}
      onToggle={() => undefined}
      workflowState="ready"
    />,
  );

  assert.match(markup, /Folder Summary/i);
  assert.match(markup, /Edge Folder/i);
  assert.match(markup, /Processed 2 \/ 2 papers/i);
  assert.match(markup, /Paper One/i);
  assert.match(markup, /Paper One summary text\./i);
  assert.match(markup, /Paper Two/i);
  assert.match(markup, /Skipped: Parser crashed\./i);
  assert.match(markup, /Export All/i);
  assert.match(markup, /Summarize Folder/i);
});
