import { createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import { createQuoteStep } from '../steps/create-quote.js';
import { createStep } from '@mastra/core/workflows';

/**
 * Standalone quote-test workflow: skips reduce/classify/extract,
 * feeds sample extraction directly into create-quote.
 * Used for testing rules without running the full pipeline.
 */

// Adapter step: writes fake reducedTicket/classification to state,
// then outputs { extraction } to chain into create-quote's inputSchema.
const prepareQuoteInput = createStep({
  id: 'prepare-quote-input',
  inputSchema: z.object({
    extraction: z.any(),
  }),
  outputSchema: z.object({
    extraction: z.any(),
  }),
  stateSchema: z.object({
    reducedTicket: z.any().optional(),
    classification: z.any().optional(),
    extraction: z.any().optional(),
  }),
  execute: async ({ inputData, state, setState }) => {
    const extraction = inputData.extraction;
    const reducedTicket = {
      ticketNumber: 'TEST-RULES',
      subject: 'Rule engine test',
      webUrl: '#',
      contact: { email: extraction.sender?.email || 'test@test.com' },
    };
    const classification = {
      type: 'quote_request',
      confidence: 1.0,
    };

    // Write all data to shared state so create-quote can read it
    await setState({
      ...state,
      reducedTicket,
      classification,
      extraction,
    });

    return { extraction };
  },
});

export const quoteTestWorkflow = createWorkflow({
  id: 'quote-test',
  inputSchema: z.object({
    extraction: z.any(),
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
    currentQuote: z.any().optional(),
    events: z.array(z.object({
      type: z.string(),
      timestamp: z.string(),
      payload: z.any(),
    })).optional(),
  }),
})
  .then(prepareQuoteInput)
  .then(createQuoteStep)
  .commit();
