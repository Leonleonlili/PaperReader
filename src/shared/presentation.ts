export const PRESENTATION_CREATE_JOB_CHANNEL = 'presentation:createJob';
export const PRESENTATION_GET_JOB_SNAPSHOT_CHANNEL =
  'presentation:getJobSnapshot';
export const PRESENTATION_BUILD_RESEARCH_BRIEF_CHANNEL =
  'presentation:buildResearchBrief';
export const PRESENTATION_BUILD_PLAN_CHANNEL = 'presentation:buildPlan';
export const PRESENTATION_REVISE_PLAN_CHANNEL = 'presentation:revisePlan';
export const PRESENTATION_APPROVE_PLAN_CHANNEL = 'presentation:approvePlan';
export const PRESENTATION_BUILD_DECK_CHANNEL = 'presentation:buildDeck';
export const PRESENTATION_EXPORT_DECK_CHANNEL = 'presentation:exportDeck';
export const PRESENTATION_READ_SVG_PREVIEW_CHANNEL =
  'presentation:readSvgPreview';

export type PresentationMode = 'single-paper' | 'multi-paper-review';
export type PresentationLanguage = 'zh' | 'en';
export type PresentationDeckLength = 'short' | 'standard' | 'deep-dive';
export type PresentationTemplate = 'lab-meeting' | 'ppt-master-academic';
export type PresentationJobStatus = 'active' | 'completed' | 'failed';
export type PresentationJobStage =
  | 'idle'
  | 'creating-ppt-master-project'
  | 'importing-sources'
  | 'building-design-confirmation'
  | 'awaiting-design-confirmation'
  | 'building-design-spec'
  | 'generating-svg'
  | 'checking-svg-quality'
  | 'finalizing-svg'
  | 'exporting-pptx'
  | 'completed'
  | 'failed';
export type PresentationClaimType =
  | 'paper-derived'
  | 'model-supplemented'
  | 'needs-verification';
export type PresentationAssetKind =
  | 'paper-figure'
  | 'paper-table'
  | 'formula-capture'
  | 'svg-diagram'
  | 'placeholder';
export type PresentationAssetStatus = 'resolved' | 'fallback' | 'missing';
export type PresentationElementType =
  | 'text'
  | 'bullet-list'
  | 'shape'
  | 'connector'
  | 'table'
  | 'citation-chip'
  | 'image-figure'
  | 'svg-diagram'
  | 'group';
export type PresentationSourceKind =
  | 'paper-derived'
  | 'model-generated'
  | 'model-supplemented';
export type PresentationExportFormat = 'pptx' | 'pdf';

export interface PptMasterSlideOutlineItem {
  goal: string;
  rhythm: 'anchor' | 'dense' | 'breathing';
  slideId: string;
  sourceHints: string[];
  title: string;
}

export interface PptMasterDesignConfirmation {
  canvasFormat: string;
  colorScheme: string;
  iconUsage: string;
  imageUsage: string;
  pageCountRange: string;
  reviewStatus?: 'draft' | 'user-approved' | 'needs-revision';
  slideOutline: PptMasterSlideOutlineItem[];
  styleObjective: string;
  targetAudience: string;
  typographyPlan: string;
}

export interface PptMasterSourceImportSummary {
  archivedPaths: string[];
  markdownPaths: string[];
  notes: string[];
  skipped: string[];
}

export interface PptMasterArtifacts {
  designSpecPath: string | null;
  exportedPptxPath: string | null;
  logsPath: string;
  projectPath: string;
  sourcesMarkdownPaths: string[];
  specLockPath: string | null;
  svgFinalDir: string | null;
  svgOutputDir: string | null;
  svgPreviewPaths: string[];
}

export interface CreatePresentationJobInput {
  deckLength: PresentationDeckLength;
  language: PresentationLanguage;
  mode: PresentationMode;
  paperIds: string[];
  template: PresentationTemplate;
}

export interface RevisePresentationPlanInput {
  instruction: string;
  jobId: string;
  targetPageId?: string;
}

export interface ExportPresentationDeckInput {
  alsoExportPdf?: boolean;
  format: 'pptx';
  jobId: string;
}

export interface ReadPresentationSvgPreviewInput {
  jobId: string;
  svgPath: string;
}

export interface ReadPresentationSvgPreviewResult {
  content: string;
  jobId: string;
  svgPath: string;
}

export interface PresentationRequest {
  allowModelSupplement: boolean;
  assetPolicy: 'extract-or-fallback';
  citationPolicy: 'page-level-when-possible';
  createdAt: string;
  deckLength: PresentationDeckLength;
  jobId: string;
  language: PresentationLanguage;
  mode: PresentationMode;
  paperIds: string[];
  template: PresentationTemplate;
  updatedAt: string;
}

export interface PresentationCitation {
  citationId: string;
  claimType: PresentationClaimType;
  chunkId: string | null;
  excerpt: string;
  pageNumber: number | null;
  paperId: string;
  paperTitle: string;
  sectionLabel: string | null;
}

export interface PresentationSourceChunkRecord {
  chunkId: string;
  pageNumber: number | null;
  score: number | null;
  sectionLabel: string | null;
  text: string;
}

export interface PresentationSourceRecord {
  abstractText: string | null;
  authors: string[];
  availableFigures: Array<{
    caption: string | null;
    figureId: string;
    pageNumber: number | null;
  }>;
  availableFormulaCaptures: Array<{
    formulaId: string;
    pageNumber: number | null;
  }>;
  availableTables: Array<{
    caption: string | null;
    pageNumber: number | null;
    tableId: string;
  }>;
  introductionText: string | null;
  paperId: string;
  paperTitle: string;
  pdfPath?: string | null;
  parseStatus: 'pending' | 'done' | 'failed';
  relevantChunks: PresentationSourceChunkRecord[];
  venue: string | null;
  warnings: string[];
  year: number | null;
}

export interface ResearchBriefPaperFinding {
  limitations: string;
  method: string;
  motivation: string;
  paperId: string;
  problem: string;
  results: string;
  takeaways: string;
}

export interface ResearchBriefEvidenceItem {
  citations: PresentationCitation[];
  claimType: Extract<PresentationClaimType, 'paper-derived' | 'needs-verification'>;
  label: string;
}

export interface ResearchBriefModelSupplementCandidate {
  claimType: 'model-supplemented';
  reason: string;
  topic: string;
}

export interface ResearchBrief {
  comparisonAxes: string[];
  jobId: string;
  knownEvidence: ResearchBriefEvidenceItem[];
  mode: PresentationMode;
  modelSupplementCandidates: ResearchBriefModelSupplementCandidate[];
  openQuestions: string[];
  paperFindings: ResearchBriefPaperFinding[];
  researchNarrative: string;
  sourceMap: PresentationCitation[];
  topicSummary: string;
}

export interface PresentationOutlineSection {
  pageTitles: string[];
  sectionGoal: string;
  sectionTitle: string;
}

export interface PresentationOutline {
  sections: PresentationOutlineSection[];
  title: string;
}

export interface PresentationAssetPlanItem {
  assetId: string;
  caption: string | null;
  fallbackInstruction: string | null;
  filePath: string | null;
  kind: PresentationAssetKind;
  pageId: string;
  paperId: string | null;
  pageNumber: number | null;
  status: PresentationAssetStatus;
}

export interface PresentationEditableElementPlanItem {
  kind:
    | 'title-box'
    | 'bullet-column'
    | 'comparison-table'
    | 'figure-slot'
    | 'citation-chip-row'
    | 'svg-diagram-module';
  purpose: string;
}

export interface PresentationPlanPage {
  assetPlan: PresentationAssetPlanItem[];
  citations: PresentationCitation[];
  contentPoints: string[];
  editableElementPlan: PresentationEditableElementPlanItem[];
  evidenceItems: Array<{
    claimType: PresentationClaimType;
    label: string;
  }>;
  keyMessage: string;
  layoutDirection: string;
  modelSupplementNotes: string[];
  pageGoal: string;
  pageId: string;
  pageIndex: number;
  pageTitle: string;
  sectionTitle: string;
  speakerAngle: string;
  visualRecommendation: string;
  warnings: string[];
}

export interface PresentationPlan {
  generatedAt: string;
  globalNotes: string[];
  jobId: string;
  outline: PresentationOutline;
  pages: PresentationPlanPage[];
  reviewStatus: 'draft' | 'user-approved' | 'needs-revision';
}

export interface PresentationDeckElement {
  content: Record<string, unknown>;
  editable: boolean;
  elementId: string;
  height: number;
  sourceKind: PresentationSourceKind;
  style: Record<string, unknown>;
  type: PresentationElementType;
  width: number;
  x: number;
  y: number;
  zIndex?: number;
}

export interface PresentationDeckSlide {
  citations: PresentationCitation[];
  elements: PresentationDeckElement[];
  notes: string;
  slideId: string;
  slideIndex: number;
  title: string;
  warnings: string[];
}

export interface PresentationDeck {
  exportReadiness: {
    hasEditableStructure: boolean;
    warnings: string[];
  };
  generatedAt: string;
  jobId: string;
  slides: PresentationDeckSlide[];
  theme: {
    template: PresentationTemplate;
  };
  title: string;
}

export type PresentationJobResearchBrief =
  | ResearchBrief
  | PptMasterSourceImportSummary;
export type PresentationJobPlan = PresentationPlan | PptMasterDesignConfirmation;
export type PresentationJobDeck = PresentationDeck | PptMasterArtifacts;

export interface PresentationDeckExportedFile {
  filePath: string;
  format: PresentationExportFormat;
}

export interface PresentationDeckExportResult {
  canceled: boolean;
  filePath: string | null;
  format: 'pptx';
  warnings: string[];
}

export interface PresentationJobSnapshot {
  createdAt: string;
  deck: PresentationJobDeck | null;
  errorMessage: string | null;
  exportedFiles: PresentationDeckExportedFile[];
  jobId: string;
  plan: PresentationJobPlan | null;
  request: PresentationRequest;
  researchBrief: PresentationJobResearchBrief | null;
  stage: PresentationJobStage;
  status: PresentationJobStatus;
  updatedAt: string;
}
