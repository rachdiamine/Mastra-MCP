import { Memory } from '@mastra/memory';
import { LibSQLStore } from '@mastra/libsql';
import { z } from 'zod';

export const memory = new Memory({
  storage: new LibSQLStore({
    id: 'memory-store',
    url: process.env.TURSO_DATABASE_URL || 'file:../memory.db',
    authToken: process.env.TURSO_AUTH_TOKEN,
  }),
  options: {
    lastMessages: 10,
    workingMemory: {
      enabled: true,
      schema: z.object({
        customer: z.string().optional().describe('Customer name, contact info, company — one-liner'),
        services_count: z.string().optional().describe('Summary count, e.g. "18 services total, 3 pending"'),
        notes: z.record(z.string()).optional().describe('Keyed notes object — keys are sequential ("1","2",...), values are log entries'),
      }),
    },
    semanticRecall: false,
    generateTitle: true,
  },
});
