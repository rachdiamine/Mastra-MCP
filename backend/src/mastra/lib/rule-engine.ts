// ============================================================================
// Rule Engine — wraps json-rules-engine for item matching & validation
// Loads per-country JSON rule files, evaluates device profiles, returns
// itemCategory + advisories + matchConfidence.
// ============================================================================

import { Engine } from 'json-rules-engine';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DeviceProfile } from './normalizer.js';

// ============================================================================
// Types
// ============================================================================

export interface Advisory {
  ruleName: string;
  ruleId: string;
  severity: 'blocker' | 'conditional';
  message: string;
}

export interface RuleResult {
  itemCategory: string | null;
  advisories: Advisory[];
  matchConfidence: 'high' | 'medium' | 'low';
  matchReason: string;
}

interface CountryRuleFile {
  country: string;
  defaultCategory: string;
  rules: any[];
}

// ============================================================================
// Rule cache
// ============================================================================

const ruleCache = new Map<string, CountryRuleFile | null>();

function getRulesDir(): string {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  // Source location: src/mastra/lib/ → ../../../data/rules = backend/data/rules
  const srcPath = path.resolve(__dirname, '../../../data/rules');
  if (fs.existsSync(srcPath)) return srcPath;
  // Bundled location: .mastra/output/ → ../../data/rules = backend/data/rules
  return path.resolve(__dirname, '../../data/rules');
}

function loadCountryRules(countryCode: string): CountryRuleFile | null {
  const code = countryCode.toUpperCase();
  if (ruleCache.has(code)) return ruleCache.get(code)!;

  const filePath = path.join(getRulesDir(), `${code}.json`);
  if (!fs.existsSync(filePath)) {
    ruleCache.set(code, null);
    return null;
  }

  const data: CountryRuleFile = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  ruleCache.set(code, data);
  return data;
}

// ============================================================================
// Custom operators for json-rules-engine
// ============================================================================

// arrayContains: checks if a fact (array) contains a given value
const arrayContainsOperator = {
  name: 'arrayContains' as const,
  cb: (factValue: any, jsonValue: any) => {
    if (!Array.isArray(factValue)) return false;
    return factValue.includes(jsonValue);
  },
};

// stringContains: checks if a fact (string) contains a given substring
const stringContainsOperator = {
  name: 'stringContains' as const,
  cb: (factValue: any, jsonValue: any) => {
    if (typeof factValue !== 'string') return false;
    return factValue.includes(String(jsonValue).toLowerCase());
  },
};

// ============================================================================
// Main evaluation function
// ============================================================================

/** Clear the in-memory rule cache so next evaluation re-reads JSON files. */
export function clearRuleCache(): void {
  ruleCache.clear();
  console.log('[rule-engine] Rule cache cleared');
}

export async function evaluateQuote(profile: DeviceProfile): Promise<RuleResult> {
  const countryRules = loadCountryRules(profile.country_code);

  // No rule file for this country → scheme-only matching, high confidence
  if (!countryRules || countryRules.rules.length === 0) {
    return {
      itemCategory: null,
      advisories: [],
      matchConfidence: 'high',
      matchReason: 'No country rules — scheme-only matching',
    };
  }

  // Create engine with custom operators
  const engine = new Engine([], { allowUndefinedFacts: true });
  engine.addOperator(arrayContainsOperator.name, arrayContainsOperator.cb);
  engine.addOperator(stringContainsOperator.name, stringContainsOperator.cb);

  // Filter rules: skip expired or not-yet-active.
  // valid_from / valid_to are optional — rules without dates always apply.
  // To deprecate a rule, set valid_to to the end date (keeps audit trail).
  const now = new Date();
  for (const rule of countryRules.rules) {
    if (rule.valid_from && new Date(rule.valid_from) > now) continue;
    if (rule.valid_to && new Date(rule.valid_to) < now) continue;
    engine.addRule(rule);
  }

  // Run engine against the device profile facts
  const { results } = await engine.run(profile as any);

  // Process results: separate pricing from validation
  let itemCategory: string | null = null;
  const advisories: Advisory[] = [];

  for (const result of results) {
    const event = result.event!;
    const ruleName = (result as any).name || '';
    if (event.type === 'pricing' && event.params?.item_category) {
      // Take the first (highest priority) pricing match
      if (!itemCategory) {
        itemCategory = event.params.item_category;
      }
    } else if (event.type === 'validation' && event.params) {
      advisories.push({
        ruleName,
        ruleId: event.params.rule_id || ruleName || 'unknown',
        severity: event.params.severity || 'conditional',
        message: event.params.message || '',
      });
    }
  }

  // Determine confidence
  let matchConfidence: 'high' | 'medium' | 'low';
  let matchReason: string;

  if (itemCategory) {
    matchConfidence = 'high';
    matchReason = `Rule matched: category "${itemCategory}"`;
  } else if (countryRules.defaultCategory) {
    // No pricing rule fired, but country has a default → use it
    itemCategory = countryRules.defaultCategory;
    matchConfidence = 'medium';
    matchReason = `No rule matched, using default category "${countryRules.defaultCategory}"`;
  } else {
    matchConfidence = 'low';
    matchReason = 'No rule matched and no default category';
  }

  return { itemCategory, advisories, matchConfidence, matchReason };
}
