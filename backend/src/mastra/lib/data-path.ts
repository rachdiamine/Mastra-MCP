import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// build: 2026-02-14

/**
 * Resolves a data file/directory path, trying three locations:
 * 1. Source: src/mastra/lib/ → ../../../data/    (mastra dev, unbundled)
 * 2. Bundled local: .mastra/output/ → ../../data/ (mastra start, local fs)
 * 3. Bundled cloud: .mastra/output/ → ./data/     (mastra build flattens src/mastra/public/* → output/*)
 */
export function resolveDataPath(relativePath: string): string {
  // 1. Original source location (mastra dev): src/mastra/lib/ → backend/data/
  const srcPath = resolve(__dirname, '../../../data', relativePath);
  if (existsSync(srcPath)) return srcPath;

  // 2. Bundled local: .mastra/output/ → backend/data/ (2 levels up)
  const localBundledPath = resolve(__dirname, '../../data', relativePath);
  if (existsSync(localBundledPath)) return localBundledPath;

  // 3. Bundled cloud: .mastra/output/data/ (build flattens public/ contents into output/)
  const cloudBundledPath = resolve(__dirname, 'data', relativePath);
  if (existsSync(cloudBundledPath)) return cloudBundledPath;

  // Fallback (will fail with ENOENT, giving a clear error with all tried paths)
  console.error(`[data-path] File not found in any location:
    src: ${srcPath}
    bundled-local: ${localBundledPath}
    bundled-cloud: ${cloudBundledPath}`);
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
