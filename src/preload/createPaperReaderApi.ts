import type { IpcInvoke, PaperReaderApi } from '../shared/paperReaderApi';
import {
  ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
  ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
  ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
  type AskCurrentPaperInput,
  type AssistantAskCurrentPaperResponse,
  type ExportAssistantConversationMarkdownInput,
  type ExportAssistantConversationMarkdownResult,
  type AssistantTranslateSelectionResponse,
  type TranslateSelectionInput,
} from '../shared/assistant';
import {
  LIBRARY_CREATE_FOLDER_CHANNEL,
  LIBRARY_DELETE_FOLDER_CHANNEL,
  LIBRARY_DELETE_PAPER_CHANNEL,
  LIBRARY_GET_SNAPSHOT_CHANNEL,
  LIBRARY_IMPORT_DROPPED_PDFS_CHANNEL,
  LIBRARY_IMPORT_PDFS_CHANNEL,
  LIBRARY_RENAME_FOLDER_CHANNEL,
  LIBRARY_RETRY_PDF_IMPORT_CHANNEL,
  type CreateLibraryFolderInput,
  type DeleteLibraryFolderInput,
  type DeleteLibraryPaperInput,
  type ImportDroppedLibraryPdfsInput,
  type ImportLibraryPdfsInput,
  type LibrarySnapshot,
  type PdfImportResult,
  type RenameLibraryFolderInput,
  type RetryLibraryPdfImportInput,
} from '../shared/library';
import {
  READER_GET_PAPER_DOCUMENT_CHANNEL,
  type GetReaderPaperDocumentInput,
  type ReaderPaperDocument,
} from '../shared/reader';
import {
  READER_CREATE_INK_ANNOTATION_CHANNEL,
  READER_CREATE_TEXT_ANNOTATION_CHANNEL,
  READER_DELETE_INK_ANNOTATION_CHANNEL,
  READER_DELETE_TEXT_ANNOTATION_CHANNEL,
  READER_EXPORT_ANNOTATED_PDF_CHANNEL,
  READER_LIST_ANNOTATIONS_CHANNEL,
  READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
  READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
  type CreateReaderInkAnnotationInput,
  type CreateReaderTextAnnotationInput,
  type DeleteReaderInkAnnotationInput,
  type DeleteReaderTextAnnotationInput,
  type ExportAnnotatedPdfInput,
  type ExportAnnotatedPdfResult,
  type ListReaderAnnotationsInput,
  type ReaderAnnotationSnapshot,
  type ReaderInkAnnotationRecord,
  type ReaderTextAnnotationRecord,
  type UpdateReaderInkAnnotationNoteInput,
  type UpdateReaderTextAnnotationNoteInput,
} from '../shared/readerAnnotations';
import {
  PRESENTATION_APPROVE_PLAN_CHANNEL,
  PRESENTATION_BUILD_DECK_CHANNEL,
  PRESENTATION_BUILD_PLAN_CHANNEL,
  PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL,
  PRESENTATION_CREATE_JOB_CHANNEL,
  PRESENTATION_EXPORT_DECK_CHANNEL,
  PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL,
  PRESENTATION_READ_SVG_PREVIEW_CHANNEL,
  PRESENTATION_REVISE_PLAN_CHANNEL,
  type CreatePresentationJobInput,
  type ExportPresentationDeckInput,
  type PresentationDeckExportResult,
  type PresentationJobSnapshot,
  type ReadPresentationSvgPreviewInput,
  type ReadPresentationSvgPreviewResult,
  type RevisePresentationPlanInput,
} from '../shared/presentation';
import {
  SEARCH_QUERY_CHANNEL,
  type SearchQueryInput,
  type SearchQueryResult,
} from '../shared/search';
import {
  SETTINGS_GET_SNAPSHOT_CHANNEL,
  SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
  SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
  type AppSettingsSnapshot,
  type UpdateAssistantApiKeyInput,
  type UpdateAssistantSettingsInput,
} from '../shared/settings';
import {
  SYSTEM_PING_CHANNEL,
  type SystemPingResponse,
} from '../shared/system';

export const createPaperReaderApi = (invoke: IpcInvoke): PaperReaderApi => {
  return {
    system: {
      ping: () => invoke<SystemPingResponse>(SYSTEM_PING_CHANNEL),
    },
    library: {
      getSnapshot: () =>
        invoke<LibrarySnapshot>(LIBRARY_GET_SNAPSHOT_CHANNEL),
      createFolder: (input: CreateLibraryFolderInput) =>
        invoke<LibrarySnapshot>(LIBRARY_CREATE_FOLDER_CHANNEL, input),
      renameFolder: (input: RenameLibraryFolderInput) =>
        invoke<LibrarySnapshot>(LIBRARY_RENAME_FOLDER_CHANNEL, input),
      deleteFolder: (input: DeleteLibraryFolderInput) =>
        invoke<LibrarySnapshot>(LIBRARY_DELETE_FOLDER_CHANNEL, input),
      deletePaper: (input: DeleteLibraryPaperInput) =>
        invoke<LibrarySnapshot>(LIBRARY_DELETE_PAPER_CHANNEL, input),
      importPdfs: (input: ImportLibraryPdfsInput) =>
        invoke<PdfImportResult>(LIBRARY_IMPORT_PDFS_CHANNEL, input),
      importDroppedPdfs: (input: ImportDroppedLibraryPdfsInput) =>
        invoke<PdfImportResult>(LIBRARY_IMPORT_DROPPED_PDFS_CHANNEL, input),
      retryPdfImport: (input: RetryLibraryPdfImportInput) =>
        invoke<PdfImportResult>(LIBRARY_RETRY_PDF_IMPORT_CHANNEL, input),
    },
    reader: {
      getPaperDocument: (input: GetReaderPaperDocumentInput) =>
        invoke<ReaderPaperDocument>(READER_GET_PAPER_DOCUMENT_CHANNEL, input),
    },
    readerAnnotations: {
      listForPaper: (input: ListReaderAnnotationsInput) =>
        invoke<ReaderAnnotationSnapshot>(READER_LIST_ANNOTATIONS_CHANNEL, input),
      createTextAnnotation: (input: CreateReaderTextAnnotationInput) =>
        invoke<ReaderTextAnnotationRecord>(
          READER_CREATE_TEXT_ANNOTATION_CHANNEL,
          input,
        ),
      deleteTextAnnotation: (input: DeleteReaderTextAnnotationInput) =>
        invoke<void>(READER_DELETE_TEXT_ANNOTATION_CHANNEL, input),
      updateTextAnnotationNote: (input: UpdateReaderTextAnnotationNoteInput) =>
        invoke<ReaderTextAnnotationRecord>(
          READER_UPDATE_TEXT_ANNOTATION_NOTE_CHANNEL,
          input,
        ),
      createInkAnnotation: (input: CreateReaderInkAnnotationInput) =>
        invoke<ReaderInkAnnotationRecord>(
          READER_CREATE_INK_ANNOTATION_CHANNEL,
          input,
        ),
      deleteInkAnnotation: (input: DeleteReaderInkAnnotationInput) =>
        invoke<void>(READER_DELETE_INK_ANNOTATION_CHANNEL, input),
      updateInkAnnotationNote: (input: UpdateReaderInkAnnotationNoteInput) =>
        invoke<ReaderInkAnnotationRecord>(
          READER_UPDATE_INK_ANNOTATION_NOTE_CHANNEL,
          input,
        ),
      exportAnnotatedPdf: (input: ExportAnnotatedPdfInput) =>
        invoke<ExportAnnotatedPdfResult>(
          READER_EXPORT_ANNOTATED_PDF_CHANNEL,
          input,
        ),
    },
    settings: {
      getSnapshot: () =>
        invoke<AppSettingsSnapshot>(SETTINGS_GET_SNAPSHOT_CHANNEL),
      updateAssistantApiKey: (input: UpdateAssistantApiKeyInput) =>
        invoke<AppSettingsSnapshot>(
          SETTINGS_UPDATE_ASSISTANT_API_KEY_CHANNEL,
          input,
        ),
      updateAssistantSettings: (input: UpdateAssistantSettingsInput) =>
        invoke<AppSettingsSnapshot>(
          SETTINGS_UPDATE_ASSISTANT_SETTINGS_CHANNEL,
          input,
        ),
    },
    assistant: {
      askCurrentPaper: (input: AskCurrentPaperInput) =>
        invoke<AssistantAskCurrentPaperResponse>(
          ASSISTANT_ASK_CURRENT_PAPER_CHANNEL,
          input,
        ),
      exportConversationMarkdown: (
        input: ExportAssistantConversationMarkdownInput,
      ) =>
        invoke<ExportAssistantConversationMarkdownResult>(
          ASSISTANT_EXPORT_CONVERSATION_MARKDOWN_CHANNEL,
          input,
        ),
      translateSelection: (input: TranslateSelectionInput) =>
        invoke<AssistantTranslateSelectionResponse>(
          ASSISTANT_TRANSLATE_SELECTION_CHANNEL,
          input,
        ),
    },
    search: {
      query: (input: SearchQueryInput) =>
        invoke<SearchQueryResult>(SEARCH_QUERY_CHANNEL, input),
    },
    presentation: {
      createJob: (input: CreatePresentationJobInput) =>
        invoke<PresentationJobSnapshot>(PRESENTATION_CREATE_JOB_CHANNEL, input),
      getJobSnapshot: (input: { jobId: string }) =>
        invoke<PresentationJobSnapshot>(
          PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL,
          input,
        ),
      buildResearchBrief: (input: { jobId: string }) =>
        invoke<PresentationJobSnapshot>(
          PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL,
          input,
        ),
      buildPlan: (input: { jobId: string }) =>
        invoke<PresentationJobSnapshot>(PRESENTATION_BUILD_PLAN_CHANNEL, input),
      revisePlan: (input: RevisePresentationPlanInput) =>
        invoke<PresentationJobSnapshot>(
          PRESENTATION_REVISE_PLAN_CHANNEL,
          input,
        ),
      approvePlan: (input: { jobId: string }) =>
        invoke<PresentationJobSnapshot>(
          PRESENTATION_APPROVE_PLAN_CHANNEL,
          input,
        ),
      buildDeck: (input: { jobId: string }) =>
        invoke<PresentationJobSnapshot>(PRESENTATION_BUILD_DECK_CHANNEL, input),
      exportDeck: (input: ExportPresentationDeckInput) =>
        invoke<PresentationDeckExportResult>(
          PRESENTATION_EXPORT_DECK_CHANNEL,
          input,
        ),
      readSvgPreview: (input: ReadPresentationSvgPreviewInput) =>
        invoke<ReadPresentationSvgPreviewResult>(
          PRESENTATION_READ_SVG_PREVIEW_CHANNEL,
          input,
        ),
    },
  };
};
