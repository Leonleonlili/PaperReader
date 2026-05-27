import type {
  PresentationPlan,
  PresentationRequest,
  PresentationSourceRecord,
  ResearchBrief,
} from '../../../shared/presentation';

const PRESENTATION_CONTEXT_TRUNCATION_SUFFIX =
  '[truncated for presentation context]';
const MAX_PLAN_TOPIC_SUMMARY_CHARS = 500;
const MAX_PLAN_NARRATIVE_CHARS = 900;
const MAX_PLAN_FINDINGS = 6;
const MAX_PLAN_FINDING_FIELD_CHARS = 320;
const MAX_PLAN_EVIDENCE_ITEMS = 6;
const MAX_PLAN_EVIDENCE_LABEL_CHARS = 220;
const MAX_PLAN_SOURCE_MAP_ITEMS = 8;
const MAX_PLAN_OPEN_QUESTIONS = 6;
const MAX_PLAN_MODEL_SUPPLEMENT_CANDIDATES = 4;
const MAX_PLAN_OUTLINE_SECTIONS = 8;
const MAX_PLAN_PAGES = 12;
const MAX_PLAN_PAGE_POINTS = 5;
const MAX_PLAN_PAGE_WARNINGS = 4;
const MAX_PLAN_PAGE_ASSETS = 3;
const MAX_PLAN_PAGE_EDITABLE_ELEMENTS = 6;
const MAX_PLAN_PAGE_CITATIONS = 4;
const MAX_PLAN_PAGE_TEXT_CHARS = 220;

const truncatePromptText = (value: string, maxLength: number): string => {
  const normalizedValue = value.trim();

  if (normalizedValue.length <= maxLength) {
    return normalizedValue;
  }

  return `${normalizedValue.slice(0, maxLength)} ${PRESENTATION_CONTEXT_TRUNCATION_SUFFIX}`;
};

const compactCitation = (
  citation: ResearchBrief['sourceMap'][number],
): ResearchBrief['sourceMap'][number] => {
  return {
    ...citation,
    excerpt: truncatePromptText(citation.excerpt, MAX_PLAN_PAGE_TEXT_CHARS),
  };
};

const removeLocalOnlySourceFields = (
  sourceRecords: PresentationSourceRecord[],
): Array<Omit<PresentationSourceRecord, 'pdfPath'>> => {
  return sourceRecords.map((sourceRecord) => {
    const modelSafeRecord = { ...sourceRecord };

    delete modelSafeRecord.pdfPath;

    return modelSafeRecord as Omit<PresentationSourceRecord, 'pdfPath'>;
  });
};

const compactResearchBriefForPlanPrompt = (
  researchBrief: ResearchBrief,
): ResearchBrief => {
  return {
    ...researchBrief,
    comparisonAxes: researchBrief.comparisonAxes
      .slice(0, MAX_PLAN_OPEN_QUESTIONS)
      .map((axis) => truncatePromptText(axis, MAX_PLAN_PAGE_TEXT_CHARS)),
    knownEvidence: researchBrief.knownEvidence
      .slice(0, MAX_PLAN_EVIDENCE_ITEMS)
      .map((item) => ({
        ...item,
        citations: item.citations.slice(0, 2).map((citation) => compactCitation(citation)),
        label: truncatePromptText(item.label, MAX_PLAN_EVIDENCE_LABEL_CHARS),
      })),
    modelSupplementCandidates: researchBrief.modelSupplementCandidates
      .slice(0, MAX_PLAN_MODEL_SUPPLEMENT_CANDIDATES)
      .map((candidate) => ({
        ...candidate,
        reason: truncatePromptText(candidate.reason, MAX_PLAN_PAGE_TEXT_CHARS),
        topic: truncatePromptText(candidate.topic, MAX_PLAN_PAGE_TEXT_CHARS),
      })),
    openQuestions: researchBrief.openQuestions
      .slice(0, MAX_PLAN_OPEN_QUESTIONS)
      .map((question) => truncatePromptText(question, MAX_PLAN_PAGE_TEXT_CHARS)),
    paperFindings: researchBrief.paperFindings
      .slice(0, MAX_PLAN_FINDINGS)
      .map((finding) => ({
        ...finding,
        limitations: truncatePromptText(
          finding.limitations,
          MAX_PLAN_FINDING_FIELD_CHARS,
        ),
        method: truncatePromptText(finding.method, MAX_PLAN_FINDING_FIELD_CHARS),
        motivation: truncatePromptText(
          finding.motivation,
          MAX_PLAN_FINDING_FIELD_CHARS,
        ),
        problem: truncatePromptText(finding.problem, MAX_PLAN_FINDING_FIELD_CHARS),
        results: truncatePromptText(finding.results, MAX_PLAN_FINDING_FIELD_CHARS),
        takeaways: truncatePromptText(
          finding.takeaways,
          MAX_PLAN_FINDING_FIELD_CHARS,
        ),
      })),
    researchNarrative: truncatePromptText(
      researchBrief.researchNarrative,
      MAX_PLAN_NARRATIVE_CHARS,
    ),
    sourceMap: researchBrief.sourceMap
      .slice(0, MAX_PLAN_SOURCE_MAP_ITEMS)
      .map((citation) => compactCitation(citation)),
    topicSummary: truncatePromptText(
      researchBrief.topicSummary,
      MAX_PLAN_TOPIC_SUMMARY_CHARS,
    ),
  };
};

const compactPlanForPrompt = (plan: PresentationPlan): PresentationPlan => {
  return {
    ...plan,
    globalNotes: plan.globalNotes
      .slice(0, MAX_PLAN_PAGE_WARNINGS)
      .map((note) => truncatePromptText(note, MAX_PLAN_PAGE_TEXT_CHARS)),
    outline: {
      sections: plan.outline.sections
        .slice(0, MAX_PLAN_OUTLINE_SECTIONS)
        .map((section) => ({
          pageTitles: section.pageTitles
            .slice(0, MAX_PLAN_PAGE_POINTS)
            .map((pageTitle) =>
              truncatePromptText(pageTitle, MAX_PLAN_PAGE_TEXT_CHARS),
            ),
          sectionGoal: truncatePromptText(
            section.sectionGoal,
            MAX_PLAN_PAGE_TEXT_CHARS,
          ),
          sectionTitle: truncatePromptText(
            section.sectionTitle,
            MAX_PLAN_PAGE_TEXT_CHARS,
          ),
        })),
      title: truncatePromptText(plan.outline.title, MAX_PLAN_PAGE_TEXT_CHARS),
    },
    pages: plan.pages.slice(0, MAX_PLAN_PAGES).map((page) => ({
      ...page,
      assetPlan: page.assetPlan.slice(0, MAX_PLAN_PAGE_ASSETS).map((asset) => ({
        ...asset,
        caption:
          asset.caption === null
            ? null
            : truncatePromptText(asset.caption, MAX_PLAN_PAGE_TEXT_CHARS),
        fallbackInstruction:
          asset.fallbackInstruction === null
            ? null
            : truncatePromptText(
                asset.fallbackInstruction,
                MAX_PLAN_PAGE_TEXT_CHARS,
              ),
      })),
      citations: page.citations
        .slice(0, MAX_PLAN_PAGE_CITATIONS)
        .map((citation) => compactCitation(citation)),
      contentPoints: page.contentPoints
        .slice(0, MAX_PLAN_PAGE_POINTS)
        .map((item) => truncatePromptText(item, MAX_PLAN_PAGE_TEXT_CHARS)),
      editableElementPlan: page.editableElementPlan.slice(
        0,
        MAX_PLAN_PAGE_EDITABLE_ELEMENTS,
      ),
      evidenceItems: page.evidenceItems
        .slice(0, MAX_PLAN_PAGE_CITATIONS)
        .map((item) => ({
          ...item,
          label: truncatePromptText(item.label, MAX_PLAN_PAGE_TEXT_CHARS),
        })),
      keyMessage: truncatePromptText(page.keyMessage, MAX_PLAN_PAGE_TEXT_CHARS),
      layoutDirection: truncatePromptText(
        page.layoutDirection,
        MAX_PLAN_PAGE_TEXT_CHARS,
      ),
      modelSupplementNotes: page.modelSupplementNotes
        .slice(0, MAX_PLAN_PAGE_WARNINGS)
        .map((note) => truncatePromptText(note, MAX_PLAN_PAGE_TEXT_CHARS)),
      pageGoal: truncatePromptText(page.pageGoal, MAX_PLAN_PAGE_TEXT_CHARS),
      pageTitle: truncatePromptText(page.pageTitle, MAX_PLAN_PAGE_TEXT_CHARS),
      sectionTitle: truncatePromptText(
        page.sectionTitle,
        MAX_PLAN_PAGE_TEXT_CHARS,
      ),
      speakerAngle: truncatePromptText(
        page.speakerAngle,
        MAX_PLAN_PAGE_TEXT_CHARS,
      ),
      visualRecommendation: truncatePromptText(
        page.visualRecommendation,
        MAX_PLAN_PAGE_TEXT_CHARS,
      ),
      warnings: page.warnings
        .slice(0, MAX_PLAN_PAGE_WARNINGS)
        .map((warning) => truncatePromptText(warning, MAX_PLAN_PAGE_TEXT_CHARS)),
    })),
  };
};

export const buildResearchBriefPrompt = ({
  batchCount,
  batchIndex,
  request,
  sourceRecords,
}: {
  batchCount?: number;
  batchIndex?: number;
  request: PresentationRequest;
  sourceRecords: PresentationSourceRecord[];
}): string => {
  const batchContext =
    typeof batchIndex === 'number' && typeof batchCount === 'number' && batchCount > 1
      ? [
          `This is grounding batch ${batchIndex + 1} of ${batchCount}.`,
          'Return a partial research brief grounded only in the evidence present in this batch.',
        ]
      : [];

  return [
    'You are preparing an academic paper presentation for PaperReader.',
    `Mode: ${request.mode}`,
    `Language: ${request.language}`,
    `Deck length: ${request.deckLength}`,
    'Return valid JSON only.',
    'Separate paper-derived evidence from model-supplemented explanation.',
    'Do not invent unsupported experimental results.',
    'Do not expose chain-of-thought, prompt analysis, planning scaffolds, or phrases like "known facts / open questions" in user-facing summary fields.',
    'Write paperFindings and topicSummary as concise audience-facing academic explanations grounded in the supplied paper text.',
    'Output fields: topicSummary, paperFindings, comparisonAxes, researchNarrative, knownEvidence, modelSupplementCandidates, openQuestions, sourceMap.',
    ...batchContext,
    JSON.stringify(removeLocalOnlySourceFields(sourceRecords)),
  ].join('\n\n');
};

export const buildPlanPrompt = ({
  request,
  researchBrief,
}: {
  request: PresentationRequest;
  researchBrief: ResearchBrief;
}): string => {
  return [
    'You are turning a research brief into a PaperReader presentation plan.',
    `Mode: ${request.mode}`,
    `Language: ${request.language}`,
    `Deck length: ${request.deckLength}`,
    'Return valid JSON only.',
    'Output fields: outline, pages, globalNotes, reviewStatus.',
    'Each page must include pageTitle, pageGoal, keyMessage, contentPoints, evidenceItems, citations, visualRecommendation, assetPlan, editableElementPlan, layoutDirection, modelSupplementNotes, speakerAngle, warnings.',
    'keyMessage and contentPoints must be final audience-facing slide copy, not analysis notes, chain-of-thought, uncertainty scaffolds, or "known facts / open questions" framing.',
    'Put caveats about missing evidence only in warnings; do not make missing-evidence caveats the main slide body unless the page is explicitly about limitations.',
    'Use native editable objects first.',
    'Never output a whole-slide image.',
    'Preserve editable element constraints for title-box, bullet-column, comparison-table, figure-slot, citation-chip-row, and svg-diagram-module.',
    JSON.stringify(compactResearchBriefForPlanPrompt(researchBrief)),
  ].join('\n\n');
};

export const buildDeckDraftPrompt = ({
  plan,
  request,
}: {
  plan: PresentationPlan;
  request: PresentationRequest;
}): string => {
  return [
    'You are converting an approved PaperReader presentation plan into a deck draft.',
    `Mode: ${request.mode}`,
    `Language: ${request.language}`,
    'Return valid JSON only.',
    'Prefer native editable objects and stable layout hints.',
    'Never output a whole-slide image.',
    'Map each page into slideTitle, layoutHint, textBlocks, vectorModules, assetPlan, citations, and warnings.',
    'Do not expose chain-of-thought, prompt analysis, or planning comments; textBlocks must be final audience-facing slide copy.',
    'For each non-cover slide, include 3-5 paper-specific bullets that expand the approved contentPoints and evidenceItems; avoid one-line generic summaries.',
    'Do not use generic placeholders such as "Diagram module", "Figure here", or "Table here".',
    'If a page requests svg-diagram-module or figure-slot, vectorModules prompt must be non-empty and describe the editable diagram structure using paper-specific terminology.',
    'Preserve and reuse page assetPlan; paper-figure and paper-table assets should appear in the matching slide assetPlan even when the original crop is unavailable.',
    'When a page has table evidence, describe an editable comparison/results table rather than flattening it into an image.',
    JSON.stringify(compactPlanForPrompt(plan)),
  ].join('\n\n');
};

export const buildPlanRevisionPrompt = ({
  currentPlan,
  instruction,
  request,
}: {
  currentPlan: PresentationPlan;
  instruction: string;
  request: PresentationRequest;
}): string => {
  return [
    'You are revising an existing PaperReader presentation plan.',
    `Mode: ${request.mode}`,
    `Language: ${request.language}`,
    'Return valid JSON only.',
    'Preserve citations, editable element intent, and source grounding.',
    'Never convert the deck into a whole-slide image design.',
    `Revision request: ${instruction}`,
    JSON.stringify(compactPlanForPrompt(currentPlan)),
  ].join('\n\n');
};
