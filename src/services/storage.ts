import fs from 'fs';
import path from 'path';
import logger from '../config/logger.js';
import { RENDERS_PATH } from '../config/paths.js';

export interface StorageProvider {
  saveFile(fileName: string, content: Buffer | string): Promise<string>;
  getFileUrl(fileName: string): string;
}

export class LocalStorageProvider implements StorageProvider {
  private baseDir: string;
  private baseUrl: string;

  constructor() {
    this.baseDir = RENDERS_PATH;

    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }

    const port = process.env.PORT || '3000';
    // Use an environment variable for external domain or fallback to localhost
    const domain = process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`;
    this.baseUrl = `${domain}/renders`;

    logger.info(`LocalStorageProvider initialized. Serving static assets from ${this.baseDir} at endpoint ${this.baseUrl}`);
  }

  async saveFile(fileName: string, content: Buffer | string): Promise<string> {
    const filePath = path.join(this.baseDir, fileName);

    if (typeof content === 'string') {
      await fs.promises.writeFile(filePath, content, 'utf-8');
    } else {
      await fs.promises.writeFile(filePath, content);
    }

    logger.debug(`File saved successfully locally: ${filePath}`);
    return this.getFileUrl(fileName);
  }

  getFileUrl(fileName: string): string {
    return `${this.baseUrl}/${fileName}`;
  }
}

// Instantiate storage provider
export const storageProvider: StorageProvider = new LocalStorageProvider();
export default storageProvider;
