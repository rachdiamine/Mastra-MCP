import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { classifyInquiry } from '../agents/emailExtractor.js';

export const classifyTicketStep = createStep({
  id: 'classify-ticket',
  inputSchema: z.object({
    reducedTicket: z.any(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
  }),
  resumeSchema: z.object({
    confirmedClassification: z.any(),
  }),
  suspendSchema: z.object({
    reason: z.string(),
    proposedClassification: z.any(),
    ticketSubject: z.string(),
  }),
  execute: async ({ inputData, resumeData, suspend, tracingContext }) => {
    const { reducedTicket } = inputData;

    // If human already confirmed, use their classification
    if (resumeData?.confirmedClassification) {
      console.log('[classify-ticket] Using human-confirmed classification');
      return { reducedTicket, classification: resumeData.confirmedClassification };
    }

    const emailContent = `Subject: ${reducedTicket.subject}\n\n${reducedTicket.content}`;

    try {
      const classification = await classifyInquiry(emailContent, { tracingContext });
      console.log('[classify-ticket] Classification result:', JSON.stringify(classification, null, 2));

      // Suspend if confidence is low
      if (classification.confidence < 0.5) {
        console.log(`[classify-ticket] Low confidence (${classification.confidence}), suspending for human review`);
        return await suspend({
          reason: `Low confidence (${classification.confidence}). Please confirm or correct the classification.`,
          proposedClassification: classification,
          ticketSubject: reducedTicket.subject,
        });
      }

      return { reducedTicket, classification };
    } catch (error) {
      console.error('[classify-ticket] Classification failed:', error);
      console.error('[classify-ticket] Input was:', emailContent.slice(0, 500));
      throw error;
    }
  },
});
