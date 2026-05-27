import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
  ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
  ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
} from '../../../../src/shared/assistant';

test('registerAssistantIpc registers translation and current-paper Q&A handlers', async () => {
  const removedChannels: string[] = [];
  const handledChannels: string[] = [];

  const { registerAssistantIpc } = await import(
    '../../../../src/main/ipc/registerAssistantIpc'
  );

  registerAssistantIpc({
    assistantService: {
      askCurrentPaper: async () => ({
        code: 'question_empty' as const,
        message: 'Question cannot be empty.',
        status: 'error' as const,
      }),
      exportConversationMarkdown: async () => ({
        canceled: false,
        filePath: 'C:\\Users\\tester\\Documents\\assistant.md',
      }),
      translateSelection: async () => ({
        code: 'selection_too_long' as const,
        message: 'Selection is too long.',
        status: 'error' as const,
      }),
    },
    ipcMainModule: {
      handle: (channel: string) => {
        handledChannels.push(channel);
      },
      removeHandler: (channel: string) => {
        removedChannels.push(channel);
      },
    },
  });

  assert.deepEqual(removedChannels, [
    ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
    ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
    ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
  ]);
  assert.deepEqual(handledChannels, [
    ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
    ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
    ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
  ]);
});
