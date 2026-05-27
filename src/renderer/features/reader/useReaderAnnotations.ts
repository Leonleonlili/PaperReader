import { useEffect, useMemo, useState } from 'react';

import {
  flattenReaderAnnotations,
  type ReaderAnnotationListItem,
} from '../../../shared/readerAnnotationPresentation';
import type {
  ListReaderAnnotationsInput,
  ReaderAnnotationSnapshot,
} from '../../../shared/readerAnnotations';

interface ReaderAnnotationListingApi {
  listForPaper: (
    input: ListReaderAnnotationsInput,
  ) => Promise<ReaderAnnotationSnapshot>;
}

interface UseReaderAnnotationsInput {
  annotationApi?: ReaderAnnotationListingApi | null;
  paperId: string | null;
}

interface UseReaderAnnotationsResult {
  errorMessage: string | null;
  flatItems: ReaderAnnotationListItem[];
  isLoading: boolean;
  setSnapshot: React.Dispatch<React.SetStateAction<ReaderAnnotationSnapshot | null>>;
  snapshot: ReaderAnnotationSnapshot | null;
}

const resolveAnnotationApi = (
  annotationApi: ReaderAnnotationListingApi | null | undefined,
): ReaderAnnotationListingApi | null => {
  if (annotationApi !== undefined) {
    return annotationApi;
  }

  if (typeof window === 'undefined') {
    return null;
  }

  return window.paperReader?.readerAnnotations ?? null;
};

export const useReaderAnnotations = ({
  annotationApi,
  paperId,
}: UseReaderAnnotationsInput): UseReaderAnnotationsResult => {
  const [snapshot, setSnapshot] = useState<ReaderAnnotationSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (paperId === null) {
      setSnapshot(null);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    const activeAnnotationApi = resolveAnnotationApi(annotationApi);

    if (activeAnnotationApi === null) {
      setSnapshot(null);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    let isCancelled = false;

    setIsLoading(true);

    void activeAnnotationApi
      .listForPaper({ paperId })
      .then((nextSnapshot) => {
        if (isCancelled) {
          return;
        }

        setSnapshot(nextSnapshot);
        setErrorMessage(null);
      })
      .catch((error: unknown) => {
        if (isCancelled) {
          return;
        }

        const message =
          error instanceof Error ? error.message : 'Unknown annotation error.';
        setSnapshot(null);
        setErrorMessage(`Unable to load annotations: ${message}`);
      })
      .finally(() => {
        if (isCancelled) {
          return;
        }

        setIsLoading(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [annotationApi, paperId]);

  const flatItems = useMemo(() => {
    return snapshot === null ? [] : flattenReaderAnnotations(snapshot);
  }, [snapshot]);

  return {
    errorMessage,
    flatItems,
    isLoading,
    setSnapshot,
    snapshot,
  };
};
