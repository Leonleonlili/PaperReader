export type PaperSectionType = 'abstract' | 'introduction';

export const PAPER_PARSING_EXTRACTION_METHOD = 'pdfjs-main';

export interface PaperTextItem {
  fontSize: number;
  height: number;
  itemIndex: number;
  pageNumber: number;
  text: string;
  width: number;
  x: number;
  y: number;
}

export interface PaperTextLine {
  bottom: number;
  fontSize: number;
  maxX: number;
  minX: number;
  pageNumber: number;
  text: string;
  top: number;
}

export interface PaperParagraphChunk {
  bboxJson: null;
  charEnd: null;
  charStart: null;
  chunkIndex: number;
  isHeadingLike: boolean;
  pageNumber: number;
  sectionType: PaperSectionType | null;
  textContent: string;
}

export interface DetectedPaperSection {
  content: string;
  contentEndChunkIndex: number;
  contentStartChunkIndex: number;
  headingChunkIndex: number;
  pageEnd: number;
  pageStart: number;
  sectionTitle: string;
  sectionType: PaperSectionType;
}

export interface ParsedPaperSection {
  content: string;
  extractionMethod: string;
  pageEnd: number;
  pageStart: number;
  sectionTitle: string;
  sectionType: PaperSectionType;
}

export interface ParsedPaperDocument {
  abstractText: string;
  chunks: PaperParagraphChunk[];
  introductionText: string | null;
  sections: ParsedPaperSection[];
}
