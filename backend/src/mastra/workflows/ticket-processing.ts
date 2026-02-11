import { createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import { reduceTicketStep } from '../steps/reduce-ticket.js';
import { classifyTicketStep } from '../steps/classify-ticket.js';
import { extractTicketStep } from '../steps/extract-ticket.js';
import { createQuoteStep } from '../steps/create-quote.js';

export const ticketProcessingWorkflow = createWorkflow({
  id: 'ticket-processing',
  inputSchema: z.object({
    rawPayload: z.any(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
    extraction: z.any(),
    quote: z.any(),
  }),
})
  .then(reduceTicketStep)
  .then(classifyTicketStep)
  .then(extractTicketStep)
  .then(createQuoteStep)
  .commit();
