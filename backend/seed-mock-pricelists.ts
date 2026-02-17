/**
 * Seed script: create two mock pricelists based on hoya rates.
 * Run: npx tsx seed-mock-pricelists.ts
 */
import { createClient } from '@libsql/client';

const db = createClient({
  url: process.env.TURSO_DATABASE_URL || 'file:src/mastra/mastra.db',
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function main() {
  // Read existing hoya rows
  const result = await db.execute(
    "SELECT pricelist_name, pricelist_id, currency_code, item_name, rate FROM sales_pricelist_rates WHERE pricelist_name = 'hoya'",
  );
  console.log(`Found ${result.rows.length} hoya rows`);
  if (result.rows.length === 0) {
    console.log('No hoya data found — nothing to do.');
    return;
  }

  // Delete old mock pricelists if they exist
  await db.execute("DELETE FROM sales_pricelist_rates WHERE pricelist_name IN ('1.2 hoya', '100plusHoya')");

  // Insert 1.2 hoya (rate × 1.2)
  for (const row of result.rows) {
    await db.execute({
      sql: 'INSERT INTO sales_pricelist_rates (pricelist_name, pricelist_id, currency_code, item_name, rate) VALUES (?, ?, ?, ?, ?)',
      args: ['1.2 hoya', '', String(row.currency_code), String(row.item_name), Number(row.rate) * 1.2],
    });
  }
  console.log(`Inserted ${result.rows.length} rows for "1.2 hoya"`);

  // Insert 100plusHoya (rate + 100)
  for (const row of result.rows) {
    await db.execute({
      sql: 'INSERT INTO sales_pricelist_rates (pricelist_name, pricelist_id, currency_code, item_name, rate) VALUES (?, ?, ?, ?, ?)',
      args: ['100plusHoya', '', String(row.currency_code), String(row.item_name), Number(row.rate) + 100],
    });
  }
  console.log(`Inserted ${result.rows.length} rows for "100plusHoya"`);

  // Verify
  const check = await db.execute(
    "SELECT pricelist_name, COUNT(*) as cnt FROM sales_pricelist_rates GROUP BY pricelist_name ORDER BY pricelist_name",
  );
  console.log('\nAll pricelists:');
  for (const r of check.rows) {
    console.log(`  ${r.pricelist_name}: ${r.cnt} items`);
  }
}

main().catch(console.error);
