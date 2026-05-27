import type {
  PresentationPlan,
  PresentationRequest,
  PresentationSourceRecord,
  ResearchBrief,
} from '../../../shared/presentation';
import type { PresentationDeckDraft } from './types';

export interface PresentationProvider {
  buildResearchBrief: (input: {
    apiKey: string;
    baseUrl: string;
    model: string;
    request: PresentationRequest;
    sourceRecords: PresentationSourceRecord[];
    timeoutMs: number;
  }) => Promise<ResearchBrief>;
  buildPlan: (input: {
    apiKey: string;
    baseUrl: string;
    model: string;
    request: PresentationRequest;
    researchBrief: ResearchBrief;
    timeoutMs: number;
  }) => Promise<PresentationPlan>;
  buildDeckDraft: (input: {
    apiKey: string;
    baseUrl: string;
    model: string;
    plan: PresentationPlan;
    request: PresentationRequest;
    timeoutMs: number;
  }) => Promise<PresentationDeckDraft>;
  revisePlan: (input: {
    apiKey: string;
    baseUrl: string;
    currentPlan: PresentationPlan;
    instruction: string;
    model: string;
    request: PresentationRequest;
    timeoutMs: number;
  }) => Promise<PresentationPlan>;
}
