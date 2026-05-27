import { detectSections } from './detectSections';
import { groupLinesIntoParagraphChunks } from './groupLinesIntoParagraphChunks';
import { groupTextItemsIntoLines } from './groupTextItemsIntoLines';
import {
  PAPER_PARSING_EXTRACTION_METHOD,
  type PaperParagraphChunk,
  type PaperTextItem,
  type ParsedPaperDocument,
} from './types';

const applySectionTypesToChunks = (
  chunks: PaperParagraphChunk[],
  sections: ReturnType<typeof detectSections>,
): PaperParagraphChunk[] => {
  return chunks.map((chunk, chunkIndex) => {
    const owningSection = sections.find(
      (section) =>
        chunkIndex >= section.headingChunkIndex &&
        chunkIndex <= section.contentEndChunkIndex,
    );

    if (owningSection === undefined) {
      return chunk;
    }

    return {
      ...chunk,
      sectionType: owningSection.sectionType,
    };
  });
};

export const parsePaperDocument = (items: PaperTextItem[]): ParsedPaperDocument => {
  const lines = groupTextItemsIntoLines(items);
  const baseChunks = groupLinesIntoParagraphChunks(lines);
  const detectedSections = detectSections(baseChunks);
  const chunks = applySectionTypesToChunks(baseChunks, detectedSections);
  const sections = detectedSections.map((section) => ({
    content: section.content,
    extractionMethod: PAPER_PARSING_EXTRACTION_METHOD,
    pageEnd: section.pageEnd,
    pageStart: section.pageStart,
    sectionTitle: section.sectionTitle,
    sectionType: section.sectionType,
  }));

  return {
    abstractText:
      sections.find((section) => section.sectionType === 'abstract')?.content ?? '',
    chunks,
    introductionText:
      sections.find((section) => section.sectionType === 'introduction')?.content ??
      null,
    sections,
  };
};
