import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';

import type { PresentationDeck } from '../../../../../src/shared/presentation';
import { createPresentationExportService } from '../../../../../src/main/services/presentation/PresentationExportService';

const createTempDirectory = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-presentation-export-'));
};

const readZipEntries = (
  archivePath: string,
): Map<string, Buffer> => {
  const archiveBuffer = readFileSync(archivePath);
  let eocdOffset = -1;

  for (let offset = archiveBuffer.length - 22; offset >= 0; offset -= 1) {
    if (archiveBuffer.readUInt32LE(offset) === 0x06054b50) {
      eocdOffset = offset;
      break;
    }
  }

  assert.notEqual(eocdOffset, -1, 'Expected a valid zip EOCD record.');

  const totalEntries = archiveBuffer.readUInt16LE(eocdOffset + 10);
  let centralDirectoryOffset = archiveBuffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map<string, Buffer>();

  for (let entryIndex = 0; entryIndex < totalEntries; entryIndex += 1) {
    assert.equal(
      archiveBuffer.readUInt32LE(centralDirectoryOffset),
      0x02014b50,
      'Expected a valid central directory entry.',
    );

    const compressionMethod = archiveBuffer.readUInt16LE(
      centralDirectoryOffset + 10,
    );
    const compressedSize = archiveBuffer.readUInt32LE(
      centralDirectoryOffset + 20,
    );
    const fileNameLength = archiveBuffer.readUInt16LE(
      centralDirectoryOffset + 28,
    );
    const extraFieldLength = archiveBuffer.readUInt16LE(
      centralDirectoryOffset + 30,
    );
    const commentLength = archiveBuffer.readUInt16LE(
      centralDirectoryOffset + 32,
    );
    const localHeaderOffset = archiveBuffer.readUInt32LE(
      centralDirectoryOffset + 42,
    );
    const fileName = archiveBuffer.toString(
      'utf8',
      centralDirectoryOffset + 46,
      centralDirectoryOffset + 46 + fileNameLength,
    );

    assert.equal(
      archiveBuffer.readUInt32LE(localHeaderOffset),
      0x04034b50,
      'Expected a valid local file header.',
    );

    const localFileNameLength = archiveBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraFieldLength = archiveBuffer.readUInt16LE(localHeaderOffset + 28);
    const fileDataOffset =
      localHeaderOffset + 30 + localFileNameLength + localExtraFieldLength;
    const compressedData = archiveBuffer.subarray(
      fileDataOffset,
      fileDataOffset + compressedSize,
    );

    let entryBytes: Buffer;

    if (compressionMethod === 0) {
      entryBytes = Buffer.from(compressedData);
    } else {
      assert.equal(
        compressionMethod,
        8,
        `Expected zip entry "${fileName}" to use store or deflate compression.`,
      );
      entryBytes = inflateRawSync(compressedData);
    }

    entries.set(fileName, entryBytes);

    centralDirectoryOffset += 46 + fileNameLength + extraFieldLength + commentLength;
  }

  return entries;
};

const createSampleDeck = ({
  figurePath,
}: {
  figurePath: string;
}): PresentationDeck => ({
  exportReadiness: {
    hasEditableStructure: true,
    warnings: [],
  },
  generatedAt: '2026-04-23T10:10:00.000Z',
  jobId: 'job-1',
  slides: [
    {
      citations: [
        {
          citationId: 'cite-1',
          claimType: 'paper-derived',
          chunkId: 'chunk-1',
          excerpt: 'Bandwidth is the main bottleneck.',
          pageNumber: 3,
          paperId: 'paper-1',
          paperTitle: 'Paper One',
          sectionLabel: 'Introduction',
        },
      ],
      elements: [
        {
          content: {
            text: 'Motivation',
          },
          editable: true,
          elementId: 'title-1',
          height: 0.7,
          sourceKind: 'model-generated',
          style: {
            bold: true,
            fontSize: 28,
          },
          type: 'text',
          width: 5.4,
          x: 0.8,
          y: 0.5,
        },
        {
          content: {
            items: [
              'Bandwidth is the serving bottleneck.',
              'The scheduler reduces redundant traffic.',
            ],
          },
          editable: true,
          elementId: 'bullets-1',
          height: 1.9,
          sourceKind: 'model-generated',
          style: {
            fontSize: 16,
          },
          type: 'bullet-list',
          width: 5.8,
          x: 0.8,
          y: 1.4,
        },
        {
          content: {
            rows: [
              ['Metric', 'Delta'],
              ['Throughput', '+18%'],
              ['Traffic', '-11%'],
            ],
          },
          editable: true,
          elementId: 'table-1',
          height: 1.7,
          sourceKind: 'paper-derived',
          style: {},
          type: 'table',
          width: 3.8,
          x: 0.8,
          y: 3.6,
        },
        {
          content: {
            citations: ['Paper One p.3', 'Paper One p.7'],
          },
          editable: true,
          elementId: 'citation-1',
          height: 0.5,
          sourceKind: 'paper-derived',
          style: {},
          type: 'citation-chip',
          width: 5.8,
          x: 0.8,
          y: 6.5,
        },
        {
          content: {
            filePath: figurePath,
            title: 'Paper Figure',
          },
          editable: true,
          elementId: 'figure-1',
          height: 2.1,
          sourceKind: 'paper-derived',
          style: {},
          type: 'image-figure',
          width: 3.4,
          x: 8.7,
          y: 1.2,
        },
        {
          content: {
            modules: [
              {
                kind: 'pipeline',
                prompt: 'Input tokens -> Memory-aware scheduler -> Response',
              },
            ],
          },
          editable: true,
          elementId: 'diagram-1',
          height: 2.6,
          sourceKind: 'model-generated',
          style: {},
          type: 'svg-diagram',
          width: 3.8,
          x: 7.8,
          y: 3.7,
        },
      ],
      notes: 'Open with the memory bottleneck and then show the scheduler path.',
      slideId: 'slide-1',
      slideIndex: 0,
      title: 'Motivation',
      warnings: [],
    },
  ],
  theme: {
    template: 'lab-meeting',
  },
  title: 'Paper Report',
});

test('PresentationExportService exports editable pptx slides with native objects and paper images', async () => {
  const tempDirectory = createTempDirectory();

  try {
    const figurePath = join(tempDirectory, 'paper-figure.svg');
    const destinationFilePath = join(tempDirectory, 'paper-report.pptx');

    writeFileSync(
      figurePath,
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="140">',
        '<rect width="240" height="140" fill="#dbeafe" rx="18" ry="18" />',
        '<circle cx="60" cy="70" r="24" fill="#1d4ed8" />',
        '<rect x="102" y="48" width="94" height="44" fill="#93c5fd" rx="10" ry="10" />',
        '<text x="114" y="76" font-size="18" fill="#0f172a">Fig 1</text>',
        '</svg>',
      ].join(''),
      'utf8',
    );

    const exportService = createPresentationExportService();
    const result = await exportService.exportDeck({
      deck: createSampleDeck({ figurePath }),
      destinationFilePath,
    });

    assert.equal(result.canceled, false);
    assert.equal(result.filePath, destinationFilePath);
    assert.equal(result.format, 'pptx');
    assert.deepEqual(result.warnings, []);

    const zipEntries = readZipEntries(destinationFilePath);
    const slideXml = zipEntries.get('ppt/slides/slide1.xml')?.toString('utf8');
    const notesXml = zipEntries
      .get('ppt/notesSlides/notesSlide1.xml')
      ?.toString('utf8');
    const mediaEntries = [...zipEntries.keys()].filter((entryName) =>
      entryName.startsWith('ppt/media/'),
    );

    assert.ok(slideXml, 'Expected slide1.xml to exist in the exported pptx.');
    assert.ok(notesXml, 'Expected notesSlide1.xml to exist in the exported pptx.');
    const resolvedSlideXml = slideXml ?? '';
    const resolvedNotesXml = notesXml ?? '';
    assert.ok(
      mediaEntries.length >= 1,
      'Expected the exported pptx to contain media for the paper figure.',
    );
    assert.match(resolvedSlideXml, /Motivation/);
    assert.match(resolvedSlideXml, /Bandwidth is the serving bottleneck\./);
    assert.match(resolvedSlideXml, /Throughput/);
    assert.match(resolvedSlideXml, /Paper One p\.3/);
    assert.match(resolvedSlideXml, /Memory-aware scheduler/);
    assert.match(resolvedSlideXml, /PaperReader Academic Brief/);
    assert.match(resolvedSlideXml, /Paper Report/);
    assert.match(resolvedSlideXml, /01 \/ 01/);
    assert.equal(
      (resolvedSlideXml.match(/<p:pic>/g) ?? []).length,
      1,
      'Expected only the paper-native figure to be represented as a picture object.',
    );
    assert.ok(
      (resolvedSlideXml.match(/<p:sp>/g) ?? []).length >= 4,
      'Expected multiple native PowerPoint shapes instead of a flattened slide image.',
    );
    assert.match(resolvedNotesXml, /memory bottleneck/i);
  } finally {
    rmSync(tempDirectory, { force: true, recursive: true });
  }
});
