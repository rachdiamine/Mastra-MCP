import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';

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
}

let cachedEntries: PricelistEntry[] | null = null;

export function loadPricelist(): PricelistEntry[] {
  if (cachedEntries) return cachedEntries;

  // mastra dev bundles all code to .mastra/output/index.mjs
  // so import.meta.url is always backend/.mastra/output/index.mjs
  // → ../../data/pricelist.csv = backend/data/pricelist.csv
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const csvPath = path.resolve(__dirname, '../../data/pricelist.csv');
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

function pickBestMatch(
  entries: PricelistEntry[],
  serviceType: string,
): PricelistEntry | null {
  if (entries.length === 0) return null;

  const keywords: Record<string, string[]> = {
    new: ['new'],
    renewal: ['renew'],
    modification: ['update', 'modification'],
  };

  const searchTerms = keywords[serviceType] || ['new'];

  for (const term of searchTerms) {
    const match = entries.find((e) =>
      e.displayName.toLowerCase().includes(term),
    );
    if (match) return match;
  }

  return entries[0];
}

export function matchLineItems(
  lineItems: Array<{
    model: string;
    country: string;
    country_code: string;
    service_type: string;
    quantity?: number;
  }>,
  pricelist: PricelistEntry[],
): QuoteLineMatch[] {
  // Index by country code
  const byCode = new Map<string, PricelistEntry[]>();
  for (const entry of pricelist) {
    const key = entry.countryCode;
    if (!byCode.has(key)) byCode.set(key, []);
    byCode.get(key)!.push(entry);
  }

  return lineItems.map((item, index) => {
    const code = (item.country_code || '').toUpperCase();
    const entries = byCode.get(code) || [];
    const selected = pickBestMatch(entries, item.service_type);

    return {
      lineItemIndex: index,
      model: item.model,
      country: item.country,
      countryCode: code,
      serviceType: item.service_type,
      quantity: item.quantity || 1,
      selectedEntry: selected,
      allEntries: entries,
    };
  });
}
