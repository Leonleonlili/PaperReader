import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  requeuePaperParseFailuresForPdfJsAssetRepair,
  requeueParsedPapersForChunkOrderRepair,
} from './managePaperParsing';

const FIRST_MIGRATION_ID = '0001_initial_schema';
const SECOND_MIGRATION_ID = '0002_reader_annotations';
const THIRD_MIGRATION_ID = '0003_paper_parsing_schema';
const FOURTH_MIGRATION_ID = '0004_search_projection_schema';
const FIFTH_MIGRATION_ID = '0005_reparse_parsed_papers_for_chunk_order';
const SIXTH_MIGRATION_ID = '0006_reparse_parsed_papers_for_pdf_y_direction';
const SEVENTH_MIGRATION_ID = '0007_reparse_parsed_papers_for_column_line_order';
const EIGHTH_MIGRATION_ID = '0008_ink_annotation_notes';
const NINTH_MIGRATION_ID = '0009_text_annotation_presentation_style';
const TENTH_MIGRATION_ID = '0010_presentation_jobs';
const ELEVENTH_MIGRATION_ID = '0011_ppt_master_presentation_stages';
const TWELFTH_MIGRATION_ID = '0012_reparse_failed_papers_for_pdfjs_assets';

const CREATE_SCHEMA_MIGRATIONS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    migration_id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  );
`;

const INITIAL_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (trim(name) <> ''),
    color TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS papers (
    id TEXT PRIMARY KEY,
    folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('imported', 'arxiv')),
    title TEXT NOT NULL,
    authors_json TEXT NOT NULL DEFAULT '[]',
    abstract_text TEXT NOT NULL DEFAULT '',
    introduction_text TEXT,
    pdf_path TEXT NOT NULL,
    original_file_name TEXT NOT NULL,
    file_hash TEXT,
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    doi TEXT,
    arxiv_id TEXT,
    publication_year INTEGER,
    venue TEXT,
    import_status TEXT NOT NULL CHECK (import_status IN ('pending', 'ready', 'failed')),
    parse_status TEXT NOT NULL CHECK (parse_status IN ('pending', 'done', 'failed')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_papers_folder_id ON papers(folder_id);
  CREATE INDEX IF NOT EXISTS idx_papers_source_type ON papers(source_type);
  CREATE INDEX IF NOT EXISTS idx_papers_file_hash ON papers(file_hash);
  CREATE INDEX IF NOT EXISTS idx_papers_arxiv_id ON papers(arxiv_id);

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

const READER_ANNOTATION_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS paper_text_annotations (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL CHECK (page_number > 0),
    selected_text TEXT NOT NULL CHECK (trim(selected_text) <> ''),
    note_text TEXT,
    color TEXT NOT NULL CHECK (trim(color) <> ''),
    presentation_style TEXT NOT NULL DEFAULT 'highlight'
      CHECK (presentation_style IN ('highlight', 'underline', 'squiggle')),
    rectangles_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_paper_text_annotations_paper_id
    ON paper_text_annotations(paper_id);
  CREATE INDEX IF NOT EXISTS idx_paper_text_annotations_paper_page
    ON paper_text_annotations(paper_id, page_number);

  CREATE TABLE IF NOT EXISTS paper_ink_annotations (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL CHECK (page_number > 0),
    color TEXT NOT NULL CHECK (trim(color) <> ''),
    note_text TEXT,
    stroke_width REAL NOT NULL CHECK (stroke_width > 0),
    points_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_paper_ink_annotations_paper_id
    ON paper_ink_annotations(paper_id);
  CREATE INDEX IF NOT EXISTS idx_paper_ink_annotations_paper_page
    ON paper_ink_annotations(paper_id, page_number);
`;

const PAPER_PARSING_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS paper_sections (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    section_type TEXT NOT NULL CHECK (section_type IN ('abstract', 'introduction')),
    section_title TEXT NOT NULL,
    page_start INTEGER NOT NULL CHECK (page_start > 0),
    page_end INTEGER NOT NULL CHECK (page_end >= page_start),
    content TEXT NOT NULL CHECK (trim(content) <> ''),
    extraction_method TEXT NOT NULL CHECK (trim(extraction_method) <> ''),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_paper_sections_paper_id
    ON paper_sections(paper_id);
  CREATE INDEX IF NOT EXISTS idx_paper_sections_section_type
    ON paper_sections(section_type);

  CREATE TABLE IF NOT EXISTS paper_chunks (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL CHECK (page_number > 0),
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
    section_type TEXT CHECK (section_type IN ('abstract', 'introduction')),
    text_content TEXT NOT NULL CHECK (trim(text_content) <> ''),
    char_start INTEGER,
    char_end INTEGER,
    bbox_json TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_paper_chunks_paper_id
    ON paper_chunks(paper_id);
  CREATE INDEX IF NOT EXISTS idx_paper_chunks_page_number
    ON paper_chunks(paper_id, page_number);
`;

const SEARCH_PROJECTION_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS search_documents (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    source_kind TEXT NOT NULL CHECK (source_kind IN ('title', 'chunk')),
    source_ref_id TEXT NOT NULL,
    page_number INTEGER,
    chunk_index INTEGER,
    text_content TEXT NOT NULL CHECK (trim(text_content) <> ''),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_search_documents_paper_id
    ON search_documents(paper_id);
  CREATE INDEX IF NOT EXISTS idx_search_documents_source_kind
    ON search_documents(source_kind);
  CREATE INDEX IF NOT EXISTS idx_search_documents_paper_source_ref
    ON search_documents(paper_id, source_ref_id);

  CREATE VIRTUAL TABLE IF NOT EXISTS search_documents_fts USING fts5(
    search_document_id UNINDEXED,
    search_text,
    tokenize = 'porter unicode61'
  );
`;

const PRESENTATION_JOB_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS presentation_jobs (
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

  CREATE INDEX IF NOT EXISTS idx_presentation_jobs_updated_at
    ON presentation_jobs(updated_at DESC);
`;

const PPT_MASTER_PRESENTATION_JOB_SCHEMA_SQL = `
  CREATE TABLE presentation_jobs_next (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'failed')),
    stage TEXT NOT NULL CHECK (
      stage IN (
        'idle',
        'creating-ppt-master-project',
        'importing-sources',
        'building-design-confirmation',
        'awaiting-design-confirmation',
        'building-design-spec',
        'generating-svg',
        'checking-svg-quality',
        'finalizing-svg',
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
`;

export interface PaperReaderDataPaths {
  userDataPath: string;
  databaseFilePath: string;
  papersPath: string;
  cachePath: string;
  logsPath: string;
}

export interface InitializedDatabase {
  database: DatabaseSync;
  paths: PaperReaderDataPaths;
}

export const getPaperReaderDataPaths = (
  userDataPath: string,
): PaperReaderDataPaths => {
  return {
    userDataPath,
    databaseFilePath: join(userDataPath, 'app.db'),
    papersPath: join(userDataPath, 'papers'),
    cachePath: join(userDataPath, 'cache'),
    logsPath: join(userDataPath, 'logs'),
  };
};

const ensurePaperReaderDataDirectories = (
  paths: PaperReaderDataPaths,
): void => {
  [
    paths.userDataPath,
    paths.papersPath,
    paths.cachePath,
    paths.logsPath,
  ].forEach((path) => {
    mkdirSync(path, { recursive: true });
  });
};

const hasAppliedMigration = (
  database: DatabaseSync,
  migrationId: string,
): boolean => {
  const result = database
    .prepare(
      `
        SELECT migration_id
        FROM schema_migrations
        WHERE migration_id = ?
      `,
    )
    .get(migrationId) as { migration_id: string } | undefined;

  return result !== undefined;
};

const hasTableColumn = (
  database: DatabaseSync,
  tableName: string,
  columnName: string,
): boolean => {
  return (
    database
      .prepare(`PRAGMA table_info(${tableName})`)
      .all() as Array<{ name: string }>
  ).some((column) => column.name === columnName);
};

const hasTable = (database: DatabaseSync, tableName: string): boolean => {
  const result = database
    .prepare(
      `
        SELECT name
        FROM sqlite_master
        WHERE type = 'table'
          AND name = ?
      `,
    )
    .get(tableName) as { name: string } | undefined;

  return result !== undefined;
};

const applySchemaMigration = (
  database: DatabaseSync,
  migrationId: string,
  migrationSql: string | (() => void),
): void => {
  database.exec(CREATE_SCHEMA_MIGRATIONS_TABLE_SQL);

  if (hasAppliedMigration(database, migrationId)) {
    return;
  }

  database.exec('BEGIN');

  try {
    if (typeof migrationSql === 'string') {
      database.exec(migrationSql);
    } else {
      migrationSql();
    }
    database
      .prepare(
        `
          INSERT INTO schema_migrations (migration_id, applied_at)
          VALUES (?, ?)
        `,
      )
      .run(migrationId, new Date().toISOString());
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
};

const applyPaperParsingMigration = (database: DatabaseSync): void => {
  if (!hasTableColumn(database, 'papers', 'parse_error_message')) {
    database.exec('ALTER TABLE papers ADD COLUMN parse_error_message TEXT');
  }

  database.exec(PAPER_PARSING_SCHEMA_SQL);
};

const applyInkAnnotationNotesMigration = (database: DatabaseSync): void => {
  if (!hasTableColumn(database, 'paper_ink_annotations', 'note_text')) {
    database.exec('ALTER TABLE paper_ink_annotations ADD COLUMN note_text TEXT');
  }
};

const applyTextAnnotationPresentationStyleMigration = (database: DatabaseSync): void => {
  if (!hasTableColumn(database, 'paper_text_annotations', 'presentation_style')) {
    database.exec(
      `ALTER TABLE paper_text_annotations
        ADD COLUMN presentation_style TEXT NOT NULL DEFAULT 'highlight'
        CHECK (presentation_style IN ('highlight', 'underline', 'squiggle'))`,
    );
  }
};

const normalizePresentationStageForPptMaster = (stage: string): string => {
  switch (stage) {
    case 'collecting-sources':
      return 'importing-sources';
    case 'building-research-brief':
      return 'creating-ppt-master-project';
    case 'building-plan':
      return 'building-design-confirmation';
    case 'awaiting-review':
      return 'awaiting-design-confirmation';
    case 'building-deck':
      return 'generating-svg';
    default:
      return stage;
  }
};

const applyPptMasterPresentationStageMigration = (
  database: DatabaseSync,
): void => {
  database.exec(PPT_MASTER_PRESENTATION_JOB_SCHEMA_SQL);

  const rows = database.prepare('SELECT * FROM presentation_jobs').all() as Array<{
    created_at: string;
    deck_json: string | null;
    error_message: string | null;
    exported_files_json: string;
    id: string;
    plan_json: string | null;
    request_json: string;
    research_brief_json: string | null;
    stage: string;
    status: string;
    updated_at: string;
  }>;

  const insert = database.prepare(`
    INSERT INTO presentation_jobs_next (
      id,
      status,
      stage,
      request_json,
      research_brief_json,
      plan_json,
      deck_json,
      exported_files_json,
      error_message,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  rows.forEach((row) => {
    insert.run(
      row.id,
      row.status,
      normalizePresentationStageForPptMaster(row.stage),
      row.request_json,
      row.research_brief_json,
      row.plan_json,
      row.deck_json,
      row.exported_files_json,
      row.error_message,
      row.created_at,
      row.updated_at,
    );
  });

  database.exec(`
    DROP TABLE presentation_jobs;
    ALTER TABLE presentation_jobs_next RENAME TO presentation_jobs;
    CREATE INDEX IF NOT EXISTS idx_presentation_jobs_updated_at
      ON presentation_jobs(updated_at DESC);
  `);
};

const applySchemaMigrations = (database: DatabaseSync): void => {
  applySchemaMigration(database, FIRST_MIGRATION_ID, INITIAL_SCHEMA_SQL);
  applySchemaMigration(database, SECOND_MIGRATION_ID, READER_ANNOTATION_SCHEMA_SQL);
  applySchemaMigration(database, THIRD_MIGRATION_ID, () =>
    applyPaperParsingMigration(database),
  );
  applySchemaMigration(
    database,
    FOURTH_MIGRATION_ID,
    SEARCH_PROJECTION_SCHEMA_SQL,
  );
  applySchemaMigration(database, FIFTH_MIGRATION_ID, () =>
    requeueParsedPapersForChunkOrderRepair(database),
  );
  applySchemaMigration(database, SIXTH_MIGRATION_ID, () =>
    requeueParsedPapersForChunkOrderRepair(database),
  );
  applySchemaMigration(database, SEVENTH_MIGRATION_ID, () =>
    requeueParsedPapersForChunkOrderRepair(database),
  );
  applySchemaMigration(database, EIGHTH_MIGRATION_ID, () =>
    applyInkAnnotationNotesMigration(database),
  );
  applySchemaMigration(database, NINTH_MIGRATION_ID, () =>
    applyTextAnnotationPresentationStyleMigration(database),
  );
  applySchemaMigration(
    database,
    TENTH_MIGRATION_ID,
    PRESENTATION_JOB_SCHEMA_SQL,
  );
  applySchemaMigration(database, ELEVENTH_MIGRATION_ID, () =>
    applyPptMasterPresentationStageMigration(database),
  );
  applySchemaMigration(database, TWELFTH_MIGRATION_ID, () => {
    if (hasTable(database, 'papers')) {
      requeuePaperParseFailuresForPdfJsAssetRepair(database);
    }
  });
};

export const initializeDatabase = ({
  userDataPath,
}: {
  userDataPath: string;
}): InitializedDatabase => {
  const paths = getPaperReaderDataPaths(userDataPath);

  ensurePaperReaderDataDirectories(paths);

  const database = new DatabaseSync(paths.databaseFilePath, {
    enableForeignKeyConstraints: true,
    timeout: 5000,
  });

  applySchemaMigrations(database);

  return {
    database,
    paths,
  };
};
