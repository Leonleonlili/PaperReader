import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { readSvgPreview } from '../../../../../../src/main/services/presentation/pptMaster/readSvgPreview';

test('readSvgPreview reads SVG files inside the PPTMaster project', async () => {
  const root = await mkdtemp(join(tmpdir(), 'paper-reader-svg-preview-'));

  try {
    const projectPath = join(root, 'ppt-master-project');
    const svgPath = join(projectPath, 'svg_final', 'slide_01.svg');
    await mkdir(join(projectPath, 'svg_final'), { recursive: true });
    await writeFile(svgPath, '<svg/>');

    assert.equal(
      await readSvgPreview({
        projectPath,
        svgPath,
      }),
      '<svg/>',
    );
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('readSvgPreview rejects paths outside the PPTMaster project', async () => {
  const root = await mkdtemp(join(tmpdir(), 'paper-reader-svg-preview-'));

  try {
    const projectPath = join(root, 'ppt-master-project');
    const outsidePath = join(root, 'slide_01.svg');
    await mkdir(projectPath, { recursive: true });
    await writeFile(outsidePath, '<svg/>');

    await assert.rejects(
      () =>
        readSvgPreview({
          projectPath,
          svgPath: outsidePath,
        }),
      /outside the PPTMaster project/,
    );
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test('readSvgPreview rejects non-SVG files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'paper-reader-svg-preview-'));

  try {
    const projectPath = join(root, 'ppt-master-project');
    const textPath = join(projectPath, 'svg_final', 'slide_01.txt');
    await mkdir(join(projectPath, 'svg_final'), { recursive: true });
    await writeFile(textPath, '<svg/>');

    await assert.rejects(
      () =>
        readSvgPreview({
          projectPath,
          svgPath: textPath,
        }),
      /must point to an SVG file/,
    );
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
