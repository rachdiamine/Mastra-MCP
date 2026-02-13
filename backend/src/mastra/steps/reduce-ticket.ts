import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { reduceTicketWebhook } from '../lib/ticket-reducer.js';

export const reduceTicketStep = createStep({
  id: 'reduce-ticket',
  inputSchema: z.object({
    rawPayload: z.any(),
    runId: z.string().optional(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
  }),
  stateSchema: z.object({
    reducedTicket: z.any().optional(),
    runId: z.string().optional(),
  }),
  execute: async ({ inputData, state, setState }) => {
    const reduced = reduceTicketWebhook(inputData.rawPayload);
    await setState({ ...state, reducedTicket: reduced, runId: inputData.runId });
    return { reducedTicket: reduced };
  },
});
