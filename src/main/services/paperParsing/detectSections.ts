import type { DetectedPaperSection, PaperParagraphChunk, PaperSectionType } from './types';

interface SectionHeadingDefinition {
  pattern: RegExp;
  sectionType: PaperSectionType;
}

const SECTION_HEADING_DEFINITIONS: SectionHeadingDefinition[] = [
  {
    pattern: /^abstract$/i,
    sectionType: 'abstract',
  },
  {
    pattern: /^(?:[0-9]+\.?|[ivx]+\.?)?\s*introduction$/i,
    sectionType: 'introduction',
  },
];

const getSectionHeadingDefinition = (
  chunk: PaperParagraphChunk,
): SectionHeadingDefinition | undefined => {
  const trimmedText = chunk.textContent.trim();

  return SECTION_HEADING_DEFINITIONS.find(({ pattern }) =>
    pattern.test(trimmedText),
  );
};

export const detectSections = (
  chunks: PaperParagraphChunk[],
): DetectedPaperSection[] => {
  const sections: DetectedPaperSection[] = [];
  const seenSectionTypes = new Set<PaperSectionType>();

  for (let index = 0; index < chunks.length; index += 1) {
    const headingChunk = chunks[index];
    const headingDefinition = getSectionHeadingDefinition(headingChunk);

    if (
      headingDefinition === undefined ||
      seenSectionTypes.has(headingDefinition.sectionType)
    ) {
      continue;
    }

    const contentChunks: PaperParagraphChunk[] = [];
    let scanIndex = index + 1;

    while (scanIndex < chunks.length) {
      const candidateChunk = chunks[scanIndex];

      if (
        getSectionHeadingDefinition(candidateChunk) !== undefined ||
        candidateChunk.isHeadingLike
      ) {
        break;
      }

      contentChunks.push(candidateChunk);
      scanIndex += 1;
    }

    if (contentChunks.length === 0) {
      continue;
    }

    sections.push({
      content: contentChunks.map((chunk) => chunk.textContent).join('\n\n'),
      contentEndChunkIndex: scanIndex - 1,
      contentStartChunkIndex: index + 1,
      headingChunkIndex: index,
      pageEnd: contentChunks[contentChunks.length - 1].pageNumber,
      pageStart: headingChunk.pageNumber,
      sectionTitle: headingChunk.textContent.trim(),
      sectionType: headingDefinition.sectionType,
    });
    seenSectionTypes.add(headingDefinition.sectionType);
  }

  return sections;
};
