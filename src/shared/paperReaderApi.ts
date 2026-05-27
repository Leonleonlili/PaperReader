import type {
  CreateLibraryFolderInput,
  DeleteLibraryFolderInput,
  DeleteLibraryPaperInput,
  ImportDroppedLibraryPdfsInput,
  ImportLibraryPdfsInput,
  LibrarySnapshot,
  PdfImportResult,
  RenameLibraryFolderInput,
  RetryLibraryPdfImportInput,
} from './library';
import type {
  GetReaderPaperDocumentInput,
  ReaderPaperDocument,
} from './reader';
import type {
  CreateReaderInkAnnotationInput,
  CreateReaderTextAnnotationInput,
  DeleteReaderInkAnnotationInput,
  DeleteReaderTextAnnotationInput,
  ExportAnnotatedPdfInput,
  ExportAnnotatedPdfResult,
  ListReaderAnnotationsInput,
  ReaderAnnotationSnapshot,
  ReaderInkAnnotationRecord,
  ReaderTextAnnotationRecord,
  UpdateReaderInkAnnotationNoteInput,
  UpdateReaderTextAnnotationNoteInput,
} from './readerAnnotations';
import type {
  AskCurrentPaperInput,
  AssistantAskCurrentPaperResponse,
  AssistantTranslateSelectionResponse,
  ExportAssistantConversationMarkdownInput,
  ExportAssistantConversationMarkdownResult,
  TranslateSelectionInput,
} from './assistant';
import type { SearchQueryInput, SearchQueryResult } from './search';
import type {
  AppSettingsSnapshot,
  UpdateAssistantApiKeyInput,
  UpdateAssistantSettingsInput,
} from './settings';
import type { SystemPingResponse } from './system';
import type {
  CreatePresentationJobInput,
  ExportPresentationDeckInput,
  PresentationDeckExportResult,
  PresentationJobSnapshot,
  ReadPresentationSvgPreviewInput,
  ReadPresentationSvgPreviewResult,
  RevisePresentationPlanInput,
} from './presentation';

export interface PaperReaderApi {
  system: {
    ping: () => Promise<SystemPingResponse>;
  };
  library: {
    getSnapshot: () => Promise<LibrarySnapshot>;
    createFolder: (input: CreateLibraryFolderInput) => Promise<LibrarySnapshot>;
    renameFolder: (input: RenameLibraryFolderInput) => Promise<LibrarySnapshot>;
    deleteFolder: (input: DeleteLibraryFolderInput) => Promise<LibrarySnapshot>;
    deletePaper: (input: DeleteLibraryPaperInput) => Promise<LibrarySnapshot>;
    importPdfs: (input: ImportLibraryPdfsInput) => Promise<PdfImportResult>;
    importDroppedPdfs: (
      input: ImportDroppedLibraryPdfsInput,
    ) => Promise<PdfImportResult>;
    retryPdfImport: (
      input: RetryLibraryPdfImportInput,
    ) => Promise<PdfImportResult>;
  };
  reader: {
    getPaperDocument: (
      input: GetReaderPaperDocumentInput,
    ) => Promise<ReaderPaperDocument>;
  };
  readerAnnotations: {
    listForPaper: (
      input: ListReaderAnnotationsInput,
    ) => Promise<ReaderAnnotationSnapshot>;
    createTextAnnotation: (
      input: CreateReaderTextAnnotationInput,
    ) => Promise<ReaderTextAnnotationRecord>;
    deleteTextAnnotation: (
      input: DeleteReaderTextAnnotationInput,
    ) => Promise<void>;
    updateTextAnnotationNote: (
      input: UpdateReaderTextAnnotationNoteInput,
    ) => Promise<ReaderTextAnnotationRecord>;
    createInkAnnotation: (
      input: CreateReaderInkAnnotationInput,
    ) => Promise<ReaderInkAnnotationRecord>;
    deleteInkAnnotation: (
      input: DeleteReaderInkAnnotationInput,
    ) => Promise<void>;
    updateInkAnnotationNote: (
      input: UpdateReaderInkAnnotationNoteInput,
    ) => Promise<ReaderInkAnnotationRecord>;
    exportAnnotatedPdf: (
      input: ExportAnnotatedPdfInput,
    ) => Promise<ExportAnnotatedPdfResult>;
  };
  settings: {
    getSnapshot: () => Promise<AppSettingsSnapshot>;
    updateAssistantApiKey: (
      input: UpdateAssistantApiKeyInput,
    ) => Promise<AppSettingsSnapshot>;
    updateAssistantSettings: (
      input: UpdateAssistantSettingsInput,
    ) => Promise<AppSettingsSnapshot>;
  };
  assistant: {
    askCurrentPaper: (
      input: AskCurrentPaperInput,
    ) => Promise<AssistantAskCurrentPaperResponse>;
    exportConversationMarkdown: (
      input: ExportAssistantConversationMarkdownInput,
    ) => Promise<ExportAssistantConversationMarkdownResult>;
    translateSelection: (
      input: TranslateSelectionInput,
    ) => Promise<AssistantTranslateSelectionResponse>;
  };
  search: {
    query: (input: SearchQueryInput) => Promise<SearchQueryResult>;
  };
  presentation: {
    createJob: (
      input: CreatePresentationJobInput,
    ) => Promise<PresentationJobSnapshot>;
    getJobSnapshot: (
      input: { jobId: string },
    ) => Promise<PresentationJobSnapshot>;
    buildResearchBrief: (
      input: { jobId: string },
    ) => Promise<PresentationJobSnapshot>;
    buildPlan: (input: { jobId: string }) => Promise<PresentationJobSnapshot>;
    revisePlan: (
      input: RevisePresentationPlanInput,
    ) => Promise<PresentationJobSnapshot>;
    approvePlan: (
      input: { jobId: string },
    ) => Promise<PresentationJobSnapshot>;
    buildDeck: (input: { jobId: string }) => Promise<PresentationJobSnapshot>;
    exportDeck: (
      input: ExportPresentationDeckInput,
    ) => Promise<PresentationDeckExportResult>;
    readSvgPreview: (
      input: ReadPresentationSvgPreviewInput,
    ) => Promise<ReadPresentationSvgPreviewResult>;
  };
}

export type IpcInvoke = <T>(channel: string, ...args: unknown[]) => Promise<T>;
