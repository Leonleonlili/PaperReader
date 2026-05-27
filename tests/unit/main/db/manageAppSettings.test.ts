import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';
import {
  getAppSettingsSnapshot,
  readAssistantApiKey,
  updateAssistantApiKey,
  updateAssistantSettings,
} from '../../../../src/main/db/manageAppSettings';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-settings-'));
};

test('getAppSettingsSnapshot returns the default Assistant settings shape', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    const snapshot = getAppSettingsSnapshot(database, {
      isEncryptionAvailable: () => true,
    });

    assert.deepEqual(snapshot, {
      assistant: {
        appApi: {
          displayName: 'PaperReader App API',
          isAvailable: true,
          mockMode: false,
        },
        enabledSource: 'unset',
        hasCompletedOnboarding: false,
        myApi: {
          baseUrl: '',
          model: '',
          timeoutMs: 30000,
        },
        secretStatus: {
          hasApiKey: false,
          storageKind: 'safe-storage',
        },
      },
    });
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('updateAssistantSettings and updateAssistantApiKey persist Assistant configuration and encrypted API-key state', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    const settingsSnapshot = updateAssistantSettings(database, {
      enabledSource: 'my-api',
      hasCompletedOnboarding: true,
      myApi: {
        baseUrl: ' https://example.invalid/v1 ',
        model: ' gpt-4.1-mini ',
        timeoutMs: 45000,
      },
    });

    assert.equal(settingsSnapshot.assistant.enabledSource, 'my-api');
    assert.equal(
      settingsSnapshot.assistant.myApi.baseUrl,
      'https://example.invalid/v1',
    );
    assert.equal(settingsSnapshot.assistant.myApi.model, 'gpt-4.1-mini');
    assert.equal(settingsSnapshot.assistant.myApi.timeoutMs, 45000);

    const snapshot = updateAssistantApiKey(
      database,
      {
        decryptString: (value: Buffer) => value.toString('utf8'),
        encryptString: (value: string) =>
          Buffer.from(value.split('').reverse().join(''), 'utf8'),
        isEncryptionAvailable: () => true,
      },
      {
        apiKey: 'sk-example',
      },
    );

    const storedSecretRow = database
      .prepare(
        `
          SELECT value_json AS valueJson
          FROM app_settings
          WHERE key = 'assistant.myApi.apiKey'
        `,
      )
      .get() as { valueJson: string } | undefined;

    assert.equal(snapshot.assistant.secretStatus.hasApiKey, true);
    assert.ok(storedSecretRow);
    assert.doesNotMatch(storedSecretRow.valueJson, /sk-example/);
    assert.equal(
      readAssistantApiKey(database, {
        decryptString: (value: Buffer) =>
          value
            .toString('utf8')
            .split('')
            .reverse()
            .join(''),
        encryptString: (value: string) => Buffer.from(value, 'utf8'),
        isEncryptionAvailable: () => true,
      }),
      'sk-example',
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('getAppSettingsSnapshot reports unavailable secure storage and updateAssistantApiKey rejects writes', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));

    const snapshot = getAppSettingsSnapshot(database, {
      isEncryptionAvailable: () => false,
    });

    assert.deepEqual(snapshot.assistant.secretStatus, {
      hasApiKey: false,
      storageKind: 'unavailable',
    });
    assert.throws(
      () =>
        updateAssistantApiKey(
          database!,
          {
            decryptString: (value: Buffer) => value.toString('utf8'),
            encryptString: (value: string) => Buffer.from(value, 'utf8'),
            isEncryptionAvailable: () => false,
          },
          {
            apiKey: 'sk-example',
          },
        ),
      /secure storage is unavailable/i,
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
