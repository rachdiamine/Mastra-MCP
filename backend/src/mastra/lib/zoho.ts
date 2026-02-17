// Zoho Books API — OAuth token management + estimate CRUD

let cachedToken: { accessToken: string; expiresAt: number } | null = null;

function getConfig() {
  const clientId = process.env.ZOHO_CLIENT_ID;
  const clientSecret = process.env.ZOHO_CLIENT_SECRET;
  const refreshToken = process.env.ZOHO_REFRESH_TOKEN;
  const organizationId = process.env.ZOHO_BOOKS_ORGANIZATION_ID;
  const accountsUrl = process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com';
  const apiBase = process.env.ZOHO_API_BASE || 'https://www.zohoapis.com';

  if (!clientId || !clientSecret || !refreshToken || !organizationId) {
    throw new Error(
      'Missing Zoho Books env vars. Set ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN, ZOHO_BOOKS_ORGANIZATION_ID',
    );
  }

  return { clientId, clientSecret, refreshToken, organizationId, accountsUrl, apiBase };
}

export async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.accessToken;
  }

  const { clientId, clientSecret, refreshToken, accountsUrl } = getConfig();

  const tokenUrl = `${accountsUrl}/oauth/v2/token`;
  console.log('[zoho] Refreshing access token via %s', tokenUrl);

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    console.error('[zoho] OAuth HTTP error %d: %s', res.status, JSON.stringify(data));
    throw new Error(`Zoho OAuth failed (${res.status}): ${JSON.stringify(data)}`);
  }

  if (data.error) {
    console.error('[zoho] OAuth error response: %s', JSON.stringify(data));
    throw new Error(`Zoho OAuth error: ${data.error} (${data.error_description || 'no description'})`);
  }

  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000, // refresh 60s early
  };

  console.log('[zoho] Access token refreshed');
  return cachedToken.accessToken;
}

export interface EstimateLineItem {
  item_id: string;
  model: string;
  rate: number;
  quantity: number;
  discount: string; // Zoho format: "10%" or "50"
}

export interface EstimateResult {
  estimateId: string;
  estimateNumber: string;
  estimateUrl: string;
  status: string;
}

export async function createEstimate(params: {
  customerId: string;
  lineItems: EstimateLineItem[];
  contextId?: string;
  locationId?: string;
  templateId?: string;
}): Promise<EstimateResult> {
  const { organizationId, apiBase } = getConfig();
  const token = await getAccessToken();

  const updateId = crypto.randomUUID().slice(0, 8);
  const customFields: Array<{ api_name: string; value: string }> = [
    { api_name: 'cf_updateid', value: updateId },
  ];
  if (params.contextId) {
    customFields.push({ api_name: 'cf_contextid', value: params.contextId });
  }

  const body: Record<string, any> = {
    customer_id: params.customerId,
    discount_type: 'item_level',
    is_discount_before_tax: true,
    custom_fields: customFields,
    line_items: params.lineItems.map((li) => ({
      item_id: li.item_id,
      rate: li.rate,
      quantity: li.quantity,
      discount: li.discount,
      item_custom_fields: [
        { customfield_id: '5468731000000300072', value: li.model },
      ],
    })),
  };
  if (params.locationId) body.location_id = params.locationId;
  if (params.templateId) body.template_id = params.templateId;

  console.log('[zoho] Creating estimate for customer %s with %d items (updateId=%s)', params.customerId, params.lineItems.length, updateId);

  const res = await fetch(
    `${apiBase}/books/v3/estimates?organization_id=${organizationId}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Zoho-oauthtoken ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
  );

  const data = await res.json();

  if (!res.ok || data.code !== 0) {
    console.error('[zoho] Create estimate failed:', JSON.stringify(data));
    throw new Error(`Zoho create estimate failed: ${data.message || res.statusText}`);
  }

  const estimate = data.estimate;
  console.log('[zoho] Estimate created: %s (%s)', estimate.estimate_number, estimate.estimate_id);

  return {
    estimateId: estimate.estimate_id,
    estimateNumber: estimate.estimate_number,
    estimateUrl: `https://books.zoho.com/app/${organizationId}#/quotes/${estimate.estimate_id}`,
    status: estimate.status || 'draft',
  };
}

export async function updateEstimate(params: {
  estimateId: string;
  customerId: string;
  lineItems: EstimateLineItem[];
  contextId?: string;
  locationId?: string;
  templateId?: string;
}): Promise<EstimateResult> {
  const { organizationId, apiBase } = getConfig();
  const token = await getAccessToken();

  const updateId = crypto.randomUUID().slice(0, 8);
  const customFields: Array<{ api_name: string; value: string }> = [
    { api_name: 'cf_updateid', value: updateId },
  ];
  if (params.contextId) {
    customFields.push({ api_name: 'cf_contextid', value: params.contextId });
  }

  const body: Record<string, any> = {
    customer_id: params.customerId,
    discount_type: 'item_level',
    is_discount_before_tax: true,
    custom_fields: customFields,
    line_items: params.lineItems.map((li) => ({
      item_id: li.item_id,
      rate: li.rate,
      quantity: li.quantity,
      discount: li.discount,
      item_custom_fields: [
        { customfield_id: '5468731000000300072', value: li.model },
      ],
    })),
  };
  if (params.locationId) body.location_id = params.locationId;
  if (params.templateId) body.template_id = params.templateId;

  console.log('[zoho] Updating estimate %s with %d items (updateId=%s)', params.estimateId, params.lineItems.length, updateId);

  const res = await fetch(
    `${apiBase}/books/v3/estimates/${params.estimateId}?organization_id=${organizationId}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Zoho-oauthtoken ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
  );

  const data = await res.json();

  if (!res.ok || data.code !== 0) {
    console.error('[zoho] Update estimate failed:', JSON.stringify(data));
    throw new Error(`Zoho update estimate failed: ${data.message || res.statusText}`);
  }

  const estimate = data.estimate;
  console.log('[zoho] Estimate updated: %s (%s)', estimate.estimate_number, estimate.estimate_id);

  return {
    estimateId: estimate.estimate_id,
    estimateNumber: estimate.estimate_number,
    estimateUrl: `https://books.zoho.com/app/${organizationId}#/quotes/${estimate.estimate_id}`,
    status: estimate.status || 'draft',
  };
}

// ============================================================================
// LOCATIONS + TEMPLATES
// ============================================================================

export interface ZohoLocation {
  locationId: string;
  locationName: string;
  status: string;
}

export interface ZohoTemplate {
  templateId: string;
  templateName: string;
  templateType: string;
  module: string;
}

/** Fetch all active locations from Zoho Books. */
export async function fetchLocationsFromZoho(): Promise<ZohoLocation[]> {
  const { organizationId, apiBase } = getConfig();
  const token = await getAccessToken();
  const res = await fetch(
    `${apiBase}/books/v3/locations?organization_id=${organizationId}`,
    { headers: { Authorization: `Zoho-oauthtoken ${token}` } },
  );
  const data = await res.json();
  console.log('[zoho] Locations response (HTTP %d):', res.status, JSON.stringify(data).slice(0, 2000));
  if (!res.ok || (data.code !== undefined && data.code !== 0)) {
    console.error('[zoho] Fetch locations failed:', data.message || res.statusText);
    return [];
  }
  const locations = (data.locations || [])
    .map((l: any) => ({
      locationId: String(l.location_id),
      locationName: l.location_name || '',
      status: l.status || 'active',
    }));
  console.log(`[zoho] Fetched ${locations.length} locations`);
  return locations;
}

/** Fetch templates from all Zoho Books modules (estimates, invoices, sales orders, etc.). */
export async function fetchAllTemplatesFromZoho(): Promise<ZohoTemplate[]> {
  const { organizationId, apiBase } = getConfig();
  const token = await getAccessToken();

  const modules = [
    { name: 'estimates', path: 'estimates' },
    { name: 'salesorders', path: 'salesorders' },
    { name: 'invoices', path: 'invoices' },
    { name: 'purchaseorders', path: 'purchaseorders' },
    { name: 'bills', path: 'bills' },
    { name: 'creditnotes', path: 'creditnotes' },
    { name: 'vendorcredits', path: 'vendorcredits' },
  ];

  const allTemplates: ZohoTemplate[] = [];

  for (const mod of modules) {
    try {
      const res = await fetch(
        `${apiBase}/books/v3/${mod.path}/templates?organization_id=${organizationId}`,
        { headers: { Authorization: `Zoho-oauthtoken ${token}` } },
      );
      const data = await res.json();
      if (!res.ok || (data.code !== undefined && data.code !== 0)) {
        console.warn(`[zoho] Fetch ${mod.name} templates: ${data.message || res.statusText}`);
        continue;
      }
      const templates = (data.templates || []).map((t: any) => ({
        templateId: String(t.template_id),
        templateName: t.template_name || '',
        templateType: t.template_type || 'standard',
        module: mod.name,
      }));
      allTemplates.push(...templates);
      console.log(`[zoho] Fetched ${templates.length} ${mod.name} templates`);
    } catch (err: any) {
      console.warn(`[zoho] Error fetching ${mod.name} templates: ${err.message}`);
    }
  }

  console.log(`[zoho] Total templates fetched: ${allTemplates.length}`);
  return allTemplates;
}

/** Fetch all active items from Zoho Books (paginated). Maps custom fields to ItemEntry shape. */
export async function fetchItemsFromZoho(): Promise<Array<{
  itemId: string; itemName: string; countryCode: string; displayName: string;
  baseRate: number; currencyCode: string; leadtimeWeeks: string; sampleNeeded: string;
  validityYears: string; requirements: string; authority: string;
}>> {
  const { organizationId, apiBase } = getConfig();
  const token = await getAccessToken();

  const items: Array<{
    itemId: string; itemName: string; countryCode: string; displayName: string;
    baseRate: number; currencyCode: string; leadtimeWeeks: string; sampleNeeded: string;
    validityYears: string; requirements: string; authority: string;
  }> = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const url = `${apiBase}/books/v3/items?organization_id=${organizationId}&filter_by=Status.Active&per_page=200&page=${page}`;
    const res = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
    });
    const data = await res.json();

    if (!res.ok || (data.code !== undefined && data.code !== 0)) {
      console.error('[zoho] Items fetch failed (HTTP %d):', res.status, JSON.stringify(data).slice(0, 500));
      break;
    }

    const pageItems = data.items || [];
    console.log(`[zoho] Items page ${page}: ${pageItems.length} items`);

    for (const it of pageItems) {
      // Skip non-sellable items
      if (it.is_sales_item === false) continue;

      // Extract custom fields by label
      const cf: Record<string, string> = {};
      for (const f of (it.custom_fields || [])) {
        cf[f.label] = String(f.value ?? '');
      }

      const countryCode = (cf['country_code'] || cf['CF.country_code'] || '').trim().toUpperCase();
      if (!countryCode || countryCode.length !== 2) continue; // skip items without valid country code

      items.push({
        itemId: String(it.item_id),
        itemName: it.name || it.item_name || '',
        countryCode,
        displayName: it.description || it.name || '',
        baseRate: Number(it.rate) || 0,
        currencyCode: it.currency_code || '',
        leadtimeWeeks: cf['Leadtime_weeks'] || cf['leadtime_weeks'] || '',
        sampleNeeded: cf['sample'] === '1' ? 'Yes' : 'No',
        validityYears: cf['validity'] || '',
        requirements: cf['Requirements'] || cf['requirements'] || '',
        authority: cf['authority'] || '',
      });
    }

    hasMore = data.page_context?.has_more_page ?? false;
    page++;
  }

  console.log(`[zoho] Fetched ${items.length} active sellable items with valid country code`);
  return items;
}

export async function getEstimate(estimateId: string): Promise<any> {
  const { organizationId, apiBase } = getConfig();
  const token = await getAccessToken();

  const res = await fetch(
    `${apiBase}/books/v3/estimates/${estimateId}?organization_id=${organizationId}`,
    {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
    },
  );

  const data = await res.json();
  if (!res.ok || data.code !== 0) {
    throw new Error(`Zoho get estimate failed: ${data.message || res.statusText}`);
  }
  return data.estimate;
}
