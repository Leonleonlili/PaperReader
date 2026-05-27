import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

test('reader layout styles keep scrolling inside the reader document surface', () => {
  const cssPath = join(__dirname, '..', '..', '..', 'src', 'renderer', 'index.css');
  const css = readFileSync(cssPath, 'utf8');

  assert.match(css, /body\s*\{[\s\S]*overflow:\s*hidden;/i);
  assert.match(css, /\.shell\s*\{[\s\S]*display:\s*grid;/i);
  assert.match(
    css,
    /\.shell\s*\{[\s\S]*grid-template-rows:\s*auto minmax\(0,\s*1fr\);/i,
  );
  assert.match(css, /\.shell-toolbar\s*\{[\s\S]*justify-content:\s*flex-end;/i);
  assert.match(css, /\.workspace\s*\{[\s\S]*min-height:\s*0;/i);
  assert.match(css, /\.panel--reader \.panel__body\s*\{[\s\S]*overflow:\s*hidden;/i);
  assert.match(css, /\.reader-stage\s*\{[\s\S]*grid-template-rows:\s*auto minmax\(0,\s*1fr\);/i);
  assert.match(css, /\.reader-stage__canvas\s*\{[\s\S]*min-height:\s*0;/i);
  assert.match(css, /\.reader-stage__canvas\s*\{[\s\S]*overflow:\s*hidden;/i);
  assert.match(css, /\.reader-stage__document\s*\{[\s\S]*overflow:\s*auto;/i);
  assert.match(css, /\.reader-stage__document\s*\{[\s\S]*overscroll-behavior:\s*contain;/i);
  assert.match(css, /\.reader-body-layout\s*\{[\s\S]*--reader-assistant-dock-width:\s*360px;/i);
  assert.match(
    css,
    /\.reader-body-layout--assistant-open\s*\{[\s\S]*var\(--reader-assistant-resize-handle-width\)[\s\S]*var\(--reader-assistant-dock-width\);/i,
  );
  assert.match(css, /\.reader-assistant-resize-handle\s*\{[\s\S]*cursor:\s*col-resize;/i);
});

test('reader text-layer styles include PDF.js compatibility rules for precise selection boxes', () => {
  const cssPath = join(__dirname, '..', '..', '..', 'src', 'renderer', 'index.css');
  const css = readFileSync(cssPath, 'utf8');

  assert.match(css, /\.pdfjs-page__text-layer\s*\{[\s\S]*forced-color-adjust:\s*none;/i);
  assert.match(css, /\.pdfjs-page__text-layer\s*\{[\s\S]*opacity:\s*1;/i);
  assert.match(
    css,
    /\.pdfjs-page__text-layer\s*>\s*:not\(\.markedContent\),\s*\.pdfjs-page__text-layer\s+\.markedContent span:not\(\.markedContent\)\s*\{/i,
  );
  assert.match(css, /\.pdfjs-page__text-layer\s+\.markedContent\s*\{[\s\S]*display:\s*contents;/i);
});

test('library panel styles keep folder and paper names on one truncated line without horizontal scrolling', () => {
  const cssPath = join(__dirname, '..', '..', '..', 'src', 'renderer', 'index.css');
  const css = readFileSync(cssPath, 'utf8');

  assert.match(css, /\.panel--library \.panel__body--stack\s*\{[\s\S]*overflow-x:\s*hidden;/i);
  assert.match(css, /\.library-list__select-button\s*\{[\s\S]*min-width:\s*0;/i);
  assert.match(css, /\.library-list__row\s*\{[\s\S]*min-width:\s*0;/i);
  assert.match(css, /\.library-list__label-group\s*\{[\s\S]*flex:\s*1 1 auto;/i);
  assert.match(css, /\.library-list__title\s*\{[\s\S]*text-overflow:\s*ellipsis;/i);
  assert.match(css, /\.library-list__meta\s*\{[\s\S]*flex-shrink:\s*0;/i);
});
