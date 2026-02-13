import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Resolves a data file/directory path, trying two locations:
 * 1. Source: src/mastra/lib/ → ../../../data/    (mastra dev, unbundled)
 * 2. Bundled: .mastra/output/ → ./data/          (mastra build / cloud)
 *
 * Note: `mastra build` copies src/mastra/public/* into .mastra/output/
 * WITHOUT the public/ wrapper, so public/data/ becomes output/data/.
 */
export function resolveDataPath(relativePath: string): string {
  // 1. Original source location (mastra dev)
  const srcPath = resolve(__dirname, '../../../data', relativePath);
  if (existsSync(srcPath)) return srcPath;

  // 2. Bundled output — public/data/ is flattened to output/data/
  const bundledPath = resolve(__dirname, 'data', relativePath);
  if (existsSync(bundledPath)) return bundledPath;

  // Fallback (will fail with ENOENT if neither exists, giving a clear error)
  return srcPath;
}

/**
 * Auto-detect the external origin from an incoming HTTP request.
 * Call this from any route handler to capture the real external URL
 * (works behind reverse proxies like Mastra Cloud).
 */
let _detectedOrigin: string | null = null;
export function detectOriginFromRequest(req: { header: (name: string) => string | undefined }): void {
  if (_detectedOrigin) return;
  const proto = req.header('x-forwarded-proto') || req.header('x-forwarded-scheme') || 'http';
  const host = req.header('x-forwarded-host') || req.header('host');
  if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
    _detectedOrigin = `${proto}://${host}`;
    console.log('[app-url] Auto-detected origin from request: %s', _detectedOrigin);
  }
}

/**
 * Resolves the application base URL for generating links (Desk comments, API responses).
 * Priority: env vars > auto-detected origin > localhost fallback.
 */
let _loggedAppUrl = false;
export function getAppBaseUrl(): string {
  const url = process.env.MASTRA_APP_URL
    || process.env.APP_URL
    || process.env.APP_BASE_URL
    || _detectedOrigin
    || `http://localhost:${process.env.MASTRA_PORT || process.env.PORT || 4111}`;
  const resolved = url.replace(/\/+$/, '');
  if (!_loggedAppUrl) {
    _loggedAppUrl = true;
    console.log('[app-url] Resolved base URL: %s (detected=%s)', resolved, _detectedOrigin || '<none>');
  }
  return resolved;
}
