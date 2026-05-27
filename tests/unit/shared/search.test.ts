import assert from 'node:assert/strict';
import test from 'node:test';

import { deriveSearchAnchorText } from '../../../src/shared/search';

test('deriveSearchAnchorText prefers the marked contiguous snippet over the full stored chunk', () => {
  const anchorText = deriveSearchAnchorText({
    fallbackText:
      'dynamic KV growth, respectively. detected SoftMax unit (OD-SFU) is implemented for fully pipelined improves the CIM utilization by 1.17×–13× for LoRA and 1.3×–8× for is eliminated; By introducing a post-rescaling method, an overflow- underutilization in X×WU',
    snippetText:
      '... <mark>overflow</mark>-detected SoftMax unit (OD-SFU) is implemented for fully pipelined ...',
    sourceKind: 'chunk',
  });

  assert.equal(
    anchorText,
    'overflow-detected SoftMax unit (OD-SFU) is implemented for fully pipelined',
  );
});

test('deriveSearchAnchorText falls back to the stored chunk text when no usable snippet exists', () => {
  const anchorText = deriveSearchAnchorText({
    fallbackText: 'The coherence controller reduces stalls.',
    snippetText: '',
    sourceKind: 'chunk',
  });

  assert.equal(anchorText, 'The coherence controller reduces stalls.');
});

test('deriveSearchAnchorText keeps title hits without a paragraph anchor', () => {
  const anchorText = deriveSearchAnchorText({
    fallbackText: 'Composable CIM Controllers',
    snippetText: '<mark>CIM</mark> Controllers',
    sourceKind: 'title',
  });

  assert.equal(anchorText, null);
});
