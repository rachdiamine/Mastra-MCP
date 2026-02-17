/**
 * Item catalog + sales pricelist rates — reads from LibSQL DB.
 * Two-layer model:
 *   - `items` table = base catalog (from all-Items.csv upload)
 *   - `sales_pricelist_rates` table = per-customer pricelist overrides
 *
 * Matching logic (pickBestMatch, matchLineItems) is preserved from the original.
 */
import { getDb } from './db.js';
import { buildDeviceProfile, type DeviceContext } from './normalizer.js';
import { evaluateQuote, type Advisory } from './rule-engine.js';

// ============================================================================
// TYPES
// ============================================================================

export interface ItemEntry {
  itemId: string;
  itemName: string;        // short code like [Mor.8] — join key for pricelist
  countryCode: string;
  displayName: string;
  baseRate: number;
  currencyCode: string;
  leadtimeWeeks: string;
  sampleNeeded: string;
  validityYears: string;
  requirements: string;
  authority: string;
}

export interface QuoteLineMatch {
  lineItemIndex: number;
  model: string;
  country: string;
  countryCode: string;
  serviceType: string;
  quantity: number;
  selectedEntry: ItemEntry | null;
  allEntries: ItemEntry[];
  matchConfidence: 'high' | 'medium' | 'low';
  matchReason: string;
  advisories: Advisory[];
  unrecognized_terms: string[];
}

// ============================================================================
// ITEM LOADING (from DB)
// ============================================================================

/** Load all active, sellable items from DB. */
export async function loadItems(): Promise<ItemEntry[]> {
  const db = await getDb();
  const result = await db.execute(
    "SELECT * FROM items WHERE status = 'Active' AND sellable = 'true' ORDER BY item_name, country_code",
  );
  return result.rows.map(rowToItem);
}

/** Return sorted unique country codes that have items. */
export async function getAvailableCountries(): Promise<string[]> {
  const db = await getDb();
  const result = await db.execute(
    "SELECT DISTINCT country_code FROM items WHERE status = 'Active' AND sellable = 'true' ORDER BY country_code",
  );
  return result.rows.map((r) => String(r.country_code));
}

function rowToItem(row: any): ItemEntry {
  return {
    itemId: row.item_id || '',
    itemName: row.item_name || '',
    countryCode: row.country_code || '',
    displayName: row.display_name || '',
    baseRate: Number(row.base_rate) || 0,
    currencyCode: row.currency_code || '',
    leadtimeWeeks: row.leadtime_weeks || '',
    sampleNeeded: row.sample_needed || 'No',
    validityYears: row.validity_years || '',
    requirements: row.requirements || '',
    authority: row.authority || '',
  };
}

// ============================================================================
// SALES PRICELIST RATES (from DB)
// ============================================================================

export interface PricelistRate {
  itemName: string;
  rate: number;
}

/** Load pricelist rates for a given pricelist name. Returns { currency_code, rates: Map<item_name, rate> }. */
export async function loadPricelistRates(
  pricelistName: string,
): Promise<{ currencyCode: string; rates: Map<string, number> }> {
  const db = await getDb();
  const result = await db.execute({
    sql: 'SELECT item_name, rate, currency_code FROM sales_pricelist_rates WHERE pricelist_name = ?',
    args: [pricelistName],
  });

  const rates = new Map<string, number>();
  let currencyCode = 'USD';
  for (const row of result.rows) {
    rates.set(String(row.item_name), Number(row.rate));
    if (row.currency_code) currencyCode = String(row.currency_code);
  }

  return { currencyCode, rates };
}

/** Apply pricelist rates to line items in-place. Returns the same array. */
export function applyPricelistRates(
  lineItems: Array<{ item_name: string; rate: number; [k: string]: any }>,
  rates: Map<string, number>,
): void {
  for (const li of lineItems) {
    const pricelistRate = rates.get(li.item_name);
    if (pricelistRate !== undefined) {
      li.rate = pricelistRate;
    }
  }
}

// ============================================================================
// UPSERT FUNCTIONS (for admin CSV upload)
// ============================================================================

/** Replace all items in DB. */
export async function upsertItems(items: ItemEntry[]): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM items');

  const batchSize = 50;
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const placeholders = batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
    const args = batch.flatMap((it) => [
      it.itemId, it.itemName, it.countryCode, it.displayName,
      it.baseRate, it.currencyCode, it.authority,
      it.leadtimeWeeks, it.sampleNeeded, it.validityYears, it.requirements,
      'Active', 'true',
    ]);
    await db.execute({
      sql: `INSERT INTO items (item_id, item_name, country_code, display_name, base_rate, currency_code, authority, leadtime_weeks, sample_needed, validity_years, requirements, status, sellable) VALUES ${placeholders}`,
      args,
    });
  }

  console.log(`[pricelist] Upserted ${items.length} items`);
}

/** Replace all sales pricelist rates in DB. */
export async function upsertSalesPricelistRates(
  rows: Array<{ pricelistName: string; pricelistId: string; currencyCode: string; itemName: string; rate: number }>,
): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM sales_pricelist_rates');

  const batchSize = 50;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const placeholders = batch.map(() => '(?, ?, ?, ?, ?)').join(', ');
    const args = batch.flatMap((r) => [
      r.pricelistName, r.pricelistId, r.currencyCode, r.itemName, r.rate,
    ]);
    await db.execute({
      sql: `INSERT INTO sales_pricelist_rates (pricelist_name, pricelist_id, currency_code, item_name, rate) VALUES ${placeholders}`,
      args,
    });
  }

  console.log(`[pricelist] Upserted ${rows.length} sales pricelist rates`);
}

/** Get counts for admin page. */
export async function getItemCount(): Promise<number> {
  const db = await getDb();
  const result = await db.execute('SELECT COUNT(*) as cnt FROM items');
  return Number(result.rows[0]?.cnt ?? 0);
}

export async function getSalesPricelistRateCount(): Promise<number> {
  const db = await getDb();
  const result = await db.execute('SELECT COUNT(*) as cnt FROM sales_pricelist_rates');
  return Number(result.rows[0]?.cnt ?? 0);
}

/** Get preview rows for admin page. */
export async function getItemPreview(limit = 10): Promise<ItemEntry[]> {
  const db = await getDb();
  const result = await db.execute({ sql: 'SELECT * FROM items ORDER BY item_name LIMIT ?', args: [limit] });
  return result.rows.map(rowToItem);
}

export async function getSalesPricelistPreview(limit = 10): Promise<any[]> {
  const db = await getDb();
  const result = await db.execute({
    sql: 'SELECT pricelist_name, item_name, rate, currency_code FROM sales_pricelist_rates ORDER BY pricelist_name, item_name LIMIT ?',
    args: [limit],
  });
  return result.rows.map((r) => ({
    pricelistName: r.pricelist_name,
    itemName: r.item_name,
    rate: r.rate,
    currencyCode: r.currency_code,
  }));
}

/** Get distinct pricelist names with currency codes (for pricelist selector). */
export async function getDistinctPricelists(): Promise<Array<{ name: string; currencyCode: string; itemCount: number }>> {
  const db = await getDb();
  const result = await db.execute(
    'SELECT pricelist_name, currency_code, COUNT(*) as cnt FROM sales_pricelist_rates GROUP BY pricelist_name ORDER BY pricelist_name',
  );
  return result.rows.map((r) => ({
    name: String(r.pricelist_name),
    currencyCode: String(r.currency_code || 'USD'),
    itemCount: Number(r.cnt),
  }));
}

// ============================================================================
// MATCHING (preserved from original, adapted for ItemEntry)
// ============================================================================

function pickBestMatch(
  entries: ItemEntry[],
  serviceType: string,
  itemCategory: string | null,
): ItemEntry | null {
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
  items: ItemEntry[],
  extraction?: any,
  deviceContextOverride?: DeviceContext,
): Promise<QuoteLineMatch[]> {
  const byCode = new Map<string, ItemEntry[]>();
  for (const entry of items) {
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
