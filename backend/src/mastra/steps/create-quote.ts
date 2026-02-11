import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { loadPricelist, matchLineItems } from '../lib/pricelist.js';

export const createQuoteStep = createStep({
  id: 'create-quote',
  inputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
    extraction: z.any(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
    extraction: z.any(),
    quote: z.any(),
  }),
  suspendSchema: z.object({
    reason: z.string(),
    customerInfo: z.any(),
    quoteLines: z.any(),
    advisories: z.any().optional(),
    unrecognizedTerms: z.array(z.string()).optional(),
    questions: z.array(z.string()),
    ticketUrl: z.string().optional(),
    savedState: z.any().optional(),
  }),
  resumeSchema: z.object({
    action: z.enum(['save', 'generate']),
    confirmedQuote: z.any(),
  }),
  execute: async ({ inputData, resumeData, suspend }) => {
    const { reducedTicket, classification, extraction } = inputData;

    // Non-quote tickets: pass through
    if (!extraction) {
      console.log('[create-quote] No extraction, skipping');
      return { reducedTicket, classification, extraction, quote: null };
    }

    // Human confirmed with "generate" → proceed to next step
    if (resumeData?.action === 'generate') {
      console.log('[create-quote] Generating quote from human-confirmed data');
      return {
        reducedTicket,
        classification,
        extraction,
        quote: resumeData.confirmedQuote,
      };
    }

    // Load pricelist and match line items (with rule engine)
    const pricelist = loadPricelist();
    const quoteLines = await matchLineItems(
      extraction.line_items || [],
      pricelist,
      extraction,
    );

    // Collect all advisories across all lines (deduplicated)
    const allAdvisories: Array<{ ruleId: string; severity: string; message: string }> = [];
    const seenRules = new Set<string>();
    for (const ql of quoteLines) {
      for (const adv of ql.advisories) {
        if (!seenRules.has(adv.ruleId)) {
          seenRules.add(adv.ruleId);
          allAdvisories.push(adv);
        }
      }
    }

    // Collect unrecognized terms across all lines (deduplicated)
    const allUnrecognizedTerms = [...new Set(
      quoteLines.flatMap((ql: any) => ql.unrecognized_terms || []),
    )];

    const customerInfo = {
      senderName: extraction.sender?.name || '',
      senderCompany: extraction.sender?.company || '',
      senderEmail:
        extraction.sender?.email || reducedTicket.contact?.email || '',
      endCustomer: extraction.end_customer?.company_name || '',
      isSameAsSender: extraction.end_customer?.is_same_as_sender || false,
      ticketNumber: reducedTicket.ticketNumber,
      ticketUrl: reducedTicket.webUrl,
      subject: reducedTicket.subject,
    };

    // Human saved changes → re-suspend with saved state
    if (resumeData?.action === 'save') {
      console.log('[create-quote] Changes saved, re-suspending for further editing');
      return await suspend({
        reason: 'Quote draft saved. Continue editing or click Generate.',
        customerInfo,
        quoteLines,
        advisories: allAdvisories,
        unrecognizedTerms: allUnrecognizedTerms,
        questions: extraction.questions || [],
        ticketUrl: reducedTicket.webUrl,
        savedState: resumeData.confirmedQuote,
      });
    }

    // First time → suspend for human review
    console.log(
      '[create-quote] Matched %d quote lines, suspending for review',
      quoteLines.length,
    );
    return await suspend({
      reason: 'Quote draft ready for review. Please verify pricing and selections.',
      customerInfo,
      quoteLines,
      advisories: allAdvisories,
      unrecognizedTerms: allUnrecognizedTerms,
      questions: extraction.questions || [],
      ticketUrl: reducedTicket.webUrl,
    });
  },
});
