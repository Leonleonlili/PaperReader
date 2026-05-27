import { useEffect, useRef } from 'react';

import type { PdfJsPageRenderModel } from './PdfJsDocumentView';

interface PdfPageTextLayerProps {
  pageModel: PdfJsPageRenderModel;
}

export const PdfPageTextLayer = ({ pageModel }: PdfPageTextLayerProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let isActive = true;
    const container = containerRef.current;

    if (container === null) {
      return;
    }

    const renderTextLayer = async () => {
      const textContent = await pageModel.page.getTextContent();
      const textLayer = new pageModel.pdfJsModule.TextLayer({
        container,
        textContentSource: textContent,
        viewport: pageModel.viewport,
      });

      await textLayer.render();

      if (!isActive) {
        textLayer.cancel();
      }
    };

    container.replaceChildren();
    void renderTextLayer();

    return () => {
      isActive = false;
      container.replaceChildren();
    };
  }, [pageModel]);

  return <div className="pdfjs-page__text-layer textLayer" ref={containerRef} />;
};
