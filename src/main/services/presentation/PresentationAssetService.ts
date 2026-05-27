import type {
  PresentationAssetPlanItem,
  PresentationPlan,
  PresentationPlanPage,
  PresentationSourceRecord,
} from '../../../shared/presentation';
import type { PresentationPdfAssetExtractor } from './PresentationPdfAssetExtractor';

type SourceAssetCandidate = {
  assetId: string;
  caption: string | null;
  kind: Extract<PresentationAssetPlanItem['kind'], 'paper-figure' | 'paper-table'>;
  pageNumber: number | null;
  paperId: string;
  pdfPath: string | null;
};

const dedupeStrings = (values: string[]): string[] => {
  return Array.from(
    new Set(values.map((value) => value.trim()).filter((value) => value.length > 0)),
  );
};

const tokenize = (value: string): string[] => {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2);
};

const buildPageSearchText = (page: PresentationPlanPage): string => {
  return [
    page.pageTitle,
    page.pageGoal,
    page.keyMessage,
    page.visualRecommendation,
    page.speakerAngle,
    ...page.contentPoints,
    ...page.evidenceItems.map((item) => item.label),
    ...page.editableElementPlan.map((item) => item.purpose),
  ].join(' ');
};

const containsAny = (value: string, needles: readonly string[]): boolean => {
  const normalizedValue = value.toLowerCase();

  return needles.some((needle) => normalizedValue.includes(needle));
};

const getFigureNumber = (candidate: SourceAssetCandidate): number | null => {
  const match = candidate.assetId.match(/figure-([0-9]+)/i);

  return match === null ? null : Number(match[1]);
};

const getPageIntentScore = (
  candidate: SourceAssetCandidate,
  page: PresentationPlanPage,
): number => {
  const pageText = buildPageSearchText(page);
  const candidateText = [candidate.assetId, candidate.caption ?? ''].join(' ');
  const figureNumber = getFigureNumber(candidate);
  let score = 0;
  const isMotivationPage = containsAny(pageText, [
    'motivation',
    'challenge',
    'problem',
    'bottleneck',
    'background',
    '动机',
    '挑战',
    '问题',
    '瓶颈',
    '背景',
  ]);
  const isResultPage = containsAny(pageText, [
    'result',
    'evaluation',
    'experiment',
    'measurement',
    'metric',
    'performance',
    'latency',
    'throughput',
    'tflops',
    '结果',
    '评估',
    '实验',
    '测量',
    '指标',
    '性能',
    '能效',
    '对比',
  ]);
  const isMethodPage = containsAny(pageText, [
    'method',
    'architecture',
    'pipeline',
    'dataflow',
    'implementation',
    '方法',
    '架构',
    '流程',
    '数据流',
    '实现',
    '方案',
  ]);

  if (isMotivationPage) {
    if (
      containsAny(candidateText, [
        'inference',
        'bottleneck',
        'challenge',
        'overview',
        'illustration',
        'decoding',
      ])
    ) {
      score += 10;
    }

    if (figureNumber !== null && figureNumber <= 2) {
      score += 4;
    }

    if (
      containsAny(candidateText, [
        'measurement',
        'result',
        'comparison',
        'summary table',
      ])
    ) {
      score -= 6;
    }
  }

  if (isResultPage) {
    if (
      containsAny(candidateText, [
        'measurement',
        'result',
        'comparison',
        'summary table',
        'table',
        'performance',
        'energy',
        'efficiency',
        'latency',
        'throughput',
        'shmoo',
      ])
    ) {
      score += 12;
    }

    if (figureNumber !== null && figureNumber >= 8) {
      score += 4;
    }

    if (
      containsAny(candidateText, [
        'bottleneck',
        'challenge',
        'inference',
      ])
    ) {
      score -= 5;
    }
  }

  if (isMethodPage) {
    if (
      containsAny(candidateText, [
        'architecture',
        'overview',
        'dataflow',
        'implementation',
        'pipeline',
        'hybrid',
        'fp8',
        'softmax',
      ])
    ) {
      score += 8;
    }

    if (figureNumber !== null && figureNumber >= 3 && figureNumber <= 8) {
      score += 3;
    }
  }

  return score;
};

const scoreCandidateForPage = (
  candidate: SourceAssetCandidate,
  page: PresentationPlanPage,
): number => {
  const pageTokens = new Set(tokenize(buildPageSearchText(page)));
  const captionTokens = tokenize(candidate.caption ?? '');
  const citationBoost = page.citations.some(
    (citation) => citation.paperId === candidate.paperId,
  )
    ? 3
    : 0;

  return (
    citationBoost +
    captionTokens.filter((token) => pageTokens.has(token)).length +
    getPageIntentScore(candidate, page)
  );
};

const findBestCandidate = ({
  candidates,
  page,
  usedAssetIds,
}: {
  candidates: SourceAssetCandidate[];
  page: PresentationPlanPage;
  usedAssetIds: Set<string>;
}): SourceAssetCandidate | null => {
  const sortedCandidates = candidates
    .slice()
    .sort((left, right) => {
      const unusedDelta =
        Number(!usedAssetIds.has(right.assetId)) -
        Number(!usedAssetIds.has(left.assetId));

      return (
        unusedDelta ||
        scoreCandidateForPage(right, page) - scoreCandidateForPage(left, page) ||
        left.assetId.localeCompare(right.assetId)
      );
    });

  return sortedCandidates[0] ?? null;
};

const buildSourceAssetCandidates = (
  sourceRecords: PresentationSourceRecord[],
): {
  figures: SourceAssetCandidate[];
  tables: SourceAssetCandidate[];
} => {
  return {
    figures: sourceRecords.flatMap((record) =>
      record.availableFigures.map((figure) => ({
        assetId: `${record.paperId}:${figure.figureId}`,
        caption: figure.caption,
        kind: 'paper-figure' as const,
        pageNumber: figure.pageNumber,
        paperId: record.paperId,
        pdfPath: record.pdfPath ?? null,
      })),
    ),
    tables: sourceRecords.flatMap((record) =>
      record.availableTables.map((table) => ({
        assetId: `${record.paperId}:${table.tableId}`,
        caption: table.caption,
        kind: 'paper-table' as const,
        pageNumber: table.pageNumber,
        paperId: record.paperId,
        pdfPath: record.pdfPath ?? null,
      })),
    ),
  };
};

const buildCandidateMap = ({
  figures,
  tables,
}: {
  figures: SourceAssetCandidate[];
  tables: SourceAssetCandidate[];
}): Map<string, SourceAssetCandidate> => {
  return new Map(
    [...figures, ...tables].map((candidate) => [candidate.assetId, candidate]),
  );
};

const hasPageAssetKind = (
  page: PresentationPlanPage,
  kind: PresentationAssetPlanItem['kind'],
): boolean => {
  return page.assetPlan.some((asset) => asset.kind === kind);
};

const hasEditableElementKind = (
  page: PresentationPlanPage,
  kind: PresentationPlanPage['editableElementPlan'][number]['kind'],
): boolean => {
  return page.editableElementPlan.some((element) => element.kind === kind);
};

const buildEvidenceSearchText = (page: PresentationPlanPage): string => {
  return [
    page.pageTitle,
    page.pageGoal,
    page.keyMessage,
    page.visualRecommendation,
    page.layoutDirection,
    page.speakerAngle,
    ...page.contentPoints,
    ...page.evidenceItems.map((item) => item.label),
  ].join(' ');
};

const buildFigureSearchText = (page: PresentationPlanPage): string => {
  return [
    page.pageTitle,
    page.visualRecommendation,
    ...page.editableElementPlan.map((item) => item.purpose),
  ].join(' ');
};

const pageMentionsFigureEvidence = (page: PresentationPlanPage): boolean => {
  const searchText = buildFigureSearchText(page);

  return (
    /\b(?:fig(?:ure)?\.?|diagram|flowchart|architecture|pipeline|schematic|infographic)\b/i.test(
      searchText,
    ) ||
    containsAny(searchText, [
      '图',
      '图表',
      '流程图',
      '示意图',
      '架构图',
      '框图',
      '可视化',
      '瓶颈',
      '挑战',
    ])
  );
};

const pageMentionsTableEvidence = (page: PresentationPlanPage): boolean => {
  const searchText = buildEvidenceSearchText(page);

  return (
    /\b(?:table|results?|evaluation|experiment|measurement|metrics?)\b/i.test(
      searchText,
    ) ||
    containsAny(searchText, [
      '表',
      '表格',
      '结果',
      '评估',
      '实验',
      '测量',
      '指标',
      '性能',
      '能效',
      '对比',
    ])
  );
};

const isTableLikeFigureCandidate = (candidate: SourceAssetCandidate): boolean => {
  return containsAny([candidate.assetId, candidate.caption ?? ''].join(' '), [
    'summary table',
    'table',
    'measurement',
    'result',
    'comparison',
    'performance',
    'energy',
    'efficiency',
    'latency',
    'throughput',
  ]);
};

const toErrorMessage = (error: unknown): string => {
  return error instanceof Error ? error.message : String(error);
};

const createAssetPlanItem = (
  candidate: SourceAssetCandidate,
  pageId: string,
): PresentationAssetPlanItem => {
  return {
    assetId: candidate.assetId,
    caption: candidate.caption,
    fallbackInstruction:
      candidate.kind === 'paper-figure'
        ? 'Use an editable SVG schematic that faithfully summarizes this paper figure if the original crop is unavailable.'
        : 'Rebuild this paper table as an editable PowerPoint table from the cited values when available.',
    filePath: null,
    kind: candidate.kind,
    pageId,
    pageNumber: candidate.pageNumber,
    paperId: candidate.paperId,
    status: 'fallback',
  };
};

const resolveExtractedAssetFile = async ({
  asset,
  candidate,
  pdfAssetExtractor,
}: {
  asset: PresentationAssetPlanItem;
  candidate: SourceAssetCandidate | undefined;
  pdfAssetExtractor: PresentationPdfAssetExtractor | undefined;
}): Promise<PresentationAssetPlanItem> => {
  if (
    pdfAssetExtractor === undefined ||
    candidate === undefined ||
    asset.filePath !== null ||
    (asset.kind !== 'paper-figure' && asset.kind !== 'paper-table')
  ) {
    return asset;
  }

  let extractionResult: Awaited<
    ReturnType<PresentationPdfAssetExtractor['extractAsset']>
  >;

  try {
    extractionResult = await pdfAssetExtractor.extractAsset({
      assetId: asset.assetId,
      caption: asset.caption,
      kind: asset.kind,
      pageNumber: asset.pageNumber,
      paperId: asset.paperId ?? candidate.paperId,
      pdfPath: candidate.pdfPath,
    });
  } catch (error) {
    console.warn(
      `[presentation] PDF asset extraction failed for ${asset.assetId}: ${toErrorMessage(error)}`,
    );

    return asset;
  }

  if (extractionResult === null) {
    return asset;
  }

  return {
    ...asset,
    filePath: extractionResult.filePath,
    status: 'resolved',
  };
};

export const createPresentationAssetService = ({
  pdfAssetExtractor,
}: {
  pdfAssetExtractor?: PresentationPdfAssetExtractor;
} = {}) => {
  return {
    resolvePlanAssets: async ({
      plan,
      sourceRecords,
    }: {
      plan: PresentationPlan;
      sourceRecords: PresentationSourceRecord[];
    }): Promise<PresentationPlan> => {
      const sourceWarnings = dedupeStrings(
        sourceRecords.flatMap((record) =>
          record.warnings.map((warning) => `${record.paperTitle}: ${warning}`),
        ),
      );

      const usedAssetIds = new Set<string>();
      const sourceAssets = buildSourceAssetCandidates(sourceRecords);
      const sourceAssetById = buildCandidateMap(sourceAssets);
      const pages = await Promise.all(plan.pages.map(async (page) => {
        page.assetPlan.forEach((asset) => {
          usedAssetIds.add(asset.assetId);
        });

        const resolvedAssets = [...page.assetPlan];
        const needsFigure =
          hasEditableElementKind(page, 'figure-slot') ||
          hasEditableElementKind(page, 'svg-diagram-module') ||
          pageMentionsFigureEvidence(page);
        const needsTable =
          hasEditableElementKind(page, 'comparison-table') ||
          pageMentionsTableEvidence(page);

        if (needsFigure && !hasPageAssetKind(page, 'paper-figure')) {
          const figureCandidate = findBestCandidate({
            candidates: sourceAssets.figures,
            page,
            usedAssetIds,
          });

          if (figureCandidate !== null) {
            resolvedAssets.push(createAssetPlanItem(figureCandidate, page.pageId));
            usedAssetIds.add(figureCandidate.assetId);
          }
        }

        if (needsTable && !hasPageAssetKind(page, 'paper-table')) {
          const tableCandidate = findBestCandidate({
            candidates: sourceAssets.tables,
            page,
            usedAssetIds,
          });

          if (tableCandidate !== null) {
            resolvedAssets.push(createAssetPlanItem(tableCandidate, page.pageId));
            usedAssetIds.add(tableCandidate.assetId);
          } else if (!hasPageAssetKind(page, 'paper-figure')) {
            const tableLikeFigureCandidate = findBestCandidate({
              candidates: sourceAssets.figures.filter(isTableLikeFigureCandidate),
              page,
              usedAssetIds,
            });

            if (tableLikeFigureCandidate !== null) {
              resolvedAssets.push(
                createAssetPlanItem(tableLikeFigureCandidate, page.pageId),
              );
              usedAssetIds.add(tableLikeFigureCandidate.assetId);
            }
          }
        }

        const extractedAssets = await Promise.all(
          resolvedAssets.map((asset) =>
            resolveExtractedAssetFile({
              asset,
              candidate: sourceAssetById.get(asset.assetId),
              pdfAssetExtractor,
            }),
          ),
        );

        return {
          ...page,
          assetPlan: extractedAssets,
        };
      }));

      return {
        ...plan,
        pages,
        globalNotes: dedupeStrings([...plan.globalNotes, ...sourceWarnings]),
      };
    },
  };
};
