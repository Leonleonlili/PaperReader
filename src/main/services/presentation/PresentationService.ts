import type {
  CreatePresentationJobInput,
  PresentationAssetPlanItem,
  PresentationCitation,
  PresentationDeck,
  PresentationDeckExportResult,
  PresentationEditableElementPlanItem,
  PresentationJobSnapshot,
  PresentationPlan,
  PresentationPlanPage,
  PresentationRequest,
  PresentationSourceRecord,
  ResearchBrief,
  RevisePresentationPlanInput,
} from '../../../shared/presentation';
import type { AppSettingsSnapshot } from '../../../shared/settings';
import type { PresentationProvider } from './PresentationProvider';
import type { PresentationDeckDraft } from './types';

const FALLBACK_TOPIC_MAX_CHARS = 220;
const FALLBACK_SUMMARY_MAX_CHARS = 320;
const FALLBACK_DETAIL_MAX_CHARS = 420;
const FALLBACK_EVIDENCE_LABEL_MAX_CHARS = 120;
const FALLBACK_GLOBAL_NOTE =
  'Presentation plan was generated locally because the remote planning step timed out. Review the structure, claims, and citations before exporting.';

const isLegacyResearchBrief = (
  researchBrief: PresentationJobSnapshot['researchBrief'],
): researchBrief is ResearchBrief => {
  return (
    researchBrief !== null &&
    'paperFindings' in researchBrief &&
    'sourceMap' in researchBrief
  );
};

const isLegacyPresentationPlan = (
  plan: PresentationJobSnapshot['plan'],
): plan is PresentationPlan => {
  return plan !== null && 'pages' in plan && 'outline' in plan;
};

const isLegacyPresentationDeck = (
  deck: PresentationJobSnapshot['deck'],
): deck is PresentationDeck => {
  return deck !== null && 'slides' in deck && 'theme' in deck;
};

type FallbackAssetPreference =
  | 'paper-figure'
  | 'paper-table'
  | 'svg-diagram'
  | 'placeholder';

type FallbackPageConfig = {
  contentPoints: string[];
  editableElementPlan: PresentationEditableElementPlanItem[];
  keyMessage: string;
  layoutDirection: string;
  pageGoal: string;
  pageTitle: string;
  preferredKinds: readonly FallbackAssetPreference[];
  sectionTitle: string;
  speakerAngle: string;
  visualRecommendation: string;
};

const dedupeStrings = (values: string[]): string[] => {
  return Array.from(
    new Set(values.map((value) => value.trim()).filter((value) => value.length > 0)),
  );
};

const assertPresentationSettingsReady = ({
  apiKey,
  settings,
}: {
  apiKey: string | null;
  settings: AppSettingsSnapshot;
}): {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
} => {
  if (
    settings.assistant.enabledSource !== 'my-api' ||
    !settings.assistant.hasCompletedOnboarding
  ) {
    throw new Error(
      'Open Settings and configure My API before generating a presentation.',
    );
  }

  if (apiKey === null || apiKey.trim().length === 0) {
    throw new Error('My API is selected but no API key is saved in Settings.');
  }

  if (settings.assistant.myApi.baseUrl.trim().length === 0) {
    throw new Error('My API base URL is missing in Settings.');
  }

  if (settings.assistant.myApi.model.trim().length === 0) {
    throw new Error('My API model is missing in Settings.');
  }

  return {
    apiKey,
    baseUrl: settings.assistant.myApi.baseUrl,
    model: settings.assistant.myApi.model,
    timeoutMs: settings.assistant.myApi.timeoutMs,
  };
};

const toErrorMessage = (error: unknown): string => {
  return error instanceof Error
    ? error.message
    : 'Presentation workflow failed unexpectedly.';
};

const truncateText = (
  value: string | null | undefined,
  maxLength: number,
): string => {
  if (typeof value !== 'string') {
    return '';
  }

  const trimmedValue = value.trim();

  if (trimmedValue.length <= maxLength) {
    return trimmedValue;
  }

  return `${trimmedValue.slice(0, maxLength)}...`;
};

const getFirstNonEmptyText = (...values: Array<string | null | undefined>): string => {
  for (const value of values) {
    const normalizedValue = truncateText(value, FALLBACK_DETAIL_MAX_CHARS);

    if (normalizedValue.length > 0) {
      return normalizedValue;
    }
  }

  return '';
};

const buildFallbackCitations = (
  record: PresentationSourceRecord,
): PresentationCitation[] => {
  const chunkCitations = record.relevantChunks.slice(0, 3).map((chunk, index) => ({
    citationId: `${record.paperId}-chunk-${index + 1}`,
    claimType: 'paper-derived' as const,
    chunkId: chunk.chunkId,
    excerpt: truncateText(chunk.text, FALLBACK_SUMMARY_MAX_CHARS),
    pageNumber: chunk.pageNumber,
    paperId: record.paperId,
    paperTitle: record.paperTitle,
    sectionLabel: chunk.sectionLabel,
  }));

  if (chunkCitations.length > 0) {
    return chunkCitations;
  }

  const abstractExcerpt = truncateText(
    record.abstractText,
    FALLBACK_SUMMARY_MAX_CHARS,
  );

  if (abstractExcerpt.length > 0) {
    return [
      {
        citationId: `${record.paperId}-abstract`,
        claimType: 'paper-derived',
        chunkId: null,
        excerpt: abstractExcerpt,
        pageNumber: null,
        paperId: record.paperId,
        paperTitle: record.paperTitle,
        sectionLabel: 'abstract',
      },
    ];
  }

  const introductionExcerpt = truncateText(
    record.introductionText,
    FALLBACK_SUMMARY_MAX_CHARS,
  );

  if (introductionExcerpt.length > 0) {
    return [
      {
        citationId: `${record.paperId}-introduction`,
        claimType: 'paper-derived',
        chunkId: null,
        excerpt: introductionExcerpt,
        pageNumber: null,
        paperId: record.paperId,
        paperTitle: record.paperTitle,
        sectionLabel: 'introduction',
      },
    ];
  }

  return [];
};

const buildFallbackResearchBrief = ({
  request,
  sourceRecords,
}: {
  request: PresentationRequest;
  sourceRecords: PresentationSourceRecord[];
}): ResearchBrief => {
  const sourceMap = sourceRecords.flatMap((record) => buildFallbackCitations(record));
  const paperFindings = sourceRecords.map((record) => {
    const chunkTexts = record.relevantChunks.map((chunk) => chunk.text);
    const abstractText = truncateText(record.abstractText, FALLBACK_SUMMARY_MAX_CHARS);
    const introductionText = truncateText(
      record.introductionText,
      FALLBACK_DETAIL_MAX_CHARS,
    );
    const firstChunkText = truncateText(chunkTexts[0], FALLBACK_DETAIL_MAX_CHARS);
    const secondChunkText = truncateText(chunkTexts[1], FALLBACK_DETAIL_MAX_CHARS);
    const thirdChunkText = truncateText(chunkTexts[2], FALLBACK_DETAIL_MAX_CHARS);

    return {
      limitations: getFirstNonEmptyText(
        record.warnings.join(' '),
        'Limitations should be verified from the full paper during plan review.',
      ),
      method: getFirstNonEmptyText(secondChunkText, firstChunkText, abstractText),
      motivation: getFirstNonEmptyText(introductionText, abstractText, record.paperTitle),
      paperId: record.paperId,
      problem: getFirstNonEmptyText(firstChunkText, introductionText, abstractText),
      results: getFirstNonEmptyText(thirdChunkText, secondChunkText, abstractText),
      takeaways: getFirstNonEmptyText(abstractText, firstChunkText, record.paperTitle),
    };
  });
  const topicSummary =
    request.mode === 'single-paper'
      ? getFirstNonEmptyText(
          `${sourceRecords[0]?.paperTitle ?? 'Selected paper'}: ${truncateText(
            sourceRecords[0]?.abstractText,
            FALLBACK_TOPIC_MAX_CHARS,
          )}`,
          sourceRecords[0]?.paperTitle,
        )
      : getFirstNonEmptyText(
          `Review ${sourceRecords.length} selected papers: ${sourceRecords
            .map((record) => record.paperTitle)
            .join('; ')}`,
          'Review the selected papers.',
        );

  return {
    comparisonAxes:
      request.mode === 'multi-paper-review'
        ? ['motivation', 'method', 'results', 'limitations']
        : [],
    jobId: request.jobId,
    knownEvidence: sourceMap.slice(0, 6).map((citation) => ({
      citations: [citation],
      claimType: 'paper-derived' as const,
      label: truncateText(
        `${citation.paperTitle}: ${citation.excerpt}`,
        FALLBACK_EVIDENCE_LABEL_MAX_CHARS,
      ),
    })),
    mode: request.mode,
    modelSupplementCandidates: [],
    openQuestions: Array.from(
      new Set(
        sourceRecords
          .flatMap((record) => record.warnings)
          .concat(
            'Verify detailed claims against the original paper during plan review.',
          )
          .map((warning) => warning.trim())
          .filter((warning) => warning.length > 0),
      ),
    ).slice(0, 6),
    paperFindings,
    researchNarrative:
      request.mode === 'single-paper'
        ? `Start from the motivation of ${sourceRecords[0]?.paperTitle ?? 'the selected paper'}, explain the method, then review results and limitations.`
        : 'Compare the selected papers across motivation, method, results, and limitations before synthesizing the main trend.',
    sourceMap,
    topicSummary,
  };
};

const getFallbackSourceMap = ({
  researchBrief,
  sourceRecords,
}: {
  researchBrief: ResearchBrief;
  sourceRecords: PresentationSourceRecord[];
}): PresentationCitation[] => {
  if (researchBrief.sourceMap.length > 0) {
    return researchBrief.sourceMap;
  }

  return sourceRecords.flatMap((record) => buildFallbackCitations(record));
};

const getFallbackPlanCitations = ({
  sourceMap,
  preferredPaperIds,
}: {
  preferredPaperIds?: string[];
  sourceMap: PresentationCitation[];
}): PresentationCitation[] => {
  if (preferredPaperIds === undefined || preferredPaperIds.length === 0) {
    return sourceMap.slice(0, 4);
  }

  const matchingCitations = sourceMap.filter((citation) =>
    preferredPaperIds.includes(citation.paperId),
  );

  if (matchingCitations.length > 0) {
    return matchingCitations.slice(0, 4);
  }

  return sourceMap.slice(0, 4);
};

const buildFallbackEvidenceItems = (
  citations: PresentationCitation[],
): PresentationPlanPage['evidenceItems'] => {
  return citations.slice(0, 3).map((citation) => ({
    claimType: citation.claimType,
    label: truncateText(
      `${citation.paperTitle}: ${citation.excerpt}`,
      FALLBACK_EVIDENCE_LABEL_MAX_CHARS,
    ),
  }));
};

const buildFallbackAssetPlan = ({
  pageId,
  pageTitle,
  preferredKinds,
  preferredPaperIds,
  sourceRecords,
}: {
  pageId: string;
  pageTitle: string;
  preferredKinds: readonly FallbackAssetPreference[];
  preferredPaperIds?: string[];
  sourceRecords: PresentationSourceRecord[];
}): PresentationAssetPlanItem[] => {
  const orderedSourceRecords = preferredPaperIds === undefined
    ? sourceRecords
    : [
        ...sourceRecords.filter((record) => preferredPaperIds.includes(record.paperId)),
        ...sourceRecords.filter((record) => !preferredPaperIds.includes(record.paperId)),
      ];

  for (const preferredKind of preferredKinds) {
    if (preferredKind === 'paper-figure') {
      const matchingRecord = orderedSourceRecords.find(
        (record) => record.availableFigures.length > 0,
      );
      const matchingFigure = matchingRecord?.availableFigures[0];

      if (matchingRecord !== undefined && matchingFigure !== undefined) {
        return [
          {
            assetId: `${pageId}-figure-1`,
            caption: matchingFigure.caption,
            fallbackInstruction: `Try to place Figure ${matchingFigure.figureId} from ${matchingRecord.paperTitle} on "${pageTitle}".`,
            filePath: null,
            kind: 'paper-figure',
            pageId,
            paperId: matchingRecord.paperId,
            pageNumber: matchingFigure.pageNumber,
            status: 'fallback',
          },
        ];
      }
    }

    if (preferredKind === 'paper-table') {
      const matchingRecord = orderedSourceRecords.find(
        (record) => record.availableTables.length > 0,
      );
      const matchingTable = matchingRecord?.availableTables[0];

      if (matchingRecord !== undefined && matchingTable !== undefined) {
        return [
          {
            assetId: `${pageId}-table-1`,
            caption: matchingTable.caption,
            fallbackInstruction: `Try to place Table ${matchingTable.tableId} from ${matchingRecord.paperTitle} on "${pageTitle}".`,
            filePath: null,
            kind: 'paper-table',
            pageId,
            paperId: matchingRecord.paperId,
            pageNumber: matchingTable.pageNumber,
            status: 'fallback',
          },
        ];
      }
    }

    if (preferredKind === 'svg-diagram') {
      return [
        {
          assetId: `${pageId}-diagram-1`,
          caption: 'Editable SVG module',
          fallbackInstruction: `Create an editable SVG diagram for "${pageTitle}" using native PPT objects where possible.`,
          filePath: null,
          kind: 'svg-diagram',
          pageId,
          paperId: null,
          pageNumber: null,
          status: 'fallback',
        },
      ];
    }
  }

  return [
    {
      assetId: `${pageId}-placeholder-1`,
      caption: null,
      fallbackInstruction: `Keep "${pageTitle}" as an editable text-first slide if no paper asset is available.`,
      filePath: null,
      kind: 'placeholder',
      pageId,
      paperId: null,
      pageNumber: null,
      status: 'fallback',
    },
  ];
};

const buildOutlineSectionsFromPages = (
  pages: PresentationPlanPage[],
): PresentationPlan['outline']['sections'] => {
  const sections: PresentationPlan['outline']['sections'] = [];

  pages.forEach((page) => {
    const currentSection =
      sections.length === 0 ? undefined : sections[sections.length - 1];

    if (currentSection?.sectionTitle === page.sectionTitle) {
      currentSection.pageTitles.push(page.pageTitle);
      return;
    }

    sections.push({
      pageTitles: [page.pageTitle],
      sectionGoal: page.pageGoal,
      sectionTitle: page.sectionTitle,
    });
  });

  return sections;
};

const createFallbackPlanPage = ({
  assetPlan,
  citations,
  contentPoints,
  editableElementPlan,
  keyMessage,
  layoutDirection,
  modelSupplementNotes = [],
  pageGoal,
  pageId,
  pageIndex,
  pageTitle,
  sectionTitle,
  speakerAngle,
  visualRecommendation,
  warnings = [],
}: {
  assetPlan: PresentationAssetPlanItem[];
  citations: PresentationCitation[];
  contentPoints: string[];
  editableElementPlan: PresentationEditableElementPlanItem[];
  keyMessage: string;
  layoutDirection: string;
  modelSupplementNotes?: string[];
  pageGoal: string;
  pageId: string;
  pageIndex: number;
  pageTitle: string;
  sectionTitle: string;
  speakerAngle: string;
  visualRecommendation: string;
  warnings?: string[];
}): PresentationPlanPage => {
  return {
    assetPlan,
    citations,
    contentPoints: dedupeStrings(contentPoints),
    editableElementPlan,
    evidenceItems: buildFallbackEvidenceItems(citations),
    keyMessage,
    layoutDirection,
    modelSupplementNotes: dedupeStrings(modelSupplementNotes),
    pageGoal,
    pageId,
    pageIndex,
    pageTitle,
    sectionTitle,
    speakerAngle,
    visualRecommendation,
    warnings: dedupeStrings(warnings),
  };
};

const getFallbackFindingForPaper = ({
  paperId,
  researchBrief,
  sourceRecord,
}: {
  paperId: string;
  researchBrief: ResearchBrief;
  sourceRecord: PresentationSourceRecord;
}): ResearchBrief['paperFindings'][number] => {
  return (
    researchBrief.paperFindings.find((finding) => finding.paperId === paperId) ?? {
      limitations: getFirstNonEmptyText(
        sourceRecord.warnings.join(' '),
        'Review the full paper for caveats.',
      ),
      method: getFirstNonEmptyText(
        sourceRecord.relevantChunks[0]?.text,
        sourceRecord.abstractText,
      ),
      motivation: getFirstNonEmptyText(
        sourceRecord.introductionText,
        sourceRecord.abstractText,
        sourceRecord.paperTitle,
      ),
      paperId,
      problem: getFirstNonEmptyText(
        sourceRecord.relevantChunks[0]?.text,
        sourceRecord.introductionText,
        sourceRecord.abstractText,
      ),
      results: getFirstNonEmptyText(
        sourceRecord.relevantChunks[1]?.text,
        sourceRecord.abstractText,
      ),
      takeaways: getFirstNonEmptyText(
        sourceRecord.abstractText,
        sourceRecord.paperTitle,
      ),
    }
  );
};

const buildSinglePaperFallbackPlanPages = ({
  request,
  researchBrief,
  sourceMap,
  sourceRecords,
}: {
  request: PresentationRequest;
  researchBrief: ResearchBrief;
  sourceMap: PresentationCitation[];
  sourceRecords: PresentationSourceRecord[];
}): PresentationPlanPage[] => {
  const primarySourceRecord = sourceRecords[0];

  if (primarySourceRecord === undefined) {
    return [];
  }

  const primaryFinding = getFallbackFindingForPaper({
    paperId: primarySourceRecord.paperId,
    researchBrief,
    sourceRecord: primarySourceRecord,
  });
  const primaryCitations = getFallbackPlanCitations({
    preferredPaperIds: [primarySourceRecord.paperId],
    sourceMap,
  });
  const modelSupplementNotes = researchBrief.modelSupplementCandidates
    .slice(0, 2)
    .map((candidate) => `${candidate.topic}: ${candidate.reason}`);
  const standardPages: FallbackPageConfig[] = [
    {
      contentPoints: [primaryFinding.motivation, primaryFinding.problem],
      editableElementPlan: [
        { kind: 'title-box', purpose: 'State the motivation clearly.' },
        { kind: 'bullet-column', purpose: 'Explain the problem setting.' },
        { kind: 'citation-chip-row', purpose: 'Keep source grounding visible.' },
      ],
      keyMessage: getFirstNonEmptyText(
        primaryFinding.motivation,
        primaryFinding.problem,
        primarySourceRecord.paperTitle,
      ),
      layoutDirection: 'two-column',
      pageGoal: 'Explain why the selected paper matters.',
      pageTitle: 'Motivation and Problem',
      preferredKinds: ['placeholder'] as const,
      sectionTitle: 'Motivation',
      speakerAngle: 'Open with the workload pain point and what makes the paper worth reading.',
      visualRecommendation: 'Title plus a compact bullet column with visible citations.',
    },
    {
      contentPoints: [primaryFinding.method, researchBrief.researchNarrative],
      editableElementPlan: [
        { kind: 'title-box', purpose: 'State the method headline.' },
        { kind: 'bullet-column', purpose: 'Summarize the workflow.' },
        { kind: 'figure-slot', purpose: 'Reserve space for a paper figure or schematic.' },
        { kind: 'svg-diagram-module', purpose: 'Keep generated diagrams editable.' },
        { kind: 'citation-chip-row', purpose: 'Anchor the method to paper evidence.' },
      ],
      keyMessage: getFirstNonEmptyText(
        primaryFinding.method,
        primaryFinding.takeaways,
      ),
      layoutDirection: 'two-column',
      pageGoal: 'Summarize the core method and how it works.',
      pageTitle: 'Method Overview',
      preferredKinds: ['paper-figure', 'svg-diagram', 'placeholder'] as const,
      sectionTitle: 'Method',
      speakerAngle: 'Walk from the method headline into the main mechanism before showing assets.',
      visualRecommendation: 'Bullets on the left, editable figure or diagram slot on the right.',
    },
    {
      contentPoints: [
        primaryFinding.results,
        ...researchBrief.knownEvidence.slice(0, 2).map((item) => item.label),
      ],
      editableElementPlan: [
        { kind: 'title-box', purpose: 'State the main empirical result.' },
        { kind: 'comparison-table', purpose: 'Show the main result snapshot.' },
        { kind: 'figure-slot', purpose: 'Reserve a table or figure from the paper.' },
        { kind: 'citation-chip-row', purpose: 'Show page-level grounding for the results.' },
      ],
      keyMessage: getFirstNonEmptyText(
        primaryFinding.results,
        primaryFinding.takeaways,
      ),
      layoutDirection: 'comparison',
      pageGoal: 'Show the main evidence and experimental outcome.',
      pageTitle: 'Results Snapshot',
      preferredKinds: ['paper-table', 'paper-figure', 'placeholder'] as const,
      sectionTitle: 'Results',
      speakerAngle: 'Use the evidence lane to keep claims conservative and reviewable.',
      visualRecommendation: 'Comparison table with an adjacent paper-native result asset.',
    },
    {
      contentPoints: [
        primaryFinding.limitations,
        primaryFinding.takeaways,
        ...researchBrief.openQuestions.slice(0, 2),
      ],
      editableElementPlan: [
        { kind: 'title-box', purpose: 'Frame the closing discussion.' },
        { kind: 'bullet-column', purpose: 'List caveats and takeaways.' },
        { kind: 'citation-chip-row', purpose: 'Keep the closing grounded in the paper.' },
      ],
      keyMessage: getFirstNonEmptyText(
        primaryFinding.takeaways,
        primaryFinding.limitations,
      ),
      layoutDirection: 'discussion',
      pageGoal: 'Close with limitations, takeaways, and open questions.',
      pageTitle: 'Discussion and Takeaways',
      preferredKinds: ['placeholder'] as const,
      sectionTitle: 'Discussion',
      speakerAngle: 'End with what is convincing, what is missing, and what you would verify next.',
      visualRecommendation: 'Clean closing slide with bullets and citations only.',
    },
  ];

  if (request.deckLength === 'short') {
    return standardPages
      .filter((_, index) => index !== 2)
      .map((page, pageIndex) =>
        createFallbackPlanPage({
          assetPlan: buildFallbackAssetPlan({
            pageId: `page-${pageIndex + 1}`,
            pageTitle: page.pageTitle,
            preferredKinds: page.preferredKinds,
            preferredPaperIds: [primarySourceRecord.paperId],
            sourceRecords,
          }),
          citations: primaryCitations,
          contentPoints: page.contentPoints,
          editableElementPlan: page.editableElementPlan,
          keyMessage: page.keyMessage,
          layoutDirection: page.layoutDirection,
          modelSupplementNotes:
            page.pageTitle === 'Discussion and Takeaways'
              ? modelSupplementNotes
              : [],
          pageGoal: page.pageGoal,
          pageId: `page-${pageIndex + 1}`,
          pageIndex,
          pageTitle: page.pageTitle,
          sectionTitle: page.sectionTitle,
          speakerAngle: page.speakerAngle,
          visualRecommendation: page.visualRecommendation,
        }),
      );
  }

  const pagesForLength: FallbackPageConfig[] =
    request.deckLength === 'deep-dive'
      ? [
          ...standardPages.slice(0, 2),
          {
            contentPoints: researchBrief.knownEvidence
              .slice(0, 3)
              .map((item) => item.label),
            editableElementPlan: [
              { kind: 'title-box', purpose: 'Introduce the evidence snapshot.' },
              { kind: 'bullet-column', purpose: 'List the strongest grounded claims.' },
              { kind: 'figure-slot', purpose: 'Reserve a paper asset that supports the story.' },
              { kind: 'citation-chip-row', purpose: 'Keep the evidence sources visible.' },
            ],
            keyMessage: getFirstNonEmptyText(
              researchBrief.knownEvidence[0]?.label,
              primaryFinding.results,
            ),
            layoutDirection: 'two-column',
            pageGoal: 'Anchor the narrative in the strongest paper-derived evidence.',
            pageTitle: 'Evidence Snapshot',
            preferredKinds: ['paper-figure', 'paper-table', 'placeholder'] as const,
            sectionTitle: 'Results',
            speakerAngle: 'Pause on the strongest evidence before interpreting the results.',
            visualRecommendation: 'Text evidence on the left and a paper asset on the right.',
          },
          ...standardPages.slice(2),
        ]
      : standardPages;

  return pagesForLength.map((page, pageIndex) =>
    createFallbackPlanPage({
      assetPlan: buildFallbackAssetPlan({
        pageId: `page-${pageIndex + 1}`,
        pageTitle: page.pageTitle,
        preferredKinds: page.preferredKinds,
        preferredPaperIds: [primarySourceRecord.paperId],
        sourceRecords,
      }),
      citations: primaryCitations,
      contentPoints: page.contentPoints,
      editableElementPlan: page.editableElementPlan,
      keyMessage: page.keyMessage,
      layoutDirection: page.layoutDirection,
      modelSupplementNotes:
        page.pageTitle === 'Discussion and Takeaways'
          ? modelSupplementNotes
          : [],
      pageGoal: page.pageGoal,
      pageId: `page-${pageIndex + 1}`,
      pageIndex,
      pageTitle: page.pageTitle,
      sectionTitle: page.sectionTitle,
      speakerAngle: page.speakerAngle,
      visualRecommendation: page.visualRecommendation,
    }),
  );
};

const buildMultiPaperFallbackPlanPages = ({
  request,
  researchBrief,
  sourceMap,
  sourceRecords,
}: {
  request: PresentationRequest;
  researchBrief: ResearchBrief;
  sourceMap: PresentationCitation[];
  sourceRecords: PresentationSourceRecord[];
}): PresentationPlanPage[] => {
  const comparisonAxes = dedupeStrings(
    researchBrief.comparisonAxes.length > 0
      ? researchBrief.comparisonAxes
      : ['motivation', 'method', 'results', 'limitations'],
  ).slice(0, 4);
  const representativePaperPoints = sourceRecords.slice(0, 4).map((record) => {
    const finding = getFallbackFindingForPaper({
      paperId: record.paperId,
      researchBrief,
      sourceRecord: record,
    });

    return `${record.paperTitle}: ${getFirstNonEmptyText(
      finding.takeaways,
      finding.method,
      finding.motivation,
    )}`;
  });
  const modelSupplementNotes = researchBrief.modelSupplementCandidates
    .slice(0, 3)
    .map((candidate) => `${candidate.topic}: ${candidate.reason}`);
  const standardPages: FallbackPageConfig[] = [
    {
      contentPoints: [
        researchBrief.topicSummary,
        researchBrief.researchNarrative,
        `${sourceRecords.length} papers selected for review.`,
      ],
      editableElementPlan: [
        { kind: 'title-box', purpose: 'Introduce the review topic.' },
        { kind: 'bullet-column', purpose: 'Summarize the review scope.' },
        { kind: 'citation-chip-row', purpose: 'Keep the selected paper set visible.' },
      ],
      keyMessage: getFirstNonEmptyText(
        researchBrief.topicSummary,
        researchBrief.researchNarrative,
      ),
      layoutDirection: 'discussion',
      pageGoal: 'Introduce the topic and scope of the review.',
      pageTitle: 'Topic Overview',
      preferredKinds: ['placeholder'] as const,
      sectionTitle: 'Overview',
      speakerAngle: 'Open by defining the topic and what unifies the selected papers.',
      visualRecommendation: 'Text-first overview slide with visible citations.',
    },
    {
      contentPoints: comparisonAxes,
      editableElementPlan: [
        { kind: 'title-box', purpose: 'Introduce the comparison frame.' },
        { kind: 'comparison-table', purpose: 'Turn axes into an editable comparison grid.' },
        { kind: 'citation-chip-row', purpose: 'Keep the review grounded in source papers.' },
      ],
      keyMessage: getFirstNonEmptyText(
        comparisonAxes[0],
        'Compare the selected papers across shared dimensions.',
      ),
      layoutDirection: 'comparison',
      pageGoal: 'Explain how the selected papers will be compared.',
      pageTitle: 'Comparison Axes',
      preferredKinds: ['placeholder'] as const,
      sectionTitle: 'Comparison',
      speakerAngle: 'Name the axes first so the audience can follow the rest of the deck.',
      visualRecommendation: 'Editable comparison table with citation chips.',
    },
    {
      contentPoints: representativePaperPoints,
      editableElementPlan: [
        { kind: 'title-box', purpose: 'Frame the representative paper set.' },
        { kind: 'bullet-column', purpose: 'Summarize each representative paper.' },
        { kind: 'figure-slot', purpose: 'Reserve a paper figure for the most representative work.' },
        { kind: 'citation-chip-row', purpose: 'Show the paper set used for the review.' },
      ],
      keyMessage: getFirstNonEmptyText(
        representativePaperPoints[0],
        'Representative papers reveal the main design space.',
      ),
      layoutDirection: 'two-column',
      pageGoal: 'Summarize representative papers and where they differ.',
      pageTitle: 'Representative Papers',
      preferredKinds: ['paper-figure', 'paper-table', 'placeholder'] as const,
      sectionTitle: 'Comparison',
      speakerAngle: 'Use one concise takeaway per paper instead of reciting every detail.',
      visualRecommendation: 'Bullets plus one paper-native asset slot.',
    },
    {
      contentPoints: [
        ...researchBrief.openQuestions.slice(0, 3),
        ...researchBrief.paperFindings.slice(0, 2).map((finding) => finding.limitations),
      ],
      editableElementPlan: [
        { kind: 'title-box', purpose: 'Frame the synthesis and open questions.' },
        { kind: 'bullet-column', purpose: 'List gaps, risks, and next questions.' },
        { kind: 'citation-chip-row', purpose: 'Keep the synthesis tied to papers.' },
      ],
      keyMessage: getFirstNonEmptyText(
        researchBrief.openQuestions[0],
        'The review should end with open questions and trends.',
      ),
      layoutDirection: 'discussion',
      pageGoal: 'Close with trends, gaps, and next questions.',
      pageTitle: 'Trends and Open Questions',
      preferredKinds: ['placeholder'] as const,
      sectionTitle: 'Synthesis',
      speakerAngle: 'Close with the strongest cross-paper synthesis rather than repeating details.',
      visualRecommendation: 'Clean text slide with citations and discussion prompts.',
    },
  ];

  const pagesForLength: FallbackPageConfig[] =
    request.deckLength === 'short'
      ? standardPages.filter((page) => page.pageTitle !== 'Representative Papers')
      : request.deckLength === 'deep-dive'
        ? [
            ...standardPages.slice(0, 3),
            {
              contentPoints: researchBrief.knownEvidence
                .slice(0, 4)
                .map((item) => item.label),
              editableElementPlan: [
                { kind: 'title-box', purpose: 'Introduce cross-paper evidence.' },
                { kind: 'comparison-table', purpose: 'Keep evidence in an editable grid.' },
                { kind: 'figure-slot', purpose: 'Reserve paper assets for the strongest evidence.' },
                { kind: 'citation-chip-row', purpose: 'Make the evidence traceable.' },
              ],
              keyMessage: getFirstNonEmptyText(
                researchBrief.knownEvidence[0]?.label,
                'Evidence snapshots keep the review grounded.',
              ),
              layoutDirection: 'comparison',
              pageGoal: 'Anchor the review in the strongest cross-paper evidence.',
              pageTitle: 'Evidence Snapshot',
              preferredKinds: ['paper-table', 'paper-figure', 'placeholder'] as const,
              sectionTitle: 'Comparison',
              speakerAngle: 'Pause on the strongest comparable evidence before synthesizing trends.',
              visualRecommendation: 'Editable grid with paper-native assets when available.',
            },
            standardPages[3],
          ]
        : standardPages;

  return pagesForLength.map((page, pageIndex) =>
    createFallbackPlanPage({
      assetPlan: buildFallbackAssetPlan({
        pageId: `page-${pageIndex + 1}`,
        pageTitle: page.pageTitle,
        preferredKinds: page.preferredKinds,
        preferredPaperIds: sourceRecords.map((record) => record.paperId),
        sourceRecords,
      }),
      citations: getFallbackPlanCitations({
        preferredPaperIds:
          page.pageTitle === 'Representative Papers'
            ? sourceRecords.slice(0, 4).map((record) => record.paperId)
            : undefined,
        sourceMap,
      }),
      contentPoints: page.contentPoints,
      editableElementPlan: page.editableElementPlan,
      keyMessage: page.keyMessage,
      layoutDirection: page.layoutDirection,
      modelSupplementNotes:
        page.pageTitle === 'Trends and Open Questions'
          ? modelSupplementNotes
          : [],
      pageGoal: page.pageGoal,
      pageId: `page-${pageIndex + 1}`,
      pageIndex,
      pageTitle: page.pageTitle,
      sectionTitle: page.sectionTitle,
      speakerAngle: page.speakerAngle,
      visualRecommendation: page.visualRecommendation,
    }),
  );
};

const buildFallbackPlan = ({
  request,
  researchBrief,
  sourceRecords,
}: {
  request: PresentationRequest;
  researchBrief: ResearchBrief;
  sourceRecords: PresentationSourceRecord[];
}): PresentationPlan => {
  const sourceMap = getFallbackSourceMap({
    researchBrief,
    sourceRecords,
  });
  const pages =
    request.mode === 'single-paper'
      ? buildSinglePaperFallbackPlanPages({
          request,
          researchBrief,
          sourceMap,
          sourceRecords,
        })
      : buildMultiPaperFallbackPlanPages({
          request,
          researchBrief,
          sourceMap,
          sourceRecords,
        });
  const defaultTitle =
    request.mode === 'single-paper'
      ? `${sourceRecords[0]?.paperTitle ?? 'Selected Paper'} Report`
      : 'Literature Review';

  return {
    generatedAt: new Date().toISOString(),
    globalNotes: dedupeStrings([FALLBACK_GLOBAL_NOTE]),
    jobId: request.jobId,
    outline: {
      sections: buildOutlineSectionsFromPages(pages),
      title: getFirstNonEmptyText(
        researchBrief.topicSummary,
        defaultTitle,
      ),
    },
    pages,
    reviewStatus: 'draft',
  };
};

const shouldUseProviderTimeoutFallback = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }

  return (
    /status 524/i.test(error.message) ||
    /abort/i.test(error.message) ||
    /timed out/i.test(error.message)
  );
};

const shouldUseProviderStructuredOutputFallback = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }

  return (
    shouldUseProviderTimeoutFallback(error) ||
    /must return valid JSON/i.test(error.message) ||
    /must return a JSON object/i.test(error.message) ||
    /returned an empty response/i.test(error.message)
  );
};

export const createPresentationService = ({
  exportService,
  getCurrentSettings,
  jobStore,
  presentationAssetService,
  presentationDeckBuilder,
  presentationProvider,
  presentationSourceService,
  readAssistantApiKey,
}: {
  exportService: {
    exportDeck: (input: {
      alsoExportPdf?: boolean;
      deck: PresentationDeck;
      destinationFilePath: string;
    }) => Promise<PresentationDeckExportResult>;
  };
  getCurrentSettings: () => AppSettingsSnapshot;
  jobStore: {
    addExportedFile: (input: {
      exportedFile: {
        filePath: string;
        format: 'pptx' | 'pdf';
      };
      jobId: string;
    }) => PresentationJobSnapshot;
    approvePlan: (input: { jobId: string }) => PresentationJobSnapshot;
    createJob: (input: CreatePresentationJobInput) => PresentationJobSnapshot;
    getJobSnapshot: (input: { jobId: string }) => PresentationJobSnapshot;
    markFailed: (input: {
      errorMessage: string;
      jobId: string;
    }) => PresentationJobSnapshot;
    saveDeck: (input: {
      deck: PresentationDeck;
      jobId: string;
      stage?: import('../../../shared/presentation').PresentationJobStage;
    }) => PresentationJobSnapshot;
    savePlan: (input: {
      jobId: string;
      plan: PresentationPlan;
      stage?: import('../../../shared/presentation').PresentationJobStage;
    }) => PresentationJobSnapshot;
    saveResearchBrief: (input: {
      jobId: string;
      researchBrief: import('../../../shared/presentation').ResearchBrief;
      stage?: import('../../../shared/presentation').PresentationJobStage;
    }) => PresentationJobSnapshot;
    updateStage: (input: {
      jobId: string;
      stage: import('../../../shared/presentation').PresentationJobStage;
    }) => PresentationJobSnapshot;
  };
  presentationAssetService: {
    resolvePlanAssets: (input: {
      plan: PresentationPlan;
      sourceRecords: PresentationSourceRecord[];
    }) => PresentationPlan | Promise<PresentationPlan>;
  };
  presentationDeckBuilder: {
    buildDeck: (input: {
      deckDraft: PresentationDeckDraft;
      plan: PresentationPlan;
      request: PresentationRequest;
    }) => PresentationDeck;
  };
  presentationProvider: PresentationProvider;
  presentationSourceService: {
    getSourceRecords: (input: {
      chunkLimitPerPaper?: number;
      paperIds: string[];
    }) => PresentationSourceRecord[];
  };
  readAssistantApiKey: () => string | null;
}) => {
  const runWithFailureCapture = async <T>({
    action,
    jobId,
  }: {
    action: () => Promise<T>;
    jobId: string;
  }): Promise<T> => {
    try {
      return await action();
    } catch (error) {
      jobStore.markFailed({
        errorMessage: toErrorMessage(error),
        jobId,
      });
      throw error;
    }
  };

  const getProviderConfig = () =>
    assertPresentationSettingsReady({
      apiKey: readAssistantApiKey(),
      settings: getCurrentSettings(),
    });

  const getSourceRecordsForRequest = (
    request: PresentationRequest,
  ): PresentationSourceRecord[] => {
    return presentationSourceService.getSourceRecords({
      paperIds: request.paperIds,
    });
  };

  return {
    async createJob(
      input: CreatePresentationJobInput,
    ): Promise<PresentationJobSnapshot> {
      return jobStore.createJob(input);
    },

    async getJobSnapshot(input: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> {
      return jobStore.getJobSnapshot(input);
    },

    async buildResearchBrief(input: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> {
      return runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.updateStage({
            jobId: input.jobId,
            stage: 'creating-ppt-master-project',
          });
          const providerConfig = getProviderConfig();
          const sourceRecords = getSourceRecordsForRequest(snapshot.request);
          let researchBrief: ResearchBrief;

          try {
            researchBrief = await presentationProvider.buildResearchBrief({
              ...providerConfig,
              request: snapshot.request,
              sourceRecords,
            timeoutMs: providerConfig.timeoutMs,
          });
        } catch (error) {
            if (!shouldUseProviderStructuredOutputFallback(error)) {
              throw error;
            }

            console.warn(
              `[presentation] buildResearchBrief fallback engaged for job ${input.jobId}: ${toErrorMessage(error)}`,
            );
            researchBrief = buildFallbackResearchBrief({
              request: snapshot.request,
              sourceRecords,
            });
          }

          return jobStore.saveResearchBrief({
            jobId: input.jobId,
            researchBrief,
          });
        },
        jobId: input.jobId,
      });
    },

    async buildPlan(input: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> {
      return runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.getJobSnapshot({ jobId: input.jobId });

          if (snapshot.researchBrief === null) {
            throw new Error('Build the research brief before building the plan.');
          }
          if (!isLegacyResearchBrief(snapshot.researchBrief)) {
            throw new Error(
              'This presentation job uses the PPTMaster source import summary. Use the PPTMaster design step instead.',
            );
          }

          jobStore.updateStage({
            jobId: input.jobId,
            stage: 'building-design-confirmation',
          });
          const providerConfig = getProviderConfig();
          const sourceRecords = getSourceRecordsForRequest(snapshot.request);
          let plan: PresentationPlan;

          try {
            plan = await presentationProvider.buildPlan({
              ...providerConfig,
              request: snapshot.request,
              researchBrief: snapshot.researchBrief,
              timeoutMs: providerConfig.timeoutMs,
            });
          } catch (error) {
            if (!shouldUseProviderStructuredOutputFallback(error)) {
              throw error;
            }

            console.warn(
              `[presentation] buildPlan fallback engaged for job ${input.jobId}: ${toErrorMessage(error)}`,
            );
            plan = buildFallbackPlan({
              request: snapshot.request,
              researchBrief: snapshot.researchBrief,
              sourceRecords,
            });
          }

          const resolvedPlan = await presentationAssetService.resolvePlanAssets({
            plan,
            sourceRecords,
          });

          return jobStore.savePlan({
            jobId: input.jobId,
            plan: resolvedPlan,
          });
        },
        jobId: input.jobId,
      });
    },

    async revisePlan(
      input: RevisePresentationPlanInput,
    ): Promise<PresentationJobSnapshot> {
      return runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.getJobSnapshot({ jobId: input.jobId });

          if (snapshot.plan === null) {
            throw new Error(
              'Build the presentation plan before revising it.',
            );
          }
          if (!isLegacyPresentationPlan(snapshot.plan)) {
            throw new Error(
              'PPTMaster design confirmations cannot be revised through the legacy plan revision path.',
            );
          }

          const providerConfig = getProviderConfig();
          const revisedPlan = await presentationProvider.revisePlan({
            ...providerConfig,
            currentPlan: snapshot.plan,
            instruction:
              input.targetPageId === undefined
                ? input.instruction
                : `Target page: ${input.targetPageId}\n\n${input.instruction}`,
            request: snapshot.request,
            timeoutMs: providerConfig.timeoutMs,
          });
          const resolvedPlan = await presentationAssetService.resolvePlanAssets({
            plan: revisedPlan,
            sourceRecords: getSourceRecordsForRequest(snapshot.request),
          });

          return jobStore.savePlan({
            jobId: input.jobId,
            plan: resolvedPlan,
          });
        },
        jobId: input.jobId,
      });
    },

    async approvePlan(input: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> {
      return jobStore.approvePlan(input);
    },

    async buildDeck(input: {
      jobId: string;
    }): Promise<PresentationJobSnapshot> {
      return runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.getJobSnapshot({ jobId: input.jobId });

          if (
            snapshot.plan === null ||
            !isLegacyPresentationPlan(snapshot.plan) ||
            snapshot.plan.reviewStatus !== 'user-approved'
          ) {
            throw new Error(
              'Approve the presentation plan before generating the deck.',
            );
          }

          jobStore.updateStage({
            jobId: input.jobId,
            stage: 'generating-svg',
          });
          const providerConfig = getProviderConfig();
          const deckDraft = await presentationProvider.buildDeckDraft({
            ...providerConfig,
            plan: snapshot.plan,
            request: snapshot.request,
            timeoutMs: providerConfig.timeoutMs,
          });
          const deck = presentationDeckBuilder.buildDeck({
            deckDraft,
            plan: snapshot.plan,
            request: snapshot.request,
          });

          return jobStore.saveDeck({
            deck,
            jobId: input.jobId,
          });
        },
        jobId: input.jobId,
      });
    },

    async exportDeck(input: {
      alsoExportPdf?: boolean;
      format: 'pptx';
      jobId: string;
      targetFilePath: string;
    }): Promise<PresentationDeckExportResult> {
      return runWithFailureCapture({
        action: async () => {
          const snapshot = jobStore.getJobSnapshot({ jobId: input.jobId });

          if (snapshot.deck === null) {
            throw new Error('Generate the deck before exporting it.');
          }
          if (!isLegacyPresentationDeck(snapshot.deck)) {
            throw new Error(
              'PPTMaster generated artifacts must be exported through the PPTMaster export path.',
            );
          }

          jobStore.updateStage({
            jobId: input.jobId,
            stage: 'exporting-pptx',
          });
          const exportResult = await exportService.exportDeck({
            alsoExportPdf: input.alsoExportPdf,
            deck: snapshot.deck,
            destinationFilePath: input.targetFilePath,
          });

          if (!exportResult.canceled && exportResult.filePath !== null) {
            jobStore.addExportedFile({
              exportedFile: {
                filePath: exportResult.filePath,
                format: exportResult.format,
              },
              jobId: input.jobId,
            });
          }

          return exportResult;
        },
        jobId: input.jobId,
      });
    },
  };
};
