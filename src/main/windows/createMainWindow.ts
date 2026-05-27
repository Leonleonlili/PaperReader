import { BrowserWindow, type BrowserWindowConstructorOptions } from 'electron';

interface CreateMainWindowOptions {
  preloadEntry: string;
  rendererEntry: string;
}

export const createMainWindowOptions = ({
  preloadEntry,
}: Pick<CreateMainWindowOptions, 'preloadEntry'>): BrowserWindowConstructorOptions => {
  return {
    height: 760,
    width: 1200,
    minHeight: 640,
    minWidth: 960,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      plugins: true,
      preload: preloadEntry,
    },
  };
};

export const shouldOpenDevToolsOnStartup = (
  flag = process.env.PAPER_READER_OPEN_DEVTOOLS,
): boolean => flag === '1';

export const createMainWindow = ({
  preloadEntry,
  rendererEntry,
}: CreateMainWindowOptions): BrowserWindow => {
  const mainWindow = new BrowserWindow(
    createMainWindowOptions({
      preloadEntry,
    }),
  );

  void mainWindow.loadURL(rendererEntry);

  if (shouldOpenDevToolsOnStartup()) {
    mainWindow.webContents.openDevTools();
  }

  return mainWindow;
};
