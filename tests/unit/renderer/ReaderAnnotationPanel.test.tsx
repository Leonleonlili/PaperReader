import assert from 'node:assert/strict';
import test from 'node:test';

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { ReaderAnnotationPanel } from '../../../src/renderer/features/reader/ReaderAnnotationPanel';

test('ReaderAnnotationPanel renders mixed text and ink items in numbered order', () => {
  const markup = renderToStaticMarkup(
    <ReaderAnnotationPanel
      activeAnnotationId={null}
      isExportDisabled={false}
      items={[
        {
          annotation: {
            color: '#f6e27a',
            createdAt: '2026-04-21T01:00:00.000Z',
            id: 'text-1',
            noteText: 'needs follow-up',
            pageNumber: 1,
            paperId: 'paper-1',
            rects: [{ height: 0.05, width: 0.2, x: 0.2, y: 0.3 }],
            selectedText: 'Key sentence',
            updatedAt: '2026-04-21T01:00:00.000Z',
          },
          id: 'text-1',
          kind: 'text' as const,
          number: 1,
          pageNumber: 1,
          sortLeft: 0.2,
          sortTop: 0.3,
        },
        {
          annotation: {
            color: '#2b6cb0',
            createdAt: '2026-04-21T01:01:00.000Z',
            id: 'ink-1',
            noteText: 'circle the figure',
            pageNumber: 2,
            paperId: 'paper-1',
            points: [
              { x: 0.2, y: 0.2 },
              { x: 0.4, y: 0.4 },
            ],
            strokeWidth: 4,
            updatedAt: '2026-04-21T01:01:00.000Z',
          },
          id: 'ink-1',
          kind: 'ink' as const,
          number: 2,
          pageNumber: 2,
          sortLeft: 0.2,
          sortTop: 0.2,
        },
      ]}
      onCollapse={() => undefined}
      onDeleteAnnotation={() => undefined}
      onSelectAnnotation={() => undefined}
      onStartExport={() => undefined}
      paperTitle="Paper One"
    />,
  );

  assert.match(markup, /Paper One/i);
  assert.match(markup, /Export Annotated PDF/i);
  assert.match(markup, /#1/i);
  assert.match(markup, /Text Highlight/i);
  assert.match(markup, /Key sentence/i);
  assert.match(markup, /needs follow-up/i);
  assert.match(markup, /#2/i);
  assert.match(markup, /Ink Annotation/i);
  assert.match(markup, /circle the figure/i);
});

test('ReaderAnnotationPanel truncates long text previews and reflects text annotation styles', () => {
  const markup = renderToStaticMarkup(
    <ReaderAnnotationPanel
      activeAnnotationId="text-1"
      isExportDisabled={false}
      items={[
        {
          annotation: {
            color: '#f4b6c2',
            createdAt: '2026-04-21T01:00:00.000Z',
            id: 'text-1',
            noteText:
              'This note keeps going far beyond the compact card height that the left annotation list should allow before it trims the content down.',
            pageNumber: 1,
            paperId: 'paper-1',
            presentationStyle: 'squiggle',
            rects: [{ height: 0.05, width: 0.2, x: 0.2, y: 0.3 }],
            selectedText:
              'This selected excerpt is intentionally very long so the panel preview has to clamp it and append an ellipsis instead of stretching the sidebar card indefinitely.',
            updatedAt: '2026-04-21T01:00:00.000Z',
          },
          id: 'text-1',
          kind: 'text' as const,
          number: 1,
          pageNumber: 1,
          sortLeft: 0.2,
          sortTop: 0.3,
        },
      ]}
      onCollapse={() => undefined}
      onDeleteAnnotation={() => undefined}
      onSelectAnnotation={() => undefined}
      onStartExport={() => undefined}
      paperTitle="Paper One"
    />,
  );

  assert.match(markup, /Text Wavy Underline/i);
  assert.match(markup, /\.\.\./);
});
