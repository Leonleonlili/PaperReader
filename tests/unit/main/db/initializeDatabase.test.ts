import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import {
  getPaperReaderDataPaths,
  initializeDatabase,
} from '../../../../src/main/db/initializeDatabase';

const createTempUserDataPath = (): string => {
  return mkdtempSync(join(tmpdir(), 'paper-reader-user-data-'));
};

const readUserTableNames = (databaseFilePath: string): string[] => {
  const database = new DatabaseSync(databaseFilePath, {
    readOnly: true,
  });

  try {
    return database
      .prepare(
        `
          SELECT name
          FROM pragma_table_list
          WHERE schema = 'main'
            AND type IN ('table', 'virtual')
            AND name NOT LIKE 'sqlite_%'
          ORDER BY name
        `,
      )
      .all()
      .map((row) => String(row.name));
  } finally {
    database.close();
  }
};

const readAppliedMigrationCount = (databaseFilePath: string): number => {
  const database = new DatabaseSync(databaseFilePath, {
    readOnly: true,
  });

  try {
    const result = database
      .prepare('SELECT COUNT(*) AS count FROM schema_migrations')
      .get() as { count: number };

    return result.count;
  } finally {
    database.close();
  }
};

const readTableColumns = (
  databaseFilePath: string,
  tableName: string,
): string[] => {
  const database = new DatabaseSync(databaseFilePath, {
    readOnly: true,
  });

  try {
    return database
      .prepare(`PRAGMA table_info(${tableName})`)
      .all()
      .map((row) => String(row.name));
  } finally {
    database.close();
  }
};

const readPresentationJobStages = (
  databaseFilePath: string,
): Array<{ id: string; stage: string }> => {
  const database = new DatabaseSync(databaseFilePath, {
    readOnly: true,
  });

  try {
    return database
      .prepare('SELECT id, stage FROM presentation_jobs ORDER BY id')
      .all()
      .map((row) => ({
        id: String(row.id),
        stage: String(row.stage),
      }));
  } finally {
    database.close();
  }
};

const createLegacyPresentationJobsDatabase = (databaseFilePath: string): void => {
  const database = new DatabaseSync(databaseFilePath);

  try {
    database.exec(`
      CREATE TABLE schema_migrations (
        migration_id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE presentation_jobs (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'failed')),
        stage TEXT NOT NULL CHECK (
          stage IN (
            'idle',
            'collecting-sources',
            'building-research-brief',
            'building-plan',
            'awaiting-review',
            'building-deck',
            'exporting-pptx',
            'completed',
            'failed'
          )
        ),
        request_json TEXT NOT NULL,
        research_brief_json TEXT,
        plan_json TEXT,
        deck_json TEXT,
        exported_files_json TEXT NOT NULL DEFAULT '[]',
        error_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    const now = new Date().toISOString();
    const insertMigration = database.prepare(
      'INSERT INTO schema_migrations (migration_id, applied_at) VALUES (?, ?)',
    );

    [
      '0001_initial_schema',
      '0002_reader_annotations',
      '0003_paper_parsing_schema',
      '0004_search_projection_schema',
      '0005_reparse_parsed_papers_for_chunk_order',
      '0006_reparse_parsed_papers_for_pdf_y_direction',
      '0007_reparse_parsed_papers_for_column_line_order',
      '0008_ink_annotation_notes',
      '0009_text_annotation_presentation_style',
      '0010_presentation_jobs',
    ].forEach((migrationId) => insertMigration.run(migrationId, now));

    const insertJob = database.prepare(`
      INSERT INTO presentation_jobs (
        id, status, stage, request_json, research_brief_json, plan_json,
        deck_json, exported_files_json, error_message, created_at, updated_at
      )
      VALUES (?, 'active', ?, ?, NULL, NULL, NULL, '[]', NULL, ?, ?)
    `);
    const request = JSON.stringify({
      jobId: 'legacy-job',
      template: 'lab-meeting',
    });

    [
      'collecting-sources',
      'building-research-brief',
      'building-plan',
      'awaiting-review',
      'building-deck',
    ].forEach((stage, index) => {
      insertJob.run(`legacy-${index + 1}`, stage, request, now, now);
    });
  } finally {
    database.close();
  }
};

test('getPaperReaderDataPaths resolves the database file and working directories', () => {
  const userDataPath = 'C:\\Users\\tester\\AppData\\Roaming\\PaperReader';

  assert.deepEqual(getPaperReaderDataPaths(userDataPath), {
    userDataPath,
    databaseFilePath: join(userDataPath, 'app.db'),
    papersPath: join(userDataPath, 'papers'),
    cachePath: join(userDataPath, 'cache'),
    logsPath: join(userDataPath, 'logs'),
  });
});

test('initializeDatabase creates the paper parsing schema in a fresh user data directory', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const { database, paths } = initializeDatabase({ userDataPath });

    database.close();

    assert.equal(existsSync(paths.databaseFilePath), true);
    assert.equal(existsSync(paths.papersPath), true);
    assert.equal(existsSync(paths.cachePath), true);
    assert.equal(existsSync(paths.logsPath), true);
    assert.deepEqual(readUserTableNames(paths.databaseFilePath), [
      'app_settings',
      'folders',
      'paper_chunks',
      'paper_ink_annotations',
      'paper_sections',
      'paper_text_annotations',
      'papers',
      'presentation_jobs',
      'schema_migrations',
      'search_documents',
      'search_documents_fts',
    ]);
    assert.equal(
      readTableColumns(paths.databaseFilePath, 'papers').includes(
        'parse_error_message',
      ),
      true,
    );
    assert.equal(
      readTableColumns(paths.databaseFilePath, 'paper_ink_annotations').includes(
        'note_text',
      ),
      true,
    );
    assert.equal(
      readTableColumns(paths.databaseFilePath, 'paper_text_annotations').includes(
        'presentation_style',
      ),
      true,
    );
    assert.equal(readAppliedMigrationCount(paths.databaseFilePath), 12);
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('initializeDatabase can be run more than once without duplicating the first migration', () => {
  const userDataPath = createTempUserDataPath();

  try {
    const firstRun = initializeDatabase({ userDataPath });
    firstRun.database.close();

    const secondRun = initializeDatabase({ userDataPath });
    secondRun.database.close();

    assert.equal(readAppliedMigrationCount(secondRun.paths.databaseFilePath), 12);
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('initializeDatabase normalizes legacy presentation stages during PPTMaster migration', () => {
  const userDataPath = createTempUserDataPath();
  const databaseFilePath = join(userDataPath, 'app.db');

  try {
    createLegacyPresentationJobsDatabase(databaseFilePath);

    const { database, paths } = initializeDatabase({ userDataPath });
    database.close();

    assert.equal(readAppliedMigrationCount(paths.databaseFilePath), 12);
    assert.deepEqual(readPresentationJobStages(paths.databaseFilePath), [
      { id: 'legacy-1', stage: 'importing-sources' },
      { id: 'legacy-2', stage: 'creating-ppt-master-project' },
      { id: 'legacy-3', stage: 'building-design-confirmation' },
      { id: 'legacy-4', stage: 'awaiting-design-confirmation' },
      { id: 'legacy-5', stage: 'generating-svg' },
    ]);
  } finally {
    rmSync(userDataPath, { force: true, recursive: true });
  }
});

test('presentation jobs accept PPTMaster workflow stages', () => {
  const userDataPath = mkdtempSync(join(tmpdir(), 'paper-reader-pptmaster-stages-'));
  let database: DatabaseSync | null = null;

  try {
    ({ database } = initializeDatabase({ userDataPath }));
    const now = new Date().toISOString();
    const request = JSON.stringify({
      allowModelSupplement: true,
      assetPolicy: 'extract-or-fallback',
      citationPolicy: 'page-level-when-possible',
      createdAt: now,
      deckLength: 'standard',
      jobId: 'job-1',
      language: 'zh',
      mode: 'single-paper',
      paperIds: ['paper-1'],
      template: 'ppt-master-academic',
      updatedAt: now,
    });

    [
      'creating-ppt-master-project',
      'importing-sources',
      'building-design-confirmation',
      'awaiting-design-confirmation',
      'building-design-spec',
      'generating-svg',
      'checking-svg-quality',
      'finalizing-svg',
    ].forEach((stage, index) => {
      database.prepare(
        `
          INSERT INTO presentation_jobs (
            id, status, stage, request_json, research_brief_json, plan_json,
            deck_json, exported_files_json, error_message, created_at, updated_at
          )
          VALUES (?, 'active', ?, ?, NULL, NULL, NULL, '[]', NULL, ?, ?)
        `,
      ).run(`job-${index + 1}`, stage, request, now, now);
    });
  } finally {
    database?.close();
    rmSync(userDataPath, { force: true, recursive: true });
  }
});
