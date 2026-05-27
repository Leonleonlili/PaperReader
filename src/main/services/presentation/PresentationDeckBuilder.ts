import type {
  PresentationAssetPlanItem,
  PresentationCitation,
  PresentationDeck,
  PresentationDeckElement,
  PresentationPlan,
  PresentationPlanPage,
  PresentationRequest,
} from '../../../shared/presentation';
import type { PresentationDeckDraft } from './types';

type DraftSlide = PresentationDeckDraft['slides'][number];

const createTextElement = ({
  elementId,
  height,
  sourceKind = 'model-generated',
  style = {},
  text,
  width,
  x,
  y,
}: {
  elementId: string;
  height: number;
  sourceKind?: PresentationDeckElement['sourceKind'];
  style?: Record<string, unknown>;
  text: string;
  width: number;
  x: number;
  y: number;
}): PresentationDeckElement => ({
  content: {
    text,
  },
  editable: true,
  elementId,
  height,
  sourceKind,
  style,
  type: 'text',
  width,
  x,
  y,
});

const createBulletListElement = ({
  elementId,
  height,
  items,
  width,
  x,
  y,
}: {
  elementId: string;
  height: number;
  items: string[];
  width: number;
  x: number;
  y: number;
}): PresentationDeckElement => ({
  content: {
    items,
  },
  editable: true,
  elementId,
  height,
  sourceKind: 'paper-derived',
  style: {
    fontSize: 14,
  },
  type: 'bullet-list',
  width,
  x,
  y,
});

const isNonEmptyString = (value: unknown): value is string => {
  return typeof value === 'string' && value.trim().length > 0;
};

const dedupeStrings = (values: string[]): string[] => {
  return Array.from(
    new Set(values.map((value) => value.trim()).filter((value) => value.length > 0)),
  );
};

const DISPLAY_TEXT_BLOCKLIST_PATTERNS = [
  /<\s*think[\s\S]*?<\s*\/\s*think\s*>/i,
  /^\s*Evidence\s*:/i,
  /chain[-\s]?of[-\s]?thought/i,
  /研究简报/,
  /演示需求/,
  /已知事实/,
  /待确认问题/,
  /当前证据仅足以/,
  /用户提供/,
  /presentation plan/i,
  /research brief/i,
  /known facts/i,
];

const sanitizeDisplayText = (value: string): string => {
  const withoutReasoningBlocks = value
    .replace(/<\s*think[\s\S]*?<\s*\/\s*think\s*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (withoutReasoningBlocks.length === 0) {
    return '';
  }

  if (
    DISPLAY_TEXT_BLOCKLIST_PATTERNS.some((pattern) =>
      pattern.test(withoutReasoningBlocks),
    )
  ) {
    return '';
  }

  return withoutReasoningBlocks;
};

const collectDraftTextItems = (draftSlide: DraftSlide): string[] => {
  return draftSlide.textBlocks.flatMap((textBlock) =>
    Array.isArray(textBlock.text) ? textBlock.text : [textBlock.text],
  );
};

const buildBulletItems = ({
  draftSlide,
  planPage,
}: {
  draftSlide: DraftSlide;
  planPage: PresentationPlanPage | undefined;
}): string[] => {
  const draftItems = collectDraftTextItems(draftSlide)
    .map(sanitizeDisplayText)
    .filter(isNonEmptyString);
  const planItems =
    planPage === undefined
      ? []
      : planPage.contentPoints.map(sanitizeDisplayText).filter(isNonEmptyString);
  const evidenceItems =
    planPage === undefined
      ? []
      : planPage.evidenceItems
          .map((item) => sanitizeDisplayText(item.label))
          .filter(isNonEmptyString);

  if (draftItems.length >= 2) {
    return dedupeStrings(draftItems).slice(0, 5);
  }

  if (planItems.length > 0) {
    return dedupeStrings(planItems).slice(0, 5);
  }

  if (draftItems.length > 0) {
    return dedupeStrings(draftItems).slice(0, 5);
  }

  return dedupeStrings(evidenceItems).slice(0, 5);
};

const getSlideCitations = ({
  draftSlide,
  planPage,
}: {
  draftSlide: DraftSlide;
  planPage: PresentationPlanPage | undefined;
}): PresentationCitation[] => {
  return draftSlide.citations.length > 0
    ? draftSlide.citations
    : (planPage?.citations ?? []);
};

const getSlideAssets = ({
  draftSlide,
  planPage,
}: {
  draftSlide: DraftSlide;
  planPage: PresentationPlanPage | undefined;
}): PresentationAssetPlanItem[] => {
  return draftSlide.assetPlan.length > 0
    ? draftSlide.assetPlan
    : (planPage?.assetPlan ?? []);
};

const hasMeaningfulVectorModule = (
  module: DraftSlide['vectorModules'][number],
): boolean => {
  return module.kind !== 'none' && module.prompt.trim().length > 0;
};

const createDiagramElement = ({
  elementId,
  modules,
}: {
  elementId: string;
  modules: DraftSlide['vectorModules'];
}): PresentationDeckElement => ({
  content: {
    modules,
  },
  editable: true,
  elementId,
  height: 2.4,
  sourceKind: 'model-generated',
  style: {},
  type: 'svg-diagram',
  width: 5.35,
  x: 7.05,
  y: 1.55,
});

const createPaperImageElement = ({
  asset,
  elementId,
  height,
  y,
}: {
  asset: PresentationAssetPlanItem;
  elementId: string;
  height: number;
  y: number;
}): PresentationDeckElement => ({
  content: {
    filePath: asset.filePath,
    title: asset.caption ?? asset.kind.replace(/-/g, ' '),
  },
  editable: true,
  elementId,
  height,
  sourceKind: 'paper-derived',
  style: {},
  type: 'image-figure',
  width: 5.35,
  x: 7.05,
  y,
});

const buildFallbackDiagramModules = ({
  figureAsset,
  planPage,
}: {
  figureAsset: PresentationAssetPlanItem | undefined;
  planPage: PresentationPlanPage | undefined;
}): DraftSlide['vectorModules'] => {
  const promptParts = [
    figureAsset?.caption,
    planPage?.keyMessage,
    planPage?.visualRecommendation,
  ].filter(isNonEmptyString);

  if (promptParts.length === 0) {
    return [];
  }

  return [
    {
      kind: 'pipeline',
      prompt: promptParts.join(' -> '),
    },
  ];
};

const createAssetElement = ({
  assets,
  elementId,
  height = 1.25,
  width = 5.35,
  x = 7.05,
  y = 5.55,
}: {
  assets: PresentationAssetPlanItem[];
  elementId: string;
  height?: number;
  width?: number;
  x?: number;
  y?: number;
}): PresentationDeckElement => ({
  content: {
    assets,
  },
  editable: true,
  elementId,
  height,
  sourceKind: 'paper-derived',
  style: {},
  type: 'shape',
  width,
  x,
  y,
});

const hasResolvedFile = (asset: PresentationAssetPlanItem | undefined): boolean => {
  return typeof asset?.filePath === 'string' && asset.filePath.trim().length > 0;
};

const createCitationElement = ({
  citations,
  elementId,
}: {
  citations: PresentationCitation[];
  elementId: string;
}): PresentationDeckElement => ({
  content: {
    citations: citations.map((citation) => {
      const pageLabel =
        citation.pageNumber === null ? '' : ` p.${citation.pageNumber}`;

      return `${citation.paperTitle || citation.paperId}${pageLabel}`;
    }),
  },
  editable: true,
  elementId,
  height: 0.48,
  sourceKind: 'paper-derived',
  style: {},
  type: 'citation-chip',
  width: 11.4,
  x: 0.9,
  y: 6.85,
});

export const createPresentationDeckBuilder = () => {
  return {
    buildDeck: ({
      deckDraft,
      plan,
      request,
    }: {
      deckDraft: PresentationDeckDraft;
      plan: PresentationPlan;
      request: PresentationRequest;
    }): PresentationDeck => {
      const pagesById = new Map(plan.pages.map((page) => [page.pageId, page]));

      return {
        exportReadiness: {
          hasEditableStructure: true,
          warnings: deckDraft.globalWarnings,
        },
        generatedAt: new Date().toISOString(),
        jobId: request.jobId,
        slides: deckDraft.slides.map((draftSlide, index) => {
          const planPage = pagesById.get(draftSlide.pageId);
          const bulletItems = buildBulletItems({ draftSlide, planPage });
          const citations = getSlideCitations({ draftSlide, planPage });
          const assets = getSlideAssets({ draftSlide, planPage });
          const figureAsset = assets.find((asset) => asset.kind === 'paper-figure');
          const tableAsset = assets.find((asset) => asset.kind === 'paper-table');
          const hasResolvedFigure = hasResolvedFile(figureAsset);
          const hasResolvedTable = hasResolvedFile(tableAsset);
          const meaningfulVectorModules = draftSlide.vectorModules.filter(
            hasMeaningfulVectorModule,
          );
          const diagramModules =
            meaningfulVectorModules.length > 0
              ? meaningfulVectorModules
              : buildFallbackDiagramModules({ figureAsset, planPage });
          const elements: PresentationDeckElement[] = [
            createTextElement({
              elementId: `${draftSlide.pageId}-title`,
              height: 0.7,
              text: draftSlide.slideTitle,
              width: 8.8,
              x: 0.8,
              y: 0.6,
              style: {
                bold: true,
                fontSize: 25,
              },
            }),
          ];

          const keyMessage = sanitizeDisplayText(planPage?.keyMessage ?? '');

          if (keyMessage.length > 0) {
            elements.push(
              createTextElement({
                elementId: `${draftSlide.pageId}-key-message`,
                height: 0.55,
                sourceKind: 'paper-derived',
                text: keyMessage,
                width: 6.05,
                x: 0.9,
                y: 1.32,
                style: {
                  color: '2563EB',
                  fontSize: 15,
                },
              }),
            );
          }

          if (bulletItems.length > 0) {
            elements.push({
              ...createBulletListElement({
                elementId: `${draftSlide.pageId}-bullets`,
                height: 3.85,
                items: bulletItems,
                width: 5.85,
                x: 0.9,
                y: 2.05,
              }),
            });
          }

          if (figureAsset !== undefined && hasResolvedFigure) {
            elements.push(
              createPaperImageElement({
                asset: figureAsset,
                elementId: `${draftSlide.pageId}-figure-image`,
                height: hasResolvedTable ? 2.55 : 3.65,
                y: 1.55,
              }),
            );
          } else if (figureAsset !== undefined) {
            elements.push(
              createAssetElement({
                assets: [figureAsset],
                elementId: `${draftSlide.pageId}-figure-fallback`,
                height: hasResolvedTable ? 2.55 : 3.65,
                y: 1.55,
              }),
            );
          } else if (figureAsset === undefined && diagramModules.length > 0) {
            elements.push(
              createDiagramElement({
                elementId: `${draftSlide.pageId}-diagram`,
                modules: diagramModules,
              }),
            );
          }

          if (tableAsset !== undefined && hasResolvedTable) {
            elements.push(
              createPaperImageElement({
                asset: tableAsset,
                elementId: `${draftSlide.pageId}-table-image`,
                height: hasResolvedFigure ? 1.65 : 2.25,
                y: hasResolvedFigure ? 4.35 : 2.25,
              }),
            );
          } else if (tableAsset !== undefined) {
            elements.push(
              createAssetElement({
                assets: [tableAsset],
                elementId: `${draftSlide.pageId}-table-fallback`,
                height: figureAsset !== undefined ? 1.65 : 2.25,
                y: figureAsset !== undefined ? 4.35 : 2.25,
              }),
            );
          }

          const otherAssets = assets.filter(
            (asset) => asset.kind !== 'paper-figure' && asset.kind !== 'paper-table',
          );

          if (otherAssets.length > 0) {
            elements.push(
              createAssetElement({
                assets: otherAssets,
                elementId: `${draftSlide.pageId}-assets`,
              }),
            );
          }

          if (citations.length > 0) {
            elements.push(
              createCitationElement({
                citations,
                elementId: `${draftSlide.pageId}-citations`,
              }),
            );
          }

          if (planPage?.sectionTitle !== undefined && planPage.sectionTitle.length > 0) {
            elements.push(
              createTextElement({
                elementId: `${draftSlide.pageId}-section`,
                height: 0.35,
                sourceKind: 'paper-derived',
                text: planPage.sectionTitle,
                width: 2.8,
                x: 9.62,
                y: 0.72,
                style: {
                  color: '64748B',
                  fontSize: 10,
                },
              }),
            );
          }

          if (
            bulletItems.length === 0 &&
            planPage?.keyMessage === undefined &&
            draftSlide.textBlocks.length > 0
          ) {
            draftSlide.textBlocks.slice(0, 2).forEach((textBlock, textIndex) => {
              elements.push(
                createTextElement({
                  elementId: `${draftSlide.pageId}-text-${textIndex + 1}`,
                  height: textBlock.kind === 'bullets' ? 1.4 : 0.9,
                  text: Array.isArray(textBlock.text)
                    ? textBlock.text.join('\n')
                    : textBlock.text,
                  width: 5.85,
                  x: 0.9,
                  y: 1.45 + textIndex * 1.15,
                }),
              );
            });
          }

          return {
            citations,
            elements,
            notes: planPage?.speakerAngle ?? '',
            slideId: `${draftSlide.pageId}-slide`,
            slideIndex: draftSlide.slideIndex ?? index,
            title: draftSlide.slideTitle,
            warnings: [
              ...draftSlide.warnings,
              ...(planPage?.warnings ?? []),
            ],
          };
        }),
        theme: {
          template: request.template,
        },
        title: plan.outline.title,
      };
    },
  };
};
