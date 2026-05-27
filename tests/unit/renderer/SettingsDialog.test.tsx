import assert from 'node:assert/strict';
import test from 'node:test';

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { SettingsDialog } from '../../../src/renderer/features/settings/SettingsDialog';

test('SettingsDialog renders the Assistant section and source choices', () => {
  const markup = renderToStaticMarkup(
    <SettingsDialog
      activeSection="assistant"
      assistantApiKeyDraft=""
      draftAssistantSettings={{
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
      }}
      isOpen={true}
      isSaving={false}
      onAssistantApiKeyChange={() => undefined}
      onAssistantDraftChange={() => undefined}
      onClose={() => undefined}
      onSave={() => undefined}
      saveErrorMessage={null}
    />,
  );

  assert.match(markup, /Settings/i);
  assert.match(markup, /Assistant/i);
  assert.match(markup, /App API/i);
  assert.match(markup, /My API/i);
  assert.match(markup, /built-in/i);
  assert.doesNotMatch(markup, /demo/i);
});
