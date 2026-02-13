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
