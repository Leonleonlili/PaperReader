import type {
  PresentationAssetPlanItem,
  PresentationCitation,
} from '../../../shared/presentation';

export interface PresentationDeckDraft {
  globalWarnings: string[];
  slides: Array<{
    assetPlan: PresentationAssetPlanItem[];
    citations: PresentationCitation[];
    layoutHint:
      | 'cover'
      | 'two-column'
      | 'comparison'
      | 'results-grid'
      | 'discussion';
    pageId: string;
    slideIndex: number;
    slideTitle: string;
    textBlocks: Array<{
      emphasis?: 'high' | 'normal';
      kind: 'paragraph' | 'bullets';
      text: string | string[];
    }>;
    vectorModules: Array<{
      kind: 'pipeline' | 'comparison-grid' | 'timeline' | 'none';
      prompt: string;
    }>;
    warnings: string[];
  }>;
}
