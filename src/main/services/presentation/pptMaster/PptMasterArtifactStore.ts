import type {
  PptMasterArtifacts,
  PptMasterDesignConfirmation,
  PptMasterSourceImportSummary,
} from '../../../../shared/presentation';

export const createEmptyPptMasterArtifacts = ({
  logsPath,
  projectPath,
}: {
  logsPath: string;
  projectPath: string;
}): PptMasterArtifacts => ({
  designSpecPath: null,
  exportedPptxPath: null,
  logsPath,
  projectPath,
  sourcesMarkdownPaths: [],
  specLockPath: null,
  svgFinalDir: null,
  svgOutputDir: null,
  svgPreviewPaths: [],
});

export const isPptMasterDesignConfirmation = (
  value: unknown,
): value is PptMasterDesignConfirmation => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Partial<PptMasterDesignConfirmation>;

  return (
    typeof candidate.canvasFormat === 'string' &&
    typeof candidate.pageCountRange === 'string' &&
    typeof candidate.targetAudience === 'string' &&
    Array.isArray(candidate.slideOutline)
  );
};

export const toSourceImportSummary = ({
  markdownPaths,
}: {
  markdownPaths: string[];
}): PptMasterSourceImportSummary => ({
  archivedPaths: [],
  markdownPaths,
  notes: [],
  skipped: [],
});
