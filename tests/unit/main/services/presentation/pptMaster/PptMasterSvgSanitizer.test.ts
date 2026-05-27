import assert from 'node:assert/strict';
import test from 'node:test';

import { sanitizePptMasterSvgForQualityCheck } from '../../../../../../src/main/services/presentation/pptMaster/PptMasterSvgSanitizer';

test('sanitizePptMasterSvgForQualityCheck moves forbidden group opacity onto children', () => {
  const result = sanitizePptMasterSvgForQualityCheck(
    '<svg><g opacity="0.28"><path d="M0 0"/><circle cx="1" cy="1" opacity="0.5"/></g></svg>',
  );

  assert.doesNotMatch(result, /<g[^>]*\bopacity=/);
  assert.match(result, /<path opacity="0\.28" d="M0 0"\/>/);
  assert.match(result, /<circle cx="1" cy="1" opacity="0\.5"\/>/);
});

test('sanitizePptMasterSvgForQualityCheck handles repeated nested group opacity', () => {
  const result = sanitizePptMasterSvgForQualityCheck(
    '<svg><g opacity="0.4"><g opacity="0.2"><rect x="0" y="0"/></g><text x="0" y="0">A</text></g></svg>',
  );

  assert.doesNotMatch(result, /<g[^>]*\bopacity=/);
  assert.match(result, /<rect opacity="0\.2" x="0" y="0"\/>/);
  assert.match(result, /<text x="0" y="0">A<\/text>/);
});
