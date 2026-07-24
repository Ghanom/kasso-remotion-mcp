import path from 'path';
import fs from 'fs';
import logger from './logger.js';

const RENDER_DATA_DIR = '/data';

let baseDbDir: string;
let dbPath: string;
let rendersDir: string;

try {
  // Check if /data is writable or exists
  if (fs.existsSync(RENDER_DATA_DIR)) {
    logger.info(`Detected Render Persistent Disk at ${RENDER_DATA_DIR}`);
    baseDbDir = path.join(RENDER_DATA_DIR, 'database');
    dbPath = path.join(baseDbDir, 'data.db');
    rendersDir = path.join(RENDER_DATA_DIR, 'renders');
  } else {
    logger.info(`Render Persistent Disk not detected. Falling back to local working directory.`);
    baseDbDir = process.cwd();
    dbPath = path.resolve(process.cwd(), 'data.db');
    rendersDir = path.resolve(process.cwd(), 'public/renders');
  }
} catch (err: any) {
  logger.error(err, `Error during persistent disk check, falling back to local working directory`);
  baseDbDir = process.cwd();
  dbPath = path.resolve(process.cwd(), 'data.db');
  rendersDir = path.resolve(process.cwd(), 'public/renders');
}

// Ensure directories exist
if (!fs.existsSync(baseDbDir)) {
  try {
    fs.mkdirSync(baseDbDir, { recursive: true });
  } catch (err: any) {
    logger.error(err, `Failed to create database directory ${baseDbDir}`);
  }
}
if (!fs.existsSync(rendersDir)) {
  try {
    fs.mkdirSync(rendersDir, { recursive: true });
  } catch (err: any) {
    logger.error(err, `Failed to create renders directory ${rendersDir}`);
  }
}

export { dbPath as DATABASE_PATH, rendersDir as RENDERS_PATH };
