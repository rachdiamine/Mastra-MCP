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
    runId: z.string().optional(),
  }),
  outputSchema: z.object({
    quote: z.any(),
  }),
  stateSchema: z.object({
    reducedTicket: z.any().optional(),
    classification: z.any().optional(),
    extraction: z.any().optional(),
    deviceContext: z.object({
      technologies: z.array(z.string()),
      productType: z.string(),
      hasWirelessModule: z.boolean(),
      category: z.string(),
      unrecognizedTerms: z.array(z.string()),
      countries: z.array(z.string()),
    }).optional(),
    runId: z.string().optional(),
    deskCommentId: z.string().optional(),
    aiStatusLog: z.array(z.string()).optional(),
    events: z.array(z.object({
      type: z.string(),
      timestamp: z.string(),
      payload: z.any(),
    })).optional(),
  }),
})
  .then(reduceTicketStep)
  .then(classifyTicketStep)
  .then(extractTicketStep)
  .then(createQuoteStep)
  .commit();
