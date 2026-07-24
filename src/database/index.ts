import Database from 'better-sqlite3';
import logger from '../config/logger.js';
import { DATABASE_PATH } from '../config/paths.js';

logger.info(`Initializing SQLite Database at: ${DATABASE_PATH}`);
const db = new Database(DATABASE_PATH);

// Enable WAL mode for concurrency
db.pragma('journal_mode = WAL');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    template_id TEXT NOT NULL,
    title TEXT,
    subtitle TEXT,
    description TEXT,
    logo TEXT,
    images TEXT, -- JSON array of strings
    primary_color TEXT,
    secondary_color TEXT,
    background_color TEXT,
    duration INTEGER DEFAULT 30,
    fps INTEGER DEFAULT 30,
    width INTEGER DEFAULT 1920,
    height INTEGER DEFAULT 1080,
    music_url TEXT,
    voice_url TEXT,
    subtitles_url TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(template_id) REFERENCES templates(id)
  );

  CREATE TABLE IF NOT EXISTS renders (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    status TEXT NOT NULL, -- 'pending' | 'rendering' | 'completed' | 'failed' | 'queued'
    progress REAL DEFAULT 0,
    video_url TEXT,
    thumbnail_url TEXT,
    error_message TEXT,
    stack_trace TEXT,
    queue_time INTEGER, -- Timestamp in ms when queued
    bundle_duration INTEGER, -- ms
    render_duration INTEGER, -- ms
    file_size INTEGER, -- bytes
    retry_count INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(project_id) REFERENCES projects(id)
  );
`);

// Insert default templates if not exist
const insertTemplate = db.prepare(`
  INSERT OR IGNORE INTO templates (id, name, description)
  VALUES (?, ?, ?)
`);

const defaultTemplates = [
  { id: 'saas-promo', name: 'SaaS Promo', description: 'Highlight features and benefits of a SaaS product.' },
  { id: 'product-showcase', name: 'Product Showcase', description: 'Showcase physical or digital products in high-quality animations.' },
  { id: 'social-media-ad', name: 'Social Media Ad', description: 'Eye-catching advertisements for social feeds.' },
  { id: 'startup-pitch', name: 'Startup Pitch', description: 'Present a business idea or pitching deck cleanly.' },
  { id: 'explainer-video', name: 'Explainer Video', description: 'Easily explain complex systems or architectures.' },
  { id: 'corporate-presentation', name: 'Corporate Presentation', description: 'Clean slides and charts for corporate environments.' },
  { id: 'logo-animation', name: 'Logo Animation', description: 'Animate brand assets or logos smoothly.' },
  { id: 'app-demo', name: 'App Demo', description: 'Iterate or showcase a mobile/web app demo with phone frame mockups.' }
];

db.transaction(() => {
  for (const t of defaultTemplates) {
    insertTemplate.run(t.id, t.name, t.description);
  }
})();

logger.info('Database tables initialized and populated with default templates.');

export default db;
