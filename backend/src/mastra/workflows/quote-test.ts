import { createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import { createQuoteStep } from '../steps/create-quote.js';
import { createStep } from '@mastra/core/workflows';

/**
 * Standalone quote-test workflow: skips reduce/classify/extract,
 * feeds sample extraction directly into create-quote.
 * Used for testing rules without running the full pipeline.
 */

// Adapter step: reshapes raw extraction into create-quote's expected input
const prepareQuoteInput = createStep({
  id: 'prepare-quote-input',
  inputSchema: z.object({
    extraction: z.any(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
    extraction: z.any(),
  }),
  execute: async ({ inputData }) => {
    const extraction = inputData.extraction;
    return {
      reducedTicket: {
        ticketNumber: 'TEST-RULES',
        subject: 'Rule engine test',
        webUrl: '#',
        contact: { email: extraction.sender?.email || 'test@test.com' },
      },
      classification: {
        category: 'quote_request',
        confidence: 'high',
      },
      extraction,
    };
  },
});

export const quoteTestWorkflow = createWorkflow({
  id: 'quote-test',
  inputSchema: z.object({
    extraction: z.any(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
    extraction: z.any(),
    quote: z.any(),
  }),
})
  .then(prepareQuoteInput)
  .then(createQuoteStep)
  .commit();
