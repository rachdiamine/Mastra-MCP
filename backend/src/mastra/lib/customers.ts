/**
 * Customer data — reads from LibSQL `customers` table.
 * If the table is empty, fetches from Zoho Books contacts API as fallback.
 */
import { getDb } from './db.js';
import { getAccessToken } from './zoho.js';

export interface Customer {
  name: string;
  contactId: string;
  address: string;
  currencyCode: string;
  pricelistName: string;
  pricelistId: string;
  locationTemplate: string;
  status: string; // 'active' | 'inactive'
}

/** Load all customers from DB. If empty, auto-fetches from Zoho Books. */
export async function loadCustomers(): Promise<Customer[]> {
  const db = await getDb();
  const result = await db.execute('SELECT * FROM customers ORDER BY name');

  if (result.rows.length === 0) {
    console.log('[customers] DB empty, fetching from Zoho Books...');
    const customers = await fetchCustomersFromZoho();
    if (customers.length > 0) {
      await upsertCustomers(customers);
    }
    return customers;
  }

  return result.rows.map(rowToCustomer);
}

/** Fetch customer contacts from Zoho Books API (paginated). */
export async function fetchCustomersFromZoho(): Promise<Customer[]> {
  const token = await getAccessToken();
  const orgId = process.env.ZOHO_BOOKS_ORGANIZATION_ID;
  const apiBase = process.env.ZOHO_API_BASE || 'https://www.zohoapis.com';

  if (!orgId) throw new Error('ZOHO_BOOKS_ORGANIZATION_ID not set');

  const customers: Customer[] = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const url = `${apiBase}/books/v3/contacts?organization_id=${orgId}&contact_type=customer&per_page=200&page=${page}`;
    const res = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
    });
    const data = await res.json();

    if (!res.ok || (data.code !== undefined && data.code !== 0)) {
      console.error('[customers] Zoho Books contacts fetch failed (HTTP %d):', res.status, JSON.stringify(data).slice(0, 500));
      break;
    }

    const contacts = data.contacts || [];
    console.log(`[customers] Page ${page}: ${contacts.length} contacts`);

    for (const c of contacts) {
      customers.push({
        name: c.company_name || c.contact_name || '',
        contactId: String(c.contact_id),
        address: formatAddress(c.billing_address),
        currencyCode: c.currency_code || 'USD',
        pricelistName: c.pricebook_name || c.price_list_name || '',
        pricelistId: c.pricebook_id ? String(c.pricebook_id) : '',
        locationTemplate: '', // tags not available in list API
        status: c.status || 'active',
      });
    }

    hasMore = data.page_context?.has_more_page ?? false;
    page++;
  }

  console.log(`[customers] Fetched ${customers.length} customers from Zoho Books`);
  return customers;
}

/** Fetch a single contact's full detail from Zoho Books (includes pricebook_name). */
export async function fetchCustomerDetailFromZoho(contactId: string): Promise<Customer | null> {
  const token = await getAccessToken();
  const orgId = process.env.ZOHO_BOOKS_ORGANIZATION_ID;
  const apiBase = process.env.ZOHO_API_BASE || 'https://www.zohoapis.com';

  if (!orgId) throw new Error('ZOHO_BOOKS_ORGANIZATION_ID not set');

  const url = `${apiBase}/books/v3/contacts/${contactId}?organization_id=${orgId}`;
  const res = await fetch(url, {
    headers: { Authorization: `Zoho-oauthtoken ${token}` },
  });
  const data = await res.json();

  if (!res.ok || (data.code !== undefined && data.code !== 0)) {
    console.error('[customers] Detail fetch failed for %s (HTTP %d):', contactId, res.status, data.message || '');
    return null;
  }

  const c = data.contact;
  if (!c) return null;

  // Extract Location_template reporting tag from tags array
  const locTemplateTag = (c.tags || []).find((t: any) => t.tag_name === 'Location_template');
  const locationTemplate = locTemplateTag?.tag_option_name || '';

  return {
    name: c.company_name || c.contact_name || '',
    contactId: String(c.contact_id),
    address: formatAddress(c.billing_address),
    currencyCode: c.currency_code || 'USD',
    pricelistName: c.pricebook_name || c.price_list_name || '',
    pricelistId: c.pricebook_id ? String(c.pricebook_id) : '',
    locationTemplate,
    status: c.status || 'active',
  };
}

/** Update a single customer in DB (upsert by contact_id). */
export async function upsertSingleCustomer(customer: Customer): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO customers (contact_id, name, address, currency_code, pricelist_name, pricelist_id, location_template, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(contact_id) DO UPDATE SET
            name=excluded.name, address=excluded.address, currency_code=excluded.currency_code,
            pricelist_name=excluded.pricelist_name, pricelist_id=excluded.pricelist_id,
            location_template=excluded.location_template, status=excluded.status`,
    args: [
      customer.contactId, customer.name, customer.address, customer.currencyCode,
      customer.pricelistName, customer.pricelistId || '',
      customer.locationTemplate || '', customer.status || 'active',
    ],
  });
  console.log(`[customers] Synced detail for ${customer.contactId} (${customer.name}) pricelist=${customer.pricelistName} locTemplate=${customer.locationTemplate}`);
}

function formatAddress(addr: any): string {
  if (!addr) return '';
  return [addr.address, addr.street2, addr.city, addr.state, addr.country]
    .filter(Boolean)
    .join(', ');
}

/** Replace all customers in DB with the provided rows. */
export async function upsertCustomers(customers: Customer[]): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM customers');

  const batchSize = 50;
  for (let i = 0; i < customers.length; i += batchSize) {
    const batch = customers.slice(i, i + batchSize);
    const placeholders = batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
    const args = batch.flatMap((c) => [
      c.contactId, c.name, c.address, c.currencyCode,
      c.pricelistName, c.pricelistId || '',
      c.locationTemplate || '', c.status || 'active',
    ]);
    await db.execute({
      sql: `INSERT INTO customers (contact_id, name, address, currency_code, pricelist_name, pricelist_id, location_template, status) VALUES ${placeholders}`,
      args,
    });
  }

  console.log(`[customers] Upserted ${customers.length} customers`);
}

/** Get count of customers in DB (for admin page). */
export async function getCustomerCount(): Promise<number> {
  const db = await getDb();
  const result = await db.execute('SELECT COUNT(*) as cnt FROM customers');
  return Number(result.rows[0]?.cnt ?? 0);
}

/** Get a preview of customers (for admin page). */
export async function getCustomerPreview(limit = 10): Promise<Customer[]> {
  const db = await getDb();
  const result = await db.execute({ sql: 'SELECT * FROM customers ORDER BY name LIMIT ?', args: [limit] });
  return result.rows.map(rowToCustomer);
}

/** Update specific fields on a customer record. */
export async function updateCustomerFields(
  contactId: string,
  fields: Partial<Pick<Customer, 'pricelistName' | 'pricelistId' | 'locationTemplate'>>,
): Promise<void> {
  const db = await getDb();
  const sets: string[] = [];
  const args: any[] = [];
  if (fields.pricelistName !== undefined) {
    sets.push('pricelist_name = ?');
    args.push(fields.pricelistName);
  }
  if (fields.pricelistId !== undefined) {
    sets.push('pricelist_id = ?');
    args.push(fields.pricelistId);
  }
  if (fields.locationTemplate !== undefined) {
    sets.push('location_template = ?');
    args.push(fields.locationTemplate);
  }
  if (sets.length === 0) return;
  args.push(contactId);
  await db.execute({
    sql: `UPDATE customers SET ${sets.join(', ')} WHERE contact_id = ?`,
    args,
  });
  console.log(`[customers] Updated ${contactId}: ${sets.join(', ')}`);
}

function rowToCustomer(row: any): Customer {
  return {
    name: row.name || '',
    contactId: row.contact_id || '',
    address: row.address || '',
    currencyCode: row.currency_code || 'USD',
    pricelistName: row.pricelist_name || '',
    pricelistId: row.pricelist_id || '',
    locationTemplate: row.location_template || '',
    status: row.status || 'active',
  };
}
