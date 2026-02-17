import { inngest } from './inngest-init.js';

// ---------------------------------------------------------------------------
// Helper: resume a suspended create-quote step by contextId (runId)
// Tries ticketProcessingWorkflow first, then quoteTestWorkflow as fallback.
// ---------------------------------------------------------------------------
async function resumeCreateQuote(contextId: string, resumeData: Record<string, unknown>) {
  const { mastra } = await import('./index.js');
  const workflowNames = ['ticketProcessingWorkflow', 'quoteTestWorkflow'];

  for (const wfName of workflowNames) {
    try {
      const workflow = mastra.getWorkflow(wfName);
      const run = await workflow.createRun({ runId: contextId });
      const result = await run.resume({ step: 'create-quote', resumeData });
      if (result?.status === 'failed') {
        throw new Error(`Resume failed in ${wfName} for contextId=${contextId}`);
      }
      console.log(`[inngest] Resumed create-quote in ${wfName} for contextId=${contextId}`);
      return { status: result?.status ?? 'unknown', contextId, workflow: wfName };
    } catch (e: any) {
      // Run not found in this workflow — try next
      if (e.message?.includes('not found') || e.message?.includes('No matching')) continue;
      throw e;
    }
  }
  throw new Error(`No suspended workflow found for contextId=${contextId}`);
}

export const zohoTicketHandler = inngest.createFunction(
  { id: 'zoho-ticket-handler' },
  { event: 'zoho-desk/ticket.update' },
  async ({ event, step }) => {
    const { runId, status } = await step.run('start-workflow', async () => {
      const { mastra } = await import('./index.js');
      const workflow = mastra.getWorkflow('ticketProcessingWorkflow');
      const run = await workflow.createRun();
      console.log(`[inngest] Starting workflow run: ${run.runId} for ticket ${event.data.ticketNumber}`);
      const result = await run.start({ inputData: { reducedTicket: event.data, runId: run.runId } });
      if (result.status === 'failed') {
        throw new Error(`Workflow run ${run.runId} failed`);
      }
      return { runId: run.runId, status: result.status };
    });

    // Set contextId on Desk ticket so future webhooks carry the correlation key
    await step.run('set-context-id', async () => {
      const { updateTicketFields } = await import('./lib/zoho-desk.js');
      await updateTicketFields({
        ticketId: event.data.id,
        fields: { cf: { cf_contextid: runId } },
      });
      console.log(`[inngest] Set cf_contextid=${runId} on ticket ${event.data.id}`);
    });

    console.log(`[inngest] Workflow completed with status: ${status}`);
    return { runId, status };
  }
);

export const contextUpdateHandler = inngest.createFunction(
  { id: 'context-update-handler' },
  { event: 'contextUpdate' },
  async ({ event, step }) => {
    const { contextId, name: subEvent } = event.data;
    console.log(`[inngest] contextUpdate received: contextId=${contextId}, name=${subEvent}`);

    if (!contextId) {
      console.error('[inngest] contextUpdate missing contextId, skipping');
      return { skipped: true, reason: 'missing contextId' };
    }

    // zoho-books/estimate.* → resume create-quote with webhook data
    if (subEvent?.startsWith('zoho-books/estimate.')) {
      return await step.run('sync-estimate', () =>
        resumeCreateQuote(contextId, event.data),
      );
    }

    console.log(`[inngest] Unhandled contextUpdate sub-event: ${subEvent}`);
    return { skipped: true, reason: `unhandled sub-event: ${subEvent}` };
  }
);

// ---------------------------------------------------------------------------
// estimate/sync — create or update Zoho Books estimate, then resume workflow
// ---------------------------------------------------------------------------
export const estimateSyncHandler = inngest.createFunction(
  { id: 'estimate-sync-handler', retries: 3 },
  { event: 'estimate/sync' },
  async ({ event, step }) => {
    const {
      action, contextId, customer_id, line_items,
      branch_id, template_id, estimate_id,
    } = event.data as {
      action: 'create' | 'update';
      contextId: string;
      customer_id: string;
      line_items: Array<{ item_id: string; model: string; rate: number; quantity: number; discount: string }>;
      branch_id?: string;
      template_id?: string;
      estimate_id?: string;
    };

    console.log(`[inngest] estimate/sync: action=${action}, contextId=${contextId}, customer=${customer_id}, items=${line_items.length}`);

    // Step 1: Call Zoho API
    const result = await step.run('call-zoho', async () => {
      const { createEstimate, updateEstimate } = await import('./lib/zoho.js');
      const opts = {
        customerId: customer_id,
        lineItems: line_items,
        contextId,
        locationId: branch_id,
        templateId: template_id,
      };
      if (action === 'update' && estimate_id) {
        return await updateEstimate({ estimateId: estimate_id, ...opts });
      }
      return await createEstimate(opts);
    });

    // Step 2: Resume workflow with estimate result
    const callbackName = action === 'update' ? 'estimate/updated' : 'estimate/created';
    await step.run('resume-workflow', () =>
      resumeCreateQuote(contextId, {
        name: callbackName,
        estimate_id: result.estimateId,
        estimate_number: result.estimateNumber,
        estimate_url: result.estimateUrl,
        status: result.status,
      }),
    );

    return { ok: true, action, estimateId: result.estimateId, estimateNumber: result.estimateNumber };
  }
);

// onFailure companion: resume workflow with error so user sees the failure
export const estimateSyncFailureHandler = inngest.createFunction(
  { id: 'estimate-sync-failure' },
  { event: 'inngest/function.failed' },
  async ({ event, step }) => {
    // Only handle failures from estimate-sync-handler
    const fnId = (event.data as any)?.function_id;
    if (fnId !== 'estimate-sync-handler') return { skipped: true };

    const contextId = (event.data as any)?.event?.data?.contextId;
    if (!contextId) return { skipped: true, reason: 'no contextId' };

    const errorMsg = (event.data as any)?.error?.message || 'Unknown error';
    console.error(`[inngest] estimate/sync failed for contextId=${contextId}: ${errorMsg}`);

    await step.run('resume-with-failure', () =>
      resumeCreateQuote(contextId, {
        name: 'estimate/failed',
        error: errorMsg,
      }),
    );

    return { ok: false, contextId, error: errorMsg };
  }
);

// ---------------------------------------------------------------------------
// notify — post or update a Desk status comment (fire-and-forget from step)
// ---------------------------------------------------------------------------
export const notifyHandler = inngest.createFunction(
  { id: 'notify-handler', retries: 2 },
  { event: 'notify' },
  async ({ event, step }) => {
    const {
      ticketId, aiStatusLog, questions, questionsHandled, links,
    } = event.data as {
      ticketId?: string;
      aiStatusLog: string[];
      questions?: string[];
      questionsHandled?: string[];
      links?: Array<{ label: string; url: string }>;
    };

    if (!ticketId) return { skipped: true, reason: 'no ticketId' };

    const newCommentId = await step.run('post-desk-comment', async () => {
      const { upsertStatusComment } = await import('./lib/zoho-desk.js');
      const { getDb } = await import('./lib/db.js');

      // Look up existing commentId for this ticket
      const db = await getDb();
      const row = await db.execute({
        sql: 'SELECT comment_id FROM ticket_status_comments WHERE ticket_id = ?',
        args: [ticketId],
      });
      const existingCommentId = row.rows[0]?.comment_id as string | undefined;

      // Post/update the comment
      const commentId = await upsertStatusComment({
        ticketId,
        statusLines: aiStatusLog,
        commentId: existingCommentId,
        questions,
        questionsHandled,
        links,
      });

      // Store the commentId for future updates
      await db.execute({
        sql: `INSERT INTO ticket_status_comments (ticket_id, comment_id) VALUES (?, ?)
              ON CONFLICT(ticket_id) DO UPDATE SET comment_id = excluded.comment_id`,
        args: [ticketId, commentId],
      });

      return commentId;
    });

    return { ok: true, ticketId, commentId: newCommentId };
  }
);
