import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';

export interface Customer {
  name: string;
  contactId: string;
  address: string;
  currencyCode: string;
  pricelistName: string;
}

let cachedCustomers: Customer[] | null = null;

export function clearCustomerCache(): void {
  cachedCustomers = null;
  console.log('[customers] Customer cache cleared');
}

export function loadCustomers(): Customer[] {
  if (cachedCustomers) return cachedCustomers;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  let csvPath = path.resolve(__dirname, '../../../data/itemlist/Contacts - Contacts.csv');
  if (!fs.existsSync(csvPath)) {
    csvPath = path.resolve(__dirname, '../../data/itemlist/Contacts - Contacts.csv');
  }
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
      };
    });

  console.log(`[customers] Loaded ${cachedCustomers.length} customers`);
  return cachedCustomers;
}
