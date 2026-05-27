import { useEffect, useRef, useState } from 'react';

import type { PdfJsPageRenderModel } from './PdfJsDocumentView';

interface PdfPageCanvasProps {
  pageModel: PdfJsPageRenderModel;
  onRendered: () => void;
  onRenderError: (error: Error) => void;
}

export const PdfPageCanvas = ({
  pageModel,
  onRendered,
  onRenderError,
}: PdfPageCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pageErrorMessage, setPageErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;
    const canvas = canvasRef.current;

    if (canvas === null) {
      return;
    }

    const context = canvas.getContext('2d');

    if (context === null) {
      const error = new Error('2D canvas context is unavailable.');
      setPageErrorMessage(error.message);
      onRenderError(error);
      return;
    }

    const { viewport } = pageModel;
    const outputWidth = Math.ceil(viewport.width);
    const outputHeight = Math.ceil(viewport.height);
    canvas.width = outputWidth;
    canvas.height = outputHeight;
    canvas.style.width = `${outputWidth}px`;
    canvas.style.height = `${outputHeight}px`;

    const renderTask = pageModel.page.render({
      canvasContext: context,
      viewport,
    });

    renderTask.promise
      .then(() => {
        if (!isActive) {
          return;
        }

        setPageErrorMessage(null);
        onRendered();
      })
      .catch((error: Error) => {
        if (!isActive) {
          return;
        }

        setPageErrorMessage(error.message);
        onRenderError(error);
      });

    return () => {
      isActive = false;
      if (typeof renderTask.cancel === 'function') {
        renderTask.cancel();
      }
    };
  }, [onRenderError, onRendered, pageModel]);

  if (pageErrorMessage !== null) {
    return (
      <div className="pdfjs-page__error">
        Unable to render page {pageModel.pageNumber}: {pageErrorMessage}
      </div>
    );
  }

  return <canvas className="pdfjs-page__canvas" ref={canvasRef} />;
};
