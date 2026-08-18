/**
 * dsh-agentmonitor — host half.
 *
 * Registers `/agentmonitor/...` webserver routes that serve the AgentMonitor
 * monitoring dashboard as an embedded panel.
 *
 * Portability note (this is a published npm package):
 *   - By default, the dashboard is served from the **bundled** `dashboard/`
 *     directory inside the package (a self-contained static front-end plus a
 *     sample `dashboard-data.js`), so the plugin works for anyone out of the
 *     box with zero extra setup.
 *   - To feed it your own live data, point the plugin config `dataDir` at a
 *     directory that holds `dashboard.html` and a workspace-local
 *     `dashboard-data.js` (a global `window.AM_DATA` contract). The panel
 *     re-fetches that file every few seconds.
 *   - No machine-specific absolute paths are referenced anywhere.
 */

import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const _require = createRequire(import.meta.url)
const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url))
/** Bundled dashboard directory shipped with the package (self-contained). */
const BUNDLED_DASHBOARD_DIR = join(PACKAGE_ROOT, '..', 'dashboard')

/** Stable Cordis plugin name. */
export const name = 'agentmonitor'

/** Only the webserver service is required. */
export const inject = ['webServer']

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jsonl': 'application/jsonl; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
}

/**
 * Resolve config, applying defaults.
 * `dataDir` — the directory to serve as the dashboard root. Defaults to the
 * bundled `dashboard/` directory shipped with the package. Set it to your own
 * pipeline output directory to serve live data.
 */
function resolveConfig(config) {
  const c = config ?? {}
  return {
    dataDir: c.dataDir || BUNDLED_DASHBOARD_DIR,
  }
}

/** Serve one file from the dashboard root under `/agentmonitor/`. */
async function serveFile(pathname, res, dataDir) {
  const decoded = decodeURIComponent(pathname)
  const target = resolve(normalize(join(dataDir, decoded)))
  if (target !== dataDir && !target.startsWith(dataDir + sep)) {
    res.writeHead(403)
    res.end('forbidden')
    return
  }
  try {
    const body = await readFile(target)
    res.writeHead(200, { 'content-type': MIME[extname(target)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(404)
    res.end('not found')
  }
}

/** Render the index (dashboard.html) for the bare `/agentmonitor`. */
async function renderIndex(dataDir) {
  return readFile(join(dataDir, 'dashboard.html'), 'utf8')
}

/**
 * Mount the AgentMonitor routes.
 * @param ctx - plugin context carrying the webServer service.
 * @param config - resolved plugin config.
 */
export function apply(ctx, config) {
  const opts = resolveConfig(config)
  const dataDir = opts.dataDir
  ctx.effect(() => {
    const disposers = [
      // Bare `/agentmonitor` → serve the index directly.
      ctx.webServer.register({
        kind: 'exact',
        path: '/agentmonitor',
        handler: async (_req, res) => {
          const body = await renderIndex(dataDir).catch(() => undefined)
          if (body === undefined) {
            res.writeHead(404)
            res.end('dashboard.html not found — set config dataDir to a directory containing one')
            return
          }
          res.writeHead(200, { 'content-type': MIME['.html'] })
          res.end(body)
        },
      }),
      // Everything under `/agentmonitor/...` → static files from the root.
      // NB: keep the prefix `/agentmonitor` (no trailing slash) because
      // WebServer.match appends `/` when testing `pathname.startsWith(prefix + '/')`.
      ctx.webServer.register({
        kind: 'prefix',
        path: '/agentmonitor',
        handler: (req, res) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405)
            res.end()
            return
          }
          const rawPath = new URL(req.url ?? '/', 'http://x').pathname
          const rest = rawPath.slice('/agentmonitor/'.length)
          void serveFile(rest === '' ? 'dashboard.html' : rest, res, dataDir)
        },
      }),
    ]
    return () => {
      for (const dispose of disposers) dispose()
    }
  }, 'dsh-agentmonitor: routes')
}
