import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';

export const readSvgPreview = async ({
  projectPath,
  svgPath,
}: {
  projectPath: string;
  svgPath: string;
}): Promise<string> => {
  const resolvedProjectPath = resolve(projectPath);
  const resolvedSvgPath = resolve(svgPath);
  const relativeSvgPath = relative(resolvedProjectPath, resolvedSvgPath);

  if (relativeSvgPath.startsWith('..') || isAbsolute(relativeSvgPath)) {
    throw new Error('SVG preview path is outside the PPTMaster project.');
  }

  if (extname(resolvedSvgPath).toLowerCase() !== '.svg') {
    throw new Error('SVG preview path must point to an SVG file.');
  }

  return readFile(resolvedSvgPath, 'utf8');
};
