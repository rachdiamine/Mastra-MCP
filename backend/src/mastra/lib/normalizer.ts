// ============================================================================
// Technology + Category Normalization
// Maps LLM output variants to canonical terms before rule engine evaluation.
// Aliases loaded from data/aliases/lexicon.json (editable at runtime).
// ============================================================================

import fs from 'node:fs';
import { resolveDataPath } from './data-path.js';

// ============================================================================
// Lexicon loading + cache
// ============================================================================

interface Lexicon {
  technologies: Record<string, string[]>;
  categories: Record<string, string[]>;
}

let cachedLexicon: Lexicon | null = null;
let techReverse: Map<string, string> | null = null;
let categoryReverse: Map<string, string> | null = null;

function getLexiconPath(): string {
  return resolveDataPath('aliases/lexicon.json');
}

function loadLexicon(): Lexicon {
  if (cachedLexicon) return cachedLexicon;

  const filePath = getLexiconPath();
  cachedLexicon = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Lexicon;
  console.log(
    `[normalizer] Loaded lexicon: ${Object.keys(cachedLexicon.technologies).length} technologies, ${Object.keys(cachedLexicon.categories).length} categories`,
  );
  return cachedLexicon;
}

function getTechReverse(): Map<string, string> {
  if (techReverse) return techReverse;
  const lexicon = loadLexicon();
  techReverse = new Map<string, string>();
  for (const [canonical, aliases] of Object.entries(lexicon.technologies)) {
    for (const alias of aliases) {
      techReverse.set(alias.toLowerCase(), canonical);
    }
  }
  return techReverse;
}

function getCategoryReverse(): Map<string, string> {
  if (categoryReverse) return categoryReverse;
  const lexicon = loadLexicon();
  categoryReverse = new Map<string, string>();
  for (const [canonical, aliases] of Object.entries(lexicon.categories)) {
    for (const alias of aliases) {
      categoryReverse.set(alias.toLowerCase(), canonical);
    }
  }
  return categoryReverse;
}

/** Clear the in-memory lexicon cache so next call re-reads lexicon.json. */
export function clearLexiconCache(): void {
  cachedLexicon = null;
  techReverse = null;
  categoryReverse = null;
  console.log('[normalizer] Lexicon cache cleared');
}

/** Return all canonical term names from both sections (for the mapping UI dropdown). */
export function getCanonicalTerms(): { technologies: string[]; categories: string[] } {
  const lexicon = loadLexicon();
  return {
    technologies: Object.keys(lexicon.technologies),
    categories: Object.keys(lexicon.categories),
  };
}

/** Add a new alias mapping to lexicon.json on disk (reads fresh, not from cache). */
export function addLexiconMapping(
  section: 'technologies' | 'categories',
  canonical: string,
  alias: string,
): { created: boolean; isNewCanonical: boolean } {
  const filePath = getLexiconPath();
  const lexicon = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Lexicon;

  const isNewCanonical = !lexicon[section][canonical];
  if (isNewCanonical) {
    lexicon[section][canonical] = [alias.toLowerCase()];
  } else {
    const existing = lexicon[section][canonical];
    const lowerAlias = alias.toLowerCase();
    if (!existing.includes(lowerAlias)) {
      existing.push(lowerAlias);
    }
  }

  try {
    fs.writeFileSync(filePath, JSON.stringify(lexicon, null, 2), 'utf-8');
  } catch (err: any) {
    if (err.code === 'EROFS' || err.code === 'EACCES') {
      console.warn('[normalizer] Cannot write lexicon — read-only filesystem (cloud deployment)');
      cachedLexicon = lexicon;
      techReverse = null;
      categoryReverse = null;
      return { created: true, isNewCanonical };
    }
    throw err;
  }
  return { created: true, isNewCanonical };
}

// ============================================================================
// Exported functions
// ============================================================================

export interface NormalizeResult {
  canonical: string[];
  unrecognized: string[];
}

export function normalizeTechnologies(rawTerms: string[]): NormalizeResult {
  const reverse = getTechReverse();
  const canonical = new Set<string>();
  const unrecognized: string[] = [];

  for (const raw of rawTerms) {
    const term = raw.toLowerCase().trim();
    if (!term) continue;
    const mapped = reverse.get(term);
    if (mapped) {
      canonical.add(mapped);
    } else {
      unrecognized.push(raw);
    }
  }

  return { canonical: [...canonical], unrecognized };
}

export function classifyCategory(productType: string, features?: string[]): string {
  const reverse = getCategoryReverse();
  const lower = productType.toLowerCase().trim();

  // Direct match on product type
  const direct = reverse.get(lower);
  if (direct) return direct;

  // Substring match on product type
  for (const [alias, canonical] of reverse.entries()) {
    if (lower.includes(alias)) return canonical;
  }

  // Check features array for category hints
  if (features) {
    for (const feat of features) {
      const fLower = feat.toLowerCase().trim();
      const mapped = reverse.get(fLower);
      if (mapped) return mapped;
    }
  }

  return 'unknown';
}

// ============================================================================
// Device Context (global device fields — editable by user on review screen)
// ============================================================================

export interface DeviceContext {
  technologies: string[];
  productType: string;
  hasWirelessModule: boolean;
  category: string;
  unrecognizedTerms: string[];
  countries: string[];
}

/**
 * Auto-derive a DeviceContext from an extraction.
 * Same normalization logic as buildDeviceProfile but returns only the global
 * (non-per-line) fields. Used by create-quote on first run to seed the
 * initial deviceContext before any human enrichment.
 */
export function extractDeviceContext(extraction: any): DeviceContext {
  const rawTechs: string[] = Array.isArray(extraction?.product?.features)
    ? extraction.product.features
    : [];

  const { canonical: technologies, unrecognized: unrecognizedTerms } =
    normalizeTechnologies(rawTechs);

  const productType = extraction?.product?.product_type || '';
  const category = classifyCategory(productType, rawTechs);
  const hasWirelessModule = technologies.length > 0;

  // Derive unique country codes from extraction line items
  const countrySet = new Set<string>();
  const lineItems: any[] = Array.isArray(extraction?.line_items) ? extraction.line_items : [];
  for (const li of lineItems) {
    const code = ((li.country_code || '') as string).toUpperCase();
    if (code.length === 2) countrySet.add(code);
  }
  const countries: string[] = [...countrySet];

  return {
    technologies,
    productType,
    hasWirelessModule,
    category,
    unrecognizedTerms,
    countries,
  };
}

// ============================================================================
// Device Profile builder
// ============================================================================

export interface DeviceProfile {
  country_code: string;
  scheme: string;
  category: string;
  technologies: string[];
  has_wireless_module: boolean;
  product_type_raw: string;
  product_type_lower: string;
  model_lower: string;
  unrecognized_terms: string[];
}

export function buildDeviceProfile(
  extraction: any,
  lineItem: { model: string; country_code: string; service_type: string },
): DeviceProfile {
  // All tech terms are now consolidated in product.features
  const rawTechs: string[] = Array.isArray(extraction.product?.features)
    ? extraction.product.features
    : [];

  const { canonical: technologies, unrecognized: unrecognized_terms } =
    normalizeTechnologies(rawTechs);

  const productType = extraction.product?.product_type || '';
  const category = classifyCategory(productType, rawTechs);
  const hasWireless = technologies.length > 0;

  return {
    country_code: lineItem.country_code.toUpperCase(),
    scheme: lineItem.service_type || 'new',
    category,
    technologies,
    has_wireless_module: hasWireless,
    product_type_raw: productType,
    product_type_lower: productType.toLowerCase(),
    model_lower: lineItem.model.toLowerCase(),
    unrecognized_terms,
  };
}
