import type {
  PptMasterDesignConfirmation,
  PresentationRequest,
} from '../../../../shared/presentation';

export interface PptMasterMarkdownSource {
  path: string;
  text: string;
}

export interface PptMasterSourceVisualAsset {
  aspectRatio?: number | null;
  assetId: string;
  caption: string | null;
  fileName: string;
  height?: number | null;
  kind: 'paper-figure' | 'paper-table';
  pageNumber: number | null;
  paperId: string;
  relativeHref: string;
  width?: number | null;
}

export const getPptMasterPageCountRangeForDeckLength = (
  deckLength: PresentationRequest['deckLength'],
): string => {
  if (deckLength === 'short') {
    return '5-7';
  }

  if (deckLength === 'deep-dive') {
    return '20-28';
  }

  return '8-12';
};

const getPptMasterDeckLengthContract = (
  deckLength: PresentationRequest['deckLength'],
): string => {
  const pageCountRange = getPptMasterPageCountRangeForDeckLength(deckLength);

  if (deckLength === 'deep-dive') {
    return [
      `Deck length contract: Deep Dive must produce ${pageCountRange} slides.`,
      'Deep Dive is a technical walkthrough, not a Standard summary: split motivation, method, architecture, experiments, ablations, limitations, and discussion into separate slides.',
      `Return pageCountRange exactly as "${pageCountRange}" and include ${pageCountRange} slideOutline entries.`,
    ].join('\n');
  }

  if (deckLength === 'short') {
    return [
      `Deck length contract: Short must produce ${pageCountRange} slides.`,
      `Return pageCountRange exactly as "${pageCountRange}" and keep slideOutline concise.`,
    ].join('\n');
  }

  return [
    `Deck length contract: Standard must produce ${pageCountRange} slides.`,
    `Return pageCountRange exactly as "${pageCountRange}" with one clear job per slide.`,
  ].join('\n');
};

const truncate = (value: string, maxLength: number): string => {
  return value.length <= maxLength
    ? value
    : `${value.slice(0, maxLength)}\n[truncated for PPTMaster context]`;
};

const serializeMarkdownSources = (
  markdownSources: PptMasterMarkdownSource[],
  maxTextLength: number,
): string =>
  JSON.stringify(
    markdownSources.map((source) => ({
      path: source.path,
      text: truncate(source.text, maxTextLength),
    })),
  );

const serializeSourceVisualAssets = (
  sourceVisualAssets: PptMasterSourceVisualAsset[] = [],
): string =>
  JSON.stringify(
    sourceVisualAssets.map((asset) => ({
      assetId: asset.assetId,
      aspectRatio: asset.aspectRatio ?? null,
      caption: asset.caption,
      height: asset.height ?? null,
      kind: asset.kind,
      pageNumber: asset.pageNumber,
      paperId: asset.paperId,
      relativeHref: asset.relativeHref,
      width: asset.width ?? null,
    })),
  );

const NATURE_PAPER_ARGUMENT_GUIDANCE = [
  "Use the paper's scientific argument as the presentation spine, not the manuscript section order.",
  'Default narrative arc: problem, gap, claim, evidence, validation, reusable value, limitations, discussion.',
  'Classify the paper type before choosing the story logic: discovery/mechanism, translational/applied, methods/tool, resource/dataset/atlas, benchmark/evaluation, review/perspective, or systematic review.',
  'Choose the closest presentation logic: claim-first, question-to-evidence, problem-to-solution, workflow-to-validation, or evidence-map.',
  'For multi-paper review mode, organize comparison axes, method families, benchmark behavior, trends, and open gaps instead of repeating one paper per slide.',
].join('\n');

const NATURE_VISUAL_RHYTHM_GUIDANCE = [
  'Plan visual rhythm before authoring: opener, problem setup, workflow/method, evidence slide, evidence slide with cropped subpanel, comparison/ablation, boundary/limitation, synthesis/discussion.',
  'Prefer evidence-first composition. A result slide should usually have one dominant figure/table/crop, a narrow interpretation rail or quiet bottom strip, and a concise takeaway.',
  'Do not default to a fixed 50/50 split, repeated three-card grids, decorative metric chips, or generic AI-looking dashboard cards.',
  'If a dense figure or table would be unreadable, split it across slides or use the relevant crop rather than shrinking it.',
  'On-slide text budget: conclusion-style title, 2-3 compact bullets at most, and deeper explanation in speaker notes/design notes.',
].join('\n');

const DESIGN_SPEC_STRUCTURE_GUIDANCE = [
  'design_spec.md must follow the PPTMaster reference structure exactly: I Project Info, II Canvas, III Visual Theme, IV Typography, V Layout, VI Icon, VII Visualization, VIII Image, IX Outline, X Speaker Notes, XI Tech Constraints.',
  'spec_lock.md is the machine execution contract; the executor re-reads before every page and must find concrete canvas, color, typography, layout rhythm, icon, image, and constraint values there.',
  'Include a source asset placement plan for every paper figure/table/crop used by slideOutline.sourceHints: assetId, target slide, role, image region, source label, and caption/takeaway treatment.',
  'Include a QA checklist covering figure readability, source-label presence, text overflow prevention, slide-bound safety, repeated layout rhythm, unsupported-claim avoidance, and PPT-safe SVG constraints.',
].join('\n');

const SVG_EXECUTION_QUALITY_GUIDANCE = [
  'Evidence-first SVG discipline: one dominant figure or table when the source visual carries the argument; supporting text must stay visually quieter than the evidence.',
  'Do not default to a fixed 50/50 split. Match geometry to the evidence: wide figures get wide bands, tall figures get tall regions, dense panels get crops or separate slides.',
  'Use concise conclusion-style visible text. Avoid long bullets, tiny labels, overlapping boxes, and decorative containers that do not carry meaning.',
  'Before returning, self-audit the SVG for viewBox, forbidden tags, group opacity, clipped text, overlapping elements, source image aspect ratio, and slide-bound safety.',
].join('\n');

const buildSourceImageExample = (asset: PptMasterSourceVisualAsset): string => {
  const aspectRatio = asset.aspectRatio ?? null;

  if (aspectRatio !== null && Number.isFinite(aspectRatio) && aspectRatio > 0) {
    if (aspectRatio >= 3) {
      const width = 920;
      const height = Math.max(72, Math.round(width / aspectRatio));

      return `<image href="${asset.relativeHref}" x="96" y="220" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/>`;
    }

    if (aspectRatio <= 0.8) {
      const height = 460;
      const width = Math.round(height * aspectRatio);

      return `<image href="${asset.relativeHref}" x="120" y="140" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/>`;
    }
  }

  return `<image href="${asset.relativeHref}" x="96" y="150" width="560" height="360" preserveAspectRatio="xMidYMid meet"/>`;
};

const buildSourceVisualAssetPlanningBlock = (
  sourceVisualAssets: PptMasterSourceVisualAsset[] = [],
): string =>
  sourceVisualAssets.length === 0
    ? 'Source visual assets: none extracted. Use markdown evidence only.'
    : [
        'Source visual asset catalog:',
        serializeSourceVisualAssets(sourceVisualAssets),
        'Prefer direct source visual assets for paper figures, charts, tables, chip micrographs, and result plots.',
        'Use each asset width/height/aspectRatio to reserve a matching image region; wide source figures should become wide horizontal evidence bands, not tall panels.',
        'When a slide should use a paper visual, put the matching assetId in slideOutline.sourceHints.',
      ].join('\n');

const buildSourceVisualAssetSvgBlock = (
  sourceVisualAssets: PptMasterSourceVisualAsset[] = [],
): string =>
  sourceVisualAssets.length === 0
    ? 'Source visual assets: none extracted. Build text-only SVG pages from the markdown sources.'
    : [
        'Source visual asset catalog:',
        serializeSourceVisualAssets(sourceVisualAssets),
        'Do not redraw paper figures, charts, tables, chip micrographs, or result plots. Embed the source image/crop and add concise labels/callouts around it.',
        'Use preserveAspectRatio="xMidYMid meet" for paper source images/crops unless an intentional detail zoom is needed.',
        'Match image width/height to the asset aspectRatio. Never stretch a paper visual to fill a mismatched box; for ultra-wide assets, use a wide shallow band or split the slide.',
        'SVG image href examples:',
        ...sourceVisualAssets
          .slice(0, 8)
          .map((asset) => buildSourceImageExample(asset)),
      ].join('\n');

export const buildDesignConfirmationPrompt = ({
  markdownSources,
  request,
  sourceVisualAssets = [],
}: {
  markdownSources: PptMasterMarkdownSource[];
  request: PresentationRequest;
  sourceVisualAssets?: PptMasterSourceVisualAsset[];
}): string =>
  [
    'You are the PPTMaster Strategist inside PaperReader.',
    'Return valid JSON only.',
    'Generate the Eight Confirmations and a slide outline for an academic paper presentation.',
    'Do not generate SVG, design_spec.md, or spec_lock.md yet.',
    `Language: ${request.language}`,
    `Mode: ${request.mode}`,
    `Deck length: ${request.deckLength}`,
    getPptMasterDeckLengthContract(request.deckLength),
    NATURE_PAPER_ARGUMENT_GUIDANCE,
    NATURE_VISUAL_RHYTHM_GUIDANCE,
    'Rhythm values must be only anchor, dense, or breathing.',
    'JSON fields: canvasFormat, pageCountRange, targetAudience, styleObjective, colorScheme, iconUsage, typographyPlan, imageUsage, slideOutline.',
    buildSourceVisualAssetPlanningBlock(sourceVisualAssets),
    serializeMarkdownSources(markdownSources, 16_000),
  ].join('\n\n');

export const buildDesignSpecPrompt = ({
  confirmation,
  markdownSources,
  sourceVisualAssets = [],
}: {
  confirmation: PptMasterDesignConfirmation;
  markdownSources: PptMasterMarkdownSource[];
  sourceVisualAssets?: PptMasterSourceVisualAsset[];
}): string =>
  [
    'You are the PPTMaster Strategist inside PaperReader.',
    'Return valid JSON only.',
    'Create PPTMaster design_spec.md and spec_lock.md after user confirmation.',
    'The specLockMarkdown value must contain only machine-readable ## sections and filled - data lines.',
    'No unresolved template markers, no guidance prose, and no empty HEX values are allowed in specLockMarkdown.',
    'JSON fields: designSpecMarkdown, specLockMarkdown.',
    DESIGN_SPEC_STRUCTURE_GUIDANCE,
    NATURE_PAPER_ARGUMENT_GUIDANCE,
    NATURE_VISUAL_RHYTHM_GUIDANCE,
    'In the design spec, reserve image regions for any sourceVisualAssets named by slideOutline.sourceHints. Do not ask the executor to recreate those visuals as editable diagrams.',
    buildSourceVisualAssetPlanningBlock(sourceVisualAssets),
    JSON.stringify({
      confirmation,
      markdownSources: markdownSources.map((source) => ({
        path: source.path,
        text: truncate(source.text, 12_000),
      })),
    }),
  ].join('\n\n');

export const buildSvgPagePrompt = ({
  confirmation,
  designSpecMarkdown,
  markdownSources,
  pageIndex,
  sourceVisualAssets = [],
  specLockMarkdown,
}: {
  confirmation: PptMasterDesignConfirmation;
  designSpecMarkdown: string;
  markdownSources: PptMasterMarkdownSource[];
  pageIndex: number;
  sourceVisualAssets?: PptMasterSourceVisualAsset[];
  specLockMarkdown: string;
}): string => {
  const page = confirmation.slideOutline[pageIndex];

  return [
    'You are the PPTMaster Executor inside PaperReader.',
    'Return one complete SVG document only.',
    'Use the spec_lock values exactly. Use viewBox 0 0 1280 720 for ppt169.',
    'Do not include markdown fences.',
    'Do not use foreignObject, script, iframe, style tags, CSS classes, or rgba().',
    'Never put opacity on a <g> element. If transparency is needed, set opacity on each child shape/text/image element individually.',
    SVG_EXECUTION_QUALITY_GUIDANCE,
    `Page: ${JSON.stringify(page)}`,
    `Spec lock:\n${specLockMarkdown}`,
    `Design spec:\n${truncate(designSpecMarkdown, 12_000)}`,
    buildSourceVisualAssetSvgBlock(sourceVisualAssets),
    serializeMarkdownSources(markdownSources, 8_000),
  ].join('\n\n');
};
