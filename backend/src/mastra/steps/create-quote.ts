import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { loadItems, matchLineItems, getAvailableCountries } from '../lib/pricelist.js';
import { extractDeviceContext, type DeviceContext, type DeviceProfile } from '../lib/normalizer.js';
import { evaluateQuote } from '../lib/rule-engine.js';
import { getAppBaseUrl } from '../lib/data-path.js';
import { formatStatusLine } from '../lib/zoho-desk.js';
import { getDb } from '../lib/db.js';
import { inngest } from '../inngest-init.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Map QuoteLineMatch[] → Zoho-named line items. */
function buildLineItems(matches: any[]): any[] {
  return matches.map(ql => {
    const sel = ql.selectedEntry;
    const rate = sel?.baseRate || 0;
    const qty = ql.quantity || 1;
    const notes: string[] = [];
    if (sel?.sampleNeeded === 'Yes') notes.push('Sample needed');
    if (sel?.requirements) notes.push(sel.requirements);
    return {
      item_id: sel?.itemId || null, item_name: sel?.itemName || '',
      model: ql.model, country: ql.country, countryCode: ql.countryCode,
      serviceType: ql.serviceType, quantity: qty, rate, discount: '0',
      allEntries: ql.allEntries || [], matchConfidence: ql.matchConfidence,
      matchReason: ql.matchReason, advisories: ql.advisories || [],
      selectedDisplayName: sel?.displayName || '',
      leadtimeWeeks: sel?.leadtimeWeeks || '',
      lineTotal: rate * qty, comment: notes.join('. '),
    };
  });
}

/** Build customerInfo from extraction + reducedTicket. */
function customerInfoFrom(extraction: any, ticket: any): any {
  return {
    senderName: extraction?.sender?.name || '',
    senderCompany: extraction?.sender?.company || '',
    senderEmail: extraction?.sender?.email || ticket?.contact?.email || '',
    endCustomer: extraction?.end_customer?.company_name || '',
    isSameAsSender: extraction?.end_customer?.is_same_as_sender || false,
    ticketId: ticket?.id, ticketNumber: ticket?.ticketNumber,
    ticketUrl: ticket?.id
      ? `https://ace.regulx.com/agent/realtimeinternational/ace/tickets/details/${ticket.id}`
      : ticket?.webUrl,
    subject: ticket?.subject, createdTime: ticket?.createdTime,
  };
}

/** Deduplicate advisories from line items into a flat list. */
function collectAdvisories(lines: any[]): any[] {
  const seen = new Set<string>();
  const out: any[] = [];
  for (const line of lines)
    for (const adv of line.advisories || [])
      if (!seen.has(adv.ruleId)) { seen.add(adv.ruleId); out.push(adv); }
  return out;
}

/** Fire a notify event to Inngest (Desk comment update). Returns updated aiStatusLog. */
async function notify(
  ticketId: string | undefined, msg: string,
  ctx: { actor?: string; aiStatusLog: string[]; questions: string[]; questionsHandled: string[]; runId?: string },
): Promise<string[]> {
  const log = [formatStatusLine(msg, ctx.actor), ...ctx.aiStatusLog];
  if (ticketId) {
    const base = getAppBaseUrl();
    await inngest.send({
      name: 'notify',
      data: {
        ticketId, aiStatusLog: log,
        questions: ctx.questions, questionsHandled: ctx.questionsHandled,
        links: [
          ...(ctx.runId ? [{ label: 'Review quote', url: `${base}/quote-review/${ctx.runId}` }] : []),
          { label: 'Feedback', url: `${base}/feedback/${ticketId}/create-quote` },
        ],
      },
    });
  }
  return log;
}

// ---------------------------------------------------------------------------
// Step definition
// ---------------------------------------------------------------------------

export const createQuoteStep = createStep({
  id: 'create-quote',
  inputSchema: z.object({ extraction: z.any() }),
  outputSchema: z.object({ quote: z.any() }),
  suspendSchema: z.record(z.any()),
  resumeSchema: z.record(z.any()),

  execute: async ({ inputData, resumeData, suspend, state, setState }) => {
    const ticket = state.reducedTicket;
    const runId = state.runId;
    const ticketId = ticket?.id;
    const aiStatusLog: string[] = state.aiStatusLog || [];
    const actor = resumeData?.userName;

    if (resumeData?.name?.startsWith('estimate/') || resumeData?.name?.startsWith('zoho-books/estimate.'))
      return handleEstimateMerge(resumeData, state, setState, suspend, aiStatusLog, ticketId, runId);
    if (resumeData?.action === 'sync')
      return handleSync(resumeData, state, setState, suspend, aiStatusLog, ticketId, runId, actor);
    if (resumeData?.action === 'check')
      return handleCheck(resumeData, state, setState, suspend, aiStatusLog, ticketId, runId, actor);
    return handleBuild(inputData, state, setState, suspend, aiStatusLog, ticketId, runId);
  },
});

// ---------------------------------------------------------------------------
// Build — first run: certificate count + item match + advisories
// ---------------------------------------------------------------------------

async function handleBuild(
  inputData: any, state: any, setState: Function, suspend: Function,
  aiStatusLog: string[], ticketId: string | undefined, runId: string | undefined,
) {
  const extraction = inputData?.extraction ?? state.extraction;
  if (extraction) await setState({ ...state, extraction });

  // Bridge: seed ticket_status_comments from earlier steps' deskCommentId
  if (ticketId && state.deskCommentId) {
    try {
      const db = await getDb();
      await db.execute({
        sql: `INSERT INTO ticket_status_comments (ticket_id, comment_id) VALUES (?, ?)
              ON CONFLICT(ticket_id) DO UPDATE SET comment_id = excluded.comment_id`,
        args: [ticketId, state.deskCommentId],
      });
    } catch (_) { /* best-effort */ }
  }

  const ticket = state.reducedTicket;
  const customerInfo = customerInfoFrom(extraction, ticket);
  const dc: DeviceContext = extraction?.product
    ? extractDeviceContext(extraction)
    : { technologies: [], productType: '', hasWirelessModule: false, category: 'unknown', unrecognizedTerms: [], countries: [] };

  // No line items → empty quote for manual build
  if (!extraction?.line_items?.length) {
    const quote = {
      customerInfo, line_items: [] as any[], advisories: [] as any[],
      questions: extraction?.questions || [], questionsHandled: [] as string[],
      deviceContext: dc, unrecognizedTerms: [] as string[],
      availableCountries: await getAvailableCountries(), ticketUrl: customerInfo.ticketUrl,
    };
    const log = await notify(ticketId, 'Quote ready — 0 lines', {
      aiStatusLog, questions: quote.questions, questionsHandled: [], runId,
    });
    await setState({ ...state, extraction, deviceContext: dc, aiStatusLog: log, currentQuote: quote });
    return await suspend({ reason: 'Empty quote — add lines manually.', ...quote });
  }

  // Certificate count: models × countries
  const raw: any[] = extraction.line_items;
  let lines = raw;
  if (dc.countries.length) {
    const models = new Map<string, { model: string; service_type: string; quantity: number }>();
    for (const li of raw) {
      const k = `${li.model}|${li.service_type}`;
      if (!models.has(k)) models.set(k, { model: li.model, service_type: li.service_type, quantity: li.quantity || 1 });
    }
    lines = [];
    for (const [, m] of models)
      for (const cc of dc.countries)
        lines.push({ ...m, country: cc, country_code: cc });
  }

  // Item match + advisories
  const items = await loadItems();
  const matched = await matchLineItems(lines, items, extraction, dc);
  const lineItems = buildLineItems(matched);
  const advisories = collectAdvisories(lineItems);
  const unrecognized = [...new Set(matched.flatMap((ql: any) => ql.unrecognized_terms || []))];
  const finalDc: DeviceContext = { ...dc, unrecognizedTerms: unrecognized };

  const quote = {
    customerInfo, line_items: lineItems, advisories,
    questions: extraction.questions || [], questionsHandled: [] as string[],
    deviceContext: finalDc, unrecognizedTerms: unrecognized,
    availableCountries: await getAvailableCountries(), ticketUrl: customerInfo.ticketUrl,
  };

  const blockers = advisories.filter((a: any) => a.severity === 'blocker').length;
  const suffix = blockers ? `, ${blockers} blocker(s)` : advisories.length ? `, ${advisories.length} advisory` : '';
  const log = await notify(ticketId, `Quote ready — ${lineItems.length} lines${suffix}`, {
    aiStatusLog, questions: quote.questions, questionsHandled: [], runId,
  });

  console.log('[create-quote] Build: %d lines, suspending', lineItems.length);
  await setState({ ...state, extraction, deviceContext: finalDc, aiStatusLog: log, currentQuote: quote });
  return await suspend({ reason: 'Quote draft ready for review.', ...quote });
}

// ---------------------------------------------------------------------------
// Check — read-only validation: verify items + fresh advisories
// ---------------------------------------------------------------------------

async function handleCheck(
  resumeData: any, state: any, setState: Function, suspend: Function,
  aiStatusLog: string[], ticketId: string | undefined, runId: string | undefined, actor?: string,
) {
  const cq = state.currentQuote;
  if (!cq) return { quote: null };

  const userLines: any[] = resumeData.line_items || cq.line_items || [];
  const dc: DeviceContext = resumeData.deviceContext || cq.deviceContext;
  const questions: string[] = resumeData.questions || cq.questions || [];
  const questionsHandled: string[] = resumeData.questionsHandled || cq.questionsHandled || [];

  const catalog = new Set((await loadItems()).map((i: any) => i.itemId));

  for (const line of userLines) {
    const adv: any[] = [];

    if (line.item_id && !catalog.has(line.item_id))
      adv.push({ ruleName: 'item-exists', ruleId: `item-missing-${line.item_id}`,
        severity: 'blocker', message: `Item ${line.item_id} (${line.item_name || ''}) not in catalog` });

    if (dc) {
      const profile: DeviceProfile = {
        country_code: (line.countryCode || '').toUpperCase(),
        scheme: line.serviceType || 'new', category: dc.category,
        technologies: dc.technologies, has_wireless_module: dc.hasWirelessModule,
        product_type_raw: dc.productType, product_type_lower: dc.productType.toLowerCase(),
        model_lower: (line.model || '').toLowerCase(), unrecognized_terms: dc.unrecognizedTerms || [],
      };
      adv.push(...(await evaluateQuote(profile)).advisories);
    }

    line.advisories = adv;
  }

  const advisories = collectAdvisories(userLines);
  const updated = {
    ...cq, line_items: userLines, advisories, questions, questionsHandled, deviceContext: dc,
    customer_id: resumeData.customer_id || cq.customer_id,
    customer_name: resumeData.customer_name || cq.customer_name,
    branch_id: resumeData.branch_id || cq.branch_id,
    template_id: resumeData.template_id || cq.template_id,
  };

  const blockers = advisories.filter((a: any) => a.severity === 'blocker').length;
  const msg = blockers ? `Check: ${blockers} blocker(s)` : `Check passed — ${userLines.length} lines`;
  const log = await notify(ticketId, msg, { actor, aiStatusLog, questions, questionsHandled, runId });

  console.log('[create-quote] Check: %d lines, %d advisories', userLines.length, advisories.length);
  await setState({ ...state, deviceContext: dc, aiStatusLog: log, currentQuote: updated });
  return await suspend({
    reason: advisories.length ? `Check found ${advisories.length} issue(s).` : 'Check passed. Ready to sync.',
    ...updated,
  });
}

// ---------------------------------------------------------------------------
// Sync — persist edits + fire Inngest event to push to Zoho
// ---------------------------------------------------------------------------

async function handleSync(
  resumeData: any, state: any, setState: Function, suspend: Function,
  aiStatusLog: string[], ticketId: string | undefined, runId: string | undefined, actor?: string,
) {
  const cq = state.currentQuote;
  if (!cq) return { quote: null };

  const customer_id = resumeData.customer_id || cq.customer_id;
  const customer_name = resumeData.customer_name || cq.customer_name;

  const updated = {
    ...cq,
    line_items: resumeData.line_items || cq.line_items,
    customer_id, customer_name,
    branch_id: resumeData.branch_id || cq.branch_id,
    template_id: resumeData.template_id || cq.template_id,
    questions: resumeData.questions || cq.questions || [],
    questionsHandled: resumeData.questionsHandled || cq.questionsHandled || [],
  };

  if (!customer_id) {
    await setState({ ...state, currentQuote: updated });
    return await suspend({ reason: 'Select a customer before syncing.', ...updated });
  }

  const action = updated.estimate_id ? 'update' : 'create';
  const zohoLines = (updated.line_items || []).map((l: any) => ({
    item_id: l.item_id || '', model: l.model || '',
    rate: l.rate || 0, quantity: l.quantity || 1, discount: String(l.discount || '0'),
  }));

  await inngest.send({
    name: 'estimate/sync',
    data: {
      action, contextId: runId, customer_id, line_items: zohoLines,
      branch_id: updated.branch_id, template_id: updated.template_id,
      estimate_id: updated.estimate_id,
    },
  });

  const verb = action === 'update' ? 'Updating' : 'Creating';
  const log = await notify(ticketId, `${verb} estimate for ${customer_name} (${zohoLines.length} items)...`, {
    actor, aiStatusLog, questions: updated.questions, questionsHandled: updated.questionsHandled, runId,
  });

  console.log('[create-quote] Sync: %s for %s, %d items', action, customer_name, zohoLines.length);
  await setState({ ...state, aiStatusLog: log, currentQuote: updated });
  return await suspend({ reason: `Estimate sync in progress (${action}).`, ...updated });
}

// ---------------------------------------------------------------------------
// EstimateMerge — Inngest callback or Zoho webhook
// ---------------------------------------------------------------------------

async function handleEstimateMerge(
  resumeData: any, state: any, setState: Function, suspend: Function,
  aiStatusLog: string[], ticketId: string | undefined, runId: string | undefined,
) {
  const cq = state.currentQuote;
  if (!cq) return { quote: null };

  const questions = cq.questions || [];
  const questionsHandled = cq.questionsHandled || [];

  if (resumeData.name === 'estimate/failed') {
    const err = resumeData.error || 'Unknown error';
    const log = await notify(ticketId, `Estimate sync FAILED: ${err}`, {
      actor: 'system', aiStatusLog, questions, questionsHandled, runId,
    });
    await setState({ ...state, aiStatusLog: log });
    return await suspend({ reason: `Estimate sync failed: ${err}`, ...cq });
  }

  if (!resumeData.estimate_id)
    return await suspend({ reason: 'Estimate merge: missing estimate_id.', ...cq });

  const updated = {
    ...cq,
    estimate_id: resumeData.estimate_id,
    estimate_number: resumeData.estimate_number || cq.estimate_number,
    estimate_url: resumeData.estimate_url || cq.estimate_url,
    status: resumeData.status || cq.status,
  };

  const label = updated.estimate_number || updated.estimate_id;
  const isWebhook = resumeData.name?.startsWith('zoho-books/');
  const msg = isWebhook
    ? `Estimate ${label} synced — ${resumeData.status || 'updated'}`
    : `Estimate ${label} ${resumeData.name?.includes('updated') ? 'updated' : 'created'}`;
  const log = await notify(ticketId, msg, {
    actor: isWebhook ? 'Zoho' : undefined, aiStatusLog, questions, questionsHandled, runId,
  });

  console.log('[create-quote] EstimateMerge: %s → %s', resumeData.name, label);
  await setState({ ...state, aiStatusLog: log, currentQuote: updated });
  return await suspend({ reason: `Estimate ${label} synced.`, ...updated });
}
