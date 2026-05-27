import { ipcMain } from 'electron';

import {
  SYSTEM_PING_CHANNEL,
  createSystemPingResponse,
} from '../../shared/system';

export const registerSystemIpc = (): void => {
  ipcMain.removeHandler(SYSTEM_PING_CHANNEL);
  ipcMain.handle(SYSTEM_PING_CHANNEL, async () => createSystemPingResponse());
};
