/**
 * Shared LibSQL connection for custom tables (customers, items, sales_pricelist_rates).
 * Uses the same DB URL as Mastra's own LibSQLStore.
 */
import { createClient, type Client } from '@libsql/client';

let _client: Client | null = null;
let _initPromise: Promise<void> | null = null;

function getClient(): Client {
  if (!_client) {
    const url = process.env.TURSO_DATABASE_URL || 'file:../mastra.db';
    _client = createClient({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
  }
  return _client;
}

async function initCustomTables(): Promise<void> {
  const db = getClient();

  await db.execute(`
    CREATE TABLE IF NOT EXISTS customers (
      contact_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT DEFAULT '',
      currency_code TEXT DEFAULT 'USD',
      pricelist_name TEXT DEFAULT '',
      pricelist_id TEXT DEFAULT '',
      location_id TEXT DEFAULT '',
      template_id TEXT DEFAULT ''
    )
  `);

  // Add columns if missing (migration for existing DBs)
  try { await db.execute("ALTER TABLE customers ADD COLUMN location_name TEXT DEFAULT ''"); } catch (_) { /* already exists */ }
  try { await db.execute("ALTER TABLE customers ADD COLUMN template_name TEXT DEFAULT ''"); } catch (_) { /* already exists */ }
  try { await db.execute("ALTER TABLE customers ADD COLUMN pricelist_id TEXT DEFAULT ''"); } catch (_) { /* already exists */ }
  try { await db.execute("ALTER TABLE customers ADD COLUMN location_template TEXT DEFAULT ''"); } catch (_) { /* already exists */ }
  try { await db.execute("ALTER TABLE customers ADD COLUMN status TEXT DEFAULT 'active'"); } catch (_) { /* already exists */ }

  await db.execute(`
    CREATE TABLE IF NOT EXISTS items (
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      country_code TEXT NOT NULL,
      display_name TEXT DEFAULT '',
      base_rate REAL DEFAULT 0,
      currency_code TEXT DEFAULT '',
      status TEXT DEFAULT 'Active',
      sellable TEXT DEFAULT 'true',
      leadtime_weeks TEXT DEFAULT '',
      sample_needed TEXT DEFAULT 'No',
      validity_years TEXT DEFAULT '',
      requirements TEXT DEFAULT '',
      authority TEXT DEFAULT '',
      PRIMARY KEY (item_id, country_code)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS sales_pricelist_rates (
      pricelist_name TEXT NOT NULL,
      pricelist_id TEXT DEFAULT '',
      currency_code TEXT DEFAULT 'USD',
      item_name TEXT NOT NULL,
      rate REAL NOT NULL,
      PRIMARY KEY (pricelist_name, item_name)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS templates (
      template_id TEXT PRIMARY KEY,
      template_name TEXT NOT NULL DEFAULT '',
      template_type TEXT DEFAULT 'standard',
      module TEXT NOT NULL DEFAULT '',
      location_tag TEXT DEFAULT ''
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS locations (
      location_id TEXT PRIMARY KEY,
      location_name TEXT NOT NULL DEFAULT '',
      status TEXT DEFAULT 'active',
      location_tag TEXT DEFAULT ''
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS ticket_status_comments (
      ticket_id TEXT PRIMARY KEY,
      comment_id TEXT NOT NULL
    )
  `);

  console.log('[db] Custom tables initialized');
}

/** Returns the LibSQL client, ensuring custom tables exist (lazy, once). */
export async function getDb(): Promise<Client> {
  const client = getClient();
  if (!_initPromise) {
    _initPromise = initCustomTables();
  }
  await _initPromise;
  return client;
}
