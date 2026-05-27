import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  createReaderInkAnnotation,
  createReaderTextAnnotation,
  deleteReaderInkAnnotation,
  deleteReaderTextAnnotation,
  listReaderAnnotations,
  updateReaderInkAnnotationNote,
  updateReaderTextAnnotationNote,
} from '../../../../src/main/db/manageReaderAnnotations';
import { initializeDatabase } from '../../../../src/main/db/initializeDatabase';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-annotations-'));
};

const insertPaper = (
  database: ReturnType<typeof initializeDatabase>['database'],
  userDataPath: string,
  paperId: string,
) => {
  const managedPdfPath = join(userDataPath, `${paperId}.pdf`);
  writeFileSync(managedPdfPath, '%PDF-1.7 annotation test');

  database
    .prepare(
      `
        INSERT INTO papers (
          id,
          folder_id,
          source_type,
          title,
          authors_json,
          abstract_text,
          introduction_text,
          pdf_path,
          original_file_name,
          file_hash,
          file_size_bytes,
          doi,
          arxiv_id,
          publication_year,
          venue,
          import_status,
          parse_status,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      paperId,
      null,
      'imported',
      `Paper ${paperId}`,
      '[]',
      '',
      null,
      managedPdfPath,
      `${paperId}.pdf`,
      `hash-${paperId}`,
      2048,
      null,
      null,
      2026,
      'ISCA',
      'ready',
      'pending',
      '2026-04-20T01:00:00.000Z',
      '2026-04-20T01:00:00.000Z',
    );
};

test('listReaderAnnotations returns text and ink annotations grouped by page', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    insertPaper(database, userDataPath, 'paper-1');

    createReaderTextAnnotation(database, {
      color: '#f6e27a',
      noteText: 'Branch predictor setup',
      pageNumber: 2,
      paperId: 'paper-1',
      presentationStyle: 'underline',
      rects: [
        {
          height: 0.03,
          width: 0.21,
          x: 0.14,
          y: 0.31,
        },
      ],
      selectedText: 'Last-level branch predictor',
    });
    createReaderInkAnnotation(database, {
      color: '#2b6cb0',
      pageNumber: 2,
      paperId: 'paper-1',
      points: [
        { x: 0.18, y: 0.14 },
        { x: 0.26, y: 0.19 },
      ],
      strokeWidth: 4,
    });

    const snapshot = listReaderAnnotations(database, {
      paperId: 'paper-1',
    });

    assert.equal(snapshot.paperId, 'paper-1');
    assert.equal(snapshot.pages.length, 1);
    assert.equal(snapshot.pages[0]?.pageNumber, 2);
    assert.equal(snapshot.pages[0]?.textAnnotations.length, 1);
    assert.equal(snapshot.pages[0]?.inkAnnotations.length, 1);
    assert.equal(
      snapshot.pages[0]?.textAnnotations[0]?.noteText,
      'Branch predictor setup',
    );
    assert.equal(
      snapshot.pages[0]?.textAnnotations[0]?.presentationStyle,
      'underline',
    );
    assert.deepEqual(snapshot.pages[0]?.inkAnnotations[0]?.points, [
      { x: 0.18, y: 0.14 },
      { x: 0.26, y: 0.19 },
    ]);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('createReaderTextAnnotation persists rectangles and deleteReaderTextAnnotation removes the record', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    insertPaper(database, userDataPath, 'paper-2');

    const annotation = createReaderTextAnnotation(database, {
      color: '#f6e27a',
      noteText: null,
      pageNumber: 1,
      paperId: 'paper-2',
      rects: [
        {
          height: 0.04,
          width: 0.18,
          x: 0.2,
          y: 0.45,
        },
      ],
      selectedText: 'Speculative update',
    });

    let snapshot = listReaderAnnotations(database, {
      paperId: 'paper-2',
    });
    assert.equal(snapshot.pages[0]?.textAnnotations[0]?.id, annotation.id);

    deleteReaderTextAnnotation(database, {
      annotationId: annotation.id,
      paperId: 'paper-2',
    });

    snapshot = listReaderAnnotations(database, {
      paperId: 'paper-2',
    });
    assert.equal(snapshot.pages.length, 0);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('createReaderInkAnnotation persists normalized stroke points and deleteReaderInkAnnotation removes the record', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    insertPaper(database, userDataPath, 'paper-3');

    const annotation = createReaderInkAnnotation(database, {
      color: '#2b6cb0',
      pageNumber: 4,
      paperId: 'paper-3',
      points: [
        { x: 0.35, y: 0.2 },
        { x: 0.44, y: 0.28 },
        { x: 0.53, y: 0.34 },
      ],
      strokeWidth: 4,
    });

    let snapshot = listReaderAnnotations(database, {
      paperId: 'paper-3',
    });
    assert.equal(snapshot.pages[0]?.inkAnnotations[0]?.id, annotation.id);

    deleteReaderInkAnnotation(database, {
      annotationId: annotation.id,
      paperId: 'paper-3',
    });

    snapshot = listReaderAnnotations(database, {
      paperId: 'paper-3',
    });
    assert.equal(snapshot.pages.length, 0);
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('updateReaderTextAnnotationNote trims note updates and stores null for blank values', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    insertPaper(database, userDataPath, 'paper-4');

    const annotation = createReaderTextAnnotation(database, {
      color: '#f6e27a',
      noteText: '  draft note  ',
      pageNumber: 1,
      paperId: 'paper-4',
      rects: [
        {
          height: 0.04,
          width: 0.18,
          x: 0.2,
          y: 0.45,
        },
      ],
      selectedText: 'Speculative update',
    });

    const updated = updateReaderTextAnnotationNote(database, {
      annotationId: annotation.id,
      noteText: '   ',
      paperId: 'paper-4',
    });

    assert.equal(updated.noteText, null);
    assert.equal(
      listReaderAnnotations(database, { paperId: 'paper-4' }).pages[0]
        ?.textAnnotations[0]?.noteText,
      null,
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('createReaderInkAnnotation persists note text and updateReaderInkAnnotationNote trims updates', () => {
  const userDataPath = createTempUserDataPath();
  let database = null as ReturnType<typeof initializeDatabase>['database'] | null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    insertPaper(database, userDataPath, 'paper-5');

    const inkAnnotation = createReaderInkAnnotation(database, {
      color: '#2b6cb0',
      noteText: '  first draft  ',
      pageNumber: 3,
      paperId: 'paper-5',
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.4, y: 0.4 },
      ],
      strokeWidth: 4,
    });

    assert.equal(inkAnnotation.noteText, 'first draft');

    const updated = updateReaderInkAnnotationNote(database, {
      annotationId: inkAnnotation.id,
      noteText: '  revised note  ',
      paperId: 'paper-5',
    });

    assert.equal(updated.noteText, 'revised note');
    assert.equal(
      listReaderAnnotations(database, { paperId: 'paper-5' }).pages[0]
        ?.inkAnnotations[0]?.noteText,
      'revised note',
    );
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
