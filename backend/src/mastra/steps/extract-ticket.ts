import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { extractInquiry } from '../agents/emailExtractor.js';

export const extractTicketStep = createStep({
  id: 'extract-ticket',
  inputSchema: z.object({
    classification: z.any(),
  }),
  outputSchema: z.object({
    extraction: z.any(),
  }),
  stateSchema: z.object({
    reducedTicket: z.any().optional(),
    extraction: z.any().optional(),
  }),
  suspendSchema: z.object({
    reason: z.string(),
    ticketSubject: z.string(),
    errorMessage: z.string().optional(),
  }),
  resumeSchema: z.object({
    action: z.enum(['retry']),
  }),
  execute: async ({ inputData, resumeData, suspend, state, setState, tracingContext }) => {
    const { classification } = inputData;
    const reducedTicket = state.reducedTicket;

    if (classification.type !== 'quote_request') {
      console.log(`[extract-ticket] Skipping extraction (type=${classification.type})`);
      return { extraction: null };
    }

    const emailContent = `Subject: ${reducedTicket?.subject || ''}\n\n${reducedTicket?.content || ''}`;

    // On resume with retry, re-attempt extraction
    if (resumeData?.action === 'retry') {
      console.log('[extract-ticket] Retrying extraction after human resume');
    }

    try {
      const extraction = await extractInquiry(emailContent, { tracingContext });
      console.log('[extract-ticket] Extraction result:', JSON.stringify(extraction, null, 2));
      await setState({ ...state, extraction });
      return { extraction };
    } catch (error: any) {
      console.error('[extract-ticket] Extraction failed:', error.message);
      console.error('[extract-ticket] Input was:', emailContent.slice(0, 500));
      if (error.responseBody) console.error('[extract-ticket] Raw response body:', String(error.responseBody).slice(0, 1000));
      if (error.text) console.error('[extract-ticket] Raw text:', String(error.text).slice(0, 1000));

      // Suspend so the user is notified and can retry
      return await suspend({
        reason: `AI extraction failed: ${error.message}. Resume to retry.`,
        ticketSubject: reducedTicket?.subject || '',
        errorMessage: error.message,
      });
    }
  },
});
