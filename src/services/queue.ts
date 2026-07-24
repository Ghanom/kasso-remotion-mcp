import db from '../database/index.js';
import logger from '../config/logger.js';
import { RenderingService } from './rendering.js';

const MAX_CONCURRENCY = parseInt(process.env.MAX_CONCURRENCY || '2', 10);
const MAX_RETRIES = parseInt(process.env.MAX_RETRIES || '3', 10);
const STUCK_JOB_TIMEOUT_MS = parseInt(process.env.STUCK_JOB_TIMEOUT_MS || '300000', 10); // 5 minutes default

export class RenderQueue {
  private static isRunning = false;
  private static activeCount = 0;
  private static schedulerInterval: NodeJS.Timeout | null = null;

  /**
   * Initializes the queue, recovers any crashed/unfinished tasks, and starts the scheduler.
   */
  public static async initialize(): Promise<void> {
    logger.info('Initializing RenderQueue and checking for unfinished tasks...');

    // Recover 'rendering' or 'queued' or 'pending' tasks on startup
    const unfinished = db.prepare(`
      SELECT * FROM renders
      WHERE status IN ('rendering', 'queued', 'pending')
    `).all() as any[];

    if (unfinished.length > 0) {
      logger.warn(`Found ${unfinished.length} unfinished render jobs on startup. Resetting them to 'pending' for retry.`);
      for (const render of unfinished) {
        db.prepare(`
          UPDATE renders
          SET status = 'pending', updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(render.id);
      }
    }

    // Start background scheduling loop
    this.startScheduler();
  }

  private static startScheduler(): void {
    if (this.schedulerInterval) {
      clearInterval(this.schedulerInterval);
    }

    this.schedulerInterval = setInterval(() => {
      this.schedule().catch((err) => {
        logger.error(err, 'Error in background scheduler iteration');
      });
    }, 1000); // Check every second

    logger.info(`RenderQueue background scheduler started. MAX_CONCURRENCY: ${MAX_CONCURRENCY}, STUCK_JOB_TIMEOUT: ${STUCK_JOB_TIMEOUT_MS}ms`);
  }

  /**
   * Enqueues a project render. Prevents duplicate rendering of the same project if already pending/rendering.
   */
  public static async enqueue(projectId: string): Promise<string> {
    logger.info(`Request to enqueue rendering for project: ${projectId}`);

    // Prevent duplicate: check if there's already an active render for this project
    const activeRender = db.prepare(`
      SELECT * FROM renders
      WHERE project_id = ? AND status IN ('pending', 'queued', 'rendering')
      LIMIT 1
    `).get(projectId) as any;

    if (activeRender) {
      logger.info(`Project ${projectId} already has an active render: ${activeRender.id} (status: ${activeRender.status}). Reusing existing render ID.`);
      return activeRender.id;
    }

    const { randomUUID } = await import('crypto');
    const renderId = randomUUID();

    db.prepare(`
      INSERT INTO renders (id, project_id, status, progress, queue_time, retry_count, created_at, updated_at)
      VALUES (?, ?, 'pending', 0, ?, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `).run(renderId, projectId, Date.now());

    logger.info(`Successfully enqueued Render ID: ${renderId} for Project ID: ${projectId}`);

    // Trigger scheduling immediately
    this.schedule().catch((err) => {
      logger.error(err, 'Error running schedule post-enqueue');
    });

    return renderId;
  }

  /**
   * Main scheduler logic. Acquires next available jobs and runs them within limit.
   */
  private static async schedule(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;

    try {
      // 1. Cancel/clean up stuck rendering jobs
      const cutoffTime = Date.now() - STUCK_JOB_TIMEOUT_MS;
      const stuckJobs = db.prepare(`
        SELECT * FROM renders
        WHERE status = 'rendering' AND strftime('%s', 'now') * 1000 - strftime('%s', updated_at) * 1000 > ?
      `).all(STUCK_JOB_TIMEOUT_MS) as any[];

      for (const job of stuckJobs) {
        logger.warn(`Job ${job.id} has been rendering for too long. Marking as failed (stuck timeout).`);
        db.prepare(`
          UPDATE renders
          SET status = 'failed', error_message = 'Render timeout exceeded. Process was terminated.', updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(job.id);
        this.activeCount = Math.max(0, this.activeCount - 1);
      }

      // 2. Fetch and run jobs up to MAX_CONCURRENCY
      while (this.activeCount < MAX_CONCURRENCY) {
        // Find next FIFO pending or queued job
        const nextJob = db.prepare(`
          SELECT * FROM renders
          WHERE status = 'pending'
          ORDER BY queue_time ASC, created_at ASC
          LIMIT 1
        `).get() as any;

        if (!nextJob) {
          break; // No pending jobs
        }

        // Lock/transition job state to rendering
        this.activeCount++;
        db.prepare(`
          UPDATE renders
          SET status = 'rendering', updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(nextJob.id);

        logger.info(`Starting execution of Render ID: ${nextJob.id} (Active count: ${this.activeCount}/${MAX_CONCURRENCY})`);

        // Execute task asynchronously
        this.executeJob(nextJob).catch((err) => {
          logger.error(err, `Unhandled exception in executeJob for ${nextJob.id}`);
        }).finally(() => {
          this.activeCount = Math.max(0, this.activeCount - 1);
          // Re-trigger scheduling to grab next queued jobs immediately
          this.schedule().catch(() => {});
        });
      }
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Executes the render pipeline. Handles retries and error updates in DB.
   */
  private static async executeJob(job: any): Promise<void> {
    const renderId = job.id;
    const projectId = job.project_id;
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as any;

    if (!project) {
      logger.error(`Project ${projectId} not found for render ${renderId}`);
      db.prepare(`
        UPDATE renders
        SET status = 'failed', error_message = 'Project not found.', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(renderId);
      return;
    }

    try {
      const renderResult = await RenderingService.executeRenderPipeline(renderId, project, job.queue_time || Date.now());
      logger.info(`Render ${renderId} successfully completed. Video: ${renderResult.videoUrl}`);
    } catch (err: any) {
      const currentRetry = job.retry_count || 0;
      logger.error(err, `Error executing render ${renderId} (Try ${currentRetry + 1}/${MAX_RETRIES})`);

      if (currentRetry < MAX_RETRIES) {
        // Re-queue
        db.prepare(`
          UPDATE renders
          SET status = 'pending', retry_count = ?, error_message = ?, stack_trace = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(currentRetry + 1, err.message || String(err), err.stack || null, renderId);
        logger.info(`Render ${renderId} re-queued for retry.`);
      } else {
        // Max retries reached
        db.prepare(`
          UPDATE renders
          SET status = 'failed', error_message = ?, stack_trace = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(err.message || String(err), err.stack || null, renderId);
        logger.error(`Render ${renderId} permanently failed after ${MAX_RETRIES} attempts.`);
      }
    }
  }

  /**
   * Cancels/Stops a pending or active rendering job.
   */
  public static cancelJob(renderId: string): boolean {
    const job = db.prepare('SELECT * FROM renders WHERE id = ?').get(renderId) as any;
    if (!job) return false;

    if (job.status === 'pending' || job.status === 'queued') {
      db.prepare(`
        UPDATE renders
        SET status = 'failed', error_message = 'Render cancelled by user.', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(renderId);
      logger.info(`Cancelled queued render job: ${renderId}`);
      return true;
    }

    if (job.status === 'rendering') {
      // For active rendering jobs, we transition DB state so the scheduler frees up slot.
      db.prepare(`
        UPDATE renders
        SET status = 'failed', error_message = 'Render cancelled by user. Terminating process.', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(renderId);
      logger.info(`Marked active rendering job ${renderId} as cancelled/failed.`);
      return true;
    }

    return false;
  }

  /**
   * Returns current statistics for the queue.
   */
  public static getStats(): { active: number; waiting: number; completed: number; failed: number } {
    const counts = db.prepare(`
      SELECT status, COUNT(*) as count
      FROM renders
      GROUP BY status
    `).all() as { status: string; count: number }[];

    const stats = { active: 0, waiting: 0, completed: 0, failed: 0 };
    for (const c of counts) {
      if (c.status === 'rendering') stats.active = c.count;
      else if (c.status === 'pending' || c.status === 'queued') stats.waiting += c.count;
      else if (c.status === 'completed') stats.completed = c.count;
      else if (c.status === 'failed') stats.failed = c.count;
    }

    return stats;
  }
}
