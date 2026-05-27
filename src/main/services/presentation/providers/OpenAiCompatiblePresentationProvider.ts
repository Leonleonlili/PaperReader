import type {
  PresentationAssetPlanItem,
  PresentationCitation,
  PresentationEditableElementPlanItem,
  PresentationPlan,
  PresentationPlanPage,
  PresentationRequest,
  PresentationSourceRecord,
  ResearchBrief,
} from '../../../../shared/presentation';
import type { PresentationProvider } from '../PresentationProvider';
import {
  buildDeckDraftPrompt,
  buildPlanPrompt,
  buildPlanRevisionPrompt,
  buildResearchBriefPrompt,
} from '../promptTemplates';
import type { PresentationDeckDraft } from '../types';

interface OpenAiChatCompletionChoice {
  message?: {
    content?: string | null;
  };
}

interface OpenAiChatCompletionResponse {
  choices?: OpenAiChatCompletionChoice[];
}

const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504, 524]);
const DEFAULT_MAX_REQUEST_ATTEMPTS = 3;
const DEFAULT_RETRY_DELAY_MS = 250;
const MAX_RESEARCH_BRIEF_PROMPT_CHARS = 5_000;
const MAX_RESEARCH_BRIEF_CHUNKS_PER_BATCH = 4;
const MAX_RESEARCH_BRIEF_ABSTRACT_CHARS = 1_400;
const MAX_RESEARCH_BRIEF_INTRODUCTION_CHARS = 6_000;
const MAX_RESEARCH_BRIEF_INTRODUCTION_SLICE_CHARS = 1_000;
const MAX_RESEARCH_BRIEF_CHUNK_CHARS = 650;
const RESEARCH_BRIEF_MAX_TOKENS = 900;
const PLAN_MAX_TOKENS = 1_600;
const REVISE_PLAN_MAX_TOKENS = 1_600;
const DECK_DRAFT_MAX_TOKENS = 1_800;
const PRESENTATION_CONTEXT_TRUNCATION_SUFFIX =
  '[truncated for presentation context]';

const ensureObject = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Presentation provider must return a JSON object.');
  }

  return value as Record<string, unknown>;
};

const asObject = (value: unknown): Record<string, unknown> | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
};

const parseJson = <T>(rawText: string): T => {
  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error('Presentation provider must return valid JSON.');
  }
};

const getArray = <T>(value: unknown): T[] => {
  return Array.isArray(value) ? (value as T[]) : [];
};

const getStringArray = (value: unknown): string[] => {
  return getArray<unknown>(value)
    .map((entry) => String(entry).trim())
    .filter((entry) => entry.length > 0);
};

const getString = (value: unknown, fallback = ''): string => {
  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmedValue = value.trim();
  return trimmedValue.length > 0 ? trimmedValue : fallback;
};

const getNumber = (value: unknown, fallback: number): number => {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};

const delay = async (timeoutMs: number): Promise<void> => {
  await new Promise((resolve) => {
    setTimeout(resolve, timeoutMs);
  });
};

const truncateContextText = (
  value: string | null,
  maxLength: number,
): string | null => {
  if (value === null) {
    return null;
  }

  const normalizedValue = value.trim();

  if (normalizedValue.length <= maxLength) {
    return normalizedValue;
  }

  return `${normalizedValue.slice(0, maxLength)} ${PRESENTATION_CONTEXT_TRUNCATION_SUFFIX}`;
};

const extractAssistantMessage = (
  payload: OpenAiChatCompletionResponse,
): string => {
  return payload.choices?.[0]?.message?.content?.trim() ?? '';
};

const normalizeCitations = (value: unknown): PresentationCitation[] => {
  return getArray<unknown>(value).flatMap((citationValue, index) => {
    const citation = asObject(citationValue);

    if (citation === null) {
      const excerpt = String(citationValue ?? '').trim();

      if (excerpt.length === 0) {
        return [];
      }

      return [
        {
          citationId: `citation-${index + 1}`,
          claimType: 'needs-verification' as const,
          chunkId: null,
          excerpt,
          pageNumber: null,
          paperId: '',
          paperTitle: 'Unresolved citation',
          sectionLabel: null,
        },
      ];
    }

    return [
      {
        citationId: getString(citation.citationId, `citation-${index + 1}`),
        claimType:
          getString(citation.claimType, 'paper-derived') as PresentationCitation['claimType'],
        chunkId:
          citation.chunkId === null ? null : getString(citation.chunkId, null as never),
        excerpt: getString(citation.excerpt),
        pageNumber:
          typeof citation.pageNumber === 'number' ? citation.pageNumber : null,
        paperId: getString(citation.paperId),
        paperTitle: getString(citation.paperTitle),
        sectionLabel:
          citation.sectionLabel === null
            ? null
            : getString(citation.sectionLabel, null as never),
      },
    ];
  });
};

const normalizeAssetPlan = (
  value: unknown,
  pageId: string,
): PresentationAssetPlanItem[] => {
  return getArray<unknown>(value).map((assetValue, index) => {
    const asset = ensureObject(assetValue);

    return {
      assetId: getString(asset.assetId, `${pageId}-asset-${index + 1}`),
      caption: asset.caption === null ? null : getString(asset.caption, null as never),
      fallbackInstruction:
        asset.fallbackInstruction === null
          ? null
          : getString(asset.fallbackInstruction, null as never),
      filePath: asset.filePath === null ? null : getString(asset.filePath, null as never),
      kind: getString(asset.kind, 'placeholder') as PresentationAssetPlanItem['kind'],
      pageId,
      paperId: asset.paperId === null ? null : getString(asset.paperId, null as never),
      pageNumber:
        typeof asset.pageNumber === 'number' ? asset.pageNumber : null,
      status: getString(asset.status, 'fallback') as PresentationAssetPlanItem['status'],
    };
  });
};

const normalizeEditableElementPlan = (
  value: unknown,
): PresentationEditableElementPlanItem[] => {
  return getArray<unknown>(value).map((elementValue) => {
    const element = ensureObject(elementValue);

    return {
      kind: getString(
        element.kind,
        'bullet-column',
      ) as PresentationEditableElementPlanItem['kind'],
      purpose: getString(element.purpose),
    };
  });
};

const compactSourceRecordForResearchBriefBatch = ({
  record,
  relevantChunks,
}: {
  record: PresentationSourceRecord;
  relevantChunks: PresentationSourceRecord['relevantChunks'];
}): PresentationSourceRecord => {
  return {
    ...record,
    abstractText: null,
    introductionText: null,
    relevantChunks: relevantChunks.map((chunk) => ({
      ...chunk,
      text: truncateContextText(chunk.text, MAX_RESEARCH_BRIEF_CHUNK_CHARS) ?? '',
    })),
  };
};

const splitSourceRecordsIntoResearchBriefSegments = (
  sourceRecords: PresentationSourceRecord[],
): PresentationSourceRecord[] => {
  return sourceRecords.flatMap((record) => {
    const segments: PresentationSourceRecord[] = [];
    const truncatedAbstract = truncateContextText(
      record.abstractText,
      MAX_RESEARCH_BRIEF_ABSTRACT_CHARS,
    );
    const truncatedIntroduction = truncateContextText(
      record.introductionText,
      MAX_RESEARCH_BRIEF_INTRODUCTION_CHARS,
    );

    if (truncatedAbstract !== null) {
      segments.push({
        ...record,
        abstractText: truncatedAbstract,
        introductionText: null,
        relevantChunks: [],
      });
    }

    if (truncatedIntroduction !== null) {
      for (
        let sliceStartIndex = 0;
        sliceStartIndex < truncatedIntroduction.length;
        sliceStartIndex += MAX_RESEARCH_BRIEF_INTRODUCTION_SLICE_CHARS
      ) {
        segments.push({
          ...record,
          abstractText: null,
          introductionText: truncatedIntroduction.slice(
            sliceStartIndex,
            sliceStartIndex + MAX_RESEARCH_BRIEF_INTRODUCTION_SLICE_CHARS,
          ),
          relevantChunks: [],
        });
      }
    }

    for (
      let chunkStartIndex = 0;
      chunkStartIndex < record.relevantChunks.length;
      chunkStartIndex += MAX_RESEARCH_BRIEF_CHUNKS_PER_BATCH
    ) {
      segments.push(
        compactSourceRecordForResearchBriefBatch({
          record,
          relevantChunks: record.relevantChunks.slice(
            chunkStartIndex,
            chunkStartIndex + MAX_RESEARCH_BRIEF_CHUNKS_PER_BATCH,
          ),
        }),
      );
    }

    if (segments.length === 0) {
      segments.push({
        ...record,
        abstractText: null,
        introductionText: null,
        relevantChunks: [],
      });
    }

    return segments;
  });
};

const buildResearchBriefBatches = ({
  request,
  sourceRecords,
}: {
  request: PresentationRequest;
  sourceRecords: PresentationSourceRecord[];
}): PresentationSourceRecord[][] => {
  const segments = splitSourceRecordsIntoResearchBriefSegments(sourceRecords);
  const batches: PresentationSourceRecord[][] = [];
  let currentBatch: PresentationSourceRecord[] = [];

  segments.forEach((segment) => {
    const nextBatch = [...currentBatch, segment];
    const nextPromptLength = buildResearchBriefPrompt({
      request,
      sourceRecords: nextBatch,
    }).length;

    if (
      currentBatch.length > 0 &&
      nextPromptLength > MAX_RESEARCH_BRIEF_PROMPT_CHARS
    ) {
      batches.push(currentBatch);
      currentBatch = [segment];
      return;
    }

    currentBatch = nextBatch;
  });

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
};

const requestStructuredJson = async ({
  apiKey,
  baseUrl,
  fetchFn,
  maxTokens,
  model,
  prompt,
  timeoutMs,
}: {
  apiKey: string;
  baseUrl: string;
  fetchFn: typeof fetch;
  maxTokens?: number;
  model: string;
  prompt: string;
  timeoutMs: number;
}): Promise<Record<string, unknown>> => {
  for (
    let attemptNumber = 1;
    attemptNumber <= DEFAULT_MAX_REQUEST_ATTEMPTS;
    attemptNumber += 1
  ) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(
        `${baseUrl.replace(/\/$/, '')}/chat/completions`,
        {
          body: JSON.stringify({
            messages: [
              {
                content: 'Return valid JSON only.',
                role: 'system',
              },
              {
                content: prompt,
                role: 'user',
              },
            ],
            ...(typeof maxTokens === 'number' ? { max_tokens: maxTokens } : {}),
            model,
          }),
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          method: 'POST',
          signal: controller.signal,
        },
      );

      if (!response.ok) {
        if (
          RETRYABLE_STATUS_CODES.has(response.status) &&
          attemptNumber < DEFAULT_MAX_REQUEST_ATTEMPTS
        ) {
          await delay(attemptNumber * DEFAULT_RETRY_DELAY_MS);
          continue;
        }

        throw new Error(
          `Presentation provider request failed with status ${response.status}.`,
        );
      }

      const outerPayload = parseJson<OpenAiChatCompletionResponse>(
        await response.text(),
      );
      const assistantMessage = extractAssistantMessage(outerPayload);

      if (assistantMessage.length === 0) {
        throw new Error('Presentation provider returned an empty response.');
      }

      return ensureObject(parseJson<unknown>(assistantMessage));
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'AbortError' || /abort/i.test(error.message)) &&
        attemptNumber < DEFAULT_MAX_REQUEST_ATTEMPTS
      ) {
        await delay(attemptNumber * DEFAULT_RETRY_DELAY_MS);
        continue;
      }

      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw new Error('Presentation provider request failed.');
};

const normalizeResearchBrief = ({
  payload,
  request,
}: {
  payload: Record<string, unknown>;
  request: PresentationRequest;
}): ResearchBrief => {
  return {
    comparisonAxes: getStringArray(payload.comparisonAxes),
    jobId: request.jobId,
    knownEvidence: getArray<unknown>(payload.knownEvidence).flatMap(
      (itemValue) => {
        const item = ensureObject(itemValue);

        return [
          {
            citations: normalizeCitations(item.citations),
            claimType:
              getString(item.claimType, 'paper-derived') as ResearchBrief['knownEvidence'][number]['claimType'],
            label: getString(item.label),
          },
        ];
      },
    ),
    mode: request.mode,
    modelSupplementCandidates: getArray<unknown>(
      payload.modelSupplementCandidates,
    ).flatMap((candidateValue) => {
      const candidate = ensureObject(candidateValue);

      return [
        {
          claimType: 'model-supplemented' as const,
          reason: getString(candidate.reason),
          topic: getString(candidate.topic),
        },
      ];
    }),
    openQuestions: getStringArray(payload.openQuestions),
    paperFindings: getArray<unknown>(payload.paperFindings).flatMap((findingValue) => {
      const finding = ensureObject(findingValue);

      return [
        {
          limitations: getString(finding.limitations),
          method: getString(finding.method),
          motivation: getString(finding.motivation),
          paperId: getString(finding.paperId),
          problem: getString(finding.problem),
          results: getString(finding.results),
          takeaways: getString(finding.takeaways),
        },
      ];
    }),
    researchNarrative: getString(payload.researchNarrative),
    sourceMap: normalizeCitations(payload.sourceMap),
    topicSummary: getString(payload.topicSummary),
  };
};

const buildCitationKey = (citation: PresentationCitation): string => {
  return [
    citation.claimType,
    citation.paperId,
    citation.paperTitle,
    citation.pageNumber ?? 'null',
    citation.sectionLabel ?? 'null',
    citation.chunkId ?? 'null',
    citation.excerpt,
  ].join('|');
};

const mergeUniqueStrings = (values: string[]): string[] => {
  return Array.from(
    new Set(values.map((value) => value.trim()).filter((value) => value.length > 0)),
  );
};

const mergeTextBlocks = (values: string[]): string => {
  return mergeUniqueStrings(values).join('\n\n');
};

const mergeCitations = (citations: PresentationCitation[]): PresentationCitation[] => {
  const citationsByKey = new Map<string, PresentationCitation>();

  citations.forEach((citation) => {
    const key = buildCitationKey(citation);

    if (!citationsByKey.has(key)) {
      citationsByKey.set(key, citation);
    }
  });

  return Array.from(citationsByKey.values());
};

const mergeResearchBriefs = ({
  partials,
  request,
}: {
  partials: ResearchBrief[];
  request: PresentationRequest;
}): ResearchBrief => {
  if (partials.length === 1) {
    return partials[0] as ResearchBrief;
  }

  const findingsByPaperId = new Map<
    string,
    ResearchBrief['paperFindings'][number][]
  >();
  const knownEvidenceByKey = new Map<
    string,
    ResearchBrief['knownEvidence'][number]
  >();
  const modelSupplementByTopic = new Map<
    string,
    ResearchBrief['modelSupplementCandidates'][number]
  >();

  partials.forEach((partial) => {
    partial.paperFindings.forEach((finding) => {
      const existingFindings = findingsByPaperId.get(finding.paperId) ?? [];
      existingFindings.push(finding);
      findingsByPaperId.set(finding.paperId, existingFindings);
    });

    partial.knownEvidence.forEach((item) => {
      const key = `${item.claimType}|${item.label}`;
      const existingItem = knownEvidenceByKey.get(key);

      if (existingItem === undefined) {
        knownEvidenceByKey.set(key, {
          ...item,
          citations: mergeCitations(item.citations),
        });
        return;
      }

      knownEvidenceByKey.set(key, {
        ...existingItem,
        citations: mergeCitations([
          ...existingItem.citations,
          ...item.citations,
        ]),
      });
    });

    partial.modelSupplementCandidates.forEach((candidate) => {
      const topicKey = candidate.topic.trim();

      if (topicKey.length > 0 && !modelSupplementByTopic.has(topicKey)) {
        modelSupplementByTopic.set(topicKey, candidate);
      }
    });
  });

  return {
    comparisonAxes: mergeUniqueStrings(
      partials.flatMap((partial) => partial.comparisonAxes),
    ),
    jobId: request.jobId,
    knownEvidence: Array.from(knownEvidenceByKey.values()),
    mode: request.mode,
    modelSupplementCandidates: Array.from(modelSupplementByTopic.values()),
    openQuestions: mergeUniqueStrings(
      partials.flatMap((partial) => partial.openQuestions),
    ),
    paperFindings: Array.from(findingsByPaperId.entries()).map(
      ([paperId, findings]) => ({
        limitations: mergeTextBlocks(findings.map((finding) => finding.limitations)),
        method: mergeTextBlocks(findings.map((finding) => finding.method)),
        motivation: mergeTextBlocks(findings.map((finding) => finding.motivation)),
        paperId,
        problem: mergeTextBlocks(findings.map((finding) => finding.problem)),
        results: mergeTextBlocks(findings.map((finding) => finding.results)),
        takeaways: mergeTextBlocks(findings.map((finding) => finding.takeaways)),
      }),
    ),
    researchNarrative: mergeTextBlocks(
      partials.map((partial) => partial.researchNarrative),
    ),
    sourceMap: mergeCitations(
      partials.flatMap((partial) => partial.sourceMap),
    ),
    topicSummary: mergeTextBlocks(partials.map((partial) => partial.topicSummary)),
  };
};

const normalizePlan = ({
  payload,
  request,
}: {
  payload: Record<string, unknown>;
  request: PresentationRequest;
}): PresentationPlan => {
  const outline = ensureObject(payload.outline ?? {});
  const outlineSections = getArray<unknown>(outline.sections).map((sectionValue) => {
    const section = ensureObject(sectionValue);

    return {
      pageTitles: getStringArray(section.pageTitles),
      sectionGoal: getString(section.sectionGoal),
      sectionTitle: getString(section.sectionTitle),
    };
  });
  const generatedAt = new Date().toISOString();
  const pages = getArray<unknown>(payload.pages).map((pageValue, index) => {
    const page = ensureObject(pageValue);
    const pageId = getString(page.pageId, `page-${index + 1}`);

    return {
      assetPlan: normalizeAssetPlan(page.assetPlan, pageId),
      citations: normalizeCitations(page.citations),
      contentPoints: getStringArray(page.contentPoints),
      editableElementPlan: normalizeEditableElementPlan(
        page.editableElementPlan,
      ),
      evidenceItems: getArray<unknown>(page.evidenceItems).flatMap(
        (itemValue) => {
          const item = ensureObject(itemValue);

          return [
            {
              claimType:
                getString(
                  item.claimType,
                  'paper-derived',
                ) as PresentationPlanPage['evidenceItems'][number]['claimType'],
              label: getString(item.label),
            },
          ];
        },
      ),
      keyMessage: getString(page.keyMessage),
      layoutDirection: getString(
        page.layoutDirection,
        getString(page.visualRecommendation, 'balanced'),
      ),
      modelSupplementNotes: getStringArray(page.modelSupplementNotes),
      pageGoal: getString(page.pageGoal),
      pageId,
      pageIndex: getNumber(page.pageIndex, index),
      pageTitle: getString(page.pageTitle, `Page ${index + 1}`),
      sectionTitle: getString(page.sectionTitle),
      speakerAngle: getString(page.speakerAngle),
      visualRecommendation: getString(page.visualRecommendation),
      warnings: getStringArray(page.warnings),
    };
  });

  return {
    generatedAt,
    globalNotes: getStringArray(payload.globalNotes),
    jobId: request.jobId,
    outline: {
      sections: outlineSections,
      title: getString(outline.title, 'PaperReader Presentation'),
    },
    pages,
    reviewStatus: getString(payload.reviewStatus, 'draft') as PresentationPlan['reviewStatus'],
  };
};

const normalizeDeckDraft = (payload: Record<string, unknown>): PresentationDeckDraft => {
  return {
    globalWarnings: getStringArray(payload.globalWarnings),
    slides: getArray<unknown>(payload.slides).map((slideValue, index) => {
      const slide = ensureObject(slideValue);

      return {
        assetPlan: normalizeAssetPlan(
          slide.assetPlan,
          getString(slide.pageId, `page-${index + 1}`),
        ),
        citations: normalizeCitations(slide.citations),
        layoutHint: getString(
          slide.layoutHint,
          'discussion',
        ) as PresentationDeckDraft['slides'][number]['layoutHint'],
        pageId: getString(slide.pageId, `page-${index + 1}`),
        slideIndex: getNumber(slide.slideIndex, index),
        slideTitle: getString(slide.slideTitle, `Slide ${index + 1}`),
        textBlocks: getArray<unknown>(slide.textBlocks).map((blockValue) => {
          const block = ensureObject(blockValue);
          const textValue = block.text;

          return {
            emphasis:
              getString(block.emphasis, 'normal') as PresentationDeckDraft['slides'][number]['textBlocks'][number]['emphasis'],
            kind: getString(
              block.kind,
              'paragraph',
            ) as PresentationDeckDraft['slides'][number]['textBlocks'][number]['kind'],
            text: Array.isArray(textValue)
              ? textValue.map((entry) => String(entry))
              : getString(textValue),
          };
        }),
        vectorModules: getArray<unknown>(slide.vectorModules).map(
          (moduleValue) => {
            const module = ensureObject(moduleValue);

            return {
              kind: getString(
                module.kind,
                'none',
              ) as PresentationDeckDraft['slides'][number]['vectorModules'][number]['kind'],
              prompt: getString(module.prompt),
            };
          },
        ),
        warnings: getStringArray(slide.warnings),
      };
    }),
  };
};

export const createOpenAiCompatiblePresentationProvider = ({
  fetchFn = fetch,
}: {
  fetchFn?: typeof fetch;
}): PresentationProvider => {
  return {
    buildResearchBrief: async ({
      apiKey,
      baseUrl,
      model,
      request,
      sourceRecords,
      timeoutMs,
    }) => {
      const researchBriefBatches = buildResearchBriefBatches({
        request,
        sourceRecords,
      });
      const partialBriefs: ResearchBrief[] = [];

      for (
        let batchIndex = 0;
        batchIndex < researchBriefBatches.length;
        batchIndex += 1
      ) {
        const payload = await requestStructuredJson({
          apiKey,
          baseUrl,
          fetchFn,
          model,
          prompt: buildResearchBriefPrompt({
            batchCount: researchBriefBatches.length,
            batchIndex,
            request,
            sourceRecords: researchBriefBatches[batchIndex] ?? [],
          }),
          maxTokens: RESEARCH_BRIEF_MAX_TOKENS,
          timeoutMs,
        });

        partialBriefs.push(normalizeResearchBrief({ payload, request }));
      }

      return mergeResearchBriefs({
        partials: partialBriefs,
        request,
      });
    },

    buildPlan: async ({
      apiKey,
      baseUrl,
      model,
      request,
      researchBrief,
      timeoutMs,
    }) => {
      const payload = await requestStructuredJson({
        apiKey,
        baseUrl,
        fetchFn,
        model,
        prompt: buildPlanPrompt({
          request,
          researchBrief,
        }),
        maxTokens: PLAN_MAX_TOKENS,
        timeoutMs,
      });

      return normalizePlan({ payload, request });
    },

    revisePlan: async ({
      apiKey,
      baseUrl,
      currentPlan,
      instruction,
      model,
      request,
      timeoutMs,
    }) => {
      const payload = await requestStructuredJson({
        apiKey,
        baseUrl,
        fetchFn,
        model,
        prompt: buildPlanRevisionPrompt({
          currentPlan,
          instruction,
          request,
        }),
        maxTokens: REVISE_PLAN_MAX_TOKENS,
        timeoutMs,
      });

      return normalizePlan({ payload, request });
    },

    buildDeckDraft: async ({
      apiKey,
      baseUrl,
      model,
      plan,
      request,
      timeoutMs,
    }) => {
      const payload = await requestStructuredJson({
        apiKey,
        baseUrl,
        fetchFn,
        model,
        prompt: buildDeckDraftPrompt({
          plan,
          request,
        }),
        maxTokens: DECK_DRAFT_MAX_TOKENS,
        timeoutMs,
      });

      return normalizeDeckDraft(payload);
    },
  };
};
