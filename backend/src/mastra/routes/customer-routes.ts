import { registerApiRoute } from '@mastra/core/server';
import { loadCustomers, updateCustomerFields } from '../lib/customers.js';
import { loadItems, loadPricelistRates, getDistinctPricelists } from '../lib/pricelist.js';
import { loadTemplates, loadLocations } from '../lib/templates-locations.js';

export const itemListRoute = registerApiRoute('/items', {
  method: 'GET',
  handler: async (c) => {
    const items = await loadItems();
    return c.json(items);
  },
});

export const customerListRoute = registerApiRoute('/customers', {
  method: 'GET',
  handler: async (c) => {
    const customers = await loadCustomers();
    return c.json(customers);
  },
});

/**
 * GET /pricelist-rates/:pricelistName — returns { currencyCode, rates: { item_name: rate } }
 * Used by the review page when a customer is selected to apply pricelist rates.
 */
export const pricelistRatesRoute = registerApiRoute('/pricelist-rates/:pricelistName', {
  method: 'GET',
  handler: async (c) => {
    const pricelistName = decodeURIComponent(c.req.param('pricelistName'));
    const { currencyCode, rates } = await loadPricelistRates(pricelistName);
    return c.json({
      currencyCode,
      rates: Object.fromEntries(rates),
    });
  },
});

/** GET /pricelists — returns distinct pricelist names for dropdown selector. */
export const pricelistListRoute = registerApiRoute('/pricelists', {
  method: 'GET',
  handler: async (c) => {
    const pricelists = await getDistinctPricelists();
    return c.json(pricelists);
  },
});

/** PATCH /customers/:contactId — update pricelist, location, template on a customer record. */
export const customerUpdateRoute = registerApiRoute('/customers/:contactId', {
  method: 'PATCH',
  handler: async (c) => {
    const contactId = c.req.param('contactId');
    const body = await c.req.json();
    const fields: Record<string, string> = {};
    if (body.pricelistName !== undefined) fields.pricelistName = body.pricelistName;
    if (body.pricelistId !== undefined) fields.pricelistId = body.pricelistId;
    if (body.locationTemplate !== undefined) fields.locationTemplate = body.locationTemplate;
    await updateCustomerFields(contactId, fields);
    return c.json({ ok: true });
  },
});

/** GET /locations — read locations from DB. */
export const locationsRoute = registerApiRoute('/locations', {
  method: 'GET',
  handler: async (c) => {
    const locations = await loadLocations();
    return c.json(locations);
  },
});

/** GET /templates — read templates from DB. Optional ?module=estimates filter. */
export const templatesRoute = registerApiRoute('/templates', {
  method: 'GET',
  handler: async (c) => {
    const module = c.req.query('module') || undefined;
    const templates = await loadTemplates(module);
    return c.json(templates);
  },
});
