import assert from 'node:assert/strict';
import test from 'node:test';

import type {
  PresentationRequest,
  ResearchBrief,
  PresentationSourceRecord,
} from '../../../../../src/shared/presentation';
import { createOpenAiCompatiblePresentationProvider } from '../../../../../src/main/services/presentation/providers/OpenAiCompatiblePresentationProvider';

const samplePresentationRequest = (): PresentationRequest => ({
  allowModelSupplement: true,
  assetPolicy: 'extract-or-fallback',
  citationPolicy: 'page-level-when-possible',
  createdAt: '2026-04-23T10:00:00.000Z',
  deckLength: 'standard',
  jobId: 'job-1',
  language: 'zh',
  mode: 'single-paper',
  paperIds: ['paper-1'],
  template: 'lab-meeting',
  updatedAt: '2026-04-23T10:00:00.000Z',
});

const sampleResearchBrief = (): ResearchBrief => ({
  comparisonAxes: [],
  jobId: 'job-1',
  knownEvidence: [],
  mode: 'single-paper',
  modelSupplementCandidates: [],
  openQuestions: [],
  paperFindings: [
    {
      limitations: 'No hardware measurements.',
      method: 'A memory-aware scheduler.',
      motivation: 'Bandwidth is the bottleneck.',
      paperId: 'paper-1',
      problem: 'Serving is memory bound.',
      results: 'Lower traffic and better throughput.',
      takeaways: 'Scheduling matters.',
    },
  ],
  researchNarrative: 'Start from the bottleneck, then explain the scheduler.',
  sourceMap: [],
  topicSummary: 'A systems paper about memory-efficient serving.',
});

const sampleSourceRecords = (): PresentationSourceRecord[] => [
  {
    abstractText: 'Paper abstract',
    authors: ['A. Author'],
    availableFigures: [],
    availableFormulaCaptures: [],
    availableTables: [],
    introductionText: 'Paper intro',
    paperId: 'paper-1',
    paperTitle: 'Paper One',
    parseStatus: 'done',
    relevantChunks: [],
    venue: 'ISCA',
    warnings: [],
    year: 2025,
  },
];

const sampleResearchBriefPayload = () => ({
  comparisonAxes: [],
  knownEvidence: [],
  modelSupplementCandidates: [],
  openQuestions: [],
  paperFindings: [
    {
      limitations: 'No hardware measurements.',
      method: 'A memory-aware scheduler.',
      motivation: 'Bandwidth is the bottleneck.',
      paperId: 'paper-1',
      problem: 'Serving is memory bound.',
      results: 'Lower traffic and better throughput.',
      takeaways: 'Scheduling matters.',
    },
  ],
  researchNarrative: 'Start from the bottleneck, then explain the scheduler.',
  sourceMap: [],
  topicSummary: 'A systems paper about memory-efficient serving.',
});

test('OpenAiCompatiblePresentationProvider builds a structured plan and preserves editable element constraints', async () => {
  const requests: Array<{ body: unknown; url: string }> = [];
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async (url, init) => {
      requests.push({
        body: JSON.parse(String(init?.body ?? '{}')),
        url: String(url),
      });

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  globalNotes: [],
                  outline: {
                    sections: [
                      {
                        pageTitles: ['Motivation'],
                        sectionGoal: 'Explain the workload bottleneck.',
                        sectionTitle: 'Motivation',
                      },
                    ],
                    title: 'Paper Report',
                  },
                  pages: [
                    {
                      assetPlan: [],
                      citations: [],
                      contentPoints: ['Bandwidth is the bottleneck.'],
                      editableElementPlan: [
                        { editable: true, kind: 'title-box', purpose: 'Main title' },
                        { editable: true, kind: 'bullet-column', purpose: 'Key argument list' },
                      ],
                      evidenceItems: [],
                      keyMessage: 'The paper is motivated by bandwidth pressure.',
                      layoutDirection: 'two-column',
                      modelSupplementNotes: [],
                      pageGoal: 'Explain why the paper matters',
                      pageId: 'page-1',
                      pageIndex: 0,
                      pageTitle: 'Motivation',
                      sectionTitle: 'Motivation',
                      speakerAngle: 'Open with the workload pain point.',
                      visualRecommendation: 'Two-column text and diagram layout',
                      warnings: [],
                    },
                  ],
                  reviewStatus: 'draft',
                }),
              },
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      );
    },
  });

  const plan = await provider.buildPlan({
    apiKey: 'sk-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.4',
    request: samplePresentationRequest(),
    researchBrief: sampleResearchBrief(),
    timeoutMs: 30000,
  });

  assert.equal(plan.pages[0]?.editableElementPlan[0]?.kind, 'title-box');
  assert.equal(plan.pages[0]?.editableElementPlan[1]?.kind, 'bullet-column');
  assert.match(JSON.stringify(requests[0]?.body), /whole-slide image/i);
});

test('OpenAiCompatiblePresentationProvider tolerates string citations in plan output', async () => {
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  globalNotes: [],
                  outline: {
                    sections: [],
                    title: 'Paper Report',
                  },
                  pages: [
                    {
                      assetPlan: [],
                      citations: ['Paper One p.3'],
                      contentPoints: ['Bandwidth is the bottleneck.'],
                      editableElementPlan: [
                        {
                          kind: 'bullet-column',
                          purpose: 'Main evidence',
                        },
                      ],
                      evidenceItems: [],
                      keyMessage: 'Bandwidth pressure motivates the paper.',
                      layoutDirection: 'two-column',
                      modelSupplementNotes: [],
                      pageGoal: 'Explain motivation',
                      pageId: 'page-1',
                      pageIndex: 0,
                      pageTitle: 'Motivation',
                      sectionTitle: 'Motivation',
                      speakerAngle: 'Start from the bottleneck.',
                      visualRecommendation: 'Editable bullet layout',
                      warnings: [],
                    },
                  ],
                  reviewStatus: 'draft',
                }),
              },
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      ),
  });

  const plan = await provider.buildPlan({
    apiKey: 'sk-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.4',
    request: samplePresentationRequest(),
    researchBrief: sampleResearchBrief(),
    timeoutMs: 30000,
  });

  assert.equal(plan.pages[0]?.citations[0]?.claimType, 'needs-verification');
  assert.equal(plan.pages[0]?.citations[0]?.excerpt, 'Paper One p.3');
  assert.equal(plan.pages[0]?.citations[0]?.paperTitle, 'Unresolved citation');
});

test('OpenAiCompatiblePresentationProvider compacts oversized research briefs before requesting a plan', async () => {
  const requests: Array<Record<string, unknown>> = [];
  const oversizedNarrative = 'NARRATIVE-SEGMENT '.repeat(1_200);
  const oversizedTopicSummary = 'TOPIC-SEGMENT '.repeat(800);
  const oversizedMethod = 'METHOD-SEGMENT '.repeat(900);
  const oversizedEvidence = 'EVIDENCE-SEGMENT '.repeat(900);
  const baseResearchBrief = sampleResearchBrief();
  const baseFinding = baseResearchBrief.paperFindings[0];
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async (_url, init) => {
      requests.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  globalNotes: [],
                  outline: {
                    sections: [],
                    title: 'Paper Report',
                  },
                  pages: [],
                  reviewStatus: 'draft',
                }),
              },
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      );
    },
  });

  assert.ok(baseFinding);

  await provider.buildPlan({
    apiKey: 'sk-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.4',
    request: samplePresentationRequest(),
    researchBrief: {
      ...baseResearchBrief,
      knownEvidence: [
        {
          citations: [],
          claimType: 'paper-derived',
          label: oversizedEvidence,
        },
      ],
      openQuestions: Array.from({ length: 20 }, (_, index) => `question-${index + 1}`),
      paperFindings: [
        {
          ...baseFinding,
          method: oversizedMethod,
          results: oversizedEvidence,
          takeaways: oversizedEvidence,
        },
      ],
      researchNarrative: oversizedNarrative,
      topicSummary: oversizedTopicSummary,
    },
    timeoutMs: 30000,
  });

  const requestBody = requests[0];
  assert.ok(requestBody);
  const serializedBody = JSON.stringify(requestBody);

  assert.equal(serializedBody.includes(oversizedNarrative), false);
  assert.equal(serializedBody.includes(oversizedTopicSummary), false);
  assert.equal(serializedBody.includes(oversizedMethod), false);
  assert.equal(serializedBody.includes(oversizedEvidence), false);
  assert.match(serializedBody, /\[truncated for presentation context\]/i);
});

test('OpenAiCompatiblePresentationProvider rejects malformed JSON output', async () => {
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'not-json' } }],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      ),
  });

  await assert.rejects(
    () =>
      provider.buildResearchBrief({
        apiKey: 'sk-test',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-5.4',
        request: samplePresentationRequest(),
        sourceRecords: sampleSourceRecords(),
        timeoutMs: 30000,
      }),
    /valid JSON/i,
  );
});

test('OpenAiCompatiblePresentationProvider compacts oversized source records before requesting the research brief', async () => {
  const requests: Array<Record<string, unknown>> = [];
  const oversizedAbstract = 'ABSTRACT-SEGMENT '.repeat(400);
  const oversizedIntroduction = 'INTRODUCTION-SEGMENT '.repeat(800);
  const oversizedChunk = 'CHUNK-SEGMENT '.repeat(500);
  const baseSourceRecord = sampleSourceRecords()[0];
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async (_url, init) => {
      requests.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(sampleResearchBriefPayload()),
              },
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      );
    },
  });

  assert.ok(baseSourceRecord);

  await provider.buildResearchBrief({
    apiKey: 'sk-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.4',
    request: samplePresentationRequest(),
    sourceRecords: [
      {
        ...baseSourceRecord,
        abstractText: oversizedAbstract,
        introductionText: oversizedIntroduction,
        relevantChunks: [
          {
            chunkId: 'chunk-1',
            pageNumber: 1,
            score: 1,
            sectionLabel: 'introduction',
            text: oversizedChunk,
          },
        ],
      },
    ],
    timeoutMs: 30000,
  });

  const requestBody = requests[0];
  assert.ok(requestBody);
  const serializedBody = JSON.stringify(requestBody);

  assert.equal(serializedBody.includes(oversizedAbstract), false);
  assert.equal(serializedBody.includes(oversizedIntroduction), false);
  assert.equal(serializedBody.includes(oversizedChunk), false);
  assert.match(serializedBody, /\[truncated for presentation context\]/i);
});

test('OpenAiCompatiblePresentationProvider splits oversized research-brief grounding into multiple batches and merges the partial outputs', async () => {
  const requestPayloads: Array<Record<string, unknown>> = [];
  let attempt = 0;
  const baseSourceRecord = sampleSourceRecords()[0];
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async (_url, init) => {
      attempt += 1;
      requestPayloads.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  comparisonAxes: [`axis-${attempt}`],
                  knownEvidence: [
                    {
                      citations: [],
                      claimType: 'paper-derived',
                      label: `evidence-${attempt}`,
                    },
                  ],
                  modelSupplementCandidates: [],
                  openQuestions: [`question-${attempt}`],
                  paperFindings: [
                    {
                      limitations: `limitation-${attempt}`,
                      method: `method-${attempt}`,
                      motivation: `motivation-${attempt}`,
                      paperId: 'paper-1',
                      problem: `problem-${attempt}`,
                      results: `results-${attempt}`,
                      takeaways: `takeaway-${attempt}`,
                    },
                  ],
                  researchNarrative: `narrative-${attempt}`,
                  sourceMap: [],
                  topicSummary: `summary-${attempt}`,
                }),
              },
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      );
    },
  });

  assert.ok(baseSourceRecord);

  const brief = await provider.buildResearchBrief({
    apiKey: 'sk-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.4',
    request: samplePresentationRequest(),
    sourceRecords: [
      {
        ...baseSourceRecord,
        relevantChunks: Array.from({ length: 10 }, (_, index) => ({
          chunkId: `chunk-${index + 1}`,
          pageNumber: index + 1,
          score: 1,
          sectionLabel: 'body',
          text: `chunk-${index + 1} ` + 'LONG-SEGMENT '.repeat(250),
        })),
      },
    ],
    timeoutMs: 30000,
  });

  assert.equal(requestPayloads.length > 1, true);
  assert.equal(brief.comparisonAxes.length, requestPayloads.length);
  assert.equal(brief.openQuestions.length, requestPayloads.length);
  assert.match(brief.researchNarrative, /narrative-1/);
  assert.match(
    brief.researchNarrative,
    new RegExp(`narrative-${requestPayloads.length}`),
  );
  assert.match(brief.paperFindings[0]?.method ?? '', /method-1/);
  assert.match(
    brief.paperFindings[0]?.method ?? '',
    new RegExp(`method-${requestPayloads.length}`),
  );
});

test('OpenAiCompatiblePresentationProvider splits a single oversized introduction into multiple research-brief batches', async () => {
  const requestPayloads: Array<Record<string, unknown>> = [];
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async (_url, init) => {
      requestPayloads.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(sampleResearchBriefPayload()),
              },
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      );
    },
  });

  await provider.buildResearchBrief({
    apiKey: 'sk-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.4',
    request: samplePresentationRequest(),
    sourceRecords: [
      {
        abstractText: 'Short abstract.',
        authors: ['A. Author'],
        availableFigures: [],
        availableFormulaCaptures: [],
        availableTables: [],
        introductionText: 'INTRODUCTION-SEGMENT '.repeat(1_500),
        paperId: 'paper-1',
        paperTitle: 'Paper One',
        parseStatus: 'done',
        relevantChunks: [],
        venue: 'ISCA',
        warnings: [],
        year: 2025,
      },
    ],
    timeoutMs: 30000,
  });

  assert.equal(requestPayloads.length > 1, true);
});

test('OpenAiCompatiblePresentationProvider caps research-brief output tokens', async () => {
  const requests: Array<Record<string, unknown>> = [];
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async (_url, init) => {
      requests.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(sampleResearchBriefPayload()),
              },
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      );
    },
  });

  await provider.buildResearchBrief({
    apiKey: 'sk-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.4',
    request: samplePresentationRequest(),
    sourceRecords: sampleSourceRecords(),
    timeoutMs: 30000,
  });

  assert.equal(typeof requests[0]?.max_tokens, 'number');
  assert.equal((requests[0]?.max_tokens as number) > 0, true);
});

test('OpenAiCompatiblePresentationProvider retries a 524 gateway timeout before succeeding', async () => {
  let attempts = 0;
  const provider = createOpenAiCompatiblePresentationProvider({
    fetchFn: async () => {
      attempts += 1;

      if (attempts === 1) {
        return new Response('gateway timeout', { status: 524 });
      }

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(sampleResearchBriefPayload()),
              },
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      );
    },
  });

  const brief = await provider.buildResearchBrief({
    apiKey: 'sk-test',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.4',
    request: samplePresentationRequest(),
    sourceRecords: sampleSourceRecords(),
    timeoutMs: 30000,
  });

  assert.equal(attempts, 2);
  assert.equal(brief.topicSummary, 'A systems paper about memory-efficient serving.');
});
