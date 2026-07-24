# Kasso Remotion MCP Video Engine

An enterprise, production-grade Model Context Protocol (MCP) server that exposes Remotion as automated AI Video generation services for the Kasso AI SaaS Platform.

## Architecture & System Design

```
                     ┌──────────────────────────────────────────────┐
                     │          Kasso Remotion MCP Engine           │
                     │                                              │
  ┌────────────┐     │  ┌───────────────┐     ┌──────────────────┐  │     ┌─────────────┐
  │ MCP Client │ ───>│  │  Express SSE  │ ───>│    MCP Server    │  │ ───>│ SQLite DB   │
  │            │     │  │  Endpoints    │     │  (Zod Validated) │  │     │ (data.db)   │
  └────────────┘     │  └───────────────┘     └──────────────────┘  │     └─────────────┘
                     │          │                       │           │            │
                     │          ▼                       ▼           │            │
                     │  ┌───────────────┐     ┌──────────────────┐  │            │
                     │  │  Health & Sys │     │   Render Queue   │  │ <──────────┘
                     │  │  Monitoring   │     │ (FIFO Concurrency│  │
                     │  └───────────────┘     │     Control)     │  │
                     │                        └──────────────────┘  │
                     │                                  │           │
                     │                                  ▼           │     ┌─────────────┐
                     │                        ┌──────────────────┐  │ ───>│ Persistent  │
                     │                        │ RenderingService │  │     │ Storage     │
                     │                        │ (Remotion/Bundle)│  │     │ (/data)     │
                     │                        └──────────────────┘  │     └─────────────┘
                     └──────────────────────────────────────────────┘
```

The server is structured into modular service components adhering to clean architecture principles:
1. **MCP Server Interface**: Exposes standard-compliant video composition, text replacement, configuration adjustments, and render invocation tools.
2. **Persistent Database (SQLite)**: Better-SQLite3 backend tracks project metadata, composition overrides, renders pipeline status, logs, execution metrics, and queues. Enabled with WAL journal mode for multi-client concurrent operations.
3. **Render Queue**: A background scheduled queue utilizing SQLite task states and an in-memory scheduler to process up to `MAX_CONCURRENCY` simultaneous video renders cleanly without CPU/memory spikes. Supports FIFO scheduling, automatic crash recovery on startup, retry-on-failure handling, and cancellation of stuck/timed-out tasks.
4. **Rendering Service**: Programs the Remotion compiler bundle dynamically and uses `@remotion/renderer` (`renderMedia`, `renderStill`) to generate high-definition MP4 videos and PNG thumbnails.
5. **Storage Provider**: Serves generated items securely from local directory serving paths (integrated with Render's Persistent Disks `/data/renders` when deployed).

---

## Features

- **Standard MCP Protocol**: Full Express implementation utilizing standard HTTP endpoints `/mcp` and `/mcp/messages` running on `SSEServerTransport` for complete multi-client concurrency.
- **Persistent Disk Integration**: Automatic environment detection. Automatically mounts SQLite DB in `/data/database` and rendered outputs in `/data/renders` if `/data` is present, falling back to `process.cwd()` for seamless local developer testing.
- **Render Queue & Concurrency Controller**: FIFO queue management with configurable `MAX_CONCURRENCY`, database-recorded failure logging with full error stacks, timeout termination for hung rendering jobs, and automatic recovery of aborted jobs upon server crashes/restarts.
- **High-Performance Bundling & Cache**: The Remotion bundling compiler runs only once per server process lifecycle and caches the generated bundle.
- **Rich Monitoring Metrics**: Upgraded `/health` endpoint exposes real-time SQLite database health, queue statistics (waiting, active, completed, failed counts), memory usage, CPU usage metrics, current storage usage of public render assets, server uptime, and version tracking.

---

## Deployment on Render

This project is fully ready for zero-downtime hosting on **Render** (Render.com).

### 1. Unified Configuration (`render.yaml`)
A custom infrastructure-as-code deployment configuration is defined in the root folder (`render.yaml`). It automatically defines:
- **Environment**: Node.js Service with custom Build and Start directives.
- **Environment Variables**: Port, Node constraints, puppeteer settings, concurrency limits, and restart parameters.
- **Persistent Disk**: A 10GB high-speed persistent block storage disk named `kasso-data` is mounted directly at `/data`.

### 2. Deployment Steps
1. Connect this Git repository to your Render.com account.
2. Select **Blueprint** deployment using the `render.yaml` configuration.
3. Render will provision the server, download chromium assets cleanly, spin up the SQLite engine, and preserve DB configurations even when service scaling, rolling updates, or restarts occur.

---

## Local Development Setup

To test the complete engine locally:

```bash
# 1. Install dependencies
npm install

# 2. Run TypeScript compilation & verify build
npm run build

# 3. Spin up development mode (includes auto hot-reload)
npm run dev
```

The Express server will launch on port `3000`. You can configure environment variables by copying `.env.example` to `.env`:
```ini
PORT=3000
NODE_ENV=development
MAX_CONCURRENCY=2
MAX_RETRIES=3
STUCK_JOB_TIMEOUT_MS=300000
```

---

## Health & System Telemetry Endpoint

### `GET /health`
Returns system status, resources, and live database queues.

**Example Response**:
```json
{
  "status": "OK",
  "version": "1.0.0",
  "uptime": 142.35,
  "database": {
    "status": "OK"
  },
  "queue": {
    "activeJobs": 1,
    "waitingJobs": 0,
    "completedJobs": 24,
    "failedJobs": 2
  },
  "system": {
    "memory": {
      "rss": "85.20 MB",
      "heapTotal": "52.14 MB",
      "heapUsed": "38.65 MB",
      "external": "1.24 MB"
    },
    "cpu": {
      "user": 1250000,
      "system": 340000
    },
    "storage": {
      "rendersDirSize": "142.50 MB"
    }
  }
}
```

---

## MCP Tools Reference

### Video Initialization & Customizations
- **`create_video`**: Starts a project configuration with template references.
- **`list_templates`**: Returns JSON details of SaaS promo, explainer video, startup pitch, etc.
- **`replace_text`**: Replaces primary texts, subtitles, and descriptions on the video timeline canvas.
- **`replace_logo`**: Sets a brand mark URL.
- **`replace_images`**: Sets list of images.
- **`replace_colors`**: Override theme colors.
- **`replace_music`**: Configure ambient audio file URLs.
- **`replace_voice`**: Specifies Text-to-Speech narration voice assets.
- **`replace_subtitles`**: Integrates subtitle asset file overrides (SRT/VTT).
- **`change_duration`**: Adjust timeline duration.
- **`change_resolution`**: Alters width and height.
- **`change_fps`**: Locks frame-rates to 30 or 60.

### Render Pipelines
- **`render_video`**: Enqueues the project for asynchronous h264 compile.
- **`generate_thumbnail`**: Renders still image (PNG format) at precise frame.
- **`video_status`**: Poll compile status, progress bars, and timings.
- **`download_video`**: Fetches generated static URL links.

### Project & Data Cleanup Operations
- **`list_projects`**: Lists all available active project configurations.
- **`delete_project`**: Purges a project, associated renders, and physical media files from disk.
- **`clean_old_renders`**: Automatically purges physical media and task entries older than `n` days.

---

## Troubleshooting & Debugging

- **PUPPETEER / CHROMIUM Errors**: On production, ensures chromium downloaded successfully. Local installs may require standard Puppeteer packages.
- **Database Locked / SQLite WAL errors**: WAL journal mode is explicitly enabled to allow high-concurrency reading while write queries execute.
- **Render Timed Out**: If rendering fails, inspect the `stackTrace` or `errorMessage` using the `video_status` MCP tool.
