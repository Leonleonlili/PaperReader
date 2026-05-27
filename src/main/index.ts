import type { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

import { app, BrowserWindow, protocol, safeStorage } from 'electron';

import { initializeDatabase } from './db/initializeDatabase';
import {
  getAppSettingsSnapshot,
  readAssistantApiKey,
  updateAssistantApiKey,
  updateAssistantSettings,
} from './db/manageAppSettings';
import { getAssistantPaperContext } from './db/getAssistantPaperContext';
import { requeueRecoverablePaperParseFailures } from './db/managePaperParsing';
import {
  rebuildPaperSearchProjection,
  recoverMissingSearchProjections,
} from './db/manageSearchDocuments';
import { registerAssistantIpc } from './ipc/registerAssistantIpc';
import { registerLibraryIpc } from './ipc/registerLibraryIpc';
import { registerPresentationIpc } from './ipc/registerPresentationIpc';
import { registerReaderIpc } from './ipc/registerReaderIpc';
import { registerReaderAnnotationIpc } from './ipc/registerReaderAnnotationIpc';
import { registerSearchIpc } from './ipc/registerSearchIpc';
import { registerSettingsIpc } from './ipc/registerSettingsIpc';
import { registerReaderPdfProtocol } from './protocol/registerReaderPdfProtocol';
import { registerSystemIpc } from './ipc/registerSystemIpc';
import { createAssistantService } from './services/assistant/AssistantService';
import { createEmbeddedAppAssistantProvider } from './services/assistant/providers/EmbeddedAppAssistantProvider';
import { createOpenAiCompatibleAssistantProvider } from './services/assistant/providers/OpenAiCompatibleAssistantProvider';
import { createPaperParsingService } from './services/paperParsing/PaperParsingService';
import { createPresentationJobStore } from './services/presentation/PresentationJobStore';
import { createPresentationPdfAssetExtractor } from './services/presentation/PresentationPdfAssetExtractor';
import { createPptMasterPresentationProvider } from './services/presentation/pptMaster/PptMasterPresentationProvider';
import { createPptMasterPresentationService } from './services/presentation/pptMaster/PptMasterPresentationService';
import { createPptMasterProcessRunner } from './services/presentation/pptMaster/PptMasterProcessRunner';
import { createPptMasterProjectService } from './services/presentation/pptMaster/PptMasterProjectService';
import { createPptMasterRuntimeResolver } from './services/presentation/pptMaster/PptMasterRuntime';
import { createPresentationSourceService } from './services/presentation/PresentationSourceService';
import { createLibrarySearchService } from './services/search/LibrarySearchService';
import { createMainWindow } from './windows/createMainWindow';
import { PAPER_READER_PROTOCOL_SCHEME } from '../shared/reader';

declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_WEBPACK_ENTRY: string;

if (require('electron-squirrel-startup')) {
  app.quit();
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: PAPER_READER_PROTOCOL_SCHEME,
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
    },
  },
]);

let mainDatabase: DatabaseSync | null = null;

const openMainWindow = (): BrowserWindow => {
  return createMainWindow({
    preloadEntry: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
    rendererEntry: MAIN_WINDOW_WEBPACK_ENTRY,
  });
};

const resolvePptMasterRootPath = (): string => {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'ppt-master');
  }

  return join(app.getAppPath(), '..', 'ppt-master');
};

const resolvePptMasterPythonRuntimePath = (): string => {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'ppt-master-runtime', 'win32-x64');
  }

  return join(app.getAppPath(), 'vendor', 'ppt-master-runtime', 'win32-x64');
};

const bootstrapApp = async (): Promise<void> => {
  const { database, paths } = initializeDatabase({
    userDataPath: app.getPath('userData'),
  });
  const assistantSecretCrypto = {
    decryptString: (value: Buffer) => safeStorage.decryptString(value),
    encryptString: (value: string) => safeStorage.encryptString(value),
    isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
  };
  const recoveredSearchProjections = recoverMissingSearchProjections(database);
  const searchService = createLibrarySearchService({ database });
  const presentationJobStore = createPresentationJobStore({ database });
  const presentationSourceService = createPresentationSourceService({ database });
  const assistantService = createAssistantService({
    getCurrentSettings: () =>
      getAppSettingsSnapshot(database, assistantSecretCrypto),
    getPaperContext: ({ paperId, question }) =>
      getAssistantPaperContext({
        database,
        paperId,
        question,
      }),
    providers: {
      appApi: createEmbeddedAppAssistantProvider(),
      myApi: createOpenAiCompatibleAssistantProvider({
        retryInvalidResponses: true,
      }),
    },
    readAssistantApiKey: () => readAssistantApiKey(database, assistantSecretCrypto),
  });
  const pptMasterProcessRunner = createPptMasterProcessRunner();
  const pptMasterRuntimeResolver = createPptMasterRuntimeResolver({
    commandRunner: ({ args, command }) =>
      pptMasterProcessRunner.run({ args, command, timeoutMs: 30_000 }),
    embeddedPythonRuntimePath: resolvePptMasterPythonRuntimePath(),
    pptMasterRootPath: resolvePptMasterRootPath(),
    pythonCandidates: [
      { args: ['-3.12', '--version'], command: 'py' },
      { args: ['--version'], command: 'python' },
      { args: ['--version'], command: 'python3' },
    ],
  });
  const pptMasterProjectService = createPptMasterProjectService({
    baseJobsPath: join(paths.cachePath, 'presentation-jobs'),
    processRunner: pptMasterProcessRunner,
    resolveRuntime: () => pptMasterRuntimeResolver.resolve(),
  });
  const presentationService = createPptMasterPresentationService({
    getCurrentSettings: () =>
      getAppSettingsSnapshot(database, assistantSecretCrypto),
    jobStore: presentationJobStore,
    pdfAssetExtractorFactory: ({ outputDirectory }) =>
      createPresentationPdfAssetExtractor({ outputDirectory }),
    presentationSourceService,
    projectService: pptMasterProjectService,
    provider: createPptMasterPresentationProvider({}),
    readAssistantApiKey: () =>
      readAssistantApiKey(database, assistantSecretCrypto),
  });
  const parsingService = createPaperParsingService({
    database,
    rebuildSearchProjection: (paperId) =>
      rebuildPaperSearchProjection(database, { paperId }),
  });
  const recoveredFailurePaperIds = requeueRecoverablePaperParseFailures(database);

  mainDatabase = database;
  console.info(`[database] initialized at ${paths.databaseFilePath}`);
  if (
    recoveredSearchProjections.rebuiltPaperIds.length > 0 ||
    recoveredSearchProjections.upsertedTitlePaperIds.length > 0
  ) {
    console.info(
      `[search] recovered ${recoveredSearchProjections.rebuiltPaperIds.length} parsed projections and ${recoveredSearchProjections.upsertedTitlePaperIds.length} title projections`,
    );
  }
  registerSystemIpc();
  registerSettingsIpc({
    settingsService: {
      getSnapshot: () => getAppSettingsSnapshot(database, assistantSecretCrypto),
      updateAssistantApiKey: (input) =>
        updateAssistantApiKey(
          database,
          assistantSecretCrypto,
          input,
        ),
      updateAssistantSettings: (input) =>
        updateAssistantSettings(
          database,
          input,
          assistantSecretCrypto,
        ),
    },
  });
  registerAssistantIpc({ assistantService });
  registerPresentationIpc({ presentationService });
  registerLibraryIpc({
    database,
    onImportedPapers: (paperIds) => parsingService.enqueueMany(paperIds),
    paths,
  });
  registerSearchIpc({ searchService });
  registerReaderIpc(database);
  registerReaderAnnotationIpc(database);
  registerReaderPdfProtocol(database);
  parsingService.enqueueMany(recoveredFailurePaperIds);
  void parsingService.recoverPending();
  openMainWindow();
};

app.on('ready', () => {
  void bootstrapApp().catch((error: unknown) => {
    console.error('[bootstrap] failed to initialize PaperReader', error);
    app.quit();
  });
});

app.on('before-quit', () => {
  if (mainDatabase !== null) {
    mainDatabase.close();
    mainDatabase = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    openMainWindow();
  }
});
