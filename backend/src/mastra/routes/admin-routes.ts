import fs from 'node:fs';
import { registerApiRoute } from '@mastra/core/server';
import { clearRuleCache } from '../lib/rule-engine.js';
import { clearPricelistCache } from '../lib/pricelist.js';
import { clearLexiconCache, getCanonicalTerms, addLexiconMapping } from '../lib/normalizer.js';
import { resolveDataPath } from '../lib/data-path.js';

/**
 * POST /admin/reload — clear rule + pricelist + lexicon caches.
 * Next workflow run will re-read all data files from disk.
 */
export const adminReloadRoute = registerApiRoute('/admin/reload', {
  method: 'POST',
  handler: async (c) => {
    clearRuleCache();
    clearPricelistCache();
    clearLexiconCache();
    return c.json({ ok: true, message: 'Rule, pricelist, and lexicon caches cleared. Next run will use fresh data.' });
  },
});

/**
 * GET /admin/lexicon-terms — return all canonical terms for the mapping UI dropdown.
 */
export const lexiconTermsRoute = registerApiRoute('/admin/lexicon-terms', {
  method: 'GET',
  handler: async (c) => {
    const terms = getCanonicalTerms();
    return c.json(terms);
  },
});

/**
 * POST /admin/lexicon-map — add one or more alias mappings to lexicon.json.
 * Body: { mappings: [{ section, canonical, alias }], user?: string }
 */
export const lexiconMapRoute = registerApiRoute('/admin/lexicon-map', {
  method: 'POST',
  handler: async (c) => {
    const { mappings, user } = await c.req.json<{
      mappings: Array<{ section: 'technologies' | 'categories'; canonical: string; alias: string }>;
      user?: string;
    }>();

    if (!Array.isArray(mappings) || mappings.length === 0) {
      return c.json({ ok: false, error: 'No mappings provided' }, 400);
    }

    const results = [];
    const auditEntries = [];

    for (const m of mappings) {
      if (!m.section || !m.canonical || !m.alias) {
        results.push({ alias: m.alias, ok: false, error: 'Missing fields' });
        continue;
      }
      const result = addLexiconMapping(m.section, m.canonical, m.alias);
      results.push({ alias: m.alias, canonical: m.canonical, ...result });
      auditEntries.push({
        timestamp: new Date().toISOString(),
        user: user || 'anonymous',
        action: result.isNewCanonical ? 'create_canonical' : 'add_alias',
        section: m.section,
        canonical: m.canonical,
        alias: m.alias,
      });
    }

    // Append to audit log (best-effort — may fail on read-only filesystem)
    try {
      const auditPath = resolveDataPath('aliases/lexicon-audit.json');
      let existing: any[] = [];
      try {
        existing = JSON.parse(fs.readFileSync(auditPath, 'utf-8'));
      } catch {
        // File doesn't exist yet — start fresh
      }
      existing.push(...auditEntries);
      fs.writeFileSync(auditPath, JSON.stringify(existing, null, 2), 'utf-8');
    } catch (err: any) {
      if (err.code === 'EROFS' || err.code === 'EACCES') {
        console.warn('[admin] Cannot write audit log — read-only filesystem (cloud deployment)');
      } else {
        console.error('[admin] Audit log write failed:', err.message);
      }
    }

    // Clear cache so next evaluation uses updated mappings
    clearLexiconCache();

    return c.json({ ok: true, results });
  },
});
