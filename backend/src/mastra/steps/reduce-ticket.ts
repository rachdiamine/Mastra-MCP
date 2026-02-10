import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { reduceTicketWebhook } from '../lib/ticket-reducer.js';

export const reduceTicketStep = createStep({
  id: 'reduce-ticket',
  inputSchema: z.object({
    rawPayload: z.any(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
  }),
  execute: async ({ inputData }) => {
    const reduced = reduceTicketWebhook(inputData.rawPayload);
    return { reducedTicket: reduced };
  },
});
