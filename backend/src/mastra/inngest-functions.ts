import { inngest } from './inngest-init.js';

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

export const quoteReviewWatcher = inngest.createFunction(
  { id: 'quote-review-watcher' },
  { event: 'quote-review/estimate-linked' },
  async ({ event, step }) => {
    const { runId, contextId } = event.data;
    console.log(`[inngest] Watcher started for runId=${runId}, contextId=${contextId}`);

    // Wait for a contextUpdate event matching this contextId (from Zoho Books estimate webhook)
    const update = await step.waitForEvent('wait-for-context-update', {
      event: 'contextUpdate',
      match: 'data.contextId',
      timeout: '90d',
    });

    if (!update) {
      console.log(`[inngest] Watcher timed out for contextId=${contextId}`);
      return { timedOut: true };
    }

    console.log(`[inngest] contextUpdate received for contextId=${contextId}, source=${update.data.source}`);

    // Resume the Mastra workflow with sync action
    const result = await step.run('sync-estimate', async () => {
      const { mastra } = await import('./index.js');
      const { findSuspendedWorkflowKey } = await import('./lib/workflow-utils.js');
      const storage = mastra.getStorage();
      const workflowStore = await storage?.getStore('workflows');
      const workflowKey = await findSuspendedWorkflowKey(workflowStore, runId);
      if (!workflowKey) {
        console.log(`[inngest] Run ${runId} not suspended, skipping sync`);
        return { skipped: true };
      }

      const workflow = mastra.getWorkflow(workflowKey);
      const run = await workflow.createRun({ runId });
      return await run.resume({
        step: 'create-quote',
        resumeData: { action: 'sync', zohoEstimate: update.data },
      });
    });

    // Re-register watcher for next update
    await step.sendEvent('re-watch', {
      name: 'quote-review/estimate-linked',
      data: { runId, contextId },
    });

    return result;
  }
);
