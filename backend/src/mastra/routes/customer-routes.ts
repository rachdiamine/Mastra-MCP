import { registerApiRoute } from '@mastra/core/server';
import { loadCustomers } from '../lib/customers.js';

export const customerListRoute = registerApiRoute('/customers', {
  method: 'GET',
  handler: async (c) => {
    const customers = loadCustomers();
    return c.json(customers);
  },
});
