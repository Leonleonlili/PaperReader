import assert from 'node:assert/strict';
import { createCipheriv, pbkdf2Sync } from 'node:crypto';
import test from 'node:test';

import { createEmbeddedAppAssistantProvider } from '../../../../../src/main/services/assistant/providers/EmbeddedAppAssistantProvider';

const createEncryptedConfig = ({
  apiKey,
  baseUrl,
  model,
  passphraseParts,
  timeoutMs,
}: {
  apiKey: string;
  baseUrl: string;
  model: string;
  passphraseParts: string[];
  timeoutMs: number;
}) => {
  const salt = Buffer.from('paper-reader-app-api-salt', 'utf8');
  const iv = Buffer.from('1234567890abcdef', 'utf8');
  const iterations = 120_000;
  const key = pbkdf2Sync(
    passphraseParts.join(':'),
    salt,
    iterations,
    32,
    'sha256',
  );
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const cipherText = Buffer.concat([
    cipher.update(
      JSON.stringify({
        apiKey,
        baseUrl,
        model,
        timeoutMs,
      }),
      'utf8',
    ),
    cipher.final(),
  ]);

  return {
    authTagBase64: cipher.getAuthTag().toString('base64'),
    cipherTextBase64: cipherText.toString('base64'),
    ivBase64: iv.toString('base64'),
    iterations,
    saltBase64: salt.toString('base64'),
  };
};

test('EmbeddedAppAssistantProvider default config routes through the bundled App API', async () => {
  const fetchCalls: Array<{
    body: string;
    headers: Headers;
    url: string;
  }> = [];
  const provider = createEmbeddedAppAssistantProvider({
    fetchImpl: async (input, init) => {
      fetchCalls.push({
        body: String(init?.body ?? ''),
        headers: new Headers(init?.headers),
        url: String(input),
      });

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Built-in translation output.',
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
    retryDelayMs: 0,
  });

  const response = await provider.translateSelection({
    selectedText: 'compact vision-language architecture',
  });

  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0]?.url, 'https://www.inroi.shop/v1/chat/completions');
  assert.match(
    fetchCalls[0]?.headers.get('authorization') ?? '',
    /^Bearer sk-[a-f0-9]{64}$/,
  );
  assert.match(fetchCalls[0]?.body ?? '', /gpt-5\.5/);
  assert.equal(response.status, 'ok');
});

test('EmbeddedAppAssistantProvider decrypts the bundled config and routes requests through the OpenAI-compatible provider', async () => {
  const passphraseParts = ['paper-reader', 'assistant', 'built-in'];
  const fetchCalls: Array<{
    body: string;
    headers: Headers;
    url: string;
  }> = [];
  const provider = createEmbeddedAppAssistantProvider({
    encryptedConfig: createEncryptedConfig({
      apiKey: 'test-built-in-key',
      baseUrl: 'https://example.invalid/v1',
      model: 'gpt-5.4',
      passphraseParts,
      timeoutMs: 45_000,
    }),
    fetchImpl: async (input, init) => {
      fetchCalls.push({
        body: String(init?.body ?? ''),
        headers: new Headers(init?.headers),
        url: String(input),
      });

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Built-in translation output.',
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
    passphraseParts,
    retryDelayMs: 0,
  });

  const response = await provider.translateSelection({
    selectedText: 'compact vision-language architecture',
  });

  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0]?.url, 'https://example.invalid/v1/chat/completions');
  assert.equal(
    fetchCalls[0]?.headers.get('authorization'),
    'Bearer test-built-in-key',
  );
  assert.match(fetchCalls[0]?.body ?? '', /gpt-5\.4/);
  assert.deepEqual(response, {
    isMock: false,
    providerLabel: 'App API',
    status: 'ok',
    translatedText: 'Built-in translation output.',
    warnings: [],
  });
});

test('EmbeddedAppAssistantProvider retries transient upstream failures up to ten times before succeeding', async () => {
  const passphraseParts = ['paper-reader', 'assistant', 'built-in'];
  let callCount = 0;
  const provider = createEmbeddedAppAssistantProvider({
    encryptedConfig: createEncryptedConfig({
      apiKey: 'test-built-in-key',
      baseUrl: 'https://example.invalid/v1',
      model: 'gpt-5.4',
      passphraseParts,
      timeoutMs: 1,
    }),
    fetchImpl: async () => {
      callCount += 1;

      if (callCount < 10) {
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
                content: 'Recovered on the final retry.',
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
    passphraseParts,
    retryDelayMs: 0,
  });

  const response = await provider.askCurrentPaper({
    context: {
      abstractText: 'abstract',
      chunks: [],
      introductionText: 'intro',
      paperId: 'paper-1',
      title: 'Paper',
    },
    question: 'What is the motivation?',
  });

  assert.equal(callCount, 10);
  assert.equal(response.status, 'ok');
  assert.equal(response.answerText, 'Recovered on the final retry.');
});

test('EmbeddedAppAssistantProvider returns Failed after exhausting ten retry attempts and ignores a too-short bundled timeout', async () => {
  const passphraseParts = ['paper-reader', 'assistant', 'built-in'];
  let callCount = 0;
  const provider = createEmbeddedAppAssistantProvider({
    encryptedConfig: createEncryptedConfig({
      apiKey: 'test-built-in-key',
      baseUrl: 'https://example.invalid/v1',
      model: 'gpt-5.4',
      passphraseParts,
      timeoutMs: 1,
    }),
    fetchImpl: async () => {
      callCount += 1;
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });

      return new Response('temporary upstream failure', {
        status: 503,
        headers: {
          'content-type': 'text/plain',
        },
      });
    },
    passphraseParts,
    retryDelayMs: 0,
  });

  await assert.rejects(
    () =>
      provider.translateSelection({
        selectedText: 'compact vision-language architecture',
      }),
    /Failed\./i,
  );

  assert.equal(callCount, 10);
});
