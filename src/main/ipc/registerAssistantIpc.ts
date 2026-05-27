import { writeFile } from 'node:fs/promises';

import { BrowserWindow, dialog, ipcMain } from 'electron';

import {
  ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
  ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
  ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
  type AskCurrentPaperInput,
  type ExportAssistantConversationMarkdownInput,
  type TranslateSelectionInput,
} from '../../shared/assistant';

interface AssistantIpcMainModule {
  handle: (
    channel: string,
    listener: (
      event: unknown,
      input:
        | AskCurrentPaperInput
        | ExportAssistantConversationMarkdownInput
        | TranslateSelectionInput,
    ) => Promise<unknown>,
  ) => void;
  removeHandler: (channel: string) => void;
}

interface BrowserWindowModule {
  fromWebContents: (webContents: unknown) => BrowserWindow | null;
}

export const registerAssistantIpc = ({
  assistantService,
  browserWindowModule = BrowserWindow,
  dialogModule = dialog,
  ipcMainModule = ipcMain,
  writeFileFn = writeFile,
}: {
  assistantService: {
    askCurrentPaper: (input: AskCurrentPaperInput) => Promise<unknown>;
    exportConversationMarkdown?: (
      input: ExportAssistantConversationMarkdownInput,
    ) => Promise<unknown>;
    translateSelection: (input: TranslateSelectionInput) => Promise<unknown>;
  };
  browserWindowModule?: BrowserWindowModule;
  dialogModule?: Pick<typeof dialog, 'showSaveDialog'>;
  ipcMainModule?: AssistantIpcMainModule;
  writeFileFn?: typeof writeFile;
}): void => {
  ipcMainModule.removeHandler(ASSISTANT_TRANSLATE_SELECTION_CHANNEL);
  ipcMainModule.removeHandler(ASSISTANT_ASK_CURRENT_PAPER_CHANNEL);
  ipcMainModule.removeHandler(ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL);

  ipcMainModule.handle(
    ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
    async (_, input: TranslateSelectionInput) =>
      assistantService.translateSelection(input),
  );
  ipcMainModule.handle(
    ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
    async (_, input: AskCurrentPaperInput) =>
      assistantService.askCurrentPaper(input),
  );
  ipcMainModule.handle(
    ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
    async (event, input: ExportAssistantConversationMarkdownInput) => {
      const ownerWindow =
        'sender' in (event as { sender?: unknown })
          ? browserWindowModule.fromWebContents(
              (event as { sender: unknown }).sender,
            )
          : null;
      const saveResult = await dialogModule.showSaveDialog(
        ownerWindow ?? undefined,
        {
          defaultPath: input.defaultFileName,
          filters: [
            {
              extensions: ['md'],
              name: 'Markdown Files',
            },
            {
              extensions: ['txt'],
              name: 'Text Files',
            },
          ],
        },
      );

      if (saveResult.canceled || saveResult.filePath === undefined) {
        return {
          canceled: true,
          filePath: null,
        };
      }

      await writeFileFn(saveResult.filePath, input.markdownContent, 'utf8');

      return {
        canceled: false,
        filePath: saveResult.filePath,
      };
    },
  );
};
