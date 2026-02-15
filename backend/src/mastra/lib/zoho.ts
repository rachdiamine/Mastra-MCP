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
  if (params.locationId) body.branch_id = params.locationId;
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
  if (params.locationId) body.branch_id = params.locationId;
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
  };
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
