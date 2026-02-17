import fs from 'node:fs';
import { registerApiRoute } from '@mastra/core/server';
import { clearRuleCache } from '../lib/rule-engine.js';
import { clearLexiconCache, getCanonicalTerms, addLexiconMapping } from '../lib/normalizer.js';
import { resolveDataPath } from '../lib/data-path.js';
import { getCustomerCount, getCustomerPreview, upsertCustomers, fetchCustomersFromZoho, fetchCustomerDetailFromZoho, upsertSingleCustomer, type Customer } from '../lib/customers.js';
import {
  getItemCount, getItemPreview, upsertItems,
  getSalesPricelistRateCount, getSalesPricelistPreview, upsertSalesPricelistRates,
  type ItemEntry,
} from '../lib/pricelist.js';
import {
  getTemplateCount, getTemplatePreview, upsertTemplates, updateTemplateLocationTag,
  getLocationCount, getLocationPreview, upsertLocations, updateLocationLocationTag,
  addLocation as addLocationToDb, deleteLocation as deleteLocationFromDb,
  type Template, type Location,
} from '../lib/templates-locations.js';
import { fetchAllTemplatesFromZoho, fetchLocationsFromZoho, fetchItemsFromZoho } from '../lib/zoho.js';
import { getSession } from '../lib/zoho-auth.js';
import Papa from 'papaparse';

function isAdmin(email: string): boolean {
  const allowed = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(email.toLowerCase());
}

async function requireAdmin(c: any): Promise<Response | null> {
  const session = await getSession(c);
  if (!session) {
    return c.html('<h2>Login required</h2><p><a href="/auth/login?redirect=/admin/data">Login with Zoho</a></p>', 401);
  }
  if (!isAdmin(session.email)) {
    return c.html('<h2>Access denied</h2><p>You are not authorized to access this page.</p>', 403);
  }
  return null;
}

/**
 * POST /admin/reload — clear rule + lexicon caches.
 */
export const adminReloadRoute = registerApiRoute('/admin/reload', {
  method: 'POST',
  handler: async (c) => {
    clearRuleCache();
    clearLexiconCache();
    return c.json({ ok: true, message: 'Rule and lexicon caches cleared.' });
  },
});

/**
 * GET /admin/lexicon-terms — return all canonical terms for the mapping UI dropdown.
 */
export const lexiconTermsRoute = registerApiRoute('/admin/lexicon-terms', {
  method: 'GET',
  handler: async (c) => {
    const terms = getCanonicalTerms();
    return c.json(terms);
  },
});

/**
 * POST /admin/lexicon-map — add one or more alias mappings to lexicon.json.
 */
export const lexiconMapRoute = registerApiRoute('/admin/lexicon-map', {
  method: 'POST',
  handler: async (c) => {
    const { mappings, user } = await c.req.json<{
      mappings: Array<{ section: 'technologies' | 'categories'; canonical: string; alias: string }>;
      user?: string;
    }>();

    if (!Array.isArray(mappings) || mappings.length === 0) {
      return c.json({ ok: false, error: 'No mappings provided' }, 400);
    }

    const results = [];
    const auditEntries = [];

    for (const m of mappings) {
      if (!m.section || !m.canonical || !m.alias) {
        results.push({ alias: m.alias, ok: false, error: 'Missing fields' });
        continue;
      }
      const result = addLexiconMapping(m.section, m.canonical, m.alias);
      results.push({ alias: m.alias, canonical: m.canonical, ...result });
      auditEntries.push({
        timestamp: new Date().toISOString(),
        user: user || 'anonymous',
        action: result.isNewCanonical ? 'create_canonical' : 'add_alias',
        section: m.section,
        canonical: m.canonical,
        alias: m.alias,
      });
    }

    try {
      const auditPath = resolveDataPath('aliases/lexicon-audit.json');
      let existing: any[] = [];
      try {
        existing = JSON.parse(fs.readFileSync(auditPath, 'utf-8'));
      } catch { /* start fresh */ }
      existing.push(...auditEntries);
      fs.writeFileSync(auditPath, JSON.stringify(existing, null, 2), 'utf-8');
    } catch (err: any) {
      if (err.code === 'EROFS' || err.code === 'EACCES') {
        console.warn('[admin] Cannot write audit log — read-only filesystem');
      } else {
        console.error('[admin] Audit log write failed:', err.message);
      }
    }

    clearLexiconCache();
    return c.json({ ok: true, results });
  },
});

// ============================================================================
// DATA MANAGEMENT PAGE + CSV UPLOAD ENDPOINTS
// ============================================================================

/**
 * GET /admin/data — HTML page for managing DB data (customers, items, pricelists).
 */
export const adminDataPageRoute = registerApiRoute('/admin/data', {
  method: 'GET',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;

    const [customerCount, itemCount, pricelistCount, templateCount, locationCount,
           customerPreview, itemPreview, pricelistPreview, templatePreview, locationPreview] =
      await Promise.all([
        getCustomerCount(),
        getItemCount(),
        getSalesPricelistRateCount(),
        getTemplateCount(),
        getLocationCount(),
        getCustomerPreview(500),
        getItemPreview(10),
        getSalesPricelistPreview(10),
        getTemplatePreview(50),
        getLocationPreview(50),
      ]);

    const html = renderAdminDataPage({
      customerCount, itemCount, pricelistCount, templateCount, locationCount,
      customerPreview, itemPreview, pricelistPreview, templatePreview, locationPreview,
    });
    return c.html(html);
  },
});

/**
 * POST /admin/upload-customers — parse Contacts CSV, upsert to DB.
 */
export const uploadCustomersRoute = registerApiRoute('/admin/upload-customers', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;

    const body = await c.req.parseBody();
    const file = body['file'];
    if (!file || typeof file === 'string') {
      return c.json({ ok: false, error: 'No file uploaded' }, 400);
    }
    const csvText = await (file as File).text();
    const parsed = Papa.parse<Record<string, string>>(csvText, { header: true, skipEmptyLines: true });

    const customers: Customer[] = parsed.data
      .filter((row) => row['Contact ID'] && row['Contact Type'] === 'customer')
      .map((row) => ({
        name: row['Company Name'] || '',
        contactId: row['Contact ID'],
        address: [row['Billing Address'], row['Billing Street2'], row['Billing City'], row['Billing State'], row['Billing Country']].filter(Boolean).join(', '),
        currencyCode: row['Currency Code'] || 'USD',
        pricelistName: row['Price List'] || '',
        pricelistId: '',
        locationTemplate: '',
      }));

    await upsertCustomers(customers);
    return c.json({ ok: true, count: customers.length });
  },
});

/**
 * POST /admin/upload-items — parse all-Items.csv, upsert to DB.
 */
export const uploadItemsRoute = registerApiRoute('/admin/upload-items', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;

    const body = await c.req.parseBody();
    const file = body['file'];
    if (!file || typeof file === 'string') {
      return c.json({ ok: false, error: 'No file uploaded' }, 400);
    }
    const csvText = await (file as File).text();
    const parsed = Papa.parse<Record<string, string>>(csvText, { header: true, skipEmptyLines: true });

    const items: ItemEntry[] = parsed.data
      .filter((row) =>
        row['Item ID'] &&
        row['CF.country_code'] &&
        row['CF.country_code'].trim().length === 2 &&
        row['Status'] === 'Active' &&
        (row['Sellable'] === 'TRUE' || row['Sellable'] === 'true'),
      )
      .map((row) => {
        // Rate has currency prefix: "MAD 650.00" → strip to get number + currency
        const rateRaw = (row['Rate'] || '').trim();
        const rateMatch = rateRaw.match(/^([A-Z]{3})\s+([\d.,]+)$/);
        const baseRate = rateMatch ? parseFloat(rateMatch[2].replace(/,/g, '')) : parseFloat(rateRaw) || 0;
        const currencyCode = rateMatch ? rateMatch[1] : '';

        return {
          itemId: row['Item ID'].trim(),
          itemName: row['Item Name']?.trim() || '',
          countryCode: row['CF.country_code'].trim().toUpperCase(),
          displayName: row['Description'] || row['Item Name'] || '',
          baseRate,
          currencyCode,
          leadtimeWeeks: row['CF.Leadtime_weeks'] || '',
          sampleNeeded: row['CF.sample'] === '1' ? 'Yes' : 'No',
          validityYears: row['CF.validity'] || '',
          requirements: row['CF.Requirements'] || '',
          authority: row['CF.authority'] || '',
        };
      });

    await upsertItems(items);
    return c.json({ ok: true, count: items.length });
  },
});

/**
 * POST /admin/upload-sales-pricelists — parse pricelist CSV (all pricelists in one file), upsert to DB.
 */
export const uploadSalesPricelistsRoute = registerApiRoute('/admin/upload-sales-pricelists', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;

    const body = await c.req.parseBody();
    const file = body['file'];
    if (!file || typeof file === 'string') {
      return c.json({ ok: false, error: 'No file uploaded' }, 400);
    }
    const csvText = await (file as File).text();
    const parsed = Papa.parse<Record<string, string>>(csvText, { header: true, skipEmptyLines: true });

    const rows = parsed.data
      .filter((row) => row['Item Name']?.trim()) // skip header rows (no item name)
      .map((row) => ({
        pricelistName: row['PriceList Name']?.trim() || '',
        pricelistId: row['PriceList ID']?.trim() || '',
        currencyCode: row['Currency Code']?.trim() || 'USD',
        itemName: row['Item Name'].trim(),
        rate: parseFloat(row['PriceList Rate']?.replace(/,/g, '') || '0') || 0,
      }))
      .filter((r) => r.pricelistName && r.rate > 0);

    await upsertSalesPricelistRates(rows);
    return c.json({ ok: true, count: rows.length });
  },
});

/**
 * POST /admin/fetch-customers-zoho — two-step: preview then confirm.
 * Without ?confirm=true: fetches from Zoho, returns count (no DB write).
 * With ?confirm=true: fetches from Zoho and writes to DB.
 */
export const fetchCustomersZohoRoute = registerApiRoute('/admin/fetch-customers-zoho', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    const confirm = c.req.query('confirm') === 'true';
    try {
      const customers = await fetchCustomersFromZoho();
      if (customers.length === 0) {
        return c.json({ ok: false, error: 'Zoho returned 0 customers — check API credentials/scopes' });
      }
      if (confirm) {
        await upsertCustomers(customers);
        return c.json({ ok: true, confirmed: true, count: customers.length });
      }
      return c.json({ ok: true, confirmed: false, count: customers.length });
    } catch (err: any) {
      console.error('[admin] Fetch customers from Zoho failed:', err.message);
      return c.json({ ok: false, error: err.message }, 500);
    }
  },
});

/**
 * POST /admin/fetch-templates-zoho — two-step: preview then confirm.
 */
export const fetchTemplatesZohoRoute = registerApiRoute('/admin/fetch-templates-zoho', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    const confirm = c.req.query('confirm') === 'true';
    try {
      const templates = await fetchAllTemplatesFromZoho();
      if (templates.length === 0) {
        return c.json({ ok: false, error: 'Zoho returned 0 templates — check API credentials/scopes' });
      }
      if (confirm) {
        await upsertTemplates(templates);
        return c.json({ ok: true, confirmed: true, count: templates.length });
      }
      return c.json({ ok: true, confirmed: false, count: templates.length });
    } catch (err: any) {
      console.error('[admin] Fetch templates from Zoho failed:', err.message);
      return c.json({ ok: false, error: err.message }, 500);
    }
  },
});

/**
 * POST /admin/fetch-locations-zoho — two-step: preview then confirm.
 */
export const fetchLocationsZohoRoute = registerApiRoute('/admin/fetch-locations-zoho', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    const confirm = c.req.query('confirm') === 'true';
    try {
      const locations = await fetchLocationsFromZoho();
      if (locations.length === 0) {
        return c.json({ ok: false, error: 'Zoho returned 0 locations — check API credentials/scopes' });
      }
      if (confirm) {
        await upsertLocations(locations);
        return c.json({ ok: true, confirmed: true, count: locations.length });
      }
      return c.json({ ok: true, confirmed: false, count: locations.length });
    } catch (err: any) {
      console.error('[admin] Fetch locations from Zoho failed:', err.message);
      return c.json({ ok: false, error: err.message }, 500);
    }
  },
});

/**
 * POST /admin/fetch-items-zoho — two-step: preview then confirm.
 */
export const fetchItemsZohoRoute = registerApiRoute('/admin/fetch-items-zoho', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    const confirm = c.req.query('confirm') === 'true';
    try {
      const items = await fetchItemsFromZoho();
      if (items.length === 0) {
        return c.json({ ok: false, error: 'Zoho returned 0 items — check API credentials/scopes (needs ZohoBooks.items.READ)' });
      }
      if (confirm) {
        await upsertItems(items);
        return c.json({ ok: true, confirmed: true, count: items.length });
      }
      return c.json({ ok: true, confirmed: false, count: items.length });
    } catch (err: any) {
      console.error('[admin] Fetch items from Zoho failed:', err.message);
      return c.json({ ok: false, error: err.message }, 500);
    }
  },
});

/**
 * POST /admin/sync-customer/:contactId — fetch single contact detail from Zoho, upsert to DB.
 */
export const syncCustomerRoute = registerApiRoute('/admin/sync-customer/:contactId', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    const contactId = c.req.param('contactId');
    try {
      const customer = await fetchCustomerDetailFromZoho(contactId);
      if (!customer) {
        return c.json({ ok: false, error: 'Contact not found or API error' });
      }
      await upsertSingleCustomer(customer);
      return c.json({ ok: true, customer });
    } catch (err: any) {
      console.error('[admin] Sync customer %s failed:', contactId, err.message);
      return c.json({ ok: false, error: err.message }, 500);
    }
  },
});

/**
 * PATCH /admin/templates/:templateId — update location_tag on a template.
 */
export const updateTemplateRoute = registerApiRoute('/admin/templates/:templateId', {
  method: 'PATCH',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    const templateId = c.req.param('templateId');
    const body = await c.req.json();
    if (body.locationTag !== undefined) {
      await updateTemplateLocationTag(templateId, body.locationTag);
    }
    return c.json({ ok: true });
  },
});

/**
 * PATCH /admin/locations/:locationId — update location_tag on a location.
 */
export const updateLocationRoute = registerApiRoute('/admin/locations/:locationId', {
  method: 'PATCH',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    const locationId = c.req.param('locationId');
    const body = await c.req.json();
    if (body.locationTag !== undefined) {
      await updateLocationLocationTag(locationId, body.locationTag);
    }
    return c.json({ ok: true });
  },
});

/**
 * POST /admin/add-location — manually add a location (name + tag).
 */
export const addLocationRoute = registerApiRoute('/admin/add-location', {
  method: 'POST',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    const body = await c.req.json();
    const name = (body.locationName || '').trim();
    if (!name) return c.json({ ok: false, error: 'Location name required' }, 400);
    const id = await addLocationToDb(name, (body.locationTag || '').trim());
    return c.json({ ok: true, locationId: id });
  },
});

/**
 * DELETE /admin/locations/:locationId — delete a location.
 */
export const deleteLocationRoute = registerApiRoute('/admin/locations/:locationId', {
  method: 'DELETE',
  handler: async (c) => {
    const denied = await requireAdmin(c);
    if (denied) return denied;
    await deleteLocationFromDb(c.req.param('locationId'));
    return c.json({ ok: true });
  },
});

// ============================================================================
// HTML RENDERER
// ============================================================================

function renderAdminDataPage(data: {
  customerCount: number;
  itemCount: number;
  pricelistCount: number;
  templateCount: number;
  locationCount: number;
  customerPreview: Customer[];
  itemPreview: ItemEntry[];
  pricelistPreview: any[];
  templatePreview: Template[];
  locationPreview: Location[];
}): string {
  const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Data Management</title>
<style>
  :root { --bg: #0f172a; --card: #1e293b; --border: #334155; --text: #e2e8f0; --muted: #94a3b8; --accent: #3b82f6; --success: #22c55e; --danger: #ef4444; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: var(--bg); color: var(--text); padding: 24px; }
  h1 { font-size: 1.5rem; margin-bottom: 24px; }
  h2 { font-size: 1.1rem; margin-bottom: 12px; color: var(--accent); }
  .section { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 20px; margin-bottom: 20px; }
  .stats { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; }
  .badge { background: var(--accent); padding: 2px 10px; border-radius: 12px; font-size: 0.85rem; }
  .actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
  .tag-cell { display: flex; align-items: center; gap: 4px; }
  .tag-cell input { background: var(--bg); color: var(--text); border: 1px solid var(--border); padding: 2px 6px; border-radius: 4px; width: 100px; }
  .tag-cell input:focus { border-color: var(--accent); outline: none; }
  .btn-save-tag { background: var(--accent); color: #fff; border: none; padding: 2px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem; opacity: 0.4; pointer-events: none; transition: opacity 0.15s; }
  .btn-save-tag.dirty { opacity: 1; pointer-events: auto; }
  .btn-save-tag:hover { opacity: 0.9; }
  .tag-saved { color: var(--success); font-size: 0.75rem; opacity: 0; transition: opacity 0.3s; }
  .tag-saved.show { opacity: 1; }
  input[type="file"] { color: var(--muted); font-size: 0.85rem; }
  button { background: var(--accent); color: #fff; border: none; padding: 6px 16px; border-radius: 6px; cursor: pointer; font-size: 0.85rem; }
  button:hover { opacity: 0.9; }
  button.secondary { background: #475569; }
  button.success { background: var(--success); }
  table { width: 100%; border-collapse: collapse; font-size: 0.8rem; margin-top: 8px; }
  th, td { padding: 4px 8px; text-align: left; border-bottom: 1px solid var(--border); }
  th { color: var(--muted); font-weight: 600; }
  td { color: var(--text); }
  .status { margin-top: 8px; font-size: 0.85rem; color: var(--success); }
  .error { color: var(--danger); }
  /* Sync confirmation modal */
  .modal-overlay { display:none; position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:1000; align-items:center; justify-content:center; }
  .modal-overlay.open { display:flex; }
  .modal-box { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:28px 32px; min-width:340px; max-width:480px; text-align:center; }
  .modal-box h3 { margin-bottom:12px; font-size:1.1rem; }
  .modal-box .count-badge { font-size:2rem; font-weight:700; color:var(--accent); margin:8px 0 16px; }
  .modal-box p { color:var(--muted); font-size:0.9rem; margin-bottom:20px; }
  .modal-actions { display:flex; gap:10px; justify-content:center; }
  .modal-actions button { min-width:100px; }
  /* Customer search */
  .search-box { background:var(--bg); color:var(--text); border:1px solid var(--border); padding:6px 12px; border-radius:6px; width:260px; font-size:0.85rem; margin-bottom:8px; }
  .search-box:focus { border-color:var(--accent); outline:none; }
  .customer-table { max-height:400px; overflow-y:auto; }
  /* Sync icon button */
  .btn-sync { background:none; border:none; cursor:pointer; padding:2px 4px; font-size:0.85rem; opacity:0.5; transition:opacity 0.15s; color:var(--accent); }
  .btn-sync:hover { opacity:1; }
  .btn-sync.spinning { animation: spin 0.8s linear infinite; }
  @keyframes spin { from { transform:rotate(0deg); } to { transform:rotate(360deg); } }
</style>
</head>
<body>
<h1>Data Management</h1>

<!-- CUSTOMERS -->
<div class="section">
  <h2>Customers</h2>
  <div class="stats"><span class="badge">${data.customerCount} rows</span></div>
  <div class="actions">
    <input type="file" id="customerFile" accept=".csv">
    <button onclick="uploadCSV('customers')">Upload CSV</button>
    <button class="secondary" onclick="fetchZoho()">Sync with Zoho Books</button>
  </div>
  <div id="customerStatus"></div>
  ${data.customerPreview.length > 0 ? `
  <input type="text" class="search-box" id="customerSearch" placeholder="Search customers..." oninput="filterCustomerTable()">
  <div class="customer-table">
  <table id="customerTable">
    <thead><tr><th></th><th>Name</th><th>Address</th><th>Contact ID</th><th>Currency</th><th>Pricelist</th><th>Loc. Template</th><th>Status</th></tr></thead>
    <tbody>
    ${data.customerPreview.map((c) => `<tr data-search="${esc((c.name + ' ' + c.contactId + ' ' + c.pricelistName + ' ' + c.locationTemplate).toLowerCase())}"${c.status === 'inactive' ? ' style="opacity:0.45"' : ''}>
      <td><button class="btn-sync" title="Sync from Zoho" onclick="syncCustomer('${esc(c.contactId)}',this)">&#x21bb;</button></td>
      <td>${esc(c.name)}</td>
      <td style="font-size:0.75rem;color:var(--muted);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(c.address)}">${c.address ? esc(c.address) : '<span style="color:var(--muted)">—</span>'}</td>
      <td style="font-size:0.75rem;color:var(--muted)">${esc(c.contactId)}</td>
      <td>${esc(c.currencyCode)}</td>
      <td>${c.pricelistName ? esc(c.pricelistName) : '<span style="color:var(--danger)">—</span>'}</td>
      <td>${c.locationTemplate ? esc(c.locationTemplate) : '<span style="color:var(--muted)">—</span>'}</td>
      <td>${c.status === 'inactive' ? '<span style="color:var(--danger)">inactive</span>' : '<span style="color:var(--muted)">active</span>'}</td>
    </tr>`).join('')}
    </tbody>
  </table>
  </div>` : '<p style="color:var(--muted);font-size:0.85rem;margin-top:8px">No customers in DB</p>'}
</div>

<!-- ITEMS -->
<div class="section">
  <h2>Items (Base Catalog)</h2>
  <div class="stats"><span class="badge">${data.itemCount} rows</span></div>
  <div class="actions">
    <input type="file" id="itemsFile" accept=".csv">
    <button onclick="uploadCSV('items')">Upload CSV</button>
    <button class="secondary" onclick="fetchItemsZoho()">Sync with Zoho Books</button>
  </div>
  <div id="itemsStatus"></div>
  ${data.itemPreview.length > 0 ? `
  <table>
    <tr><th>Item Name</th><th>Country</th><th>Display Name</th><th>Base Rate</th><th>Currency</th><th>Authority</th></tr>
    ${data.itemPreview.map((it) => `<tr><td>${esc(it.itemName)}</td><td>${esc(it.countryCode)}</td><td>${esc(it.displayName)}</td><td>${it.baseRate}</td><td>${esc(it.currencyCode)}</td><td>${esc(it.authority)}</td></tr>`).join('')}
  </table>` : '<p style="color:var(--muted);font-size:0.85rem;margin-top:8px">No items in DB</p>'}
</div>

<!-- SALES PRICELISTS -->
<div class="section">
  <h2>Sales Pricelist Rates</h2>
  <div class="stats"><span class="badge">${data.pricelistCount} rows</span></div>
  <div class="actions">
    <input type="file" id="pricelistsFile" accept=".csv">
    <button onclick="uploadCSV('pricelists')">Upload CSV</button>
  </div>
  <div id="pricelistsStatus"></div>
  ${data.pricelistPreview.length > 0 ? `
  <table>
    <tr><th>Pricelist</th><th>Item Name</th><th>Rate</th><th>Currency</th></tr>
    ${data.pricelistPreview.map((r) => `<tr><td>${esc(r.pricelistName)}</td><td>${esc(r.itemName)}</td><td>${r.rate}</td><td>${esc(r.currencyCode)}</td></tr>`).join('')}
  </table>` : '<p style="color:var(--muted);font-size:0.85rem;margin-top:8px">No pricelist rates in DB</p>'}
</div>

<!-- TEMPLATES -->
<div class="section">
  <h2>Templates</h2>
  <div class="stats"><span class="badge">${data.templateCount} rows</span></div>
  <div class="actions">
    <button class="secondary" onclick="fetchTemplatesZoho()">Sync with Zoho Books</button>
  </div>
  <div id="templateStatus"></div>
  ${data.templatePreview.length > 0 ? `
  <table>
    <tr><th>Module</th><th>Template Name</th><th>Template ID</th><th>Type</th><th>Location Tag</th></tr>
    ${data.templatePreview.map((t) => `<tr>
      <td>${esc(t.module)}</td>
      <td>${esc(t.templateName)}</td>
      <td style="font-size:0.75rem;color:var(--muted)">${esc(t.templateId)}</td>
      <td>${esc(t.templateType)}</td>
      <td><div class="tag-cell"><input type="text" value="${esc(t.locationTag)}" data-orig="${esc(t.locationTag)}" oninput="markDirty(this)" onkeydown="if(event.key==='Enter')this.nextElementSibling.click()"><button class="btn-save-tag" onclick="saveTag('templates','${esc(t.templateId)}',this)">Save</button><span class="tag-saved">Saved</span></div></td>
    </tr>`).join('')}
  </table>` : '<p style="color:var(--muted);font-size:0.85rem;margin-top:8px">No templates in DB — click "Fetch from Zoho Books"</p>'}
</div>

<!-- LOCATIONS -->
<div class="section">
  <h2>Locations</h2>
  <div class="stats"><span class="badge">${data.locationCount} rows</span></div>
  <div class="actions">
    <button class="secondary" onclick="fetchLocationsZoho()">Sync with Zoho Books</button>
    <span style="color:var(--muted);margin:0 4px">|</span>
    <input type="text" id="locName" placeholder="Location name" style="background:var(--bg);color:var(--text);border:1px solid var(--border);padding:4px 8px;border-radius:4px;width:140px">
    <input type="text" id="locTag" placeholder="Location tag" style="background:var(--bg);color:var(--text);border:1px solid var(--border);padding:4px 8px;border-radius:4px;width:100px">
    <button onclick="addLocation()">Add Manually</button>
  </div>
  <div id="locationStatus"></div>
  ${data.locationPreview.length > 0 ? `
  <table>
    <tr><th>Location Name</th><th>Location ID</th><th>Status</th><th>Location Tag</th><th></th></tr>
    ${data.locationPreview.map((l) => `<tr id="loc-row-${esc(l.locationId)}">
      <td>${esc(l.locationName)}</td>
      <td style="font-size:0.75rem;color:var(--muted)">${esc(l.locationId)}</td>
      <td>${esc(l.status)}</td>
      <td><div class="tag-cell"><input type="text" value="${esc(l.locationTag)}" data-orig="${esc(l.locationTag)}" oninput="markDirty(this)" onkeydown="if(event.key==='Enter')this.nextElementSibling.click()"><button class="btn-save-tag" onclick="saveTag('locations','${esc(l.locationId)}',this)">Save</button><span class="tag-saved">Saved</span></div></td>
      <td><button class="secondary" style="padding:2px 8px;font-size:0.75rem" onclick="deleteLocation('${esc(l.locationId)}')">×</button></td>
    </tr>`).join('')}
  </table>` : '<p style="color:var(--muted);font-size:0.85rem;margin-top:8px">No locations — fetch from Zoho or add manually above</p>'}
</div>

<!-- Sync confirmation modal -->
<div class="modal-overlay" id="syncModal">
  <div class="modal-box">
    <h3 id="syncModalTitle">Sync Preview</h3>
    <div class="count-badge" id="syncModalCount">0</div>
    <p id="syncModalMsg">records found in Zoho. Replace current data?</p>
    <div class="modal-actions">
      <button class="secondary" onclick="closeSyncModal(false)">Cancel</button>
      <button class="success" onclick="closeSyncModal(true)">Confirm Sync</button>
    </div>
  </div>
</div>

<script>
var _syncResolve = null;
function showSyncModal(title, count, msg) {
  document.getElementById('syncModalTitle').textContent = title;
  document.getElementById('syncModalCount').textContent = count;
  document.getElementById('syncModalMsg').textContent = msg || 'records found in Zoho. Replace current data?';
  document.getElementById('syncModal').classList.add('open');
  return new Promise(function(resolve) { _syncResolve = resolve; });
}
function closeSyncModal(confirmed) {
  document.getElementById('syncModal').classList.remove('open');
  if (_syncResolve) { _syncResolve(confirmed); _syncResolve = null; }
}

function filterCustomerTable() {
  var query = (document.getElementById('customerSearch').value || '').toLowerCase();
  var rows = document.querySelectorAll('#customerTable tbody tr');
  rows.forEach(function(row) {
    var text = row.getAttribute('data-search') || '';
    row.style.display = text.indexOf(query) !== -1 ? '' : 'none';
  });
}

async function syncCustomer(contactId, btn) {
  btn.classList.add('spinning');
  try {
    var res = await fetch('/admin/sync-customer/' + encodeURIComponent(contactId), { method: 'POST' });
    var data = await res.json();
    btn.classList.remove('spinning');
    if (data.ok && data.customer) {
      var c = data.customer;
      // Update the row in-place (cols: [sync] Name Address ContactID Currency Pricelist LocTemplate)
      var row = btn.closest('tr');
      var cells = row.querySelectorAll('td');
      cells[1].textContent = c.name;
      cells[2].textContent = c.address || '—';
      cells[2].title = c.address || '';
      cells[4].textContent = c.currencyCode;
      cells[5].innerHTML = c.pricelistName ? c.pricelistName : '<span style="color:var(--danger)">—</span>';
      cells[6].innerHTML = c.locationTemplate ? c.locationTemplate : '<span style="color:var(--muted)">—</span>';
      // Flash green
      row.style.background = '#22c55e22';
      setTimeout(function() { row.style.background = ''; }, 1500);
    } else {
      alert('Sync failed: ' + (data.error || 'unknown'));
    }
  } catch (e) {
    btn.classList.remove('spinning');
    alert('Sync failed: ' + e.message);
  }
}

async function uploadCSV(type) {
  const fileMap = { customers: 'customerFile', items: 'itemsFile', pricelists: 'pricelistsFile' };
  const urlMap = { customers: '/admin/upload-customers', items: '/admin/upload-items', pricelists: '/admin/upload-sales-pricelists' };
  const statusMap = { customers: 'customerStatus', items: 'itemsStatus', pricelists: 'pricelistsStatus' };
  const fileInput = document.getElementById(fileMap[type]);
  const statusEl = document.getElementById(statusMap[type]);

  if (!fileInput.files[0]) { statusEl.innerHTML = '<span class="error">Select a file first</span>'; return; }

  statusEl.textContent = 'Uploading...';
  const form = new FormData();
  form.append('file', fileInput.files[0]);

  try {
    const res = await fetch(urlMap[type], { method: 'POST', body: form });
    const data = await res.json();
    if (data.ok) {
      statusEl.innerHTML = '<span class="status">Uploaded ' + data.count + ' rows. Reloading...</span>';
      setTimeout(() => location.reload(), 1000);
    } else {
      statusEl.innerHTML = '<span class="error">Error: ' + (data.error || 'unknown') + '</span>';
    }
  } catch (e) {
    statusEl.innerHTML = '<span class="error">Upload failed: ' + e.message + '</span>';
  }
}

async function fetchZoho() {
  var statusEl = document.getElementById('customerStatus');
  statusEl.textContent = 'Fetching customers from Zoho Books (preview)...';
  try {
    var res = await fetch('/admin/fetch-customers-zoho', { method: 'POST' });
    var data = await res.json();
    if (!data.ok) {
      statusEl.innerHTML = '<span class="error">Error: ' + (data.error || 'unknown') + '</span>';
      return;
    }
    var confirmed = await showSyncModal('Sync Customers', data.count, 'customers found in Zoho Books. Replace current data?');
    if (!confirmed) { statusEl.textContent = 'Sync cancelled.'; return; }
    statusEl.textContent = 'Writing ' + data.count + ' customers to DB...';
    var res2 = await fetch('/admin/fetch-customers-zoho?confirm=true', { method: 'POST' });
    var data2 = await res2.json();
    if (data2.ok) {
      statusEl.innerHTML = '<span class="status">Synced ' + data2.count + ' customers. Reloading...</span>';
      setTimeout(function() { location.reload(); }, 1000);
    } else {
      statusEl.innerHTML = '<span class="error">Error: ' + (data2.error || 'unknown') + '</span>';
    }
  } catch (e) {
    statusEl.innerHTML = '<span class="error">Sync failed: ' + e.message + '</span>';
  }
}

async function fetchTemplatesZoho() {
  var statusEl = document.getElementById('templateStatus');
  statusEl.textContent = 'Fetching templates from Zoho Books (preview)...';
  try {
    var res = await fetch('/admin/fetch-templates-zoho', { method: 'POST' });
    var data = await res.json();
    if (!data.ok) {
      statusEl.innerHTML = '<span class="error">Error: ' + (data.error || 'unknown') + '</span>';
      return;
    }
    var confirmed = await showSyncModal('Sync Templates', data.count, 'templates found in Zoho Books. Replace current data?');
    if (!confirmed) { statusEl.textContent = 'Sync cancelled.'; return; }
    statusEl.textContent = 'Writing ' + data.count + ' templates to DB...';
    var res2 = await fetch('/admin/fetch-templates-zoho?confirm=true', { method: 'POST' });
    var data2 = await res2.json();
    if (data2.ok) {
      statusEl.innerHTML = '<span class="status">Synced ' + data2.count + ' templates. Reloading...</span>';
      setTimeout(function() { location.reload(); }, 1000);
    } else {
      statusEl.innerHTML = '<span class="error">Error: ' + (data2.error || 'unknown') + '</span>';
    }
  } catch (e) {
    statusEl.innerHTML = '<span class="error">Sync failed: ' + e.message + '</span>';
  }
}

async function fetchLocationsZoho() {
  var statusEl = document.getElementById('locationStatus');
  statusEl.textContent = 'Fetching locations from Zoho Books (preview)...';
  try {
    var res = await fetch('/admin/fetch-locations-zoho', { method: 'POST' });
    var data = await res.json();
    if (!data.ok) {
      var hint = (data.error || '').indexOf('not authorized') !== -1 ? ' — You may need ZohoBooks.settings.READ scope.' : '';
      statusEl.innerHTML = '<span class="error">Error: ' + (data.error || 'unknown') + hint + '</span>';
      return;
    }
    var confirmed = await showSyncModal('Sync Locations', data.count, 'locations found in Zoho Books. Replace current data?');
    if (!confirmed) { statusEl.textContent = 'Sync cancelled.'; return; }
    statusEl.textContent = 'Writing ' + data.count + ' locations to DB...';
    var res2 = await fetch('/admin/fetch-locations-zoho?confirm=true', { method: 'POST' });
    var data2 = await res2.json();
    if (data2.ok) {
      statusEl.innerHTML = '<span class="status">Synced ' + data2.count + ' locations. Reloading...</span>';
      setTimeout(function() { location.reload(); }, 1000);
    } else {
      statusEl.innerHTML = '<span class="error">Error: ' + (data2.error || 'unknown') + '</span>';
    }
  } catch (e) {
    statusEl.innerHTML = '<span class="error">Sync failed: ' + e.message + '</span>';
  }
}

async function fetchItemsZoho() {
  var statusEl = document.getElementById('itemsStatus');
  statusEl.textContent = 'Fetching items from Zoho Books (preview)...';
  try {
    var res = await fetch('/admin/fetch-items-zoho', { method: 'POST' });
    var data = await res.json();
    if (!data.ok) {
      var hint = (data.error || '').indexOf('not authorized') !== -1 ? ' — You may need ZohoBooks.items.READ scope.' : '';
      statusEl.innerHTML = '<span class="error">Error: ' + (data.error || 'unknown') + hint + '</span>';
      return;
    }
    var confirmed = await showSyncModal('Sync Items', data.count, 'items found in Zoho Books. Replace current data?');
    if (!confirmed) { statusEl.textContent = 'Sync cancelled.'; return; }
    statusEl.textContent = 'Writing ' + data.count + ' items to DB...';
    var res2 = await fetch('/admin/fetch-items-zoho?confirm=true', { method: 'POST' });
    var data2 = await res2.json();
    if (data2.ok) {
      statusEl.innerHTML = '<span class="status">Synced ' + data2.count + ' items. Reloading...</span>';
      setTimeout(function() { location.reload(); }, 1000);
    } else {
      statusEl.innerHTML = '<span class="error">Error: ' + (data2.error || 'unknown') + '</span>';
    }
  } catch (e) {
    statusEl.innerHTML = '<span class="error">Sync failed: ' + e.message + '</span>';
  }
}

async function addLocation() {
  const nameEl = document.getElementById('locName');
  const tagEl = document.getElementById('locTag');
  const statusEl = document.getElementById('locationStatus');
  const name = (nameEl.value || '').trim();
  const tag = (tagEl.value || '').trim();
  if (!name) { statusEl.innerHTML = '<span class="error">Enter a location name</span>'; return; }
  statusEl.textContent = 'Adding...';
  try {
    const res = await fetch('/admin/add-location', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locationName: name, locationTag: tag }),
    });
    const data = await res.json();
    if (data.ok) {
      statusEl.innerHTML = '<span class="status">Added. Reloading...</span>';
      setTimeout(() => location.reload(), 500);
    } else {
      statusEl.innerHTML = '<span class="error">Error: ' + (data.error || 'unknown') + '</span>';
    }
  } catch (e) {
    statusEl.innerHTML = '<span class="error">Add failed: ' + e.message + '</span>';
  }
}

async function deleteLocation(id) {
  if (!confirm('Delete this location?')) return;
  try {
    const res = await fetch('/admin/locations/' + encodeURIComponent(id), {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.ok) {
      var row = document.getElementById('loc-row-' + id);
      if (row) row.remove();
    } else {
      alert('Delete failed: ' + (data.error || 'unknown'));
    }
  } catch (e) {
    alert('Delete failed: ' + e.message);
  }
}

function markDirty(input) {
  const btn = input.nextElementSibling;
  const isDirty = input.value !== input.dataset.orig;
  btn.classList.toggle('dirty', isDirty);
  // Hide any previous "Saved" label
  const savedSpan = btn.nextElementSibling;
  if (savedSpan) savedSpan.classList.remove('show');
}

async function saveTag(type, id, btn) {
  const input = btn.previousElementSibling;
  const savedSpan = btn.nextElementSibling;
  const value = input.value;
  btn.textContent = '...';
  btn.classList.remove('dirty');
  try {
    const res = await fetch('/admin/' + type + '/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locationTag: value }),
    });
    const data = await res.json();
    if (data.ok) {
      input.dataset.orig = value;
      btn.textContent = 'Save';
      if (savedSpan) { savedSpan.classList.add('show'); setTimeout(() => savedSpan.classList.remove('show'), 2000); }
    } else {
      btn.textContent = 'Save';
      btn.classList.add('dirty');
      alert('Failed to save: ' + (data.error || 'unknown'));
    }
  } catch (e) {
    btn.textContent = 'Save';
    btn.classList.add('dirty');
    alert('Save failed: ' + e.message);
  }
}
</script>
</body>
</html>`;
}
