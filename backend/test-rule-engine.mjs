/**
 * Test: normalizer + rule engine
 *
 * Run with:
 *   node --import tsx/esm test-rule-engine.mjs
 *
 * (from backend/ directory)
 */

import { normalizeTechnologies, classifyCategory, buildDeviceProfile } from './src/mastra/lib/normalizer.ts';
import { evaluateQuote } from './src/mastra/lib/rule-engine.ts';

let passed = 0;
let failed = 0;

function assert(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.log(`  ✗ ${label}`);
    failed++;
  }
}

function assertEq(actual, expected, label) {
  const ok = actual === expected;
  if (ok) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.log(`  ✗ ${label}  (expected: ${JSON.stringify(expected)}, got: ${JSON.stringify(actual)})`);
    failed++;
  }
}

// ============================================================================
// 1. Normalizer tests
// ============================================================================
console.log('\n=== NORMALIZER: Technology normalization ===');

{
  const result = normalizeTechnologies(['WiFi', 'Wi-Fi', '802.11ac', 'wifi6e']);
  assert(result.canonical.includes('wifi'), 'WiFi variants → "wifi"');
  assertEq(result.canonical.length, 1, 'All WiFi variants collapse to single canonical');
  assertEq(result.unrecognized.length, 0, 'No unrecognized terms');
}

{
  const result = normalizeTechnologies(['4G', 'LTE', 'LTE-A']);
  assert(result.canonical.includes('lte'), '4G/LTE variants → "lte"');
  assertEq(result.canonical.length, 1, 'All LTE variants collapse to single canonical');
}

{
  const result = normalizeTechnologies(['WiFi', 'LTE', 'Bluetooth', '5G']);
  assertEq(result.canonical.length, 4, 'Four distinct technologies detected');
  assert(result.canonical.includes('wifi'), 'Contains wifi');
  assert(result.canonical.includes('lte'), 'Contains lte');
  assert(result.canonical.includes('bluetooth'), 'Contains bluetooth');
  assert(result.canonical.includes('5g_nr'), 'Contains 5g_nr');
}

{
  const result = normalizeTechnologies(['WiFi', 'LPWAN', 'SomeNewTech']);
  assertEq(result.canonical.length, 1, 'Only WiFi recognized');
  assertEq(result.unrecognized.length, 2, 'Two unrecognized terms');
  assert(result.unrecognized.includes('LPWAN'), 'LPWAN is unrecognized');
}

console.log('\n=== NORMALIZER: Category classification ===');

{
  assertEq(classifyCategory('Laptop'), 'laptop', '"Laptop" → laptop');
  assertEq(classifyCategory('notebook'), 'laptop', '"notebook" → laptop');
  assertEq(classifyCategory('Smartphone'), 'smartphone', '"Smartphone" → smartphone');
  assertEq(classifyCategory('Refrigerator'), 'home_appliance', '"Refrigerator" → home_appliance');
  assertEq(classifyCategory('WiFi Router'), 'router', '"WiFi Router" → router (substring match)');
  assertEq(classifyCategory('4G T-Box'), 'automotive', '"4G T-Box" → automotive (substring "t-box")');
  assertEq(classifyCategory('Unknown Gadget'), 'unknown', '"Unknown Gadget" → unknown');
}

// ============================================================================
// 2. Rule engine tests
// ============================================================================
console.log('\n=== RULE ENGINE: Nigeria ===');

{
  // Nigeria "Laptop with WiFi" → should match ng-laptop-desktop → high confidence
  const profile = buildDeviceProfile(
    { technologies: ['WiFi'], product_type: 'Laptop', line_items: [{ model: 'ThinkPad X1', technologies: ['WiFi', '802.11ac'], product_type: 'Laptop' }] },
    { model: 'ThinkPad X1', country_code: 'NG', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'laptop or desktop', 'NG laptop → "laptop or desktop" category');
  assertEq(result.matchConfidence, 'high', 'NG laptop → high confidence');
  assertEq(result.advisories.length, 0, 'NG laptop → no advisories');
}

{
  // Nigeria "4G T-Box" → category "automotive" but no laptop/tablet/smartphone rule matches
  // → falls to default "Autoradio" → medium confidence
  const profile = buildDeviceProfile(
    { technologies: ['4G', 'WiFi'], product_type: '4G T-Box', line_items: [{ model: 'TBox-200', technologies: ['4G', 'WiFi'], product_type: '4G T-Box' }] },
    { model: 'TBox-200', country_code: 'NG', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.matchConfidence, 'medium', 'NG T-Box → medium confidence (default)');
  assertEq(result.itemCategory, 'Autoradio', 'NG T-Box → falls to default "Autoradio"');
}

{
  // Nigeria "Smartphone" → should match ng-smartphone
  const profile = buildDeviceProfile(
    { technologies: ['4G', 'WiFi', 'Bluetooth'], product_type: 'Smartphone', line_items: [{ model: 'Galaxy S25', technologies: ['4G', 'WiFi', 'Bluetooth'], product_type: 'Smartphone' }] },
    { model: 'Galaxy S25', country_code: 'NG', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'Smartphone', 'NG smartphone → "Smartphone" category');
  assertEq(result.matchConfidence, 'high', 'NG smartphone → high confidence');
}

console.log('\n=== RULE ENGINE: Tunisia ===');

{
  // Tunisia "WiFi Router" → encryption pricing + conditional advisory about 4G bands
  // WiFi triggers encryption rule but NOT the LTE-based 4G bands advisory
  const profile = buildDeviceProfile(
    { technologies: ['WiFi'], product_type: 'WiFi Router', line_items: [{ model: 'Archer AX55', technologies: ['WiFi', '802.11ax'], product_type: 'WiFi Router' }] },
    { model: 'Archer AX55', country_code: 'TN', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'encryption', 'TN WiFi Router → "encryption" category');
  assertEq(result.matchConfidence, 'high', 'TN WiFi Router → high confidence');
  // WiFi-only device should NOT trigger 4G bands advisory (it requires LTE)
  const has4gAdvisory = result.advisories.some(a => a.ruleId === 'tn-4g-bands');
  assert(!has4gAdvisory, 'TN WiFi-only → no 4G bands advisory');
}

{
  // Tunisia "4G LTE Smartphone" → encryption + 4G bands advisory
  const profile = buildDeviceProfile(
    { technologies: ['LTE', 'WiFi', 'Bluetooth'], product_type: 'Smartphone', line_items: [{ model: 'iPhone 16', technologies: ['LTE', 'WiFi', 'Bluetooth'], product_type: 'Smartphone' }] },
    { model: 'iPhone 16', country_code: 'TN', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'encryption', 'TN LTE Smartphone → "encryption" category');
  const has4gAdvisory = result.advisories.some(a => a.ruleId === 'tn-4g-bands');
  assert(has4gAdvisory, 'TN LTE device → has 4G bands advisory');
  const adv = result.advisories.find(a => a.ruleId === 'tn-4g-bands');
  assertEq(adv?.severity, 'conditional', 'TN 4G bands advisory → conditional severity');
}

{
  // Tunisia module approval → blocker
  const profile = buildDeviceProfile(
    { technologies: ['WiFi'], product_type: 'WiFi Module', line_items: [{ model: 'ESP32-S3', technologies: ['WiFi'], product_type: 'WiFi Module' }] },
    { model: 'ESP32-S3', country_code: 'TN', service_type: 'module' },
  );
  const result = await evaluateQuote(profile);
  const moduleBlocker = result.advisories.find(a => a.ruleId === 'tn-module-not-allowed');
  assert(!!moduleBlocker, 'TN module → blocker advisory exists');
  assertEq(moduleBlocker?.severity, 'blocker', 'TN module → blocker severity');
}

console.log('\n=== RULE ENGINE: No rules file (e.g. Benin) ===');

{
  // Benin has no rule file → null itemCategory, high confidence, scheme-only
  const profile = buildDeviceProfile(
    { technologies: ['WiFi'], product_type: 'Router', line_items: [{ model: 'WRT54G', technologies: ['WiFi'], product_type: 'Router' }] },
    { model: 'WRT54G', country_code: 'BJ', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, null, 'BJ (no rules) → null itemCategory');
  assertEq(result.matchConfidence, 'high', 'BJ (no rules) → high confidence');
  assertEq(result.advisories.length, 0, 'BJ (no rules) → no advisories');
  assert(result.matchReason.includes('No country rules'), 'BJ → reason mentions no rules');
}

console.log('\n=== RULE ENGINE: Guinea ===');

{
  // Guinea "Smartphone" → Smartphone Notebook category
  const profile = buildDeviceProfile(
    { technologies: ['4G', 'WiFi'], product_type: 'Smartphone', line_items: [{ model: 'Pixel 9', technologies: ['4G', 'WiFi'], product_type: 'Smartphone' }] },
    { model: 'Pixel 9', country_code: 'GN', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'Smartphone Notebook', 'GN Smartphone → "Smartphone Notebook"');
  assertEq(result.matchConfidence, 'high', 'GN Smartphone → high confidence');
}

{
  // Guinea "WiFi Sensor" → no specific rule → default "SRD Medical GPS" → medium
  const profile = buildDeviceProfile(
    { technologies: ['WiFi'], product_type: 'Sensor', line_items: [{ model: 'TempSensor-100', technologies: ['WiFi'], product_type: 'Sensor' }] },
    { model: 'TempSensor-100', country_code: 'GN', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'SRD Medical GPS', 'GN Sensor → default "SRD Medical GPS"');
  assertEq(result.matchConfidence, 'medium', 'GN Sensor → medium confidence');
}

console.log('\n=== RULE ENGINE: Burundi ===');

{
  // Burundi "4G device" → Non SRD
  const profile = buildDeviceProfile(
    { technologies: ['LTE', 'WiFi'], product_type: 'Router', line_items: [{ model: 'LTE-Router', technologies: ['LTE', 'WiFi'], product_type: 'Router' }] },
    { model: 'LTE-Router', country_code: 'BI', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'Non SRD', 'BI LTE Router → "Non SRD"');
  assertEq(result.matchConfidence, 'high', 'BI LTE Router → high confidence');
}

{
  // Burundi "WiFi only" → no cellular rule matches → default "regular" → medium
  const profile = buildDeviceProfile(
    { technologies: ['WiFi'], product_type: 'Speaker', line_items: [{ model: 'Echo Dot', technologies: ['WiFi'], product_type: 'Speaker' }] },
    { model: 'Echo Dot', country_code: 'BI', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'regular', 'BI WiFi Speaker → default "regular"');
  assertEq(result.matchConfidence, 'medium', 'BI WiFi Speaker → medium confidence');
}

console.log('\n=== RULE ENGINE: Sierra Leone ===');

{
  // SL "Laptop" → IT equipment
  const profile = buildDeviceProfile(
    { technologies: ['WiFi'], product_type: 'Laptop', line_items: [{ model: 'MacBook Pro', technologies: ['WiFi'], product_type: 'Laptop' }] },
    { model: 'MacBook Pro', country_code: 'SL', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'IT', 'SL Laptop → "IT"');
  assertEq(result.matchConfidence, 'high', 'SL Laptop → high confidence');
}

{
  // SL "Smartphone" → Mobile
  const profile = buildDeviceProfile(
    { technologies: ['4G', 'WiFi'], product_type: 'Smartphone', line_items: [{ model: 'Samsung A55', technologies: ['4G', 'WiFi'], product_type: 'Smartphone' }] },
    { model: 'Samsung A55', country_code: 'SL', service_type: 'new' },
  );
  const result = await evaluateQuote(profile);
  assertEq(result.itemCategory, 'Mobile', 'SL Smartphone → "Mobile"');
  assertEq(result.matchConfidence, 'high', 'SL Smartphone → high confidence');
}

// ============================================================================
// Summary
// ============================================================================
console.log('\n' + '='.repeat(50));
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
} else {
  console.log('All tests passed!');
}
