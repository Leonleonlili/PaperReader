import assert from 'node:assert/strict';
import test from 'node:test';

import { groupTextItemsIntoLines } from '../../../../../src/main/services/paperParsing/groupTextItemsIntoLines';

test('groupTextItemsIntoLines joins same-line text items into a single line', () => {
  const lines = groupTextItemsIntoLines([
    {
      fontSize: 10,
      height: 10,
      itemIndex: 0,
      pageNumber: 1,
      text: 'Dense',
      width: 30,
      x: 40,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 1,
      pageNumber: 1,
      text: 'scene',
      width: 28,
      x: 75,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 2,
      pageNumber: 1,
      text: 'tokens',
      width: 35,
      x: 108,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 3,
      pageNumber: 1,
      text: 'appear',
      width: 40,
      x: 40,
      y: 116,
    },
  ]);

  assert.deepEqual(
    lines.map((line) => line.text),
    ['Dense scene tokens', 'appear'],
  );
});

test('groupTextItemsIntoLines keeps left-column lines before right-column lines', () => {
  const lines = groupTextItemsIntoLines([
    {
      fontSize: 10,
      height: 10,
      itemIndex: 0,
      pageNumber: 1,
      text: 'Left',
      width: 20,
      x: 40,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 1,
      pageNumber: 1,
      text: 'column',
      width: 35,
      x: 65,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 2,
      pageNumber: 1,
      text: 'Right',
      width: 25,
      x: 320,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 3,
      pageNumber: 1,
      text: 'column',
      width: 35,
      x: 350,
      y: 100,
    },
  ]);

  assert.deepEqual(
    lines.map((line) => line.text),
    ['Left column', 'Right column'],
  );
});

test('groupTextItemsIntoLines splits same-row text when a large horizontal gap suggests separate columns', () => {
  const lines = groupTextItemsIntoLines([
    {
      fontSize: 10,
      height: 10,
      itemIndex: 0,
      pageNumber: 1,
      text: 'Left',
      width: 24,
      x: 40,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 1,
      pageNumber: 1,
      text: 'Right',
      width: 30,
      x: 210,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 2,
      pageNumber: 1,
      text: 'Below',
      width: 35,
      x: 40,
      y: 116,
    },
  ]);

  assert.deepEqual(
    lines.map((line) => line.text),
    ['Left', 'Right', 'Below'],
  );
});

test('groupTextItemsIntoLines keeps left-column paragraphs ahead of right-column paragraphs even with bridge items between columns', () => {
  const lines = groupTextItemsIntoLines([
    {
      fontSize: 10,
      height: 10,
      itemIndex: 0,
      pageNumber: 1,
      text: 'Bridge',
      width: 24,
      x: 120,
      y: 40,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 1,
      pageNumber: 1,
      text: 'Items',
      width: 24,
      x: 160,
      y: 52,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 2,
      pageNumber: 1,
      text: 'Reduce',
      width: 30,
      x: 200,
      y: 64,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 3,
      pageNumber: 1,
      text: 'Gap',
      width: 20,
      x: 240,
      y: 76,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 4,
      pageNumber: 1,
      text: 'Left',
      width: 20,
      x: 40,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 5,
      pageNumber: 1,
      text: 'top',
      width: 18,
      x: 66,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 6,
      pageNumber: 1,
      text: 'Right',
      width: 26,
      x: 320,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 7,
      pageNumber: 1,
      text: 'top',
      width: 18,
      x: 352,
      y: 100,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 8,
      pageNumber: 1,
      text: 'Left',
      width: 20,
      x: 40,
      y: 112,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 9,
      pageNumber: 1,
      text: 'next',
      width: 20,
      x: 66,
      y: 112,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 10,
      pageNumber: 1,
      text: 'Right',
      width: 26,
      x: 320,
      y: 112,
    },
    {
      fontSize: 10,
      height: 10,
      itemIndex: 11,
      pageNumber: 1,
      text: 'next',
      width: 22,
      x: 352,
      y: 112,
    },
  ]);

  const lineTexts = lines.map((line) => line.text);

  assert.notEqual(lineTexts.indexOf('Left top'), -1);
  assert.notEqual(lineTexts.indexOf('Left next'), -1);
  assert.notEqual(lineTexts.indexOf('Right top'), -1);
  assert.notEqual(lineTexts.indexOf('Right next'), -1);
  assert.ok(lineTexts.indexOf('Left top') < lineTexts.indexOf('Right top'));
  assert.ok(lineTexts.indexOf('Left next') < lineTexts.indexOf('Right next'));
});
