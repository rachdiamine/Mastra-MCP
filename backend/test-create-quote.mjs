/**
 * Standalone test for the create-quote step logic.
 * Run from backend/: node test-create-quote.mjs
 *
 * Tests pricelist loading + line item matching against sample extraction data.
 * No LLM calls, no workflow engine needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

// --- Pricelist loading (same logic as lib/pricelist.ts) ---
const csvPath = path.resolve('data/pricelist.csv');
console.log('[test] Loading pricelist from:', csvPath);
const csvText = fs.readFileSync(csvPath, 'utf-8');
const parsed = Papa.parse(csvText, { header: false, skipEmptyLines: true });

const pricelist = parsed.data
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

console.log(`[test] Loaded ${pricelist.length} pricelist entries\n`);

// --- Matching logic (same as lib/pricelist.ts) ---
function pickBestMatch(entries, serviceType) {
  if (entries.length === 0) return null;
  const keywords = { new: ['new'], renewal: ['renew'], modification: ['update', 'modification'] };
  const searchTerms = keywords[serviceType] || ['new'];
  for (const term of searchTerms) {
    const match = entries.find((e) => e.displayName.toLowerCase().includes(term));
    if (match) return match;
  }
  return entries[0];
}

function matchLineItems(lineItems) {
  const byCode = new Map();
  for (const entry of pricelist) {
    if (!byCode.has(entry.countryCode)) byCode.set(entry.countryCode, []);
    byCode.get(entry.countryCode).push(entry);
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

// --- Load sample extraction ---
const extraction = JSON.parse(fs.readFileSync('data/sample-extraction.json', 'utf-8'));
console.log(`[test] Extraction: ${extraction.line_items.length} line items, ${extraction.questions.length} questions\n`);

// --- Run matching ---
const quoteLines = matchLineItems(extraction.line_items);

// --- Report ---
console.log('=== QUOTE LINE MATCHES ===\n');
for (const ql of quoteLines) {
  const match = ql.selectedEntry
    ? `${ql.selectedEntry.displayName} — $${ql.selectedEntry.price}`
    : 'NO MATCH';
  console.log(`  [${ql.countryCode}] ${ql.country} (${ql.serviceType}) → ${match}  (${ql.allEntries.length} options)`);
}

const matched = quoteLines.filter(q => q.selectedEntry);
const unmatched = quoteLines.filter(q => !q.selectedEntry);
console.log(`\n${matched.length} matched, ${unmatched.length} unmatched`);
if (unmatched.length > 0) {
  console.log('Unmatched countries:', unmatched.map(q => `${q.country} (${q.countryCode})`).join(', '));
}

// --- Build suspend payload (what the review page would receive) ---
const suspendPayload = {
  reason: 'Quote draft ready for review. Please verify pricing and selections.',
  customerInfo: {
    senderName: extraction.sender?.name || '',
    senderCompany: extraction.sender?.company || '',
    senderEmail: extraction.sender?.email || '',
    endCustomer: extraction.end_customer?.company_name || '',
    isSameAsSender: extraction.end_customer?.is_same_as_sender || false,
    ticketNumber: 'ACE-TEST',
    ticketUrl: 'https://example.com/ticket/test',
    subject: 'Test: 4G T-Box quote for 16 African countries',
  },
  quoteLines,
  questions: extraction.questions || [],
  ticketUrl: 'https://example.com/ticket/test',
};

// Save for the test HTML page
fs.writeFileSync('data/test-suspend-payload.json', JSON.stringify(suspendPayload, null, 2));
console.log('\n[test] Suspend payload saved to data/test-suspend-payload.json');
console.log(`[test] Grand total (no discount): $${matched.reduce((s, q) => s + (q.selectedEntry?.price || 0) * q.quantity, 0)}`);
