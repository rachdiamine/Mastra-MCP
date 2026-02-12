import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { loadPricelist, matchLineItems } from '../lib/pricelist.js';
import { createEstimate, updateEstimate, type EstimateLineItem } from '../lib/zoho.js';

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
    estimateResult: z.any().optional(),
  }),
  resumeSchema: z.object({
    action: z.literal('save'),
    confirmedQuote: z.any(),
    selectedCustomer: z.object({
      name: z.string(),
      contactId: z.string(),
    }).nullish(),
    existingEstimate: z.object({
      estimateId: z.string(),
      estimateNumber: z.string(),
      estimateUrl: z.string(),
    }).nullish(),
  }),
  execute: async ({ inputData, resumeData, suspend }) => {
    const { reducedTicket, classification, extraction } = inputData;

    // Non-quote tickets: pass through
    if (!extraction) {
      console.log('[create-quote] No extraction, skipping');
      return { reducedTicket, classification, extraction, quote: null };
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
      ticketId: reducedTicket.id,
      ticketNumber: reducedTicket.ticketNumber,
      ticketUrl: reducedTicket.webUrl,
      subject: reducedTicket.subject,
    };

    const suspendBase = {
      customerInfo,
      quoteLines,
      advisories: allAdvisories,
      unrecognizedTerms: allUnrecognizedTerms,
      questions: extraction.questions || [],
      ticketUrl: reducedTicket.webUrl,
    };

    // Save action: create or update Zoho estimate, then re-suspend
    if (resumeData?.action === 'save') {
      const confirmed = resumeData.confirmedQuote;
      const customer = resumeData.selectedCustomer;

      if (!customer?.contactId) {
        console.log('[create-quote] Save requested but no customer selected, re-suspending');
        return await suspend({
          reason: 'Please select a customer before saving.',
          ...suspendBase,
          savedState: { ...confirmed, selectedCustomer: customer },
          estimateResult: resumeData.existingEstimate || undefined,
        });
      }

      // Build line items for Zoho (only checked lines)
      const checkedLines = (confirmed.lines || []).filter((l: any) => l.selected);
      const zohoLineItems: EstimateLineItem[] = checkedLines.map((l: any) => ({
        item_id: l.selectedItemId || '',
        model: l.model || '',
        rate: l.price || 0,
        quantity: l.quantity || 1,
        discount: l.discount
          ? (l.discountType === 'pct' ? `${l.discount}%` : String(l.discount))
          : '0',
      }));

      const existingId = resumeData.existingEstimate?.estimateId;
      const verb = existingId ? 'Updating' : 'Creating';
      console.log('[create-quote] %s Zoho estimate for %s with %d items', verb, customer.name, zohoLineItems.length);

      let estimateResult;
      try {
        if (existingId) {
          estimateResult = await updateEstimate({
            estimateId: existingId,
            customerId: customer.contactId,
            lineItems: zohoLineItems,
          });
        } else {
          estimateResult = await createEstimate({
            customerId: customer.contactId,
            lineItems: zohoLineItems,
          });
        }
      } catch (err: any) {
        console.error('[create-quote] Zoho estimate %s failed:', existingId ? 'update' : 'creation', err.message);
        return await suspend({
          reason: `Estimate ${existingId ? 'update' : 'creation'} failed: ${err.message}. Fix and retry.`,
          ...suspendBase,
          savedState: { ...confirmed, selectedCustomer: customer },
          estimateResult: resumeData.existingEstimate || undefined,
        });
      }

      // Re-suspend with estimate result so user sees the outcome
      return await suspend({
        reason: `Estimate ${estimateResult.estimateNumber} ${existingId ? 'updated' : 'created'} successfully.`,
        ...suspendBase,
        savedState: { ...confirmed, selectedCustomer: customer },
        estimateResult,
      });
    }

    // First time → suspend for human review
    console.log('[create-quote] Matched %d quote lines, suspending for review', quoteLines.length);
    return await suspend({
      reason: 'Quote draft ready for review. Please verify pricing and selections.',
      ...suspendBase,
    });
  },
});
