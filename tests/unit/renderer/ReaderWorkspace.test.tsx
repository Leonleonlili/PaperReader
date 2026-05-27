import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';

import {
  ReaderWorkspace,
  type ReaderDocumentViewProps,
} from '../../../src/renderer/features/reader/ReaderWorkspace';
import type { ReaderAnnotationSnapshot } from '../../../src/shared/readerAnnotations';

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

test('ReaderWorkspace renders an empty state when no paper is selected', () => {
  const markup = renderToStaticMarkup(
    <ReaderWorkspace
      errorMessage={null}
      isLoading={false}
      paperId={null}
      paperTitle={null}
      pdfUrl={null}
    />,
  );

  assert.match(markup, /Select a paper from the Library to open its PDF/i);
});

test('ReaderWorkspace renders a loading state for the selected paper', () => {
  const markup = renderToStaticMarkup(
    <ReaderWorkspace
      errorMessage={null}
      isLoading={true}
      paperId="paper-1"
      paperTitle="Dense Scene Tokens"
      pdfUrl={null}
    />,
  );

  assert.match(markup, /Dense Scene Tokens/i);
  assert.match(markup, /Loading selected PDF/i);
});

test('ReaderWorkspace renders an inline PDF frame when a reader document is ready', () => {
  const markup = renderToStaticMarkup(
    <ReaderWorkspace
      errorMessage={null}
      isLoading={false}
      paperId="paper-1"
      paperTitle="Dense Scene Tokens"
      pdfUrl="blob:paper-reader/dense-scene-tokens"
    />,
  );

  assert.match(markup, /Dense Scene Tokens/i);
  assert.doesNotMatch(markup, /iframe/i);
  assert.match(markup, /reader-stage__document/i);
  assert.match(markup, /Zoom Out/i);
  assert.match(markup, /Zoom In/i);
  assert.match(markup, /Fit Width/i);
  assert.match(markup, /Reset Zoom/i);
  assert.match(markup, /100%/i);
  assert.match(markup, /Translate/i);
  assert.match(markup, /Ask/i);
  assert.match(markup, /Summary/i);
  assert.doesNotMatch(markup, /reader-stage__footer/i);
  assert.doesNotMatch(markup, /The Reader is now moving onto a real in-app PDF\.js document surface/i);
});

test('ReaderWorkspace opens all three Assistant edge drawers independently and renders folder summary results', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = () => {
    return <div className="reader-stage__document">Stub document</div>;
  };

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          DocumentViewComponent={DocumentViewStub}
          assistantConversationExchanges={[
            {
              answer: {
                citations: [
                  {
                    chunkIndex: 0,
                    excerpt: 'This should stay hidden in the drawer.',
                    pageNumber: 1,
                    sourceRefId: 'chunk-1',
                  },
                ],
                id: 'assistant-1',
                kind: 'assistant',
                providerLabel: 'My API',
                text: 'The paper studies a compact multimodal architecture.',
              },
              id: 'record-1',
              question: {
                id: 'user-1',
                kind: 'user',
                text: 'What is the motivation?',
              },
            },
          ]}
          assistantCurrentSelection={{
            pageNumber: 3,
            selectedText: 'compact vision-language architecture',
          }}
          assistantFolderName="Edge Folder"
          assistantFolderSummaryEntries={[
            {
              paperId: 'paper-2',
              paperTitle: 'Paper Two',
              skippedReason: null,
              status: 'completed',
              summaryText: 'Paper Two summary text.',
            },
          ]}
          assistantFolderSummaryErrorMessage={null}
          assistantFolderSummaryProgressLabel="Processed 1 / 1 papers"
          assistantIsSummarizingFolder={false}
          assistantQuestionDraft="What is the motivation?"
          assistantSelectionTranslationState={{
            errorMessage: null,
            isLoading: false,
            providerLabel: 'My API',
            translatedText: '紧凑的视觉语言架构',
          }}
          assistantWorkflowState="ready"
          errorMessage={null}
          isLoading={false}
          paperId="paper-1"
          paperTitle="Dense Scene Tokens"
          pdfUrl="paperreader://pdf/paper-1"
        />,
      );
    });

    const openTranslateButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Translate drawer"]',
    );
    const openConversationButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Ask drawer"]',
    );
    const openSummaryButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Summary drawer"]',
    );

    assert.ok(openTranslateButton);
    assert.ok(openConversationButton);
    assert.ok(openSummaryButton);

    await act(async () => {
      openTranslateButton.click();
      openConversationButton.click();
      openSummaryButton.click();
    });

    assert.match(rootElement.textContent ?? '', /Selected Text/i);
    assert.match(rootElement.textContent ?? '', /What is the motivation\?/i);
    assert.match(rootElement.textContent ?? '', /Folder Summary/i);
    assert.match(rootElement.textContent ?? '', /Edge Folder/i);
    assert.match(rootElement.textContent ?? '', /Paper Two summary text\./i);
    assert.match(
      rootElement.textContent ?? '',
      /The paper studies a compact multimodal architecture\./i,
    );
    assert.equal(
      rootElement.textContent?.includes('My API') ?? false,
      false,
    );
    assert.equal(
      rootElement.textContent?.includes('chunk-1') ?? false,
      false,
    );
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace renders an error state when the selected PDF cannot be loaded', () => {
  const markup = renderToStaticMarkup(
    <ReaderWorkspace
      errorMessage="ENOENT: no such file or directory"
      isLoading={false}
      paperId="paper-1"
      paperTitle="Dense Scene Tokens"
      pdfUrl={null}
    />,
  );

  assert.match(markup, /Dense Scene Tokens/i);
  assert.match(markup, /ENOENT: no such file or directory/i);
});

test('ReaderWorkspace changes zoom only for ctrl-wheel events inside the reader document area', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = ({
    onDocumentStateChange,
    zoomScale,
  }: ReaderDocumentViewProps) => {
    useEffect(() => {
      onDocumentStateChange({
        errorMessage: null,
        pageCount: 12,
        renderedPageCount: 12,
        status: 'ready',
      });
    }, [onDocumentStateChange]);

    return (
      <div
        className="reader-stage__document pdfjs-document"
        data-zoom-scale={zoomScale.toFixed(2)}
      >
        Stub document
      </div>
    );
  };

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          DocumentViewComponent={DocumentViewStub}
          errorMessage={null}
          isLoading={false}
          paperId="paper-1"
          paperTitle="Dense Scene Tokens"
          pdfUrl="paperreader://pdf/paper-1"
        />,
      );
    });

    assert.match(rootElement.innerHTML, /100%/i);

    const readerCanvas = rootElement.querySelector<HTMLElement>('.reader-stage__canvas');
    const documentSurface = rootElement.querySelector<HTMLElement>('.reader-stage__document');
    assert.ok(readerCanvas);
    assert.ok(documentSurface);

    const outsideWheelEvent = new dom.window.WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      deltaY: -100,
    });

    await act(async () => {
      readerCanvas.dispatchEvent(outsideWheelEvent);
    });

    assert.equal(outsideWheelEvent.defaultPrevented, false);
    assert.match(rootElement.innerHTML, /100%/i);

    const insideWheelEvent = new dom.window.WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      deltaY: -100,
    });

    await act(async () => {
      documentSurface.dispatchEvent(insideWheelEvent);
    });

    assert.equal(insideWheelEvent.defaultPrevented, true);
    assert.match(rootElement.innerHTML, /110%/i);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace forwards a search jump request to the document view', () => {
  const receivedJumpTargets: Array<{
    anchorText: string | null;
    chunkIndex: number | null;
    pageNumber: number;
    requestKey: number;
    sourceKind: 'title' | 'chunk';
    sourceRefId: string;
  }> = [];
  const DocumentViewStub = (
    props: ReaderDocumentViewProps & {
      jumpTarget?: {
        anchorText: string | null;
        chunkIndex: number | null;
        pageNumber: number;
        requestKey: number;
        sourceKind: 'title' | 'chunk';
        sourceRefId: string;
      } | null;
    },
  ) => {
    if (props.jumpTarget !== null && props.jumpTarget !== undefined) {
      receivedJumpTargets.push(props.jumpTarget);
    }

    return <div className="reader-stage__document">Stub</div>;
  };

  renderToStaticMarkup(
    <ReaderWorkspace
      DocumentViewComponent={
        DocumentViewStub as React.ComponentType<ReaderDocumentViewProps>
      }
      errorMessage={null}
      isLoading={false}
      jumpTarget={{
        anchorText: 'CIM support is explained in the coherence controller.',
        chunkIndex: 0,
        pageNumber: 4,
        requestKey: 1,
        sourceKind: 'chunk',
        sourceRefId: 'chunk-1',
        statusLabel: 'Matched paragraph on page 4',
      }}
      paperId="paper-1"
      paperTitle="Paper One"
      pdfUrl="paperreader://pdf/paper-1"
    />,
  );

  assert.deepEqual(receivedJumpTargets, [
    {
      anchorText: 'CIM support is explained in the coherence controller.',
      chunkIndex: 0,
      pageNumber: 4,
      requestKey: 1,
      sourceKind: 'chunk',
      sourceRefId: 'chunk-1',
    },
  ]);
});

test('ReaderWorkspace passes selection updates through to the document view component', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const selectionLog: Array<{
    pageNumber: number | null;
    selectedText: string;
  } | null> = [];

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = ({ onSelectionChange }: ReaderDocumentViewProps) => {
    useEffect(() => {
      onSelectionChange?.({
        pageNumber: 3,
        selectedText: 'compact vision-language architecture',
      });
    }, [onSelectionChange]);

    return <div>Document View Stub</div>;
  };

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          DocumentViewComponent={DocumentViewStub}
          errorMessage={null}
          isLoading={false}
          onSelectionChange={(selection) => {
            selectionLog.push(selection);
          }}
          paperId="paper-1"
          paperTitle="Paper One"
          pdfUrl="paperreader://pdf/paper-1"
        />,
      );
    });

    assert.deepEqual(selectionLog, [
      {
        pageNumber: 3,
        selectedText: 'compact vision-language architecture',
      },
    ]);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace renders previous and next match controls for active search hits', () => {
  let previousCount = 0;
  let nextCount = 0;

  const markup = renderToStaticMarkup(
    <ReaderWorkspace
      errorMessage={null}
      isLoading={false}
      jumpTarget={{
        anchorText: 'CIM support is explained in the coherence controller.',
        chunkIndex: 0,
        pageNumber: 4,
        requestKey: 1,
        sourceKind: 'chunk',
        sourceRefId: 'chunk-1',
        statusLabel: 'Matched paragraph on page 4',
      }}
      onNavigateToNextSearchHit={() => {
        nextCount += 1;
      }}
      onNavigateToPreviousSearchHit={() => {
        previousCount += 1;
      }}
      paperId="paper-1"
      paperTitle="Paper One"
      pdfUrl="paperreader://pdf/paper-1"
      searchHitNavigation={{
        currentIndex: 1,
        totalCount: 3,
      }}
    />,
  );

  assert.match(markup, /Previous Match/i);
  assert.match(markup, /Next Match/i);
  assert.match(markup, /Match 2 of 3/i);
  assert.equal(previousCount, 0);
  assert.equal(nextCount, 0);
});

test('ReaderWorkspace triggers previous and next match navigation from the toolbar', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  let previousCount = 0;
  let nextCount = 0;

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          errorMessage={null}
          isLoading={false}
          onNavigateToNextSearchHit={() => {
            nextCount += 1;
          }}
          onNavigateToPreviousSearchHit={() => {
            previousCount += 1;
          }}
          paperId="paper-1"
          paperTitle="Paper One"
          pdfUrl="paperreader://pdf/paper-1"
          searchHitNavigation={{
            currentIndex: 0,
            totalCount: 2,
          }}
        />,
      );
    });

    const previousButton = rootElement.querySelector<HTMLButtonElement>(
      'button[title="Previous Match"]',
    );
    const nextButton = rootElement.querySelector<HTMLButtonElement>(
      'button[title="Next Match"]',
    );

    assert.ok(previousButton);
    assert.ok(nextButton);

    await act(async () => {
      previousButton.dispatchEvent(
        new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }),
      );
      nextButton.dispatchEvent(
        new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }),
      );
    });

    assert.equal(previousCount, 1);
    assert.equal(nextCount, 1);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace opens and closes the right drawer without changing zoom text', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const sampleSnapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [],
        pageNumber: 1,
        textAnnotations: [
          {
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
        ],
      },
    ],
    paperId: 'paper-1',
  };
  const firstTextAnnotation = sampleSnapshot.pages[0]?.textAnnotations[0];
  assert.ok(firstTextAnnotation);
  const sampleItems = [
    {
      annotation: firstTextAnnotation,
      id: 'text-1',
      kind: 'text' as const,
      number: 1,
      pageNumber: 1,
      sortLeft: 0.2,
      sortTop: 0.3,
    },
  ];

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = ({
    onDocumentStateChange,
    zoomScale,
  }: ReaderDocumentViewProps) => {
    useEffect(() => {
      onDocumentStateChange?.({
        errorMessage: null,
        pageCount: 1,
        renderedPageCount: 1,
        status: 'ready',
      });
    }, [onDocumentStateChange]);

    return (
      <div
        className="reader-stage__document pdfjs-document"
        data-zoom-scale={zoomScale.toFixed(2)}
      >
        Stub document
      </div>
    );
  };
  const AnnotationStateHarness = () => {
    const [activeAnnotationId, setActiveAnnotationId] = React.useState<string | null>(null);

    return (
      <ReaderWorkspace
        DocumentViewComponent={DocumentViewStub}
        annotationStateOverride={{
          activeAnnotationId,
          drawerItem:
            activeAnnotationId === null
              ? null
              : sampleItems.find((item) => item.id === activeAnnotationId) ?? null,
          flatItems: sampleItems,
          isExportDisabled: false,
          isSavingNote: false,
          noteDraft: 'needs follow-up',
          onDeleteAnnotation: () => undefined,
          onNoteDraftChange: () => undefined,
          onSaveNote: () => undefined,
          onStartExport: () => undefined,
          onToggleAnnotationSelection: (annotationId) => {
            setActiveAnnotationId((currentValue) =>
              currentValue === annotationId ? null : annotationId,
            );
          },
          saveErrorMessage: null,
          snapshot: sampleSnapshot,
        }}
        errorMessage={null}
        isLoading={false}
        paperId="paper-1"
        paperTitle="Paper One"
        pdfUrl="paperreader://pdf/paper-1"
      />
    );
  };

  try {
    await act(async () => {
      root.render(<AnnotationStateHarness />);
    });

    assert.match(rootElement.textContent ?? '', /100%/i);
    assert.equal(rootElement.querySelector('.reader-annotation-drawer'), null);

    const firstAnnotation = rootElement.querySelector<HTMLButtonElement>(
      '.reader-annotation-panel__item',
    );
    assert.ok(firstAnnotation);

    await act(async () => {
      firstAnnotation.click();
    });

    assert.match(rootElement.textContent ?? '', /100%/i);
    assert.ok(rootElement.querySelector('.reader-annotation-drawer'));
    assert.ok(rootElement.querySelector('.panel--reader-drawer-open'));

    await act(async () => {
      firstAnnotation.click();
    });

    assert.match(rootElement.textContent ?? '', /100%/i);
    assert.equal(rootElement.querySelector('.reader-annotation-drawer'), null);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace lets the left panel and right drawer widths be resized by dragging their handles', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const sampleSnapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [],
        pageNumber: 1,
        textAnnotations: [
          {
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
        ],
      },
    ],
    paperId: 'paper-1',
  };
  const sampleAnnotation = sampleSnapshot.pages[0]?.textAnnotations[0];

  if (sampleAnnotation === undefined) {
    throw new Error('Missing sample annotation for resize test.');
  }

  const sampleItem = {
    annotation: sampleAnnotation,
    id: 'text-1',
    kind: 'text' as const,
    number: 1,
    pageNumber: 1,
    sortLeft: 0.2,
    sortTop: 0.3,
  };

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = ({
    onDocumentStateChange,
  }: ReaderDocumentViewProps) => {
    useEffect(() => {
      onDocumentStateChange?.({
        errorMessage: null,
        pageCount: 1,
        renderedPageCount: 1,
        status: 'ready',
      });
    }, [onDocumentStateChange]);

    return <div className="reader-stage__document">Stub document</div>;
  };

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          DocumentViewComponent={DocumentViewStub}
          annotationStateOverride={{
            activeAnnotationId: 'text-1',
            drawerItem: sampleItem,
            flatItems: [sampleItem],
            isExportDisabled: false,
            isSavingNote: false,
            noteDraft: 'needs follow-up',
            onDeleteAnnotation: () => undefined,
            onNoteDraftChange: () => undefined,
            onSaveNote: () => undefined,
            onStartExport: () => undefined,
            onToggleAnnotationSelection: () => undefined,
            saveErrorMessage: null,
            snapshot: sampleSnapshot,
          }}
          errorMessage={null}
          isLoading={false}
          paperId="paper-1"
          paperTitle="Paper One"
          pdfUrl="paperreader://pdf/paper-1"
        />,
      );
    });

    const layout = rootElement.querySelector<HTMLElement>('.reader-layout');
    const leftHandle = rootElement.querySelector<HTMLElement>(
      '[data-reader-resize-handle="left"]',
    );
    const rightHandle = rootElement.querySelector<HTMLElement>(
      '[data-reader-resize-handle="right"]',
    );
    assert.ok(layout);
    assert.ok(leftHandle);
    assert.ok(rightHandle);
    assert.equal(layout.style.getPropertyValue('--reader-left-panel-width').trim(), '260px');
    assert.equal(layout.style.getPropertyValue('--reader-right-drawer-width').trim(), '320px');

    await act(async () => {
      leftHandle.dispatchEvent(
        new dom.window.MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          clientX: 200,
        }),
      );
      await flushMicrotasks();
    });

    await act(async () => {
      dom.window.dispatchEvent(
        new dom.window.MouseEvent('mousemove', {
          bubbles: true,
          cancelable: true,
          clientX: 260,
        }),
      );
      dom.window.dispatchEvent(
        new dom.window.MouseEvent('mouseup', {
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    assert.equal(layout.style.getPropertyValue('--reader-left-panel-width').trim(), '320px');

    await act(async () => {
      rightHandle.dispatchEvent(
        new dom.window.MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          clientX: 700,
        }),
      );
      await flushMicrotasks();
    });

    await act(async () => {
      dom.window.dispatchEvent(
        new dom.window.MouseEvent('mousemove', {
          bubbles: true,
          cancelable: true,
          clientX: 660,
        }),
      );
      dom.window.dispatchEvent(
        new dom.window.MouseEvent('mouseup', {
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    assert.equal(layout.style.getPropertyValue('--reader-right-drawer-width').trim(), '360px');
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace lets the assistant dock width be resized when a drawer is open', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = ({
    onDocumentStateChange,
  }: ReaderDocumentViewProps) => {
    useEffect(() => {
      onDocumentStateChange?.({
        errorMessage: null,
        pageCount: 1,
        renderedPageCount: 1,
        status: 'ready',
      });
    }, [onDocumentStateChange]);

    return <div className="reader-stage__document">Stub document</div>;
  };

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          DocumentViewComponent={DocumentViewStub}
          errorMessage={null}
          isLoading={false}
          paperId="paper-1"
          paperTitle="Paper One"
          pdfUrl="paperreader://pdf/paper-1"
        />,
      );
    });

    const askToggle = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Ask drawer"]',
    );
    assert.ok(askToggle);

    await act(async () => {
      askToggle.click();
    });

    const bodyLayout = rootElement.querySelector<HTMLElement>('.reader-body-layout');
    const assistantHandle = rootElement.querySelector<HTMLElement>(
      '[data-reader-resize-handle="assistant"]',
    );
    assert.ok(bodyLayout);
    assert.ok(assistantHandle);
    assert.equal(
      bodyLayout.style.getPropertyValue('--reader-assistant-dock-width').trim(),
      '360px',
    );

    await act(async () => {
      assistantHandle.dispatchEvent(
        new dom.window.MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          clientX: 900,
        }),
      );
      await flushMicrotasks();
    });

    await act(async () => {
      dom.window.dispatchEvent(
        new dom.window.MouseEvent('mousemove', {
          bubbles: true,
          cancelable: true,
          clientX: 840,
        }),
      );
      dom.window.dispatchEvent(
        new dom.window.MouseEvent('mouseup', {
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    assert.equal(
      bodyLayout.style.getPropertyValue('--reader-assistant-dock-width').trim(),
      '420px',
    );
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace preserves note draft edits for the selected annotation', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const listSnapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [],
        pageNumber: 1,
        textAnnotations: [
          {
            color: '#f6e27a',
            createdAt: '2026-04-21T01:00:00.000Z',
            id: 'text-1',
            noteText: 'first note',
            pageNumber: 1,
            paperId: 'paper-1',
            rects: [{ height: 0.05, width: 0.2, x: 0.2, y: 0.3 }],
            selectedText: 'Key sentence',
            updatedAt: '2026-04-21T01:00:00.000Z',
          },
        ],
      },
    ],
    paperId: 'paper-1',
  };
  const savedNoteValues: string[] = [];
  const initialTextAnnotation = listSnapshot.pages[0]?.textAnnotations[0];

  assert.ok(initialTextAnnotation);

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: Object.assign(dom.window, {
        paperReader: {
          readerAnnotations: {
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            exportAnnotatedPdf: async () => ({
              canceled: false,
              filePath: 'paper-1.pdf',
              mode: 'note-column',
              skippedAnnotationCount: 0,
            }),
            listForPaper: async () => listSnapshot,
            updateInkAnnotationNote: async () => {
              throw new Error('Ink note update should not be called in this test.');
            },
            updateTextAnnotationNote: async ({
              noteText,
            }: {
              annotationId: string;
              noteText: string | null;
              paperId: string;
            }) => {
              savedNoteValues.push(noteText ?? '');

              return {
                ...initialTextAnnotation,
                noteText,
                updatedAt: '2026-04-21T02:00:00.000Z',
              };
            },
          },
        },
      }),
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = ({
    onDocumentStateChange,
  }: ReaderDocumentViewProps) => {
    useEffect(() => {
      onDocumentStateChange?.({
        errorMessage: null,
        pageCount: 1,
        renderedPageCount: 1,
        status: 'ready',
      });
    }, [onDocumentStateChange]);

    return <div className="reader-stage__document">Stub document</div>;
  };

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          DocumentViewComponent={DocumentViewStub}
          errorMessage={null}
          isLoading={false}
          paperId="paper-1"
          paperTitle="Paper One"
          pdfUrl="paperreader://pdf/paper-1"
        />,
      );

      await flushMicrotasks();
    });

    const annotationButton = rootElement.querySelector<HTMLButtonElement>(
      '.reader-annotation-panel__item',
    );
    assert.ok(annotationButton);

    await act(async () => {
      annotationButton.click();
      await flushMicrotasks();
    });

    const noteTextarea = rootElement.querySelector<HTMLTextAreaElement>(
      '.reader-annotation-drawer__textarea',
    );
    assert.ok(noteTextarea);
    assert.equal(noteTextarea.value, 'first note');

    await act(async () => {
      noteTextarea.value = 'updated note';
      noteTextarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      await flushMicrotasks();
    });

    assert.equal(noteTextarea.value, 'updated note');

    const saveButton = rootElement.querySelector<HTMLButtonElement>(
      'button[data-save-annotation-note]',
    );
    assert.ok(saveButton);

    await act(async () => {
      saveButton.click();
      await flushMicrotasks();
    });

    assert.deepEqual(savedNoteValues, ['updated note']);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace forwards the selected annotation as a focus target to the document view', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const focusedTargets: Array<{
    annotationId: string;
    kind: 'ink' | 'text';
    pageNumber: number;
    requestKey: number;
  }> = [];
  const sampleSnapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [],
        pageNumber: 1,
        textAnnotations: [
          {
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
        ],
      },
    ],
    paperId: 'paper-1',
  };
  const firstTextAnnotation = sampleSnapshot.pages[0]?.textAnnotations[0];
  assert.ok(firstTextAnnotation);
  const sampleItems = [
    {
      annotation: firstTextAnnotation,
      id: 'text-1',
      kind: 'text' as const,
      number: 1,
      pageNumber: 1,
      sortLeft: 0.2,
      sortTop: 0.3,
    },
  ];

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = ({
    focusedAnnotationTarget,
  }: ReaderDocumentViewProps) => {
    if (focusedAnnotationTarget !== null && focusedAnnotationTarget !== undefined) {
      focusedTargets.push(focusedAnnotationTarget);
    }

    return <div className="reader-stage__document">Stub document</div>;
  };
  const AnnotationStateHarness = () => {
    const [activeAnnotationId, setActiveAnnotationId] = React.useState<string | null>(null);

    return (
      <ReaderWorkspace
        DocumentViewComponent={DocumentViewStub}
        annotationStateOverride={{
          activeAnnotationId,
          drawerItem:
            activeAnnotationId === null
              ? null
              : sampleItems.find((item) => item.id === activeAnnotationId) ?? null,
          flatItems: sampleItems,
          isExportDisabled: false,
          isSavingNote: false,
          noteDraft: 'needs follow-up',
          onDeleteAnnotation: () => undefined,
          onNoteDraftChange: () => undefined,
          onSaveNote: () => undefined,
          onStartExport: () => undefined,
          onToggleAnnotationSelection: (annotationId) => {
            setActiveAnnotationId((currentValue) =>
              currentValue === annotationId ? null : annotationId,
            );
          },
          saveErrorMessage: null,
          snapshot: sampleSnapshot,
        }}
        errorMessage={null}
        isLoading={false}
        paperId="paper-1"
        paperTitle="Paper One"
        pdfUrl="paperreader://pdf/paper-1"
      />
    );
  };

  try {
    await act(async () => {
      root.render(<AnnotationStateHarness />);
    });

    const firstAnnotation = rootElement.querySelector<HTMLButtonElement>(
      '.reader-annotation-panel__item',
    );
    assert.ok(firstAnnotation);

    await act(async () => {
      firstAnnotation.click();
    });

    assert.deepEqual(focusedTargets.at(-1), {
      annotationId: 'text-1',
      kind: 'text',
      pageNumber: 1,
      requestKey: 1,
    });
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace disables export when there are no annotations', () => {
  const markup = renderToStaticMarkup(
    <ReaderWorkspace
      annotationStateOverride={{
        activeAnnotationId: null,
        drawerItem: null,
        flatItems: [],
        isExportDisabled: false,
        isSavingNote: false,
        noteDraft: '',
        onDeleteAnnotation: () => undefined,
        onNoteDraftChange: () => undefined,
        onSaveNote: () => undefined,
        onStartExport: () => undefined,
        onToggleAnnotationSelection: () => undefined,
        saveErrorMessage: null,
        snapshot: {
          pages: [],
          paperId: 'paper-1',
        },
      }}
      errorMessage={null}
      isLoading={false}
      paperId="paper-1"
      paperTitle="Paper One"
      pdfUrl="paperreader://pdf/paper-1"
    />,
  );

  assert.match(markup, /Export Annotated PDF/i);
  assert.match(markup, /disabled/i);
});

test('ReaderWorkspace opens the export dialog and submits note-column by default', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const exportedModes: string[] = [];
  const sampleSnapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [],
        pageNumber: 1,
        textAnnotations: [
          {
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
        ],
      },
    ],
    paperId: 'paper-1',
  };
  const firstTextAnnotation = sampleSnapshot.pages[0]?.textAnnotations[0];
  assert.ok(firstTextAnnotation);
  const sampleItems = [
    {
      annotation: firstTextAnnotation,
      id: 'text-1',
      kind: 'text' as const,
      number: 1,
      pageNumber: 1,
      sortLeft: 0.2,
      sortTop: 0.3,
    },
  ];

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = () => <div className="reader-stage__document">Stub document</div>;

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          DocumentViewComponent={DocumentViewStub}
          annotationStateOverride={{
            activeAnnotationId: null,
            drawerItem: null,
            flatItems: sampleItems,
            isExportDisabled: false,
            isSavingNote: false,
            noteDraft: '',
            onDeleteAnnotation: () => undefined,
            onExportAnnotatedPdf: async (mode) => {
              exportedModes.push(mode);
            },
            onNoteDraftChange: () => undefined,
            onSaveNote: () => undefined,
            onStartExport: () => undefined,
            onToggleAnnotationSelection: () => undefined,
            saveErrorMessage: null,
            snapshot: sampleSnapshot,
          }}
          errorMessage={null}
          isLoading={false}
          paperId="paper-1"
          paperTitle="Paper One"
          pdfUrl="paperreader://pdf/paper-1"
        />,
      );
    });

    const exportButton = rootElement.querySelector<HTMLButtonElement>(
      '.reader-annotation-panel__export-button',
    );
    assert.ok(exportButton);

    await act(async () => {
      exportButton.click();
    });

    const confirmButton = rootElement.querySelector<HTMLButtonElement>(
      'button[data-confirm-export]',
    );
    assert.ok(confirmButton);

    await act(async () => {
      confirmButton.click();
    });

    assert.deepEqual(exportedModes, ['note-column']);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('ReaderWorkspace collapses and re-expands the annotation panel', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const sampleSnapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [],
        pageNumber: 1,
        textAnnotations: [
          {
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
        ],
      },
    ],
    paperId: 'paper-1',
  };
  const firstTextAnnotation = sampleSnapshot.pages[0]?.textAnnotations[0];
  assert.ok(firstTextAnnotation);
  const sampleItems = [
    {
      annotation: firstTextAnnotation,
      id: 'text-1',
      kind: 'text' as const,
      number: 1,
      pageNumber: 1,
      sortLeft: 0.2,
      sortTop: 0.3,
    },
  ];

  Object.defineProperties(globalThis, {
    document: {
      configurable: true,
      value: dom.window.document,
    },
    navigator: {
      configurable: true,
      value: dom.window.navigator,
    },
    window: {
      configurable: true,
      value: dom.window,
    },
    IS_REACT_ACT_ENVIRONMENT: {
      configurable: true,
      value: true,
    },
  });

  assert.ok(rootElement);
  const root = createRoot(rootElement);
  const DocumentViewStub = () => <div className="reader-stage__document">Stub document</div>;

  try {
    await act(async () => {
      root.render(
        <ReaderWorkspace
          DocumentViewComponent={DocumentViewStub}
          annotationStateOverride={{
            activeAnnotationId: null,
            drawerItem: null,
            flatItems: sampleItems,
            isExportDisabled: false,
            isSavingNote: false,
            noteDraft: '',
            onDeleteAnnotation: () => undefined,
            onNoteDraftChange: () => undefined,
            onSaveNote: () => undefined,
            onStartExport: () => undefined,
            onToggleAnnotationSelection: () => undefined,
            saveErrorMessage: null,
            snapshot: sampleSnapshot,
          }}
          errorMessage={null}
          isLoading={false}
          paperId="paper-1"
          paperTitle="Paper One"
          pdfUrl="paperreader://pdf/paper-1"
        />,
      );
    });

    const collapseButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Collapse annotation panel"]',
    );
    assert.ok(collapseButton);
    assert.ok(rootElement.querySelector('.reader-annotation-panel'));

    await act(async () => {
      collapseButton.click();
    });

    assert.equal(rootElement.querySelector('.reader-annotation-panel'), null);
    assert.equal(
      rootElement.querySelector('[data-reader-resize-handle="left"]'),
      null,
    );
    assert.ok(rootElement.querySelector('[data-reader-annotation-rail]'));

    const expandButton = rootElement.querySelector<HTMLButtonElement>(
      'button[aria-label="Expand Annotations"]',
    );
    assert.ok(expandButton);

    await act(async () => {
      expandButton.click();
    });

    assert.ok(rootElement.querySelector('.reader-annotation-panel'));
    assert.ok(rootElement.querySelector('[data-reader-resize-handle="left"]'));
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();

    if (originalWindowDescriptor === undefined) {
      delete (globalThis as { window?: Window }).window;
    } else {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    }

    if (originalDocumentDescriptor === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    }

    if (originalNavigatorDescriptor === undefined) {
      delete (globalThis as { navigator?: Navigator }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});
