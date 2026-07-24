import { bundle } from '@remotion/bundler';
import { getCompositions, renderStill, renderMedia } from '@remotion/renderer';
import path from 'path';
import fs from 'fs';
import logger from '../config/logger.js';
import db from '../database/index.js';
import storageProvider from './storage.js';

let bundlePromise: Promise<string> | null = null;

export interface RenderPipelineResult {
  videoUrl: string;
  thumbnailUrl?: string;
}

export class RenderingService {
  /**
   * Bundles the Remotion project programmatically.
   * Leverages a cached promise so we only bundle once per process lifecycle.
   */
  public static getBundle(): Promise<string> {
    if (!bundlePromise) {
      const entryPoint = path.resolve(process.cwd(), 'src/remotion-entry.ts');
      logger.info(`Starting Remotion bundle process for entry point: ${entryPoint}`);
      const startTime = Date.now();
      bundlePromise = bundle({
        entryPoint,
        webpackOverride: (config) => {
          // Add any production optimizations or loader modifications if needed here
          return config;
        }
      })
        .then((pathStr) => {
          const duration = Date.now() - startTime;
          logger.info(`Remotion bundle generated successfully at: ${pathStr} in ${duration}ms`);
          return pathStr;
        })
        .catch((err) => {
          logger.error(err, 'Failed to generate Remotion bundle');
          bundlePromise = null;
          throw err;
        });
    }
    return bundlePromise;
  }

  /**
   * Generates a static thumbnail frame for a project.
   */
  public static async generateThumbnail(projectId: string, frame: number = 30): Promise<string> {
    const startTime = Date.now();
    logger.info(`Generating thumbnail for Project ID: ${projectId} at frame ${frame}`);

    // Retrieve project from SQLite
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as any;
    if (!project) {
      throw new Error(`Project with ID ${projectId} not found.`);
    }

    const bundlePath = await this.getBundle();

    // Parse images array
    let imagesArr: string[] = [];
    try {
      imagesArr = JSON.parse(project.images || '[]');
    } catch {
      imagesArr = [];
    }

    const inputProps = {
      title: project.title || undefined,
      subtitle: project.subtitle || undefined,
      description: project.description || undefined,
      logo: project.logo || undefined,
      images: imagesArr,
      primaryColor: project.primary_color || undefined,
      secondaryColor: project.secondary_color || undefined,
      backgroundColor: project.background_color || undefined,
      duration: project.duration || 30
    };

    const compositions = await getCompositions(bundlePath, { inputProps });
    const comp = compositions.find((c) => c.id === project.template_id);
    if (!comp) {
      throw new Error(`Template composition ${project.template_id} not found in bundle.`);
    }

    const outName = `thumb-${projectId}-${frame}.png`;
    const tempOutPath = path.resolve(process.cwd(), outName);

    try {
      logger.debug(`Rendering still frame using @remotion/renderer...`);
      await renderStill({
        composition: comp,
        serveUrl: bundlePath,
        frame,
        output: tempOutPath,
        inputProps,
        chromiumOptions: {
          gl: 'angle'
        }
      });

      const fileBuffer = await fs.promises.readFile(tempOutPath);
      const uploadedUrl = await storageProvider.saveFile(outName, fileBuffer);

      // Save thumbnail metadata to renders table if we find an active render, or update database
      db.prepare(`
        UPDATE renders
        SET thumbnail_url = ?, updated_at = CURRENT_TIMESTAMP
        WHERE project_id = ?
      `).run(uploadedUrl, projectId);

      const duration = Date.now() - startTime;
      logger.info({ projectId, duration, size: fileBuffer.length, path: uploadedUrl }, 'Thumbnail generated successfully');
      return uploadedUrl;
    } finally {
      // Cleanup temp file
      await fs.promises.unlink(tempOutPath).catch(() => {});
    }
  }

  /**
   * Synchronously runs the render pipeline for a single dequeued task.
   * Do not call this directly; use RenderQueue.enqueue instead.
   */
  public static async executeRenderPipeline(renderId: string, project: any, queueTime: number): Promise<RenderPipelineResult> {
    const qDuration = Date.now() - queueTime;
    logger.info({ renderId, projectId: project.id, queueDurationMs: qDuration }, `Starting render pipeline processing`);

    const bundleStart = Date.now();
    const bundlePath = await this.getBundle();
    const bundleDuration = Date.now() - bundleStart;

    let imagesArr: string[] = [];
    try {
      imagesArr = JSON.parse(project.images || '[]');
    } catch {
      imagesArr = [];
    }

    const inputProps = {
      title: project.title || undefined,
      subtitle: project.subtitle || undefined,
      description: project.description || undefined,
      logo: project.logo || undefined,
      images: imagesArr,
      primaryColor: project.primary_color || undefined,
      secondaryColor: project.secondary_color || undefined,
      backgroundColor: project.background_color || undefined,
      duration: project.duration || 30
    };

    const compositions = await getCompositions(bundlePath, { inputProps });
    const comp = compositions.find((c) => c.id === project.template_id);
    if (!comp) {
      throw new Error(`Template composition ${project.template_id} not found in bundle.`);
    }

    const outName = `render-${renderId}.mp4`;
    const tempOutPath = path.resolve(process.cwd(), outName);

    const renderStart = Date.now();
    try {
      logger.info(`Beginning @remotion/renderer compilation process for Render ID ${renderId}...`);

      await renderMedia({
        codec: 'h264',
        composition: {
          ...comp,
          durationInFrames: (project.duration || 30) * (project.fps || 30),
          fps: project.fps || 30,
          width: project.width || 1920,
          height: project.height || 1080
        },
        serveUrl: bundlePath,
        outputLocation: tempOutPath,
        inputProps,
        onProgress: (progressInfo) => {
          const percent = progressInfo.progress * 100;
          db.prepare(`
            UPDATE renders
            SET progress = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).run(percent, renderId);
          logger.debug(`Render ${renderId} Progress: ${percent.toFixed(1)}%`);
        },
        chromiumOptions: {
          gl: 'angle'
        }
      });

      const renderDuration = Date.now() - renderStart;
      logger.info(`Compilation complete. Uploading Render ID ${renderId} to storage...`);

      const fileBuffer = await fs.promises.readFile(tempOutPath);
      const uploadedVideoUrl = await storageProvider.saveFile(outName, fileBuffer);

      // Save static frame still thumbnail too
      const thumbUrl = await this.generateThumbnail(project.id, 30).catch((err) => {
        logger.error(err, 'Thumbnail generation skipped during rendering pipeline failure');
        return undefined;
      });

      // Update database state with full statistics
      db.prepare(`
        UPDATE renders
        SET status = 'completed',
            progress = 100,
            video_url = ?,
            thumbnail_url = ?,
            queue_time = ?,
            bundle_duration = ?,
            render_duration = ?,
            file_size = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(uploadedVideoUrl, thumbUrl || null, qDuration, bundleDuration, renderDuration, fileBuffer.length, renderId);

      logger.info({
        renderId,
        projectId: project.id,
        queueTimeMs: qDuration,
        bundleDurationMs: bundleDuration,
        renderDurationMs: renderDuration,
        fileSize: fileBuffer.length,
        outputPath: uploadedVideoUrl
      }, `Render successfully compiled, saved, and completed.`);

      return {
        videoUrl: uploadedVideoUrl,
        thumbnailUrl: thumbUrl
      };
    } finally {
      // Cleanup local temp video
      await fs.promises.unlink(tempOutPath).catch(() => {});
    }
  }

  /**
   * Kept for backward compatibility but modified to redirect to the persistent RenderQueue.
   */
  public static async renderVideo(projectId: string): Promise<string> {
    const { RenderQueue } = await import('./queue.js');
    return RenderQueue.enqueue(projectId);
  }
}
