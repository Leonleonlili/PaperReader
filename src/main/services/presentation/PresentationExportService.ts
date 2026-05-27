import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';

import PptxGenJS from 'pptxgenjs';

import type {
  PresentationAssetPlanItem,
  PresentationDeck,
  PresentationDeckElement,
  PresentationDeckExportResult,
} from '../../../shared/presentation';

const PPTX_LAYOUT = 'LAYOUT_WIDE';
const SLIDE_WIDTH = 13.333;
const SLIDE_HEIGHT = 7.5;
const BODY_FONT = 'Microsoft YaHei';
const TITLE_FONT = 'Microsoft YaHei';
const COLORS = {
  accent: '2563EB',
  accentSoft: 'DBEAFE',
  background: 'F8FAFC',
  border: 'CBD5E1',
  chipFill: 'E2E8F0',
  chipText: '334155',
  muted: '475569',
  panel: 'FFFFFF',
  text: '0F172A',
};

type SlideInstance = InstanceType<typeof PptxGenJS>['addSlide'] extends (
  ...args: never[]
) => infer T
  ? T
  : never;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

const getOptionalString = (
  source: Record<string, unknown>,
  key: string,
): string | null => {
  const value = source[key];

  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
};

const getStringArray = (
  source: Record<string, unknown>,
  key: string,
): string[] => {
  const value = source[key];

  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => {
    return typeof item === 'string' && item.trim().length > 0;
  });
};

const getBoolean = (
  source: Record<string, unknown>,
  key: string,
): boolean | undefined => {
  const value = source[key];

  return typeof value === 'boolean' ? value : undefined;
};

const getNumber = (
  source: Record<string, unknown>,
  key: string,
): number | undefined => {
  const value = source[key];

  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};

const formatSlideNumber = (value: number): string => {
  return value.toString().padStart(2, '0');
};

const truncateScaffoldText = (value: string): string => {
  const normalizedValue = value.replace(/\s+/g, ' ').trim();

  return normalizedValue.length <= 72
    ? normalizedValue
    : `${normalizedValue.slice(0, 69)}...`;
};

const renderSlideScaffold = ({
  deckTitle,
  slide,
  slideNumber,
  totalSlides,
}: {
  deckTitle: string;
  slide: SlideInstance;
  slideNumber: number;
  totalSlides: number;
}): void => {
  slide.addShape('rect', {
    fill: {
      color: COLORS.background,
    },
    h: SLIDE_HEIGHT,
    line: {
      color: COLORS.background,
      transparency: 100,
    },
    w: SLIDE_WIDTH,
    x: 0,
    y: 0,
  });

  slide.addShape('rect', {
    fill: {
      color: COLORS.accent,
    },
    h: SLIDE_HEIGHT,
    line: {
      color: COLORS.accent,
      transparency: 100,
    },
    w: 0.18,
    x: 0,
    y: 0,
  });

  slide.addShape('ellipse', {
    fill: {
      color: COLORS.accentSoft,
      transparency: 20,
    },
    h: 2.4,
    line: {
      color: COLORS.accentSoft,
      transparency: 100,
    },
    w: 2.4,
    x: 10.9,
    y: -0.82,
  });

  slide.addShape('roundRect', {
    fill: {
      color: COLORS.panel,
    },
    h: 5.32,
    line: {
      color: COLORS.border,
      transparency: 20,
      width: 0.8,
    },
    rectRadius: 0.16,
    w: 5.92,
    x: 6.72,
    y: 1.16,
  });

  slide.addShape('line', {
    h: 0,
    line: {
      color: COLORS.border,
      transparency: 10,
      width: 0.9,
    },
    w: 11.72,
    x: 0.78,
    y: 1.18,
  });

  slide.addText('PaperReader Academic Brief', {
    bold: true,
    color: COLORS.accent,
    fontFace: TITLE_FONT,
    fontSize: 8.5,
    h: 0.24,
    margin: 0,
    w: 3.2,
    x: 0.82,
    y: 0.24,
  });

  slide.addText(truncateScaffoldText(deckTitle), {
    color: COLORS.muted,
    fontFace: BODY_FONT,
    fontSize: 8,
    h: 0.24,
    margin: 0,
    w: 7.8,
    x: 0.82,
    y: 7.13,
  });

  slide.addText(
    `${formatSlideNumber(slideNumber)} / ${formatSlideNumber(totalSlides)}`,
    {
      align: 'right',
      color: COLORS.muted,
      fontFace: BODY_FONT,
      fontSize: 8,
      h: 0.24,
      margin: 0,
      w: 1.1,
      x: 11.38,
      y: 7.13,
    },
  );
};

const resolveFontSize = (
  element: PresentationDeckElement,
  fallback: number,
): number => {
  if (!isRecord(element.style)) {
    return fallback;
  }

  return getNumber(element.style, 'fontSize') ?? fallback;
};

const resolveBold = (
  element: PresentationDeckElement,
  fallback = false,
): boolean => {
  if (!isRecord(element.style)) {
    return fallback;
  }

  return getBoolean(element.style, 'bold') ?? fallback;
};

const resolveTextColor = (
  element: PresentationDeckElement,
  fallback: string,
): string => {
  if (!isRecord(element.style)) {
    return fallback;
  }

  const explicitColor = getOptionalString(element.style, 'color');
  return explicitColor?.replace('#', '') ?? fallback;
};

const addTextBox = ({
  bold = false,
  color = COLORS.text,
  element,
  fontSize,
  slide,
  text,
}: {
  bold?: boolean;
  color?: string;
  element: PresentationDeckElement;
  fontSize: number;
  slide: SlideInstance;
  text: string;
}): void => {
  slide.addText(text, {
    align: 'left',
    bold,
    color,
    fit: 'shrink',
    fontFace: bold ? TITLE_FONT : BODY_FONT,
    fontSize,
    h: element.height,
    margin: 3,
    valign: element.height <= 0.9 ? 'middle' : 'top',
    w: element.width,
    x: element.x,
    y: element.y,
  });
};

const renderTextElement = ({
  element,
  slide,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
}): void => {
  if (!isRecord(element.content)) {
    return;
  }

  const text = getOptionalString(element.content, 'text') ?? '';

  addTextBox({
    bold: resolveBold(element, element.y < 1),
    color: resolveTextColor(element, COLORS.text),
    element,
    fontSize: resolveFontSize(element, element.y < 1 ? 26 : 16),
    slide,
    text,
  });
};

const renderBulletListElement = ({
  element,
  slide,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
}): void => {
  if (!isRecord(element.content)) {
    return;
  }

  const items = getStringArray(element.content, 'items');

  if (items.length === 0) {
    renderTextElement({ element, slide });
    return;
  }

  slide.addText(
    items.map((item, itemIndex) => ({
      options: {
        breakLine: itemIndex < items.length - 1,
        bullet: {
          indent: 14,
        },
      },
      text: item,
    })),
    {
      color: COLORS.text,
      fit: 'shrink',
      fontFace: BODY_FONT,
      fontSize: resolveFontSize(element, 15),
      h: element.height,
      margin: [5, 10, 5, 10],
      valign: 'top',
      w: element.width,
      x: element.x,
      y: element.y,
    },
  );
};

const renderCitationChips = ({
  element,
  slide,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
}): void => {
  if (!isRecord(element.content)) {
    return;
  }

  const citations = getStringArray(element.content, 'citations');

  if (citations.length === 0) {
    return;
  }

  const maxX = element.x + element.width;
  let cursorX = element.x;
  let cursorY = element.y;
  const chipHeight = Math.min(Math.max(element.height, 0.34), 0.42);
  const gap = 0.12;

  citations.forEach((citation) => {
    const chipWidth = Math.min(2.4, Math.max(1.15, citation.length * 0.08));

    if (cursorX + chipWidth > maxX) {
      cursorX = element.x;
      cursorY += chipHeight + gap;
    }

    slide.addText(citation, {
      align: 'center',
      color: COLORS.chipText,
      fill: {
        color: COLORS.chipFill,
      },
      fit: 'shrink',
      fontFace: BODY_FONT,
      fontSize: 8.5,
      h: chipHeight,
      line: {
        color: COLORS.border,
        width: 0.7,
      },
      margin: 1,
      rectRadius: 0.14,
      shape: 'roundRect',
      valign: 'middle',
      w: chipWidth,
      x: cursorX,
      y: cursorY,
    });
    cursorX += chipWidth + gap;
  });
};

const normalizeTableRows = (
  element: PresentationDeckElement,
): Array<Array<{ text: string }>> => {
  if (!isRecord(element.content)) {
    return [];
  }

  const rows = element.content.rows;

  if (!Array.isArray(rows)) {
    return [];
  }

  return rows
    .filter((row): row is unknown[] => Array.isArray(row))
    .map((row) =>
      row.map((cell) => ({
        text:
          typeof cell === 'number' && Number.isFinite(cell)
            ? String(cell)
            : typeof cell === 'string'
              ? cell
              : String(cell ?? ''),
      })),
    );
};

const renderTableElement = ({
  element,
  slide,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
}): void => {
  const rows = normalizeTableRows(element);

  if (rows.length === 0) {
    return;
  }

  slide.addTable(rows, {
    border: {
      color: COLORS.border,
      pt: 0.7,
      type: 'solid',
    },
    color: COLORS.text,
    fill: {
      color: COLORS.panel,
    },
    fontFace: BODY_FONT,
    fontSize: 10,
    h: element.height,
    margin: 3,
    valign: 'middle',
    w: element.width,
    x: element.x,
    y: element.y,
  });
};

const renderImageFigureElement = ({
  element,
  slide,
  warnings,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
  warnings: string[];
}): void => {
  if (!isRecord(element.content)) {
    return;
  }

  const filePath =
    getOptionalString(element.content, 'filePath') ??
    getOptionalString(element.content, 'path');
  const title =
    getOptionalString(element.content, 'title') ??
    getOptionalString(element.content, 'altText') ??
    'Paper figure';

  if (filePath === null || !existsSync(filePath)) {
    warnings.push(
      `Image asset missing for ${element.elementId}; exported a placeholder instead.`,
    );
    slide.addText(title, {
      align: 'center',
      color: COLORS.muted,
      fill: {
        color: COLORS.panel,
      },
      fontFace: BODY_FONT,
      fontSize: 12,
      h: element.height,
      line: {
        color: COLORS.border,
        dashType: 'dash',
        width: 1,
      },
      margin: 4,
      rectRadius: 0.08,
      shape: 'roundRect',
      valign: 'middle',
      w: element.width,
      x: element.x,
      y: element.y,
    });
    return;
  }

  slide.addImage({
    altText: title,
    h: element.height,
    path: filePath,
    w: element.width,
    x: element.x,
    y: element.y,
  });
};

const extractAssetList = (
  element: PresentationDeckElement,
): PresentationAssetPlanItem[] => {
  if (!isRecord(element.content)) {
    return [];
  }

  const assets = element.content.assets;

  if (!Array.isArray(assets)) {
    return [];
  }

  return assets.filter((asset): asset is PresentationAssetPlanItem => {
    return isRecord(asset);
  }) as PresentationAssetPlanItem[];
};

const renderAssetShapeElement = ({
  element,
  slide,
  warnings,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
  warnings: string[];
}): void => {
  const assets = extractAssetList(element);
  const primaryAsset = assets[0];

  if (
    primaryAsset?.filePath !== null &&
    primaryAsset?.filePath !== undefined &&
    existsSync(primaryAsset.filePath)
  ) {
    renderImageFigureElement({
      element: {
        ...element,
        content: {
          filePath: primaryAsset.filePath,
          title:
            primaryAsset.caption ??
            primaryAsset.kind.replace(/-/g, ' '),
        },
      },
      slide,
      warnings,
    });
    return;
  }

  const fallbackLines = [
    primaryAsset?.caption,
    primaryAsset?.fallbackInstruction,
  ].filter((value): value is string => typeof value === 'string' && value.trim().length > 0);

  slide.addText(
    fallbackLines.length > 0
      ? fallbackLines.join('\n')
      : 'Asset placeholder',
    {
      align: 'left',
      color: COLORS.muted,
      fill: {
        color: COLORS.panel,
      },
      fit: 'shrink',
      fontFace: BODY_FONT,
      fontSize: 11,
      h: element.height,
      line: {
        color: COLORS.border,
        dashType: 'dash',
        width: 1,
      },
      margin: 6,
      rectRadius: 0.08,
      shape: 'roundRect',
      valign: 'top',
      w: element.width,
      x: element.x,
      y: element.y,
    },
  );
};

const splitDiagramLabels = (prompt: string): string[] => {
  return prompt
    .split(/\s*(?:->|→|=>|>>|\|)\s*/g)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .slice(0, 4);
};

const renderDiagramBox = ({
  h,
  slide,
  text,
  w,
  x,
  y,
}: {
  h: number;
  slide: SlideInstance;
  text: string;
  w: number;
  x: number;
  y: number;
}): void => {
  slide.addText(text, {
    align: 'center',
    color: COLORS.text,
    fill: {
      color: COLORS.accentSoft,
    },
    fit: 'shrink',
    fontFace: BODY_FONT,
    fontSize: 11,
    h,
    line: {
      color: COLORS.accent,
      width: 1,
    },
    margin: 3,
    rectRadius: 0.12,
    shape: 'roundRect',
    valign: 'middle',
    w,
    x,
    y,
  });
};

const renderPipelineModule = ({
  area,
  prompt,
  slide,
}: {
  area: Pick<PresentationDeckElement, 'height' | 'width' | 'x' | 'y'>;
  prompt: string;
  slide: SlideInstance;
}): void => {
  const steps = splitDiagramLabels(prompt);
  const labels =
    steps.length >= 2 ? steps : ['Input', 'Scheduler', 'Output'];
  const gap = 0.18;
  const boxWidth = (area.width - gap * (labels.length - 1)) / labels.length;
  const boxHeight = Math.min(0.8, area.height * 0.45);
  const centeredY = area.y + (area.height - boxHeight) / 2;

  labels.forEach((label, index) => {
    const boxX = area.x + index * (boxWidth + gap);
    renderDiagramBox({
      h: boxHeight,
      slide,
      text: label,
      w: boxWidth,
      x: boxX,
      y: centeredY,
    });

    if (index >= labels.length - 1) {
      return;
    }

    slide.addShape('line', {
      h: 0,
      line: {
        color: COLORS.accent,
        endArrowType: 'triangle',
        width: 1.6,
      },
      w: gap - 0.03,
      x: boxX + boxWidth + 0.02,
      y: centeredY + boxHeight / 2,
    });
  });
};

const renderComparisonGridModule = ({
  area,
  prompt,
  slide,
}: {
  area: Pick<PresentationDeckElement, 'height' | 'width' | 'x' | 'y'>;
  prompt: string;
  slide: SlideInstance;
}): void => {
  const labels = splitDiagramLabels(prompt);
  const gridLabels =
    labels.length >= 4
      ? labels
      : ['Method A', 'Method B', 'Latency', 'Memory'];
  const gap = 0.14;
  const cellWidth = (area.width - gap) / 2;
  const cellHeight = (area.height - gap) / 2;

  gridLabels.slice(0, 4).forEach((label, index) => {
    const columnIndex = index % 2;
    const rowIndex = Math.floor(index / 2);
    renderDiagramBox({
      h: cellHeight,
      slide,
      text: label,
      w: cellWidth,
      x: area.x + columnIndex * (cellWidth + gap),
      y: area.y + rowIndex * (cellHeight + gap),
    });
  });
};

const renderTimelineModule = ({
  area,
  prompt,
  slide,
}: {
  area: Pick<PresentationDeckElement, 'height' | 'width' | 'x' | 'y'>;
  prompt: string;
  slide: SlideInstance;
}): void => {
  const labels = splitDiagramLabels(prompt);
  const milestones =
    labels.length >= 3 ? labels : ['Prior work', 'This paper', 'Next step'];
  const baselineY = area.y + area.height * 0.58;
  const marginX = 0.25;
  const left = area.x + marginX;
  const right = area.x + area.width - marginX;

  slide.addShape('line', {
    h: 0,
    line: {
      color: COLORS.accent,
      width: 1.6,
    },
    w: right - left,
    x: left,
    y: baselineY,
  });

  milestones.forEach((milestone, index) => {
    const ratio =
      milestones.length === 1 ? 0.5 : index / (milestones.length - 1);
    const centerX = left + (right - left) * ratio;

    slide.addShape('ellipse', {
      fill: {
        color: COLORS.accentSoft,
      },
      h: 0.18,
      line: {
        color: COLORS.accent,
        width: 1,
      },
      w: 0.18,
      x: centerX - 0.09,
      y: baselineY - 0.09,
    });
    slide.addText(milestone, {
      align: 'center',
      color: COLORS.text,
      fontFace: BODY_FONT,
      fontSize: 10,
      h: 0.55,
      margin: 1,
      w: 1.55,
      x: centerX - 0.775,
      y: baselineY - 0.68,
    });
  });
};

const renderDiagramElement = ({
  element,
  slide,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
}): void => {
  if (!isRecord(element.content)) {
    return;
  }

  const modules = element.content.modules;

  if (!Array.isArray(modules) || modules.length === 0) {
    return;
  }

  const primaryModule = modules.find((module) => isRecord(module));

  if (!isRecord(primaryModule)) {
    return;
  }

  const moduleKind = getOptionalString(primaryModule, 'kind') ?? 'none';
  const prompt = getOptionalString(primaryModule, 'prompt') ?? '';
  const area = {
    height: element.height,
    width: element.width,
    x: element.x,
    y: element.y,
  };

  switch (moduleKind) {
    case 'pipeline':
      renderPipelineModule({ area, prompt, slide });
      return;
    case 'comparison-grid':
      renderComparisonGridModule({ area, prompt, slide });
      return;
    case 'timeline':
      renderTimelineModule({ area, prompt, slide });
      return;
    default:
      slide.addText(prompt.length > 0 ? prompt : 'Diagram module', {
        align: 'center',
        color: COLORS.text,
        fill: {
          color: COLORS.accentSoft,
        },
        fit: 'shrink',
        fontFace: BODY_FONT,
        fontSize: 12,
        h: element.height,
        line: {
          color: COLORS.accent,
          width: 1,
        },
        margin: 4,
        rectRadius: 0.12,
        shape: 'roundRect',
        valign: 'middle',
        w: element.width,
        x: element.x,
        y: element.y,
      });
  }
};

const renderConnectorElement = ({
  element,
  slide,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
}): void => {
  slide.addShape('line', {
    h: element.height,
    line: {
      color: COLORS.accent,
      endArrowType: 'triangle',
      width: 1.4,
    },
    w: element.width,
    x: element.x,
    y: element.y,
  });
};

const renderSlideElement = ({
  element,
  slide,
  warnings,
}: {
  element: PresentationDeckElement;
  slide: SlideInstance;
  warnings: string[];
}): void => {
  switch (element.type) {
    case 'text':
      renderTextElement({ element, slide });
      return;
    case 'bullet-list':
      renderBulletListElement({ element, slide });
      return;
    case 'table':
      renderTableElement({ element, slide });
      return;
    case 'citation-chip':
      renderCitationChips({ element, slide });
      return;
    case 'image-figure':
      renderImageFigureElement({ element, slide, warnings });
      return;
    case 'shape':
      renderAssetShapeElement({ element, slide, warnings });
      return;
    case 'svg-diagram':
      renderDiagramElement({ element, slide });
      return;
    case 'connector':
      renderConnectorElement({ element, slide });
      return;
    case 'group':
      if (isRecord(element.content) && Array.isArray(element.content.elements)) {
        element.content.elements
          .filter((child): child is PresentationDeckElement => isRecord(child))
          .forEach((childElement) => {
            renderSlideElement({
              element: childElement,
              slide,
              warnings,
            });
          });
        return;
      }
      warnings.push(
        `Unsupported empty group element encountered on ${element.elementId}.`,
      );
      return;
    default:
      warnings.push(
        `Unsupported presentation element type "${element.type}" on ${element.elementId}.`,
      );
  }
};

export const createPresentationExportService = () => {
  return {
    exportDeck: async ({
      alsoExportPdf,
      deck,
      destinationFilePath,
    }: {
      alsoExportPdf?: boolean;
      deck: PresentationDeck;
      destinationFilePath: string;
    }): Promise<PresentationDeckExportResult> => {
      await mkdir(dirname(destinationFilePath), { recursive: true });

      const pptx = new PptxGenJS();
      const warnings = [...deck.exportReadiness.warnings];

      pptx.layout = PPTX_LAYOUT;
      pptx.author = 'PaperReader';
      pptx.company = 'PaperReader';
      pptx.subject = 'Academic paper presentation';
      pptx.title = deck.title;
      pptx.theme = {
        bodyFontFace: BODY_FONT,
        headFontFace: TITLE_FONT,
      };

      const sortedSlides = deck.slides
        .slice()
        .sort((left, right) => left.slideIndex - right.slideIndex);

      sortedSlides.forEach((deckSlide, slideIndex) => {
          const slide = pptx.addSlide();

          slide.background = {
            color: COLORS.background,
          };
          renderSlideScaffold({
            deckTitle: deck.title,
            slide,
            slideNumber: slideIndex + 1,
            totalSlides: sortedSlides.length,
          });

          if (deckSlide.notes.trim().length > 0) {
            slide.addNotes(deckSlide.notes);
          }

          deckSlide.elements
            .slice()
            .sort((left, right) => (left.zIndex ?? 0) - (right.zIndex ?? 0))
            .forEach((element) => {
              renderSlideElement({
                element,
                slide,
                warnings,
              });
            });
        });

      if (alsoExportPdf) {
        warnings.push(
          'PDF export is not implemented yet; exported PPTX only.',
        );
      }

      await pptx.writeFile({
        compression: true,
        fileName: destinationFilePath,
      });

      return {
        canceled: false,
        filePath: destinationFilePath,
        format: 'pptx',
        warnings,
      };
    },
  };
};
