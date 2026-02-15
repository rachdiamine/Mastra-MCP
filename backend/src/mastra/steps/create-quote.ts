import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { loadPricelist, matchLineItems, getAvailableCountries } from '../lib/pricelist.js';
import { extractDeviceContext, type DeviceContext } from '../lib/normalizer.js';
import { createEstimate, updateEstimate, type EstimateLineItem } from '../lib/zoho.js';
import { upsertStatusComment, formatStatusLine } from '../lib/zoho-desk.js';
import { getAppBaseUrl } from '../lib/data-path.js';

/** Compute a human-readable diff between two DeviceContext objects */
function diffDeviceContext(prev: DeviceContext | undefined, next: DeviceContext): string {
  if (!prev) return '';
  const diffs: string[] = [];

  // Array fields
  for (const key of ['technologies', 'countries'] as const) {
    const prevSet = new Set(prev[key] || []);
    const nextSet = new Set(next[key] || []);
    const added = [...nextSet].filter(v => !prevSet.has(v));
    const removed = [...prevSet].filter(v => !nextSet.has(v));
    if (added.length || removed.length) {
      const parts: string[] = [];
      if (added.length) parts.push(added.map(v => `+${v}`).join(','));
      if (removed.length) parts.push(removed.map(v => `-${v}`).join(','));
      diffs.push(`${key}: ${parts.join(',')}`);
    }
  }

  // Scalar fields
  if (prev.productType !== next.productType) {
    diffs.push(`productType: ${prev.productType} → ${next.productType}`);
  }
  if (prev.hasWirelessModule !== next.hasWirelessModule) {
    diffs.push(`wireless: ${next.hasWirelessModule ? 'yes' : 'no'}`);
  }
  if (prev.category !== next.category) {
    diffs.push(`category: ${prev.category} → ${next.category}`);
  }

  return diffs.join(' | ');
}

export const createQuoteStep = createStep({
  id: 'create-quote',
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
  }),
  suspendSchema: z.object({
    reason: z.string(),
    customerInfo: z.any(),
    quoteLines: z.any(),
    advisories: z.any().optional(),
    unrecognizedTerms: z.array(z.string()).optional(),
    questions: z.array(z.string()),
    ticketUrl: z.string().optional(),
    deviceContext: z.any().optional(),
    availableCountries: z.array(z.string()).optional(),
    savedState: z.any().optional(),
    estimateResult: z.any().optional(),
  }),
  resumeSchema: z.object({
    action: z.enum(['save', 'reapply', 'sync']),
    deviceContext: z.object({
      technologies: z.array(z.string()),
      productType: z.string(),
      hasWirelessModule: z.boolean(),
      category: z.string(),
      countries: z.array(z.string()),
    }).optional(),
    confirmedQuote: z.any().optional(),
    selectedCustomer: z.object({
      name: z.string(),
      contactId: z.string(),
      locationId: z.string().optional(),
      templateId: z.string().optional(),
    }).nullish(),
    existingEstimate: z.object({
      estimateId: z.string(),
      estimateNumber: z.string(),
      estimateUrl: z.string(),
    }).nullish(),
    zohoEstimate: z.any().optional(),
    userName: z.string().optional(),
  }),
  execute: async ({ inputData, resumeData, suspend, state, setState }) => {
    // --- 1. Resolve extraction (from input or state) ---
    const extraction = inputData.extraction ?? state.extraction;

    // Non-quote tickets: pass through
    if (!extraction) {
      console.log('[create-quote] No extraction, skipping');
      return { quote: null };
    }

    // --- 2. Resolve reducedTicket from state ---
    const reducedTicket = state.reducedTicket;

    // --- 3. Resolve deviceContext (priority: resumeData > state > auto-derive) ---
    let deviceContext: DeviceContext;
    if (resumeData?.deviceContext) {
      // User edited the device profile on the review screen
      deviceContext = {
        ...resumeData.deviceContext,
        unrecognizedTerms: state.deviceContext?.unrecognizedTerms || [],
      };
    } else if (state.deviceContext) {
      deviceContext = state.deviceContext;
    } else {
      deviceContext = extractDeviceContext(extraction);
    }

    // --- 4. Persist deviceContext to state ---
    await setState({ ...state, deviceContext });

    // --- 5. Build effective line items (respect deviceContext.countries) ---
    const originalLineItems: Array<{ model: string; country: string; country_code: string; service_type: string; quantity?: number }> =
      extraction.line_items || [];

    let effectiveLineItems = originalLineItems;
    if (deviceContext.countries && deviceContext.countries.length > 0) {
      // Unique models (model + service_type) from extraction
      const modelMap = new Map<string, { model: string; service_type: string; quantity: number }>();
      for (const li of originalLineItems) {
        const key = `${li.model}|${li.service_type}`;
        if (!modelMap.has(key)) {
          modelMap.set(key, { model: li.model, service_type: li.service_type, quantity: li.quantity || 1 });
        }
      }
      // Cross-product: models × countries from deviceContext
      effectiveLineItems = [];
      for (const [, m] of modelMap) {
        for (const code of deviceContext.countries) {
          effectiveLineItems.push({
            model: m.model,
            country: code,
            country_code: code,
            service_type: m.service_type,
            quantity: m.quantity,
          });
        }
      }
    }

    // --- 6. Re-run matchLineItems with current deviceContext ---
    const pricelist = loadPricelist();
    const quoteLines = await matchLineItems(
      effectiveLineItems,
      pricelist,
      extraction,
      deviceContext,
    );

    // --- 7. Collect advisories (deduplicated) ---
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

    // --- 8. Collect unrecognized terms (deduplicated) ---
    const allUnrecognizedTerms = [...new Set(
      quoteLines.flatMap((ql: any) => ql.unrecognized_terms || []),
    )];

    // Update deviceContext.unrecognizedTerms with freshly collected terms
    deviceContext = { ...deviceContext, unrecognizedTerms: allUnrecognizedTerms };
    await setState({ ...state, deviceContext });

    // --- 9. Build customerInfo from state.reducedTicket + extraction ---
    const customerInfo = {
      senderName: extraction.sender?.name || '',
      senderCompany: extraction.sender?.company || '',
      senderEmail:
        extraction.sender?.email || reducedTicket?.contact?.email || '',
      endCustomer: extraction.end_customer?.company_name || '',
      isSameAsSender: extraction.end_customer?.is_same_as_sender || false,
      ticketId: reducedTicket?.id,
      ticketNumber: reducedTicket?.ticketNumber,
      ticketUrl: reducedTicket?.id
        ? `https://ace.regulx.com/agent/realtimeinternational/ace/tickets/details/${reducedTicket.id}`
        : reducedTicket?.webUrl,
      subject: reducedTicket?.subject,
      createdTime: reducedTicket?.createdTime,
    };

    const ticketUrl = reducedTicket?.id
      ? `https://ace.regulx.com/agent/realtimeinternational/ace/tickets/details/${reducedTicket.id}`
      : reducedTicket?.webUrl;

    // --- Questions: merge AI-extracted + user-added ---
    const allQuestions: string[] = resumeData?.confirmedQuote?.allQuestions || extraction.questions || [];
    const handledQuestions: string[] = resumeData?.confirmedQuote?.questionsHandled || [];

    const suspendBase = {
      customerInfo,
      quoteLines,
      advisories: allAdvisories,
      unrecognizedTerms: allUnrecognizedTerms,
      questions: allQuestions,
      ticketUrl,
      deviceContext,
      availableCountries: getAvailableCountries(),
    };

    // --- Status comment helpers ---
    const ticketId = reducedTicket?.id;
    const runId = state.runId;
    const appBase = getAppBaseUrl();
    let deskCommentId = state.deskCommentId;
    let aiStatusLog = state.aiStatusLog || [];

    function buildLinks(): Array<{ label: string; url: string }> {
      const links: Array<{ label: string; url: string }> = [];
      if (runId) links.push({ label: 'Review quote', url: `${appBase}/quote-review/${runId}` });
      if (ticketId) links.push({ label: 'Feedback', url: `${appBase}/feedback/${ticketId}/create-quote` });
      return links;
    }

    async function appendStatus(msg: string, actor?: string) {
      if (!ticketId) return;
      const line = formatStatusLine(msg, actor);
      aiStatusLog = [line, ...aiStatusLog];
      try {
        deskCommentId = await upsertStatusComment({
          ticketId,
          statusLines: aiStatusLog,
          links: buildLinks(),
          questions: allQuestions,
          questionsHandled: handledQuestions,
          commentId: deskCommentId,
        });
      } catch (err: any) {
        console.error('[create-quote] Status comment failed:', err.message);
      }
      await setState({ ...state, deviceContext, deskCommentId, aiStatusLog });
    }

    // --- Resolve actor name for comments ---
    const actor = resumeData?.userName || undefined;

    // --- 9a. Handle sync action (from Zoho Books estimate webhook) ---
    if (resumeData?.action === 'sync') {
      const zohoEst = resumeData.zohoEstimate;
      console.log('[create-quote] Syncing estimate from Zoho: %s (%s)', zohoEst?.estimate_number, zohoEst?.status);

      const updatedEstimateResult = {
        estimateId: zohoEst.estimate_id,
        estimateNumber: zohoEst.estimate_number,
        estimateUrl: zohoEst.estimate_url,
        status: zohoEst.status,
        total: zohoEst.total,
        currencyCode: zohoEst.currency_code,
        currencySymbol: zohoEst.currency_symbol,
        lineItems: zohoEst.line_items,
        lastModifiedTime: zohoEst.last_modified_time,
      };

      const statusMsg = `Estimate ${zohoEst.estimate_number} synced — ${zohoEst.status}, ${zohoEst.currency_symbol}${zohoEst.total}`;
      await appendStatus(statusMsg, 'Zoho');

      return await suspend({
        reason: `Estimate synced from Zoho Books (${zohoEst.status}).`,
        ...suspendBase,
        savedState: undefined,
        estimateResult: updatedEstimateResult,
      });
    }

    // --- 9b. Handle save action ---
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
        const estimateOpts = {
          customerId: customer.contactId,
          lineItems: zohoLineItems,
          contextId: runId || undefined,
          locationId: customer.locationId || undefined,
          templateId: customer.templateId || undefined,
        };
        if (existingId) {
          estimateResult = await updateEstimate({ estimateId: existingId, ...estimateOpts });
        } else {
          estimateResult = await createEstimate(estimateOpts);
        }
      } catch (err: any) {
        console.error('[create-quote] Zoho estimate %s failed:', existingId ? 'update' : 'creation', err.message);
        await appendStatus(`Estimate save FAILED`, actor);
        return await suspend({
          reason: `Estimate ${existingId ? 'update' : 'creation'} failed: ${err.message}. Fix and retry.`,
          ...suspendBase,
          savedState: { ...confirmed, selectedCustomer: customer },
          estimateResult: resumeData.existingEstimate || undefined,
        });
      }

      const estLink = estimateResult.estimateUrl
        ? `<a href="${estimateResult.estimateUrl}">${estimateResult.estimateNumber}</a>`
        : estimateResult.estimateNumber;
      const blockerCount = allAdvisories.filter(a => a.severity === 'blocker').length;
      const advCount = allAdvisories.length;
      const estAdvSummary = blockerCount > 0
        ? ` — <span style="color:red">${blockerCount} blocker${blockerCount > 1 ? 's' : ''}</span>${advCount > blockerCount ? `, ${advCount - blockerCount} advisory` : ''}`
        : advCount > 0 ? ` — ${advCount} advisory` : '';
      await appendStatus(`Estimate ${estLink} ${existingId ? 'updated' : 'created'}${estAdvSummary}`, actor);

      // Re-suspend with estimate result so user sees the outcome
      return await suspend({
        reason: `Estimate ${estimateResult.estimateNumber} ${existingId ? 'updated' : 'created'} successfully.`,
        ...suspendBase,
        savedState: { ...confirmed, selectedCustomer: customer },
        estimateResult,
      });
    }

    // --- 10. First run or reapply → suspend for review ---
    console.log('[create-quote] Matched %d quote lines, suspending for review', quoteLines.length);

    const blockerCount = allAdvisories.filter(a => a.severity === 'blocker').length;
    const advCount = allAdvisories.length;
    const advSummary = blockerCount > 0
      ? `, <span style="color:red">${blockerCount} blocker${blockerCount > 1 ? 's' : ''}</span>${advCount > blockerCount ? `, ${advCount - blockerCount} advisory` : ''}`
      : advCount > 0 ? `, ${advCount} advisory` : '';
    const lineSummary = `${quoteLines.length} lines${advSummary}`;

    if (resumeData?.action === 'reapply') {
      const changeSummary = diffDeviceContext(state.deviceContext, deviceContext);
      const changeDetail = changeSummary ? ` (${changeSummary})` : '';
      await appendStatus(`Rules reapplied — ${lineSummary}${changeDetail}`, actor);
    } else {
      const reviewLink = runId
        ? `<a href="${appBase}/quote-review/${runId}">Quote ready</a>`
        : 'Quote ready';
      await appendStatus(`${reviewLink} — ${lineSummary}`);
    }

    // On reapply: preserve customer + questions but NOT line edits (fresh quoteLines take priority from pricing rules).
    // On first run: no savedState.
    const savedState = resumeData?.action === 'reapply'
      ? {
          selectedCustomer: resumeData.selectedCustomer || null,
          questionsHandled: resumeData.confirmedQuote?.questionsHandled || [],
        }
      : undefined;
    const estimateResult = resumeData?.existingEstimate || undefined;

    return await suspend({
      reason: resumeData?.action === 'reapply'
        ? 'Rules reapplied with updated device profile.'
        : 'Quote draft ready for review. Please verify pricing and selections.',
      ...suspendBase,
      savedState,
      estimateResult,
    });
  },
});
