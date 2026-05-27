import assert from 'node:assert/strict';
import test from 'node:test';

import { createOpenAiCompatibleAssistantProvider } from '../../../../../src/main/services/assistant/providers/OpenAiCompatibleAssistantProvider';

test('OpenAiCompatibleAssistantProvider retries transient upstream failures before succeeding', async () => {
  let callCount = 0;
  const provider = createOpenAiCompatibleAssistantProvider({
    fetchImpl: async () => {
      callCount += 1;

      if (callCount < 3) {
        return new Response('temporary upstream failure', {
          status: 503,
          headers: {
            'content-type': 'text/plain',
          },
        });
      }

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Translated successfully.',
              },
            },
          ],
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
          },
        },
      );
    },
  });

  const response = await provider.translateSelection({
    apiKey: 'test-key',
    baseUrl: 'https://example.invalid/v1',
    model: 'gpt-5.4',
    selectedText: 'compact vision-language architecture',
    timeoutMs: 30_000,
  });

  assert.equal(callCount, 3);
  assert.deepEqual(response, {
    isMock: false,
    providerLabel: 'My API',
    status: 'ok',
    translatedText: 'Translated successfully.',
    warnings: [],
  });
});

test('OpenAiCompatibleAssistantProvider reports an upstream HTML error page after retrying a non-versioned base URL with /v1', async () => {
  const provider = createOpenAiCompatibleAssistantProvider({
    fetchImpl: async () =>
      new Response('<!doctype html><html><body>wrong endpoint</body></html>', {
        status: 200,
        headers: {
          'content-type': 'text/html',
        },
      }),
  });

  await assert.rejects(
    () =>
      provider.translateSelection({
        apiKey: 'test-key',
        baseUrl: 'https://example.invalid',
        model: 'gpt-5.4',
        selectedText: 'compact vision-language architecture',
        timeoutMs: 30_000,
      }),
    /HTML error page|upstream relay/i,
  );
});

test('OpenAiCompatibleAssistantProvider retries once with an appended /v1 prefix when the configured base URL returns an HTML landing page', async () => {
  const requestedUrls: string[] = [];
  const provider = createOpenAiCompatibleAssistantProvider({
    fetchImpl: async (input) => {
      const requestUrl = String(input);
      requestedUrls.push(requestUrl);

      if (requestUrl === 'https://example.invalid/chat/completions') {
        return new Response('<!doctype html><html><body>landing page</body></html>', {
          status: 200,
          headers: {
            'content-type': 'text/html',
          },
        });
      }

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Recovered after appending /v1.',
              },
            },
          ],
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
          },
        },
      );
    },
  });

  const response = await provider.askCurrentPaper({
    apiKey: 'test-key',
    baseUrl: 'https://example.invalid',
    context: {
      abstractText: 'abstract',
      chunks: [],
      introductionText: 'intro',
      paperId: 'paper-1',
      title: 'Paper',
    },
    model: 'gpt-5.4',
    question: 'What is the motivation?',
    timeoutMs: 30_000,
  });

  assert.deepEqual(requestedUrls, [
    'https://example.invalid/chat/completions',
    'https://example.invalid/v1/chat/completions',
  ]);
  assert.equal(response.status, 'ok');
  assert.equal(response.answerText, 'Recovered after appending /v1.');
});

test('OpenAiCompatibleAssistantProvider reports an upstream HTML error page without suggesting /v1 when the configured base URL already includes a version prefix', async () => {
  const provider = createOpenAiCompatibleAssistantProvider({
    fetchImpl: async () =>
      new Response('<!doctype html><html><body>gateway timeout</body></html>', {
        status: 503,
        headers: {
          'content-type': 'text/html',
        },
      }),
  });

  await assert.rejects(
    () =>
      provider.askCurrentPaper({
        apiKey: 'test-key',
        baseUrl: 'https://example.invalid/v1',
        context: {
          abstractText: 'abstract',
          chunks: [],
          introductionText: 'intro',
          paperId: 'paper-1',
          title: 'Paper',
        },
        model: 'gpt-5.4',
        question: 'What is the motivation?',
        timeoutMs: 30_000,
      }),
    /HTML error page|timed out|upstream relay/i,
  );
});

test('OpenAiCompatibleAssistantProvider compacts oversized paper context before sending the request body', async () => {
  let requestBody = '';
  const provider = createOpenAiCompatibleAssistantProvider({
    fetchImpl: async (_, init) => {
      requestBody = String(init?.body ?? '');

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Compacted successfully.',
              },
            },
          ],
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
          },
        },
      );
    },
  });

  await provider.askCurrentPaper({
    apiKey: 'test-key',
    baseUrl: 'https://example.invalid/v1',
    context: {
      abstractText: 'a'.repeat(5000),
      chunks: [
        {
          chunkIndex: 0,
          pageNumber: 1,
          sourceRefId: 'chunk-1',
          textContent: 'c'.repeat(3000),
        },
        {
          chunkIndex: 1,
          pageNumber: 2,
          sourceRefId: 'chunk-2',
          textContent: 'd'.repeat(3000),
        },
        ...Array.from({ length: 80 }, (_, index) => ({
          chunkIndex: index + 3,
          pageNumber: index + 3,
          sourceRefId: `chunk-extra-${index}`,
          textContent: `extra-${index} ${'e'.repeat(1000)}`,
        })),
      ],
      introductionText: 'b'.repeat(20000),
      paperId: 'paper-1',
      title: 'Paper',
    },
    model: 'gpt-5.4',
    question: 'Explain the motivation and solution in detail.',
    timeoutMs: 30_000,
  });

  assert.doesNotMatch(requestBody, /"introductionText":"b{12000,}/);
  assert.doesNotMatch(requestBody, /"abstractText":"a{3000,}/);
  assert.doesNotMatch(requestBody, /"textContent":"c{1500,}/);
  assert.doesNotMatch(requestBody, /chunk-extra-79/);
  assert.ok(
    requestBody.length < 40_000,
    `Expected compact Assistant request body, got ${requestBody.length} chars`,
  );
  assert.match(requestBody, /\[truncated for Assistant context\]/i);
  assert.match(requestBody, /"max_tokens":2000/);
});

test('OpenAiCompatibleAssistantProvider sends ask context as explicit paper excerpts instead of opaque JSON', async () => {
  let requestBody = '';
  const provider = createOpenAiCompatibleAssistantProvider({
    fetchImpl: async (_, init) => {
      requestBody = String(init?.body ?? '');

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'The paper targets LLM edge deployment bottlenecks.',
              },
            },
          ],
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
          },
        },
      );
    },
  });

  await provider.askCurrentPaper({
    apiKey: 'test-key',
    baseUrl: 'https://example.invalid/v1',
    context: {
      abstractText: 'Misdetected figure caption that should not dominate the prompt.',
      chunks: [
        {
          chunkIndex: 5,
          pageNumber: 1,
          sourceRefId: 'chunk-abstract',
          textContent:
            'Large Language Models face significant challenges in edge deployment due to their massive parameter scale.',
        },
      ],
      introductionText: null,
      paperId: 'paper-1',
      title: 'PCDVQ',
    },
    model: 'gpt-5.4',
    question: '这篇文章的工作是针对什么问题的？',
    timeoutMs: 30_000,
  });

  const parsedBody = JSON.parse(requestBody) as {
    messages: Array<{ content: string; role: string }>;
  };
  const userMessage = parsedBody.messages.find((message) => message.role === 'user');

  assert.ok(userMessage);
  assert.match(userMessage.content, /^Question:\n这篇文章的工作是针对什么问题的？/);
  assert.match(userMessage.content, /Paper excerpts:/);
  assert.match(userMessage.content, /\[source=chunk-abstract; page=1; chunk=5\]/);
  assert.match(userMessage.content, /LLMs? edge deployment|edge deployment/i);
  assert.doesNotMatch(userMessage.content, /"chunks":/);
});
