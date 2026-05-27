import { ipcMain } from 'electron';

import type { SearchQueryInput, SearchQueryResult } from '../../shared/search';
import { SEARCH_QUERY_CHANNEL } from '../../shared/search';

interface SearchQueryService {
  query: (
    input: SearchQueryInput,
  ) => Promise<SearchQueryResult> | SearchQueryResult;
}

interface SearchIpcMainModule {
  handle: (
    channel: string,
    listener: (
      event: unknown,
      input: SearchQueryInput,
    ) => Promise<SearchQueryResult> | SearchQueryResult,
  ) => void;
  removeHandler: (channel: string) => void;
}

export const registerSearchIpc = ({
  ipcMainModule = ipcMain,
  searchService,
}: {
  ipcMainModule?: SearchIpcMainModule;
  searchService: SearchQueryService;
}): void => {
  ipcMainModule.removeHandler(SEARCH_QUERY_CHANNEL);
  ipcMainModule.handle(
    SEARCH_QUERY_CHANNEL,
    async (_, input: SearchQueryInput) => searchService.query(input),
  );
};
