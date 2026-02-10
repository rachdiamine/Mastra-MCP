import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { extractInquiry } from '../agents/emailExtractor.js';

export const extractTicketStep = createStep({
  id: 'extract-ticket',
  inputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
    extraction: z.any(),
  }),
  execute: async ({ inputData, tracingContext }) => {
    const { reducedTicket, classification } = inputData;

    if (classification.type !== 'quote_request') {
      console.log(`[extract-ticket] Skipping extraction (type=${classification.type})`);
      return { reducedTicket, classification, extraction: null };
    }

    const emailContent = `Subject: ${reducedTicket.subject}\n\n${reducedTicket.content}`;
    try {
      const extraction = await extractInquiry(emailContent, { tracingContext });
      console.log('[extract-ticket] Extraction result:', JSON.stringify(extraction, null, 2));
      return { reducedTicket, classification, extraction };
    } catch (error) {
      console.error('[extract-ticket] Extraction failed:', error);
      console.error('[extract-ticket] Input was:', emailContent.slice(0, 500));
      throw error;
    }
  },
});
