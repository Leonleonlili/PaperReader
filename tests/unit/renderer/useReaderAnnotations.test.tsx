import assert from 'node:assert/strict';
import test from 'node:test';

import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

import { useReaderAnnotations } from '../../../src/renderer/features/reader/useReaderAnnotations';
import type { ReaderAnnotationSnapshot } from '../../../src/shared/readerAnnotations';

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

test('useReaderAnnotations loads the current paper and exposes flattened items', async () => {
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
  const listCalls: string[] = [];
  const observedStates: Array<{
    errorMessage: string | null;
    flatIds: string[];
    isLoading: boolean;
    paperId: string | null;
  }> = [];
  const snapshot: ReaderAnnotationSnapshot = {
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
  const annotationApi = {
    listForPaper: async ({ paperId: nextPaperId }: { paperId: string }) => {
      listCalls.push(nextPaperId);
      return snapshot;
    },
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
  const HookProbe = ({ paperId }: { paperId: string | null }) => {
    const state = useReaderAnnotations({
      annotationApi,
      paperId,
    });

    useEffect(() => {
      observedStates.push({
        errorMessage: state.errorMessage,
        flatIds: state.flatItems.map((item) => item.id),
        isLoading: state.isLoading,
        paperId: state.snapshot?.paperId ?? null,
      });
    }, [state]);

    return <div data-flat-count={state.flatItems.length}>{state.flatItems.length}</div>;
  };

  try {
    await act(async () => {
      root.render(<HookProbe paperId="paper-1" />);
      await flushMicrotasks();
    });

    assert.deepEqual(listCalls, ['paper-1']);
    assert.deepEqual(observedStates.at(-1), {
      errorMessage: null,
      flatIds: ['ink-1'],
      isLoading: false,
      paperId: 'paper-1',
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

test('useReaderAnnotations clears loaded state when the selected paper becomes null', async () => {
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
  const observedStates: Array<{
    errorMessage: string | null;
    flatCount: number;
    paperId: string | null;
  }> = [];
  const snapshot: ReaderAnnotationSnapshot = {
    pages: [],
    paperId: 'paper-1',
  };
  const annotationApi = {
    listForPaper: async () => snapshot,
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
  const HookProbe = ({ paperId }: { paperId: string | null }) => {
    const state = useReaderAnnotations({
      annotationApi,
      paperId,
    });

    useEffect(() => {
      observedStates.push({
        errorMessage: state.errorMessage,
        flatCount: state.flatItems.length,
        paperId: state.snapshot?.paperId ?? null,
      });
    }, [state]);

    return <div>{state.flatItems.length}</div>;
  };

  try {
    await act(async () => {
      root.render(<HookProbe paperId="paper-1" />);
      await flushMicrotasks();
    });

    await act(async () => {
      root.render(<HookProbe paperId={null} />);
      await flushMicrotasks();
    });

    assert.deepEqual(observedStates.at(-1), {
      errorMessage: null,
      flatCount: 0,
      paperId: null,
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
