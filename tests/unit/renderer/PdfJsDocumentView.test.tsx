import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

import { PdfJsDocumentView } from '../../../src/renderer/features/reader/pdfjs/PdfJsDocumentView';
import type {
  ReaderAnnotationSnapshot,
  ReaderInkAnnotationRecord,
  ReaderTextAnnotationRecord,
} from '../../../src/shared/readerAnnotations';

interface FakeTextLayerParameters {
  container: HTMLElement;
  textContentSource: {
    items: Array<{
      str?: string;
    }>;
  };
}

class FakeTextLayer {
  readonly container: HTMLElement;

  readonly textContentSource: FakeTextLayerParameters['textContentSource'];

  constructor({ container, textContentSource }: FakeTextLayerParameters) {
    this.container = container;
    this.textContentSource = textContentSource;
  }

  async render(): Promise<void> {
    this.textContentSource.items.forEach((item) => {
      if ((item.str ?? '').length === 0) {
        return;
      }

      const textRun = this.container.ownerDocument.createElement('span');
      textRun.textContent = item.str ?? '';
      this.container.append(textRun);
    });
  }

  cancel(): void {
    return undefined;
  }
}

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

const createCanvasContextStub = (): CanvasRenderingContext2D => {
  return {
    clearRect: () => undefined,
    fillRect: () => undefined,
    setTransform: () => undefined,
  } as unknown as CanvasRenderingContext2D;
};

const createFakePdfJsModule = ({
  pageItemsByNumber,
}: {
  pageItemsByNumber?: Record<
    number,
    Array<{
      height: number;
      str: string;
      transform: number[];
      width: number;
    }>
  >;
} = {}) => {
  const viewportScaleCalls: number[] = [];

  return {
    TextLayer: FakeTextLayer,
    getDocument: () => ({
        promise: Promise.resolve({
          numPages: 2,
          getPage: async (pageNumber: number) => ({
            getTextContent: async () => ({
              items:
                pageItemsByNumber?.[pageNumber] ?? [
                  {
                    height: 12,
                    str: 'Fake text layer',
                    transform: [12, 0, 0, 12, 40, 80],
                    width: 100,
                  },
                ],
              styles: {},
            }),
            getViewport: ({ scale }: { scale: number }) => {
            viewportScaleCalls.push(scale);

            return {
              height: 800 * scale,
              width: 600 * scale,
            };
          },
          render: () => ({
            promise: Promise.resolve(),
          }),
        }),
      }),
    }),
    viewportScaleCalls,
  };
};

test('PdfJsDocumentView renders a vertically stacked multi-page container and reports render progress', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const rootElement = dom.window.document.getElementById('root');
  const stateSnapshots: Array<string> = [];
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();
  dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-1"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          onDocumentStateChange={(state) => {
            stateSnapshots.push(`${state.status}:${state.renderedPageCount}/${state.pageCount}`);
          }}
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const pageNodes = rootElement.querySelectorAll('.pdfjs-page');

    assert.equal(pageNodes.length, 2);
    assert.match(rootElement.innerHTML, /Fake text layer/i);
    assert.ok(stateSnapshots.includes('loading:0/0'));
    assert.ok(stateSnapshots.includes('rendering:0/2'));
    assert.ok(stateSnapshots.includes('ready:2/2'));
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView publishes pending text selection changes', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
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
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();
  dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-selection"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          onSelectionChange={(selection) => {
            selectionLog.push(selection);
          }}
          paperId="paper-selection"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 112,
              height: 24,
              left: 60,
              right: 240,
              top: 88,
              width: 180,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'compact vision-language architecture',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    assert.ok(selectionLog.length >= 1);
    assert.deepEqual(selectionLog.at(-1), {
      pageNumber: 1,
      selectedText: 'compact vision-language architecture',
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView rerenders pages on zoom changes and computes a fit-width scale from the document container', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const fakePdfJsModule = createFakePdfJsModule();
  let fitWidthScale: number | null = null;
  const fitWidthScaleRequests: number[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-1"
          fitWidthRequestKey={0}
          loadPdfJsModule={async () => fakePdfJsModule}
          onFitWidthScaleRequest={(scale) => {
            fitWidthScale = scale;
            fitWidthScaleRequests.push(scale);
          }}
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const initialSurface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    assert.ok(initialSurface);
    assert.match(initialSurface.getAttribute('style') ?? '', /width:\s?600px/i);

    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-1"
          fitWidthRequestKey={0}
          loadPdfJsModule={async () => fakePdfJsModule}
          onFitWidthScaleRequest={(scale) => {
            fitWidthScale = scale;
            fitWidthScaleRequests.push(scale);
          }}
          zoomScale={1.5}
        />,
      );

      await flushMicrotasks();
    });

    const zoomedSurface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    assert.ok(zoomedSurface);
    assert.match(zoomedSurface.getAttribute('style') ?? '', /width:\s?900px/i);
    assert.match(zoomedSurface.getAttribute('style') ?? '', /--scale-factor:\s?1\.5/i);
    assert.match(zoomedSurface.getAttribute('style') ?? '', /--user-unit:\s?1/i);
    assert.match(
      zoomedSurface.getAttribute('style') ?? '',
      /--total-scale-factor:\s?calc\(var\(--scale-factor\)\s\*\svar\(--user-unit\)\)/i,
    );

    const documentNode = rootElement.querySelector<HTMLElement>('.reader-stage__document');
    assert.ok(documentNode);
    Object.defineProperty(documentNode, 'clientWidth', {
      configurable: true,
      value: 1200,
    });

    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-1"
          fitWidthRequestKey={1}
          loadPdfJsModule={async () => fakePdfJsModule}
          onFitWidthScaleRequest={(scale) => {
            fitWidthScale = scale;
            fitWidthScaleRequests.push(scale);
          }}
          zoomScale={1.5}
        />,
      );

      await flushMicrotasks();
    });

    assert.equal(fitWidthScale, 2);

    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-1"
          fitWidthRequestKey={1}
          loadPdfJsModule={async () => fakePdfJsModule}
          onFitWidthScaleRequest={(scale) => {
            fitWidthScale = scale;
            fitWidthScaleRequests.push(scale);
          }}
          zoomScale={1.8}
        />,
      );

      await flushMicrotasks();
    });

    assert.deepEqual(fitWidthScaleRequests, [2]);
    assert.ok(fakePdfJsModule.viewportScaleCalls.includes(1));
    assert.ok(fakePdfJsModule.viewportScaleCalls.includes(1.5));
    assert.ok(fakePdfJsModule.viewportScaleCalls.includes(1.8));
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView creates a styled text annotation and can delete it from the page overlay', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];
  let annotationSnapshot: ReaderAnnotationSnapshot = {
    pages: [],
    paperId: 'paper-annotations',
  };

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              annotationSnapshot = {
                ...annotationSnapshot,
                pages: [
                  {
                    inkAnnotations: [],
                    pageNumber: annotation.pageNumber,
                    textAnnotations: [annotation],
                  },
                ],
              };

              return annotation;
            },
            deleteInkAnnotation: async () => {
              throw new Error('Ink should not be deleted in this test.');
            },
            deleteTextAnnotation: async ({ annotationId }) => {
              annotationSnapshot = {
                ...annotationSnapshot,
                pages: annotationSnapshot.pages
                  .map((page) => ({
                    ...page,
                    textAnnotations: page.textAnnotations.filter(
                      (annotation) => annotation.id !== annotationId,
                    ),
                  }))
                  .filter((page) => page.textAnnotations.length > 0),
              };
            },
            listForPaper: async () => annotationSnapshot,
          }}
          documentUrl="paperreader://pdf/paper-annotations"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-annotations"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 112,
              height: 24,
              left: 60,
              right: 240,
              top: 88,
              width: 180,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Last-level branch predictor',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    assert.match(rootElement.innerHTML, /Highlight/i);
    assert.match(rootElement.innerHTML, /Underline/i);
    assert.match(rootElement.innerHTML, /Wavy Underline/i);

    const wavyUnderlineButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Wavy Underline');
    assert.ok(wavyUnderlineButton);

    await act(async () => {
      wavyUnderlineButton.click();
      await flushMicrotasks();
    });

    assert.equal(createdTextAnnotations[0]?.noteText, null);
    assert.equal(createdTextAnnotations[0]?.presentationStyle, 'squiggle');
    assert.equal(rootElement.querySelectorAll('.pdfjs-annotation--text').length, 1);
    assert.equal(rootElement.querySelector('.pdfjs-annotation-note-card'), null);

    const textAnnotationButton = rootElement.querySelector<HTMLButtonElement>(
      '.pdfjs-annotation--text',
    );
    assert.ok(textAnnotationButton);

    const deleteHighlightMenu = rootElement.querySelector<HTMLElement>(
      '.pdfjs-annotation-menu',
    );
    assert.ok(deleteHighlightMenu);
    assert.match(deleteHighlightMenu.getAttribute('style') ?? '', /left:\s?150px/i);
    assert.match(
      deleteHighlightMenu.getAttribute('style') ?? '',
      /top:\s?56(?:\.\d+)?px/i,
    );

    const deleteHighlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent?.includes('Delete Highlight'));
    assert.ok(deleteHighlightButton);

    await act(async () => {
      deleteHighlightButton.click();
      await flushMicrotasks();
    });

    assert.equal(rootElement.querySelectorAll('.pdfjs-annotation--text').length, 0);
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView merges adjacent text selection rectangles from the same line into a continuous saved highlight', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              return annotation;
            },
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-merged-highlight',
            }),
          }}
          documentUrl="paperreader://pdf/paper-merged-highlight"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-merged-highlight"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 124,
              height: 24,
              left: 60,
              right: 150,
              top: 100,
              width: 90,
            },
            {
              bottom: 124,
              height: 24,
              left: 172,
              right: 240,
              top: 100,
              width: 68,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Merged same-line highlight',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const highlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Highlight');
    assert.ok(highlightButton);

    await act(async () => {
      highlightButton.click();
      await flushMicrotasks();
    });

    assert.deepEqual(createdTextAnnotations[0]?.rects, [
      {
        height: 0.03,
        width: 0.3,
        x: 0.1,
        y: 0.125,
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView merges same-line selection rectangles even with wider word gaps and slight vertical jitter', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              return annotation;
            },
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-jitter-highlight',
            }),
          }}
          documentUrl="paperreader://pdf/paper-jitter-highlight"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-jitter-highlight"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 124,
              height: 24,
              left: 60,
              right: 150,
              top: 100,
              width: 90,
            },
            {
              bottom: 128,
              height: 24,
              left: 198,
              right: 300,
              top: 104,
              width: 102,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Merge jittered same-line content',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const highlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Highlight');
    assert.ok(highlightButton);

    await act(async () => {
      highlightButton.click();
      await flushMicrotasks();
    });

    assert.deepEqual(createdTextAnnotations[0]?.rects, [
      {
        height: 0.035,
        width: 0.4,
        x: 0.1,
        y: 0.125,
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView groups fragmented paragraph lines into one continuous band per visual line', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              return annotation;
            },
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-paragraph-highlight',
            }),
          }}
          documentUrl="paperreader://pdf/paper-paragraph-highlight"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-paragraph-highlight"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 124,
              height: 24,
              left: 40,
              right: 92,
              top: 100,
              width: 52,
            },
            {
              bottom: 126,
              height: 24,
              left: 98,
              right: 154,
              top: 102,
              width: 56,
            },
            {
              bottom: 138,
              height: 24,
              left: 160,
              right: 218,
              top: 114,
              width: 58,
            },
            {
              bottom: 125,
              height: 24,
              left: 224,
              right: 300,
              top: 101,
              width: 76,
            },
            {
              bottom: 174,
              height: 24,
              left: 50,
              right: 108,
              top: 150,
              width: 58,
            },
            {
              bottom: 176,
              height: 24,
              left: 114,
              right: 172,
              top: 152,
              width: 58,
            },
            {
              bottom: 188,
              height: 24,
              left: 178,
              right: 240,
              top: 164,
              width: 62,
            },
            {
              bottom: 175,
              height: 24,
              left: 246,
              right: 330,
              top: 151,
              width: 84,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Render this selection as continuous paragraph bands',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const highlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Highlight');
    assert.ok(highlightButton);

    await act(async () => {
      highlightButton.click();
      await flushMicrotasks();
    });

    assert.deepEqual(createdTextAnnotations[0]?.rects, [
      {
        height: 0.0475,
        width: 0.4333,
        x: 0.0667,
        y: 0.125,
      },
      {
        height: 0.0475,
        width: 0.4667,
        x: 0.0833,
        y: 0.1875,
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView merges same-line paragraph fragments across larger PDF.js whitespace gaps', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              return annotation;
            },
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-wide-whitespace-highlight',
            }),
          }}
          documentUrl="paperreader://pdf/paper-wide-whitespace-highlight"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-wide-whitespace-highlight"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 124,
              height: 24,
              left: 40,
              right: 94,
              top: 100,
              width: 54,
            },
            {
              bottom: 126,
              height: 24,
              left: 220,
              right: 278,
              top: 102,
              width: 58,
            },
            {
              bottom: 125,
              height: 24,
              left: 284,
              right: 334,
              top: 101,
              width: 50,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Bridge larger same-line whitespace gaps',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const highlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Highlight');
    assert.ok(highlightButton);

    await act(async () => {
      highlightButton.click();
      await flushMicrotasks();
    });

    assert.deepEqual(createdTextAnnotations[0]?.rects, [
      {
        height: 0.0325,
        width: 0.49,
        x: 0.0667,
        y: 0.125,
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView trims merged paragraph line bands so adjacent lines do not overlap each other', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              return annotation;
            },
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-no-overlap-highlight',
            }),
          }}
          documentUrl="paperreader://pdf/paper-no-overlap-highlight"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-no-overlap-highlight"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 124,
              height: 24,
              left: 40,
              right: 180,
              top: 100,
              width: 140,
            },
            {
              bottom: 142,
              height: 24,
              left: 50,
              right: 190,
              top: 118,
              width: 140,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Keep neighboring lines from overlapping',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const highlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Highlight');
    assert.ok(highlightButton);

    await act(async () => {
      highlightButton.click();
      await flushMicrotasks();
    });

    assert.deepEqual(createdTextAnnotations[0]?.rects, [
      {
        height: 0.0262,
        width: 0.2333,
        x: 0.0667,
        y: 0.125,
      },
      {
        height: 0.0262,
        width: 0.2333,
        x: 0.0833,
        y: 0.1512,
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView keeps the pending selection preview blue until Highlight is confirmed', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => ({
              ...input,
              createdAt: '2026-04-20T01:00:00.000Z',
              id: 'text-preview',
              updatedAt: '2026-04-20T01:00:00.000Z',
            }),
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-blue-preview',
            }),
          }}
          documentUrl="paperreader://pdf/paper-blue-preview"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-blue-preview"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 124,
              height: 24,
              left: 40,
              right: 180,
              top: 100,
              width: 140,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Blue pending selection preview',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const pendingPreview = rootElement.querySelector<HTMLElement>('.pdfjs-annotation--pending-text');
    assert.ok(pendingPreview);
    assert.match(
      pendingPreview.getAttribute('style') ?? '',
      /background-color:\s?rgba\(73,\s?128,\s?209,\s?0\.22\)/i,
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView does not merge far-apart selection rectangles from the same row across a wide gap', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              return annotation;
            },
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-wide-gap-highlight',
            }),
          }}
          documentUrl="paperreader://pdf/paper-wide-gap-highlight"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-wide-gap-highlight"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 124,
              height: 24,
              left: 60,
              right: 150,
              top: 100,
              width: 90,
            },
            {
              bottom: 124,
              height: 24,
              left: 330,
              right: 420,
              top: 100,
              width: 90,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Do not bridge columns',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const highlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Highlight');
    assert.ok(highlightButton);

    await act(async () => {
      highlightButton.click();
      await flushMicrotasks();
    });

    assert.deepEqual(createdTextAnnotations[0]?.rects, [
      {
        height: 0.03,
        width: 0.15,
        x: 0.1,
        y: 0.125,
      },
      {
        height: 0.03,
        width: 0.15,
        x: 0.55,
        y: 0.125,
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView clears the native selection and shows a custom pending highlight preview', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  let removeAllRangesCount = 0;

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async () => {
              throw new Error('Text annotations should not be saved in this test.');
            },
            deleteInkAnnotation: async () => {
              throw new Error('Ink should not be deleted in this test.');
            },
            deleteTextAnnotation: async () => {
              throw new Error('Text annotations should not be deleted in this test.');
            },
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-preview',
            }),
          }}
          documentUrl="paperreader://pdf/paper-preview"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-preview"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 120,
              height: 24,
              left: 60,
              right: 240,
              top: 96,
              width: 180,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => {
          removeAllRangesCount += 1;
        },
        toString: () => 'Pending selection preview',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    assert.equal(removeAllRangesCount, 1);
    assert.equal(rootElement.querySelectorAll('.pdfjs-annotation--pending-text').length, 1);
    assert.ok(rootElement.querySelector('.pdfjs-selection-menu'));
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView clamps saved highlight rectangles to the visible page surface', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              return annotation;
            },
            deleteInkAnnotation: async () => {
              throw new Error('Ink should not be deleted in this test.');
            },
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-selection-clamp',
            }),
          }}
          documentUrl="paperreader://pdf/paper-selection-clamp"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-selection-clamp"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 124,
              height: 24,
              left: -20,
              right: 80,
              top: 100,
              width: 100,
            },
            {
              bottom: 170,
              height: 20,
              left: 550,
              right: 650,
              top: 150,
              width: 100,
            },
            {
              bottom: 210,
              height: 10,
              left: 700,
              right: 750,
              top: 200,
              width: 50,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Clamped highlight',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const highlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent?.includes('Highlight'));
    assert.ok(highlightButton);

    await act(async () => {
      highlightButton.click();
      await flushMicrotasks();
    });

    assert.deepEqual(createdTextAnnotations[0]?.rects, [
      {
        height: 0.03,
        width: 0.1333,
        x: 0,
        y: 0.125,
      },
      {
        height: 0.025,
        width: 0.0833,
        x: 0.9167,
        y: 0.1875,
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView persists a plain highlight when the action button is clicked through the selection menu', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdTextAnnotations: ReaderTextAnnotationRecord[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async () => {
              throw new Error('Ink should not be created in this test.');
            },
            createTextAnnotation: async (input) => {
              const annotation: ReaderTextAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `text-${createdTextAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdTextAnnotations.push(annotation);
              return annotation;
            },
            deleteInkAnnotation: async () => undefined,
            deleteTextAnnotation: async () => undefined,
            listForPaper: async () => ({
              pages: [],
              paperId: 'paper-highlight-click',
            }),
          }}
          documentUrl="paperreader://pdf/paper-highlight-click"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-highlight-click"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    assert.ok(surface);
    assert.ok(textRun);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 120,
              height: 24,
              left: 60,
              right: 240,
              top: 96,
              width: 180,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Persisted plain highlight',
      }),
    });

    await act(async () => {
      surface.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
      await flushMicrotasks();
    });

    const highlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Highlight');
    assert.ok(highlightButton);

    const roseColorButton = rootElement.querySelector<HTMLButtonElement>(
      'button[data-highlight-color="#f4b6c2"]',
    );
    assert.ok(roseColorButton);

    await act(async () => {
      roseColorButton.click();
      await flushMicrotasks();
    });

    const refreshedHighlightButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent === 'Highlight');
    assert.ok(refreshedHighlightButton);

    await act(async () => {
      refreshedHighlightButton.dispatchEvent(
        new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }),
      );
      refreshedHighlightButton.dispatchEvent(
        new dom.window.MouseEvent('mouseup', { bubbles: true, cancelable: true }),
      );
      refreshedHighlightButton.dispatchEvent(
        new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }),
      );
      await flushMicrotasks();
    });

    assert.equal(createdTextAnnotations.length, 1);
    assert.equal(createdTextAnnotations[0]?.color, '#f4b6c2');
    assert.equal(rootElement.querySelectorAll('.pdfjs-annotation--text').length, 1);
    assert.equal(rootElement.querySelectorAll('.pdfjs-annotation--pending-text').length, 0);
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView does not clear the requested annotation selection when a stale text selection exists at non-default zoom', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const selectedTargets: Array<{
    annotationId: string;
    kind: 'ink' | 'text';
    pageNumber: number;
  } | null> = [];
  const annotationSnapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [],
        pageNumber: 1,
        textAnnotations: [
          {
            color: '#f6e27a',
            createdAt: '2026-04-21T01:00:00.000Z',
            id: 'text-1',
            noteText: 'What does this mean?',
            pageNumber: 1,
            paperId: 'paper-click-existing',
            presentationStyle: 'underline',
            rects: [{ height: 0.04, width: 0.28, x: 0.12, y: 0.22 }],
            selectedText: 'Existing highlight',
            updatedAt: '2026-04-21T01:00:00.000Z',
          },
        ],
      },
    ],
    paperId: 'paper-click-existing',
  };

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationSnapshot={annotationSnapshot}
          documentUrl="paperreader://pdf/paper-click-existing"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          onSelectedAnnotationChange={(target) => {
            selectedTargets.push(target);
          }}
          paperId="paper-click-existing"
          selectedAnnotationTarget={null}
          zoomScale={1.5}
        />,
      );

      await flushMicrotasks();
    });

    const surface = rootElement.querySelector<HTMLElement>('.pdfjs-page__surface');
    const textRun = rootElement.querySelector<HTMLElement>('.pdfjs-page__text-layer span');
    const textAnnotationButton = rootElement.querySelector<HTMLButtonElement>(
      '.pdfjs-annotation--text',
    );
    assert.ok(surface);
    assert.ok(textRun);
    assert.ok(textAnnotationButton);

    Object.defineProperty(surface, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 1200,
        height: 1200,
        left: 0,
        right: 900,
        top: 0,
        width: 900,
      }),
    });

    Object.defineProperty(dom.window, 'getSelection', {
      configurable: true,
      value: () => ({
        anchorNode: textRun,
        getRangeAt: () => ({
          commonAncestorContainer: textRun,
          getClientRects: () => [
            {
              bottom: 170,
              height: 36,
              left: 90,
              right: 360,
              top: 134,
              width: 270,
            },
          ],
        }),
        isCollapsed: false,
        rangeCount: 1,
        removeAllRanges: () => undefined,
        toString: () => 'Stale text selection that should not reopen the menu',
      }),
    });

    await act(async () => {
      textAnnotationButton.dispatchEvent(
        new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }),
      );
      textAnnotationButton.dispatchEvent(
        new dom.window.MouseEvent('mouseup', { bubbles: true, cancelable: true }),
      );
      textAnnotationButton.dispatchEvent(
        new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }),
      );
      await flushMicrotasks();
    });

    assert.deepEqual(selectedTargets[selectedTargets.length - 1], {
      annotationId: 'text-1',
      kind: 'text',
      pageNumber: 1,
    });
    assert.equal(rootElement.querySelector('.pdfjs-selection-menu'), null);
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView records and deletes ink annotations when pen mode is enabled', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const createdInkAnnotations: ReaderInkAnnotationRecord[] = [];
  let annotationSnapshot: ReaderAnnotationSnapshot = {
    pages: [],
    paperId: 'paper-ink',
  };

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationApi={{
            createInkAnnotation: async (input) => {
              const annotation: ReaderInkAnnotationRecord = {
                ...input,
                createdAt: '2026-04-20T01:00:00.000Z',
                id: `ink-${createdInkAnnotations.length + 1}`,
                updatedAt: '2026-04-20T01:00:00.000Z',
              };

              createdInkAnnotations.push(annotation);
              annotationSnapshot = {
                ...annotationSnapshot,
                pages: [
                  {
                    inkAnnotations: [annotation],
                    pageNumber: annotation.pageNumber,
                    textAnnotations: [],
                  },
                ],
              };

              return annotation;
            },
            createTextAnnotation: async () => {
              throw new Error('Text annotations should not be created in this test.');
            },
            deleteInkAnnotation: async ({ annotationId }) => {
              annotationSnapshot = {
                ...annotationSnapshot,
                pages: annotationSnapshot.pages
                  .map((page) => ({
                    ...page,
                    inkAnnotations: page.inkAnnotations.filter(
                      (annotation) => annotation.id !== annotationId,
                    ),
                  }))
                  .filter((page) => page.inkAnnotations.length > 0),
              };
            },
            deleteTextAnnotation: async () => {
              throw new Error('Text annotations should not be deleted in this test.');
            },
            listForPaper: async () => annotationSnapshot,
          }}
          documentUrl="paperreader://pdf/paper-ink"
          isPenModeEnabled={true}
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-ink"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const overlay = rootElement.querySelector<HTMLElement>('.pdfjs-page__annotation-overlay');
    assert.ok(overlay);

    Object.defineProperty(overlay, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 800,
        height: 800,
        left: 0,
        right: 600,
        top: 0,
        width: 600,
      }),
    });

    await act(async () => {
      overlay.dispatchEvent(
        new dom.window.MouseEvent('mousedown', {
          bubbles: true,
          clientX: 60,
          clientY: 80,
        }),
      );
      overlay.dispatchEvent(
        new dom.window.MouseEvent('mousemove', {
          bubbles: true,
          clientX: 120,
          clientY: 120,
        }),
      );
      overlay.dispatchEvent(
        new dom.window.MouseEvent('mouseup', {
          bubbles: true,
          clientX: 180,
          clientY: 160,
        }),
      );
      await flushMicrotasks();
    });

    assert.equal(createdInkAnnotations.length, 1);
    assert.deepEqual(createdInkAnnotations[0]?.points, [
      { x: 0.1, y: 0.1 },
      { x: 0.2, y: 0.15 },
      { x: 0.3, y: 0.2 },
    ]);
    assert.equal(rootElement.querySelectorAll('.pdfjs-annotation--ink').length, 1);

    const inkPath = rootElement.querySelector<SVGPathElement>('.pdfjs-annotation--ink');
    assert.ok(inkPath);

    await act(async () => {
      inkPath.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
      await flushMicrotasks();
    });

    const deleteInkButton = Array.from(
      rootElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent?.includes('Delete Ink'));
    assert.ok(deleteInkButton);

    await act(async () => {
      deleteInkButton.click();
      await flushMicrotasks();
    });

    assert.equal(rootElement.querySelectorAll('.pdfjs-annotation--ink').length, 0);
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView scrolls to the requested page when the jump target changes', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const scrollCalls: number[] = [];

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();
  dom.window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
    const pageIndex = Array.from(rootElement?.querySelectorAll('.pdfjs-page') ?? []).indexOf(
      this as Element,
    );
    scrollCalls.push(pageIndex + 1);
  };

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-jump"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-jump"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-jump"
          jumpTarget={{
            anchorText: null,
            chunkIndex: null,
            pageNumber: 2,
            requestKey: 1,
            sourceKind: 'title',
            sourceRefId: 'paper-jump',
            statusLabel: 'Matched paragraph on page 2',
          }}
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-jump"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    assert.deepEqual(scrollCalls, [2]);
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView centers an ink annotation focus target using its bounding box', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const scrollCalls: Array<{ left?: number; top?: number }> = [];
  const annotationSnapshot: ReaderAnnotationSnapshot = {
    pages: [
      {
        inkAnnotations: [
          {
            color: '#2b6cb0',
            createdAt: '2026-04-21T01:01:00.000Z',
            id: 'ink-1',
            noteText: 'top stroke',
            pageNumber: 2,
            paperId: 'paper-1',
            points: [
              { x: 0.2, y: 0.1 },
              { x: 0.25, y: 0.12 },
            ],
            strokeWidth: 4,
            updatedAt: '2026-04-21T01:01:00.000Z',
          },
        ],
        pageNumber: 2,
        textAnnotations: [],
      },
    ],
    paperId: 'paper-1',
  };

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationSnapshot={annotationSnapshot}
          documentUrl="paperreader://pdf/paper-1"
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-1"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const documentContainer = rootElement.querySelector<HTMLElement>('.reader-stage__document');
    assert.ok(documentContainer);

    Object.defineProperties(documentContainer, {
      clientHeight: {
        configurable: true,
        value: 600,
      },
      clientWidth: {
        configurable: true,
        value: 500,
      },
    });
    documentContainer.scrollTo = (options?: ScrollToOptions) => {
      scrollCalls.push({
        left: options?.left,
        top: options?.top,
      });
    };

    await act(async () => {
      root.render(
        <PdfJsDocumentView
          annotationSnapshot={annotationSnapshot}
          documentUrl="paperreader://pdf/paper-1"
          focusedAnnotationTarget={{
            annotationId: 'ink-1',
            kind: 'ink',
            pageNumber: 2,
            requestKey: 1,
          }}
          loadPdfJsModule={async () => createFakePdfJsModule()}
          paperId="paper-1"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    assert.equal(scrollCalls.length, 1);
    assert.equal(typeof scrollCalls[0]?.top, 'number');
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView highlights the matched paragraph lines for chunk-anchored jumps', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-anchor"
          jumpTarget={{
            anchorText:
              'CIM support is explained in the coherence controller. The scheduler coordinates memory and compute.',
            chunkIndex: 0,
            pageNumber: 2,
            requestKey: 1,
            sourceKind: 'chunk',
            sourceRefId: 'chunk-anchor-1',
          }}
          loadPdfJsModule={async () =>
            createFakePdfJsModule({
              pageItemsByNumber: {
                1: [
                  {
                    height: 12,
                    str: 'Cover page',
                    transform: [12, 0, 0, 12, 40, 80],
                    width: 80,
                  },
                ],
                2: [
                  {
                    height: 12,
                    str: 'Introduction',
                    transform: [12, 0, 0, 12, 40, 708],
                    width: 80,
                  },
                  {
                    height: 12,
                    str: 'CIM support is',
                    transform: [12, 0, 0, 12, 40, 668],
                    width: 90,
                  },
                  {
                    height: 12,
                    str: 'explained in the coherence',
                    transform: [12, 0, 0, 12, 145, 668],
                    width: 160,
                  },
                  {
                    height: 12,
                    str: 'controller.',
                    transform: [12, 0, 0, 12, 320, 668],
                    width: 60,
                  },
                  {
                    height: 12,
                    str: 'The scheduler coordinates memory and compute.',
                    transform: [12, 0, 0, 12, 40, 650],
                    width: 260,
                  },
                ],
              },
            })
          }
          paperId="paper-anchor"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });
    await act(async () => {
      await flushMicrotasks();
    });
    await act(async () => {
      await new Promise((resolve) => {
        dom.window.setTimeout(resolve, 0);
      });
      await flushMicrotasks();
    });
    await act(async () => {
      await flushMicrotasks();
    });

    const highlightRects = rootElement.querySelectorAll('.pdfjs-search-anchor-highlight');

    assert.equal(highlightRects.length, 2);
    assert.match(highlightRects[0]?.getAttribute('style') ?? '', /left:\s?40px/i);
    assert.ok(parseFloat((highlightRects[0] as HTMLElement).style.top) > 120);
    assert.ok(parseFloat((highlightRects[0] as HTMLElement).style.height) > 12);
    assert.ok(parseFloat((highlightRects[1] as HTMLElement).style.top) > 138);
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView keeps the matched search highlight after three seconds', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-anchor-persistent"
          jumpTarget={{
            anchorText:
              'CIM support is explained in the coherence controller. The scheduler coordinates memory and compute.',
            chunkIndex: 0,
            pageNumber: 2,
            requestKey: 1,
            sourceKind: 'chunk',
            sourceRefId: 'chunk-anchor-persistent',
          }}
          loadPdfJsModule={async () =>
            createFakePdfJsModule({
              pageItemsByNumber: {
                1: [
                  {
                    height: 12,
                    str: 'Cover page',
                    transform: [12, 0, 0, 12, 40, 80],
                    width: 80,
                  },
                ],
                2: [
                  {
                    height: 12,
                    str: 'Introduction',
                    transform: [12, 0, 0, 12, 40, 708],
                    width: 80,
                  },
                  {
                    height: 12,
                    str: 'CIM support is',
                    transform: [12, 0, 0, 12, 40, 668],
                    width: 90,
                  },
                  {
                    height: 12,
                    str: 'explained in the coherence',
                    transform: [12, 0, 0, 12, 145, 668],
                    width: 160,
                  },
                  {
                    height: 12,
                    str: 'controller.',
                    transform: [12, 0, 0, 12, 320, 668],
                    width: 60,
                  },
                  {
                    height: 12,
                    str: 'The scheduler coordinates memory and compute.',
                    transform: [12, 0, 0, 12, 40, 650],
                    width: 260,
                  },
                ],
              },
            })
          }
          paperId="paper-anchor-persistent"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });
    await act(async () => {
      await flushMicrotasks();
    });
    await act(async () => {
      await new Promise((resolve) => {
        dom.window.setTimeout(resolve, 3000);
      });
      await flushMicrotasks();
    });

    const highlightRects = rootElement.querySelectorAll('.pdfjs-search-anchor-highlight');

    assert.equal(highlightRects.length, 2);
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});

test('PdfJsDocumentView centers the matched search highlight inside the reader viewport', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
  });
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalHtmlCanvasElementDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'HTMLCanvasElement',
  );
  const originalActEnvironmentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IS_REACT_ACT_ENVIRONMENT',
  );
  const rootElement = dom.window.document.getElementById('root');
  const pageScrollCalls: number[] = [];
  const containerScrollCalls: number[] = [];
  const fakePdfJsModule = createFakePdfJsModule({
    pageItemsByNumber: {
      1: [
        {
          height: 12,
          str: 'Cover page',
          transform: [12, 0, 0, 12, 40, 80],
          width: 80,
        },
      ],
      2: [
        {
          height: 12,
          str: 'Introduction',
          transform: [12, 0, 0, 12, 40, 708],
          width: 80,
        },
        {
          height: 12,
          str: 'CIM support is',
          transform: [12, 0, 0, 12, 40, 668],
          width: 90,
        },
        {
          height: 12,
          str: 'explained in the coherence',
          transform: [12, 0, 0, 12, 145, 668],
          width: 160,
        },
        {
          height: 12,
          str: 'controller.',
          transform: [12, 0, 0, 12, 320, 668],
          width: 60,
        },
        {
          height: 12,
          str: 'The scheduler coordinates memory and compute.',
          transform: [12, 0, 0, 12, 40, 650],
          width: 260,
        },
      ],
    },
  });
  const loadPdfJsModule = async () => fakePdfJsModule;

  Object.defineProperties(globalThis, {
    HTMLCanvasElement: {
      configurable: true,
      value: dom.window.HTMLCanvasElement,
    },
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

  dom.window.HTMLCanvasElement.prototype.getContext = () => createCanvasContextStub();
  dom.window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
    const pageIndex = Array.from(rootElement?.querySelectorAll('.pdfjs-page') ?? []).indexOf(
      this as Element,
    );
    pageScrollCalls.push(pageIndex + 1);
  };
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList?.contains('reader-stage__document') ? 400 : 0;
    },
  });
  dom.window.HTMLElement.prototype.scrollTo = function scrollTo(options?: ScrollToOptions) {
    if ((this as HTMLElement).classList?.contains('reader-stage__document')) {
      containerScrollCalls.push(Number(options?.top ?? 0));
    }
  };

  assert.ok(rootElement);
  const root = createRoot(rootElement);

  try {
    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-anchor-centered"
          loadPdfJsModule={loadPdfJsModule}
          paperId="paper-anchor-centered"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });

    const pageNodes = rootElement.querySelectorAll<HTMLElement>('.pdfjs-page');
    assert.equal(pageNodes.length, 2);
    const firstPageNode = pageNodes[0];
    const secondPageNode = pageNodes[1];

    assert.ok(firstPageNode);
    assert.ok(secondPageNode);

    Object.defineProperty(firstPageNode, 'offsetTop', {
      configurable: true,
      value: 0,
    });
    Object.defineProperty(secondPageNode, 'offsetTop', {
      configurable: true,
      value: 820,
    });

    await act(async () => {
      root.render(
        <PdfJsDocumentView
          documentUrl="paperreader://pdf/paper-anchor-centered"
          jumpTarget={{
            anchorText:
              'CIM support is explained in the coherence controller. The scheduler coordinates memory and compute.',
            chunkIndex: 0,
            pageNumber: 2,
            requestKey: 1,
            sourceKind: 'chunk',
            sourceRefId: 'chunk-anchor-centered',
          }}
          loadPdfJsModule={loadPdfJsModule}
          paperId="paper-anchor-centered"
          zoomScale={1}
        />,
      );

      await flushMicrotasks();
    });
    await act(async () => {
      await flushMicrotasks();
    });
    await act(async () => {
      await new Promise((resolve) => {
        dom.window.setTimeout(resolve, 0);
      });
      await flushMicrotasks();
    });

    assert.equal(containerScrollCalls.length, 1);
    const centeredScrollTop = containerScrollCalls[0];

    assert.ok(centeredScrollTop !== undefined);
    assert.ok(centeredScrollTop > 700);
    assert.ok(centeredScrollTop < 800);
    assert.deepEqual(pageScrollCalls, []);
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

    if (originalHtmlCanvasElementDescriptor === undefined) {
      delete (globalThis as { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement;
    } else {
      Object.defineProperty(globalThis, 'HTMLCanvasElement', originalHtmlCanvasElementDescriptor);
    }

    if (originalActEnvironmentDescriptor === undefined) {
      delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    } else {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalActEnvironmentDescriptor);
    }
  }
});
