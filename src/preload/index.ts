import { contextBridge, ipcRenderer } from 'electron';

import { createPaperReaderApi } from './createPaperReaderApi';

const paperReaderApi = createPaperReaderApi((channel, ...args) =>
  ipcRenderer.invoke(channel, ...args),
);

contextBridge.exposeInMainWorld('paperReader', paperReaderApi);
