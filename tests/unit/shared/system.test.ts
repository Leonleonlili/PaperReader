import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PAPER_READER_APP_NAME,
  SYSTEM_PING_CHANNEL,
  createSystemPingResponse,
} from '../../../src/shared/system';

test('createSystemPingResponse returns the main process heartbeat payload', () => {
  assert.equal(SYSTEM_PING_CHANNEL, 'system:ping');
  assert.deepEqual(createSystemPingResponse(), {
    appName: PAPER_READER_APP_NAME,
    message: 'pong from main process',
  });
});
