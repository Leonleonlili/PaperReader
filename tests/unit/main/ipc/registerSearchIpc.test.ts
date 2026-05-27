import assert from 'node:assert/strict';
import test from 'node:test';

import { SEARCH_QUERY_CHANNEL, type SearchQueryInput } from '../../../../src/shared/search';

test('registerSearchIpc removes the old handler and routes queries to the search service', async () => {
  const removedChannels: string[] = [];
  const registeredHandlers = new Map<string, (...args: unknown[]) => unknown>();

  const { registerSearchIpc } = await import(
    '../../../../src/main/ipc/registerSearchIpc'
  );
  const routedInputs: SearchQueryInput[] = [];
  const expectedResult = {
    effectiveScope: 'all-papers' as const,
    paperGroups: [],
    query: 'scheduler',
    status: 'ok' as const,
  };

  registerSearchIpc({
    ipcMainModule: {
      handle: (channel, handler) => {
        registeredHandlers.set(channel, handler);
      },
      removeHandler: (channel) => {
        removedChannels.push(channel);
      },
    },
    searchService: {
      query: (input: SearchQueryInput) => {
        routedInputs.push(input);
        return expectedResult;
      },
    },
  });

  const handler = registeredHandlers.get(SEARCH_QUERY_CHANNEL);

  assert.deepEqual(removedChannels, [SEARCH_QUERY_CHANNEL]);
  assert.ok(handler);

  const input: SearchQueryInput = {
    currentFolderId: null,
    currentPaperId: null,
    folderId: null,
    limitHitsPerPaper: 3,
    limitPaperGroups: 10,
    query: 'scheduler',
    scope: 'all-papers',
  };
  const result = await handler?.({}, input);

  assert.deepEqual(routedInputs, [input]);
  assert.deepEqual(result, expectedResult);
});
