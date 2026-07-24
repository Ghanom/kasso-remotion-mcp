import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { randomUUID } from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import logger from './config/logger.js';
import db from './database/index.js';
import { RenderingService } from './services/rendering.js';
import { RenderQueue } from './services/queue.js';
import { RENDERS_PATH } from './config/paths.js';

dotenv.config();

// Initialize the queue and recover tasks
RenderQueue.initialize().then(() => {
  logger.info('RenderQueue successfully initialized.');
}).catch((err) => {
  logger.error(err, 'Failed to initialize RenderQueue');
});

const app = express();
const port = process.env.PORT || '3000';

// Middlewares
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors());
app.use(express.json());

// Serve static renders
app.use('/renders', express.static(RENDERS_PATH));

// Standard Endpoints
app.get('/', (req, res) => {
  res.json({
    name: 'Kasso Remotion MCP Server',
    status: 'online',
    description: 'Automated video generation engine for Kasso AI'
  });
});

app.get('/health', (req, res) => {
  let dbStatus = 'OK';
  try {
    db.prepare('SELECT 1').get();
  } catch (err) {
    dbStatus = 'DOWN';
  }

  const memoryUsage = process.memoryUsage();
  const uptime = process.uptime();

  // Get directory stats for RENDERS_PATH
  let storageUsageBytes = 0;
  try {
    const files = fs.readdirSync(RENDERS_PATH);
    for (const f of files) {
      const stat = fs.statSync(path.join(RENDERS_PATH, f));
      if (stat.isFile()) {
        storageUsageBytes += stat.size;
      }
    }
  } catch (err) {
    logger.warn(err, `Failed to calculate storage usage for ${RENDERS_PATH}`);
  }

  const queueStats = RenderQueue.getStats();

  res.json({
    status: dbStatus === 'OK' ? 'OK' : 'DEGRADED',
    version: '1.0.0',
    uptime,
    database: {
      status: dbStatus
    },
    queue: {
      activeJobs: queueStats.active,
      waitingJobs: queueStats.waiting,
      completedJobs: queueStats.completed,
      failedJobs: queueStats.failed
    },
    system: {
      memory: {
        rss: `${(memoryUsage.rss / 1024 / 1024).toFixed(2)} MB`,
        heapTotal: `${(memoryUsage.heapTotal / 1024 / 1024).toFixed(2)} MB`,
        heapUsed: `${(memoryUsage.heapUsed / 1024 / 1024).toFixed(2)} MB`,
        external: `${(memoryUsage.external / 1024 / 1024).toFixed(2)} MB`
      },
      cpu: process.cpuUsage(),
      storage: {
        rendersDirSize: `${(storageUsageBytes / 1024 / 1024).toFixed(2)} MB`
      }
    }
  });
});

app.get('/version', (req, res) => {
  res.json({ version: '1.0.0' });
});

// Create MCP Server instance
const mcpServer = new Server({
  name: 'kasso-remotion-mcp',
  version: '1.0.0'
}, {
  capabilities: {
    tools: {}
  }
});

// Setup dynamic map of session ID to SSEServerTransport for multi-client concurrency
const transports: { [sessionId: string]: SSEServerTransport } = {};

// GET /mcp - Establish SSE connection
app.get('/mcp', async (req, res) => {
  logger.info('Received SSE connection request on /mcp');
  const transport = new SSEServerTransport('/mcp/messages', res);
  const sessionId = transport.sessionId;

  transports[sessionId] = transport;
  logger.info(`New transport registered. Session ID: ${sessionId}`);

  res.on('close', () => {
    logger.info(`SSE Connection closed. Cleaning up Session ID: ${sessionId}`);
    delete transports[sessionId];
  });

  await mcpServer.connect(transport);
});

// POST /mcp/messages - Client sends messages to this endpoint
app.post('/mcp/messages', async (req, res) => {
  const sessionId = req.query.sessionId;
  logger.debug(`Received POST message request. Session ID query: ${sessionId}`);

  if (typeof sessionId !== 'string') {
    res.status(400).json({ error: 'Missing or invalid sessionId parameter.' });
    return;
  }

  const transport = transports[sessionId];
  if (!transport) {
    res.status(400).json({ error: `No active SSE transport found for session ID: ${sessionId}` });
    return;
  }

  try {
    // Explicitly pass req.body as the last argument to prevent read stream errors on newer MCP SDK versions
    await transport.handlePostMessage(req, res, req.body);
  } catch (err: any) {
    logger.error(err, `Error handling POST message for session ${sessionId}`);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
});

// Implement MCP tools
const TOOL_DEFINITIONS = [
  {
    name: 'create_video',
    description: 'Initializes a new video composition project using a specified template.',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string', description: 'ID of the template (e.g. saas-promo, product-showcase, app-demo, logo-animation)' },
        title: { type: 'string', description: 'Main title of the video' },
        subtitle: { type: 'string', description: 'Subtitle of the video' },
        description: { type: 'string', description: 'Body text or descriptive caption' }
      },
      required: ['templateId']
    }
  },
  {
    name: 'render_video',
    description: 'Trigger asynchronous rendering of the chosen project to high definition MP4.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'The unique Project ID to compile.' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'preview_video',
    description: 'Generate static preview parameters or links for instant browser presentation.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Project ID to preview.' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'list_templates',
    description: 'Lists all available pre-designed video templates and layouts.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'replace_text',
    description: 'Updates primary texts, subtitles, and paragraphs on the active canvas.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        title: { type: 'string', description: 'New Title.' },
        subtitle: { type: 'string', description: 'New Subtitle.' },
        description: { type: 'string', description: 'New Body text.' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'replace_logo',
    description: 'Modifies the brand asset or logomark URL of the composition.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        logoUrl: { type: 'string', description: 'Direct URL to a transparent brand logomark.' }
      },
      required: ['projectId', 'logoUrl']
    }
  },
  {
    name: 'replace_images',
    description: 'Updates image slots or slides in the composition dynamically.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        images: { type: 'array', items: { type: 'string' }, description: 'Array of direct image URLs.' }
      },
      required: ['projectId', 'images']
    }
  },
  {
    name: 'replace_colors',
    description: 'Changes primary, secondary, and background theme colors.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        primaryColor: { type: 'string', description: 'Hex color string (e.g. #3b82f6)' },
        secondaryColor: { type: 'string', description: 'Hex color string (e.g. #10b981)' },
        backgroundColor: { type: 'string', description: 'Hex color string (e.g. #020617)' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'replace_music',
    description: 'Changes the background audio soundtrack of the rendering engine.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        musicUrl: { type: 'string', description: 'Direct audio URL.' }
      },
      required: ['projectId', 'musicUrl']
    }
  },
  {
    name: 'replace_voice',
    description: 'Specifies voiceover track URLs to compile into the audio timeline.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        voiceUrl: { type: 'string', description: 'Direct audio URL to TTS voiceover.' }
      },
      required: ['projectId', 'voiceUrl']
    }
  },
  {
    name: 'replace_subtitles',
    description: 'Registers descriptive subtitle files (SRT, VTT) or text blocks.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        subtitlesUrl: { type: 'string', description: 'Direct URL to subtitles asset.' }
      },
      required: ['projectId', 'subtitlesUrl']
    }
  },
  {
    name: 'change_duration',
    description: 'Adjusts timeline length of the dynamic composition.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        duration: { type: 'integer', description: 'Duration in seconds.' }
      },
      required: ['projectId', 'duration']
    }
  },
  {
    name: 'change_resolution',
    description: 'Reconfigures canvas output dimensions.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        width: { type: 'integer', description: 'Width in pixels.' },
        height: { type: 'integer', description: 'Height in pixels.' }
      },
      required: ['projectId', 'width', 'height']
    }
  },
  {
    name: 'change_fps',
    description: 'Adjusts rendering performance frame-per-second values.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        fps: { type: 'integer', description: 'FPS rate (30 or 60).' }
      },
      required: ['projectId', 'fps']
    }
  },
  {
    name: 'generate_thumbnail',
    description: 'Renders and uploads a static preview image frame of the active project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Active Project ID.' },
        frame: { type: 'integer', description: 'The timeline frame number to capture (defaults to 30).' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'video_status',
    description: 'Checks compiling percentage and progress status of an active render ID.',
    inputSchema: {
      type: 'object',
      properties: {
        renderId: { type: 'string', description: 'The active Render ID.' }
      },
      required: ['renderId']
    }
  },
  {
    name: 'download_video',
    description: 'Retrieves completed static video compilation and thumbnail URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        renderId: { type: 'string', description: 'The target Render ID.' }
      },
      required: ['renderId']
    }
  },
  {
    name: 'list_projects',
    description: 'Lists all available project configurations and their state metadata.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'delete_project',
    description: 'Removes a project configuration and also cleans up its rendering files and db records.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Unique Project ID to delete.' }
      },
      required: ['projectId']
    }
  },
  {
    name: 'clean_old_renders',
    description: 'Frees up disk space by purging local rendering files older than a specified duration in days.',
    inputSchema: {
      type: 'object',
      properties: {
        olderThanDays: { type: 'integer', description: 'Purge renders completed older than this amount of days (default 7).' }
      }
    }
  }
];

mcpServer.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools: TOOL_DEFINITIONS };
});

mcpServer.setRequestHandler(CallToolRequestSchema, async (request) => {
  const toolName = request.params.name;
  const args = request.params.arguments || {};

  logger.info(`Received tool invocation request: ${toolName}`);

  try {
    switch (toolName) {
      case 'create_video': {
        const { templateId, title, subtitle, description } = z.object({
          templateId: z.string(),
          title: z.string().optional(),
          subtitle: z.string().optional(),
          description: z.string().optional()
        }).parse(args);

        const projectId = randomUUID();
        db.prepare(`
          INSERT INTO projects (id, template_id, title, subtitle, description, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `).run(projectId, templateId, title || null, subtitle || null, description || null);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Video project initialized successfully.' }, null, 2)
          }]
        };
      }

      case 'render_video': {
        const { projectId } = z.object({ projectId: z.string() }).parse(args);
        const renderId = await RenderingService.renderVideo(projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, renderId, status: 'pending', progress: 0 }, null, 2)
          }]
        };
      }

      case 'preview_video': {
        const { projectId } = z.object({ projectId: z.string() }).parse(args);
        const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as any;
        if (!project) throw new Error('Project not found');

        // Retrieve current active renders if any
        const render = db.prepare('SELECT * FROM renders WHERE project_id = ? ORDER BY created_at DESC LIMIT 1').get(projectId) as any;

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              success: true,
              projectId,
              projectDetails: project,
              latestRender: render || null
            }, null, 2)
          }]
        };
      }

      case 'list_templates': {
        const templates = db.prepare('SELECT * FROM templates').all();
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, templates }, null, 2)
          }]
        };
      }

      case 'replace_text': {
        const { projectId, title, subtitle, description } = z.object({
          projectId: z.string(),
          title: z.string().optional(),
          subtitle: z.string().optional(),
          description: z.string().optional()
        }).parse(args);

        db.prepare(`
          UPDATE projects
          SET title = COALESCE(?, title),
              subtitle = COALESCE(?, subtitle),
              description = COALESCE(?, description),
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(title || null, subtitle || null, description || null, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Text assets updated successfully.' }, null, 2)
          }]
        };
      }

      case 'replace_logo': {
        const { projectId, logoUrl } = z.object({
          projectId: z.string(),
          logoUrl: z.string().url()
        }).parse(args);

        db.prepare('UPDATE projects SET logo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(logoUrl, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Logo assets updated successfully.' }, null, 2)
          }]
        };
      }

      case 'replace_images': {
        const { projectId, images } = z.object({
          projectId: z.string(),
          images: z.array(z.string().url())
        }).parse(args);

        db.prepare('UPDATE projects SET images = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(JSON.stringify(images), projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Image slots updated successfully.' }, null, 2)
          }]
        };
      }

      case 'replace_colors': {
        const { projectId, primaryColor, secondaryColor, backgroundColor } = z.object({
          projectId: z.string(),
          primaryColor: z.string().optional(),
          secondaryColor: z.string().optional(),
          backgroundColor: z.string().optional()
        }).parse(args);

        db.prepare(`
          UPDATE projects
          SET primary_color = COALESCE(?, primary_color),
              secondary_color = COALESCE(?, secondary_color),
              background_color = COALESCE(?, background_color),
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(primaryColor || null, secondaryColor || null, backgroundColor || null, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Color palettes updated successfully.' }, null, 2)
          }]
        };
      }

      case 'replace_music': {
        const { projectId, musicUrl } = z.object({
          projectId: z.string(),
          musicUrl: z.string().url()
        }).parse(args);

        db.prepare('UPDATE projects SET music_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(musicUrl, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Background soundtrack updated successfully.' }, null, 2)
          }]
        };
      }

      case 'replace_voice': {
        const { projectId, voiceUrl } = z.object({
          projectId: z.string(),
          voiceUrl: z.string().url()
        }).parse(args);

        db.prepare('UPDATE projects SET voice_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(voiceUrl, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Voiceover track updated successfully.' }, null, 2)
          }]
        };
      }

      case 'replace_subtitles': {
        const { projectId, subtitlesUrl } = z.object({
          projectId: z.string(),
          subtitlesUrl: z.string().url()
        }).parse(args);

        db.prepare('UPDATE projects SET subtitles_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(subtitlesUrl, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Subtitles asset updated successfully.' }, null, 2)
          }]
        };
      }

      case 'change_duration': {
        const { projectId, duration } = z.object({
          projectId: z.string(),
          duration: z.number().int().positive()
        }).parse(args);

        db.prepare('UPDATE projects SET duration = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(duration, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Timeline duration updated successfully.' }, null, 2)
          }]
        };
      }

      case 'change_resolution': {
        const { projectId, width, height } = z.object({
          projectId: z.string(),
          width: z.number().int().positive(),
          height: z.number().int().positive()
        }).parse(args);

        db.prepare('UPDATE projects SET width = ?, height = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(width, height, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Canvas resolution updated successfully.' }, null, 2)
          }]
        };
      }

      case 'change_fps': {
        const { projectId, fps } = z.object({
          projectId: z.string(),
          fps: z.number().int().refine((val) => val === 30 || val === 60, {
            message: 'FPS must be either 30 or 60'
          })
        }).parse(args);

        db.prepare('UPDATE projects SET fps = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(fps, projectId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Rendering FPS updated successfully.' }, null, 2)
          }]
        };
      }

      case 'generate_thumbnail': {
        const { projectId, frame } = z.object({
          projectId: z.string(),
          frame: z.number().int().nonnegative().optional()
        }).parse(args);

        const thumbnailUrl = await RenderingService.generateThumbnail(projectId, frame ?? 30);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, thumbnailUrl }, null, 2)
          }]
        };
      }

      case 'video_status': {
        const { renderId } = z.object({ renderId: z.string() }).parse(args);
        const render = db.prepare('SELECT * FROM renders WHERE id = ?').get(renderId) as any;
        if (!render) throw new Error('Render record not found.');

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              success: true,
              renderId,
              status: render.status,
              progress: render.progress,
              errorMessage: render.error_message || null,
              stackTrace: render.stack_trace || null
            }, null, 2)
          }]
        };
      }

      case 'download_video': {
        const { renderId } = z.object({ renderId: z.string() }).parse(args);
        const render = db.prepare('SELECT * FROM renders WHERE id = ?').get(renderId) as any;
        if (!render) throw new Error('Render record not found.');

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              success: true,
              renderId,
              status: render.status,
              videoUrl: render.video_url || null,
              thumbnailUrl: render.thumbnail_url || null,
              duration: 30
            }, null, 2)
          }]
        };
      }

      case 'list_projects': {
        const projects = db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all();
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projects }, null, 2)
          }]
        };
      }

      case 'delete_project': {
        const { projectId } = z.object({ projectId: z.string() }).parse(args);

        const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as any;
        if (!project) {
          throw new Error('Project not found.');
        }

        // Get related renders
        const renders = db.prepare('SELECT * FROM renders WHERE project_id = ?').all() as any[];

        // Purge related renders local files
        for (const r of renders) {
          if (r.id) {
            const videoFile = path.join(RENDERS_PATH, `render-${r.id}.mp4`);
            const thumbFile = path.join(RENDERS_PATH, `thumb-${projectId}-30.png`);

            try {
              if (fs.existsSync(videoFile)) fs.unlinkSync(videoFile);
            } catch (err) {
              logger.warn(err, `Could not delete video file ${videoFile}`);
            }

            try {
              if (fs.existsSync(thumbFile)) fs.unlinkSync(thumbFile);
            } catch (err) {
              logger.warn(err, `Could not delete thumb file ${thumbFile}`);
            }
          }
        }

        // Run deletion as a database transaction
        db.transaction(() => {
          db.prepare('DELETE FROM renders WHERE project_id = ?').run(projectId);
          db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
        })();

        logger.info(`Successfully deleted project ${projectId} and clean synced storage.`);
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, projectId, message: 'Project and associated renders purged successfully.' }, null, 2)
          }]
        };
      }

      case 'clean_old_renders': {
        const { olderThanDays } = z.object({ olderThanDays: z.number().int().positive().optional() }).parse(args);
        const days = olderThanDays ?? 7;

        // Fetch completed or failed renders older than days
        const oldRenders = db.prepare(`
          SELECT * FROM renders
          WHERE status IN ('completed', 'failed')
            AND datetime(created_at) < datetime('now', ?)
        `).all(`-${days} days`) as any[];

        let purgedCount = 0;
        for (const r of oldRenders) {
          const videoFile = path.join(RENDERS_PATH, `render-${r.id}.mp4`);
          const thumbFile = path.join(RENDERS_PATH, `thumb-${r.project_id}-30.png`);

          try {
            if (fs.existsSync(videoFile)) fs.unlinkSync(videoFile);
          } catch (err) {}

          try {
            if (fs.existsSync(thumbFile)) fs.unlinkSync(thumbFile);
          } catch (err) {}

          db.prepare('DELETE FROM renders WHERE id = ?').run(r.id);
          purgedCount++;
        }

        logger.info(`Clean renders operation completed. Purged ${purgedCount} rendering configurations/files older than ${days} days.`);
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: true, purgedCount, olderThanDays: days }, null, 2)
          }]
        };
      }

      default:
        throw new Error(`Method ${toolName} not supported.`);
    }
  } catch (err: any) {
    logger.error(err, `Error processing tool ${toolName}`);
    return {
      isError: true,
      content: [{
        type: 'text',
        text: JSON.stringify({ success: false, error: err.message || 'Unknown processing error.' }, null, 2)
      }]
    };
  }
});

// Start Express Server
app.listen(port, () => {
  logger.info(`Kasso Remotion MCP Server is listening on port: ${port}`);
});
