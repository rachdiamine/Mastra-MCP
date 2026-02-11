import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';
import { buildDeviceProfile } from './normalizer.js';
import { evaluateQuote, type Advisory } from './rule-engine.js';

// ============================================================================
// TYPES
// ============================================================================

export interface PricelistEntry {
  itemId: number;
  countryCode: string;
  country: string;
  displayName: string;
  price: number;
  leadtimeWeeks: string;
  sampleNeeded: string;
  validityYears: string;
  requirements: string;
  sampleReturn: string;
}

export interface QuoteLineMatch {
  lineItemIndex: number;
  model: string;
  country: string;
  countryCode: string;
  serviceType: string;
  quantity: number;
  selectedEntry: PricelistEntry | null;
  allEntries: PricelistEntry[];
  matchConfidence: 'high' | 'medium' | 'low';
  matchReason: string;
  advisories: Advisory[];
  unrecognized_terms: string[];
}

// ============================================================================
// PRICELIST LOADING
// ============================================================================

let cachedEntries: PricelistEntry[] | null = null;

/** Clear the in-memory pricelist cache so next call re-reads the CSV. */
export function clearPricelistCache(): void {
  cachedEntries = null;
  console.log('[pricelist] Pricelist cache cleared');
}

export function loadPricelist(): PricelistEntry[] {
  if (cachedEntries) return cachedEntries;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  // Source location: src/mastra/lib/ → ../../../data/pricelists/pricelist.csv
  let csvPath = path.resolve(__dirname, '../../../data/pricelists/pricelist.csv');
  if (!fs.existsSync(csvPath)) {
    // Bundled location: .mastra/output/ → ../../data/pricelists/pricelist.csv
    csvPath = path.resolve(__dirname, '../../data/pricelists/pricelist.csv');
  }
  const csvText = fs.readFileSync(csvPath, 'utf-8');
  const parsed = Papa.parse<string[]>(csvText, { header: false, skipEmptyLines: true });

  // Skip header row (index 0), filter out junk rows (empty country code)
  cachedEntries = parsed.data
    .slice(1)
    .filter((row) => row[3] && row[3].trim().length === 2)
    .map((row) => ({
      itemId: parseInt(row[2], 10),
      countryCode: row[3].trim().toUpperCase(),
      country: row[4] || '',
      displayName: row[5] || '',
      price: parseFloat(row[6]) || 0,
      leadtimeWeeks: row[7] || '',
      sampleNeeded: row[8] || '',
      validityYears: row[9] || '',
      requirements: row[10] || '',
      sampleReturn: row[11] || '',
    }));

  console.log(`[pricelist] Loaded ${cachedEntries.length} entries`);
  return cachedEntries;
}

// ============================================================================
// MATCHING
// ============================================================================

function pickBestMatch(
  entries: PricelistEntry[],
  serviceType: string,
  itemCategory: string | null,
): PricelistEntry | null {
  if (entries.length === 0) return null;

  // If rule engine provided an item category, filter by it first
  if (itemCategory) {
    const categoryMatch = entries.find((e) =>
      e.displayName.toLowerCase().includes(itemCategory.toLowerCase()),
    );
    if (categoryMatch) {
      // Further narrow by scheme if possible
      const schemeKeywords = getSchemeKeywords(serviceType);
      for (const term of schemeKeywords) {
        // Check if there's an entry matching both category AND scheme
        const exact = entries.find(
          (e) =>
            e.displayName.toLowerCase().includes(itemCategory.toLowerCase()) &&
            e.displayName.toLowerCase().includes(term),
        );
        if (exact) return exact;
      }
      return categoryMatch;
    }
  }

  // Fallback: scheme-only matching (original logic)
  const schemeKeywords = getSchemeKeywords(serviceType);
  for (const term of schemeKeywords) {
    const match = entries.find((e) =>
      e.displayName.toLowerCase().includes(term),
    );
    if (match) return match;
  }

  return entries[0];
}

function getSchemeKeywords(serviceType: string): string[] {
  const keywords: Record<string, string[]> = {
    new: ['new'],
    renewal: ['renew'],
    modification: ['update', 'modification'],
  };
  return keywords[serviceType] || ['new'];
}

export async function matchLineItems(
  lineItems: Array<{
    model: string;
    country: string;
    country_code: string;
    service_type: string;
    quantity?: number;
  }>,
  pricelist: PricelistEntry[],
  extraction?: any,
): Promise<QuoteLineMatch[]> {
  // Index by country code
  const byCode = new Map<string, PricelistEntry[]>();
  for (const entry of pricelist) {
    const key = entry.countryCode;
    if (!byCode.has(key)) byCode.set(key, []);
    byCode.get(key)!.push(entry);
  }

  const results: QuoteLineMatch[] = [];

  for (let index = 0; index < lineItems.length; index++) {
    const item = lineItems[index];
    const code = (item.country_code || '').toUpperCase();
    const entries = byCode.get(code) || [];

    let matchConfidence: 'high' | 'medium' | 'low' = 'high';
    let matchReason = 'Scheme-only match';
    let advisories: Advisory[] = [];
    let itemCategory: string | null = null;
    let unrecognizedTerms: string[] = [];

    // Run rule engine if extraction data is available
    if (extraction) {
      const profile = buildDeviceProfile(extraction, item);
      const ruleResult = await evaluateQuote(profile);
      itemCategory = ruleResult.itemCategory;
      matchConfidence = ruleResult.matchConfidence;
      matchReason = ruleResult.matchReason;
      advisories = ruleResult.advisories;
      unrecognizedTerms = profile.unrecognized_terms;
    }

    const selected = pickBestMatch(entries, item.service_type, itemCategory);

    results.push({
      lineItemIndex: index,
      model: item.model,
      country: item.country,
      countryCode: code,
      serviceType: item.service_type,
      quantity: item.quantity || 1,
      selectedEntry: selected,
      allEntries: entries,
      matchConfidence,
      matchReason,
      advisories,
      unrecognized_terms: unrecognizedTerms,
    });
  }

  return results;
}
