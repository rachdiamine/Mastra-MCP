import fs from 'node:fs';
import Papa from 'papaparse';
import { resolveDataPath } from './data-path.js';

export interface Customer {
  name: string;
  contactId: string;
  address: string;
  currencyCode: string;
  pricelistName: string;
  locationId: string;
  templateId: string;
}

let cachedCustomers: Customer[] | null = null;

export function clearCustomerCache(): void {
  cachedCustomers = null;
  console.log('[customers] Customer cache cleared');
}

export function loadCustomers(): Customer[] {
  if (cachedCustomers) return cachedCustomers;

  const csvPath = resolveDataPath('itemlist/Contacts - Contacts.csv');
  const csvText = fs.readFileSync(csvPath, 'utf-8');
  const parsed = Papa.parse<Record<string, string>>(csvText, { header: true, skipEmptyLines: true });

  cachedCustomers = parsed.data
    .filter((row) => row['Contact ID'] && row['Contact Type'] === 'customer')
    .map((row) => {
      const parts = [
        row['Billing Address'],
        row['Billing Street2'],
        row['Billing City'],
        row['Billing State'],
        row['Billing Country'],
      ].filter(Boolean);

      return {
        name: row['Company Name'] || '',
        contactId: row['Contact ID'],
        address: parts.join(', '),
        currencyCode: row['Currency Code'] || 'USD',
        pricelistName: row['Price List'] || '',
        locationId: row['Location ID'] || '',
        templateId: row['Template ID'] || '',
      };
    });

  console.log(`[customers] Loaded ${cachedCustomers.length} customers`);
  return cachedCustomers;
}
