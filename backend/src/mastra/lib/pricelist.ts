import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';
import { buildDeviceProfile, type DeviceContext } from './normalizer.js';
import { evaluateQuote, type Advisory } from './rule-engine.js';

// ============================================================================
// TYPES
// ============================================================================

export interface PricelistEntry {
  itemId: string; // Zoho Books Item ID
  countryCode: string;
  displayName: string;
  price: number;
  leadtimeWeeks: string;
  sampleNeeded: string;
  validityYears: string;
  requirements: string;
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
// ITEM LIST LOADING
// ============================================================================

let cachedEntries: PricelistEntry[] | null = null;

/** Clear the in-memory item list cache so next call re-reads the CSV. */
export function clearPricelistCache(): void {
  cachedEntries = null;
  console.log('[pricelist] Item list cache cleared');
}

export function loadPricelist(): PricelistEntry[] {
  if (cachedEntries) return cachedEntries;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  let csvPath = path.resolve(__dirname, '../../../data/itemlist/all-Items.csv');
  if (!fs.existsSync(csvPath)) {
    csvPath = path.resolve(__dirname, '../../data/itemlist/all-Items.csv');
  }
  const csvText = fs.readFileSync(csvPath, 'utf-8');
  const parsed = Papa.parse<Record<string, string>>(csvText, { header: true, skipEmptyLines: true });

  cachedEntries = parsed.data
    .filter((row) =>
      row['Item ID'] &&
      row['CF.country_code'] &&
      row['CF.country_code'].trim().length === 2 &&
      row['Status'] === 'Active' &&
      row['Sellable'] === 'TRUE',
    )
    .map((row) => ({
      itemId: row['Item ID'].trim(),
      countryCode: row['CF.country_code'].trim().toUpperCase(),
      displayName: row['Description'] || row['Item Name'] || '',
      price: parseFloat(row['Rate']) || 0,
      leadtimeWeeks: row['CF.Leadtime_weeks'] || '',
      sampleNeeded: row['CF.sample'] === '1' ? 'Yes' : 'No',
      validityYears: row['CF.validity'] || '',
      requirements: row['CF.Requirements'] || '',
    }));

  console.log(`[pricelist] Loaded ${cachedEntries.length} items from all-Items.csv`);
  return cachedEntries;
}

/** Return sorted unique country codes that have active pricelist items. */
export function getAvailableCountries(): string[] {
  const entries = loadPricelist();
  return [...new Set(entries.map((e) => e.countryCode))].sort();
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

  if (itemCategory) {
    const categoryMatch = entries.find((e) =>
      e.displayName.toLowerCase().includes(itemCategory.toLowerCase()),
    );
    if (categoryMatch) {
      const schemeKeywords = getSchemeKeywords(serviceType);
      for (const term of schemeKeywords) {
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
  deviceContextOverride?: DeviceContext,
): Promise<QuoteLineMatch[]> {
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

    if (extraction || deviceContextOverride) {
      let profile;
      if (deviceContextOverride) {
        // Use enriched device context (user-edited global fields)
        // merged with per-line fields (country, service_type, model)
        profile = {
          country_code: code,
          scheme: item.service_type || 'new',
          category: deviceContextOverride.category,
          technologies: deviceContextOverride.technologies,
          has_wireless_module: deviceContextOverride.hasWirelessModule,
          product_type_raw: deviceContextOverride.productType,
          product_type_lower: deviceContextOverride.productType.toLowerCase(),
          model_lower: item.model.toLowerCase(),
          unrecognized_terms: deviceContextOverride.unrecognizedTerms || [],
        };
      } else {
        profile = buildDeviceProfile(extraction, item);
      }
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
