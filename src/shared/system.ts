export const PAPER_READER_APP_NAME = 'PaperReader';
export const SYSTEM_PING_CHANNEL = 'system:ping';

export interface SystemPingResponse {
  appName: string;
  message: string;
}

export const createSystemPingResponse = (): SystemPingResponse => {
  return {
    appName: PAPER_READER_APP_NAME,
    message: 'pong from main process',
  };
};
