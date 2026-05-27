import assert from 'node:assert/strict';
import test from 'node:test';

import { createPptMasterPresentationProvider } from '../../../../../../src/main/services/presentation/pptMaster/PptMasterPresentationProvider';

const makeResponse = (content: unknown) =>
  new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content:
              typeof content === 'string' ? content : JSON.stringify(content),
          },
        },
      ],
    }),
    {
      status: 200,
    },
  );

const request = {
  allowModelSupplement: true,
  assetPolicy: 'extract-or-fallback' as const,
  citationPolicy: 'page-level-when-possible' as const,
  createdAt: '2026-05-04T00:00:00.000Z',
  deckLength: 'standard' as const,
  jobId: 'job-1',
  language: 'zh' as const,
  mode: 'single-paper' as const,
  paperIds: ['paper-1'],
  template: 'ppt-master-academic' as const,
  updatedAt: '2026-05-04T00:00:00.000Z',
};

const deepDiveRequest = {
  ...request,
  deckLength: 'deep-dive' as const,
};

test('provider parses design confirmation JSON', async () => {
  const provider = createPptMasterPresentationProvider({
    fetchFn: async () =>
      makeResponse({
        canvasFormat: 'ppt169',
        colorScheme: 'white and blue',
        iconUsage: 'minimal icons',
        imageUsage: 'paper figures',
        pageCountRange: '10-12',
        slideOutline: [
          {
            goal: 'Introduce contribution',
            rhythm: 'anchor',
            slideId: 'P01',
            sourceHints: ['abstract'],
            title: 'Contribution',
          },
        ],
        styleObjective: 'academic report',
        targetAudience: 'lab meeting',
        typographyPlan: 'Microsoft YaHei and Arial',
      }),
  });

  const result = await provider.buildDesignConfirmation({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    request,
    timeoutMs: 1000,
  });

  assert.equal(result.slideOutline[0]?.rhythm, 'anchor');
  assert.equal(result.canvasFormat, 'ppt169');
});

test('provider instructs Deep Dive designs to produce a twenty-plus slide outline', async () => {
  let capturedPrompt = '';
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string; role: string }>;
      };
      capturedPrompt = body.messages.find(
        (message) => message.role === 'user',
      )?.content ?? '';

      return makeResponse({
        canvasFormat: 'ppt169',
        slideOutline: [],
      });
    },
  });

  const result = await provider.buildDesignConfirmation({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    request: deepDiveRequest,
    timeoutMs: 1000,
  });

  assert.equal(result.pageCountRange, '20-28');
  assert.match(capturedPrompt, /Deep Dive/i);
  assert.match(capturedPrompt, /20-28 slides/i);
  assert.match(capturedPrompt, /slideOutline/i);
});

test('provider rejects Deep Dive design confirmations that are too shallow', async () => {
  const provider = createPptMasterPresentationProvider({
    fetchFn: async () =>
      makeResponse({
        canvasFormat: 'ppt169',
        pageCountRange: '8-12',
        slideOutline: Array.from({ length: 12 }, (_, index) => ({
          goal: `Goal ${index + 1}`,
          rhythm: 'dense',
          slideId: `P${String(index + 1).padStart(2, '0')}`,
          title: `Slide ${index + 1}`,
        })),
      }),
  });

  await assert.rejects(
    provider.buildDesignConfirmation({
      apiKey: 'key',
      baseUrl: 'https://example.test',
      markdownSources: [{ path: 'paper.md', text: '# Paper' }],
      model: 'gpt-5.4',
      request: deepDiveRequest,
      timeoutMs: 1000,
    }),
    /Deep Dive design returned 12 slides/,
  );
});

test('provider includes source visual assets in design confirmation planning', async () => {
  let capturedPrompt = '';
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string; role: string }>;
      };
      capturedPrompt = body.messages.find(
        (message) => message.role === 'user',
      )?.content ?? '';

      return makeResponse({
        canvasFormat: 'ppt169',
        pageCountRange: '8-10',
        slideOutline: [],
      });
    },
  });

  await provider.buildDesignConfirmation({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    request,
    sourceVisualAssets: [
      {
        assetId: 'paper-1:figure-2',
        caption: 'Figure 2: Chip micrograph.',
        fileName: 'paper-1-figure-2.png',
        kind: 'paper-figure',
        pageNumber: 5,
        paperId: 'paper-1',
        relativeHref: '../images/paper-1-figure-2.png',
      },
    ],
    timeoutMs: 1000,
  });

  assert.match(capturedPrompt, /paper-1:figure-2/);
  assert.match(capturedPrompt, /sourceHints/i);
  assert.match(capturedPrompt, /prefer direct source visual assets/i);
});

test('provider prompts PPTMaster strategy with Nature-style paper argument structure', async () => {
  let capturedPrompt = '';
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string; role: string }>;
      };
      capturedPrompt = body.messages.find(
        (message) => message.role === 'user',
      )?.content ?? '';

      return makeResponse({
        canvasFormat: 'ppt169',
        pageCountRange: '8-12',
        slideOutline: [],
      });
    },
  });

  await provider.buildDesignConfirmation({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    request,
    timeoutMs: 1000,
  });

  assert.match(capturedPrompt, /paper's scientific argument as the presentation spine/i);
  assert.match(capturedPrompt, /problem, gap, claim, evidence, validation/i);
  assert.match(capturedPrompt, /classify the paper type/i);
  assert.match(capturedPrompt, /visual rhythm/i);
});

test('provider prompts design spec with PPTMaster reference sections and source evidence plan', async () => {
  let capturedPrompt = '';
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string; role: string }>;
      };
      capturedPrompt = body.messages.find(
        (message) => message.role === 'user',
      )?.content ?? '';

      return makeResponse({
        designSpecMarkdown: '# Deck Design',
        specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
      });
    },
  });

  await provider.buildDesignSpec({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    confirmation: {
      canvasFormat: 'ppt169',
      colorScheme: 'white and blue',
      iconUsage: 'minimal icons',
      imageUsage: 'paper figures',
      pageCountRange: '8-12',
      slideOutline: [],
      styleObjective: 'academic report',
      targetAudience: 'lab meeting',
      typographyPlan: 'Microsoft YaHei and Arial',
    },
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    timeoutMs: 1000,
  });

  assert.match(capturedPrompt, /I Project Info.*II Canvas.*III Visual Theme/is);
  assert.match(capturedPrompt, /spec_lock.*executor re-reads before every page/is);
  assert.match(capturedPrompt, /source asset placement plan/i);
  assert.match(capturedPrompt, /QA checklist/i);
});

test('provider retries HTML base URLs with /v1 before parsing design confirmation', async () => {
  const requestedUrls: string[] = [];
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (url) => {
      requestedUrls.push(String(url));

      return requestedUrls.length === 1
        ? new Response('<!doctype html><html></html>', { status: 200 })
        : makeResponse({
            canvasFormat: 'ppt169',
            pageCountRange: '8-10',
            slideOutline: [],
          });
    },
  });

  const result = await provider.buildDesignConfirmation({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    request,
    timeoutMs: 1000,
  });

  assert.deepEqual(requestedUrls, [
    'https://example.test/chat/completions',
    'https://example.test/v1/chat/completions',
  ]);
  assert.equal(result.canvasFormat, 'ppt169');
});

test('provider retries non-versioned 404 API base URLs with /v1 before failing', async () => {
  const requestedUrls: string[] = [];
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (url) => {
      requestedUrls.push(String(url));

      return requestedUrls.length === 1
        ? new Response(JSON.stringify({ error: 'not found' }), { status: 404 })
        : makeResponse({
            canvasFormat: 'ppt169',
            pageCountRange: '8-10',
            slideOutline: [],
          });
    },
  });

  const result = await provider.buildDesignConfirmation({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    request,
    timeoutMs: 1000,
  });

  assert.deepEqual(requestedUrls, [
    'https://example.test/chat/completions',
    'https://example.test/v1/chat/completions',
  ]);
  assert.equal(result.canvasFormat, 'ppt169');
});

test('provider retries transient gateway timeouts before failing PPTMaster requests', async () => {
  let requestCount = 0;
  const provider = createPptMasterPresentationProvider({
    fetchFn: async () => {
      requestCount += 1;

      return requestCount < 3
        ? new Response('Gateway timed out', { status: 524 })
        : makeResponse({
            canvasFormat: 'ppt169',
            pageCountRange: '8-12',
            slideOutline: [],
          });
    },
  });

  const result = await provider.buildDesignConfirmation({
    apiKey: 'key',
    baseUrl: 'https://example.test/v1',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    request,
    timeoutMs: 1000,
  });

  assert.equal(requestCount, 3);
  assert.equal(result.canvasFormat, 'ppt169');
});

test('provider explains repeated 524 responses as upstream generation timeouts', async () => {
  const provider = createPptMasterPresentationProvider({
    fetchFn: async () => new Response('Gateway timed out', { status: 524 }),
  });

  await assert.rejects(
    provider.buildDesignConfirmation({
      apiKey: 'key',
      baseUrl: 'https://example.test/v1',
      markdownSources: [{ path: 'paper.md', text: '# Paper' }],
      model: 'gpt-5.4',
      request,
      timeoutMs: 1000,
    }),
    /upstream API gateway timed out/,
  );
});

test('provider reports HTML responses as API base URL problems', async () => {
  const provider = createPptMasterPresentationProvider({
    fetchFn: async () =>
      new Response('<!doctype html><html></html>', { status: 200 }),
  });

  await assert.rejects(
    provider.buildDesignConfirmation({
      apiKey: 'key',
      baseUrl: 'https://example.test/v1',
      markdownSources: [{ path: 'paper.md', text: '# Paper' }],
      model: 'gpt-5.4',
      request,
      timeoutMs: 1000,
    }),
    /PPTMaster provider returned HTML instead of JSON/,
  );
});

test('provider returns design spec and spec lock markdown', async () => {
  const provider = createPptMasterPresentationProvider({
    fetchFn: async () =>
      makeResponse({
        designSpecMarkdown: '# Deck Design\n\n## I. Project Information',
        specLockMarkdown:
          '## canvas\n- viewBox: 0 0 1280 720\n- format: PPT 16:9',
      }),
  });

  const result = await provider.buildDesignSpec({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    confirmation: {
      canvasFormat: 'ppt169',
      colorScheme: 'white and blue',
      iconUsage: 'minimal icons',
      imageUsage: 'paper figures',
      pageCountRange: '10-12',
      slideOutline: [],
      styleObjective: 'academic report',
      targetAudience: 'lab meeting',
      typographyPlan: 'Microsoft YaHei and Arial',
    },
    markdownSources: [],
    model: 'gpt-5.4',
    timeoutMs: 1000,
  });

  assert.match(result.designSpecMarkdown, /^# Deck Design/);
  assert.match(result.specLockMarkdown, /^## canvas/m);
});

test('provider truncates markdown sources while building the PPTMaster design spec', async () => {
  let capturedPrompt = '';
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string; role: string }>;
      };
      capturedPrompt = body.messages.find(
        (message) => message.role === 'user',
      )?.content ?? '';

      return makeResponse({
        designSpecMarkdown: '# Deck Design',
        specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
      });
    },
  });
  const hiddenTail = 'UNTRUNCATED_MARKDOWN_TAIL_SHOULD_NOT_BE_SENT';

  await provider.buildDesignSpec({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    confirmation: {
      canvasFormat: 'ppt169',
      colorScheme: 'white and blue',
      iconUsage: 'minimal icons',
      imageUsage: 'paper figures',
      pageCountRange: '20-28',
      slideOutline: [],
      styleObjective: 'academic report',
      targetAudience: 'lab meeting',
      typographyPlan: 'Microsoft YaHei and Arial',
    },
    markdownSources: [
      {
        path: 'paper.md',
        text: `${'A'.repeat(40_000)}${hiddenTail}`,
      },
    ],
    model: 'gpt-5.4',
    timeoutMs: 1000,
  });

  assert.match(capturedPrompt, /truncated for PPTMaster context/);
  assert.doesNotMatch(capturedPrompt, new RegExp(hiddenTail));
});

test('provider strips SVG markdown fences', async () => {
  const provider = createPptMasterPresentationProvider({
    fetchFn: async () =>
      makeResponse('```svg\n<svg viewBox="0 0 1280 720"></svg>\n```'),
  });

  const result = await provider.buildSvgPage({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    confirmation: {
      canvasFormat: 'ppt169',
      colorScheme: 'white and blue',
      iconUsage: 'minimal icons',
      imageUsage: 'paper figures',
      pageCountRange: '10-12',
      slideOutline: [
        {
          goal: 'Introduce contribution',
          rhythm: 'anchor',
          slideId: 'P01',
          sourceHints: ['abstract'],
          title: 'Contribution',
        },
      ],
      styleObjective: 'academic report',
      targetAudience: 'lab meeting',
      typographyPlan: 'Microsoft YaHei and Arial',
    },
    designSpecMarkdown: '# Deck Design',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    pageIndex: 0,
    specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
    timeoutMs: 1000,
  });

  assert.equal(result, '<svg viewBox="0 0 1280 720"></svg>');
});

test('provider instructs SVG generation to embed source visual assets instead of redrawing them', async () => {
  let capturedPrompt = '';
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string; role: string }>;
      };
      capturedPrompt = body.messages.find(
        (message) => message.role === 'user',
      )?.content ?? '';

      return makeResponse('<svg viewBox="0 0 1280 720"></svg>');
    },
  });

  await provider.buildSvgPage({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    confirmation: {
      canvasFormat: 'ppt169',
      colorScheme: 'white and blue',
      iconUsage: 'minimal icons',
      imageUsage: 'paper figures',
      pageCountRange: '10-12',
      slideOutline: [
        {
          goal: 'Use the paper chip micrograph and measured table.',
          rhythm: 'dense',
          slideId: 'P15',
          sourceHints: ['paper-1:figure-2', 'paper-1:table-1'],
          title: 'Chip And Results',
        },
      ],
      styleObjective: 'academic report',
      targetAudience: 'lab meeting',
      typographyPlan: 'Microsoft YaHei and Arial',
    },
    designSpecMarkdown: '# Deck Design',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    pageIndex: 0,
    sourceVisualAssets: [
      {
        assetId: 'paper-1:figure-2',
        caption: 'Figure 2: Chip micrograph.',
        fileName: 'paper-1-figure-2.png',
        kind: 'paper-figure',
        pageNumber: 5,
        paperId: 'paper-1',
        relativeHref: '../images/paper-1-figure-2.png',
      },
      {
        assetId: 'paper-1:table-1',
        caption: 'Table 1: Measurement comparison.',
        fileName: 'paper-1-table-1.png',
        kind: 'paper-table',
        pageNumber: 9,
        paperId: 'paper-1',
        relativeHref: '../images/paper-1-table-1.png',
      },
    ],
    specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
    timeoutMs: 1000,
  });

  assert.match(capturedPrompt, /paper-1:figure-2/);
  assert.match(capturedPrompt, /\.\.\/images\/paper-1-figure-2\.png/);
  assert.match(capturedPrompt, /Do not redraw paper figures, charts, tables, chip micrographs, or result plots/i);
  assert.match(capturedPrompt, /Never put opacity on a <g> element/i);
  assert.match(capturedPrompt, /<image href="\.\.\/images\/paper-1-figure-2\.png"/);
});

test('provider retries invalid SVG page content with a repair instruction', async () => {
  const capturedPrompts: string[] = [];
  const provider = createPptMasterPresentationProvider({
    fetchFn: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string; role: string }>;
      };
      capturedPrompts.push(
        body.messages.find((message) => message.role === 'user')?.content ?? '',
      );

      return makeResponse(
        capturedPrompts.length === 1
          ? 'This is not SVG.'
          : '<svg viewBox="0 0 1280 720"></svg>',
      );
    },
  });

  const result = await provider.buildSvgPage({
    apiKey: 'key',
    baseUrl: 'https://example.test',
    confirmation: {
      canvasFormat: 'ppt169',
      colorScheme: 'white and blue',
      iconUsage: 'minimal icons',
      imageUsage: 'paper figures',
      pageCountRange: '8-12',
      slideOutline: [
        {
          goal: 'Explain contribution',
          rhythm: 'anchor',
          slideId: 'P01',
          sourceHints: ['abstract'],
          title: 'Contribution',
        },
      ],
      styleObjective: 'academic report',
      targetAudience: 'lab meeting',
      typographyPlan: 'Microsoft YaHei and Arial',
    },
    designSpecMarkdown: '# Deck Design',
    markdownSources: [{ path: 'paper.md', text: '# Paper' }],
    model: 'gpt-5.4',
    pageIndex: 0,
    specLockMarkdown: '## canvas\n- viewBox: 0 0 1280 720',
    timeoutMs: 1000,
  });

  assert.equal(result, '<svg viewBox="0 0 1280 720"></svg>');
  assert.equal(capturedPrompts.length, 2);
  assert.match(capturedPrompts[1] ?? '', /repair the previous invalid SVG/i);
});
