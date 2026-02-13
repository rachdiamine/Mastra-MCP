import { registerApiRoute } from '@mastra/core/server';

export const processTicketRoute = registerApiRoute('/tickets/process', {
  method: 'POST',
  handler: async (c) => {
    try {
      const body = await c.req.json();
      const mastra = c.get('mastra');
      const workflow = mastra.getWorkflow('ticketProcessingWorkflow');
      const run = await workflow.createRun();
      console.log(`[ticket-process] Started workflow run: ${run.runId}`);

      // Fire-and-forget: start the workflow in the background
      run.start({ inputData: { rawPayload: body, runId: run.runId } }).then((result) => {
        console.log(`[ticket-process] Run ${run.runId} finished with status: ${result.status}`);
        if (result.status === 'suspended') {
          console.log(`[ticket-process] Suspended steps:`, JSON.stringify(result.suspended));
        }
      }).catch((err) => {
        console.error(`[ticket-process] Run ${run.runId} failed:`, err.message);
      });

      // Return immediately with the runId
      return c.json({ runId: run.runId, status: 'running' });
    } catch (err: any) {
      console.error('[ticket-process] Handler error:', err.message, err.stack);
      return c.json({ error: err.message }, 500);
    }
  },
});

// Helper: find the best snapshot for a runId across both workflows.
// Prefers suspended/success/failed over pending (which can be phantom from createRun).
async function findSnapshot(workflowStore: any, runId: string) {
  const ticketSnap = await workflowStore?.loadWorkflowSnapshot({
    runId,
    workflowName: 'ticket-processing',
  });
  const quoteTestSnap = await workflowStore?.loadWorkflowSnapshot({
    runId,
    workflowName: 'quote-test',
  });

  // Prefer whichever has a meaningful status (suspended/success/failed)
  for (const snap of [ticketSnap, quoteTestSnap]) {
    if (snap && snap.status !== 'pending') return snap;
  }
  // Fall back to any snapshot that exists
  return ticketSnap || quoteTestSnap || null;
}

// Helper: determine which workflow key to use for resume based on stored snapshots
async function findSuspendedWorkflowKey(workflowStore: any, runId: string): Promise<string | null> {
  const ticketSnap = await workflowStore?.loadWorkflowSnapshot({
    runId,
    workflowName: 'ticket-processing',
  });
  if (ticketSnap?.status === 'suspended') return 'ticketProcessingWorkflow';

  const quoteTestSnap = await workflowStore?.loadWorkflowSnapshot({
    runId,
    workflowName: 'quote-test',
  });
  if (quoteTestSnap?.status === 'suspended') return 'quoteTestWorkflow';

  return null;
}

export const ticketStatusRoute = registerApiRoute('/tickets/:runId/status', {
  method: 'GET',
  handler: async (c) => {
    const runId = c.req.param('runId');
    const mastra = c.get('mastra');
    const storage = mastra.getStorage();
    const workflowStore = await storage?.getStore('workflows');
    const snapshot = await findSnapshot(workflowStore, runId);

    if (!snapshot) {
      return c.json({ runId, status: 'running' });
    }

    const status = snapshot.status;
    const response: Record<string, any> = { runId, status };
    console.log(`[status] Run ${runId}: snapshot.status=${status}, context keys=${Object.keys(snapshot.context || {}).join(',')}`);

    if (status === 'suspended') {
      const context = snapshot.context || {};
      // Log what's in the create-quote context for debugging
      if (context['create-quote']) {
        const cq = context['create-quote'];
        console.log(`[status] create-quote context: status=${cq.status}, hasSuspendPayload=${!!cq.suspendPayload}, hasSavedState=${!!cq.suspendPayload?.savedState}`);
      }
      if (context['create-quote']?.suspendPayload) {
        response.suspendedStep = 'create-quote';
        response.suspendPayload = context['create-quote'].suspendPayload;
        response.reviewUrl = `/quote-review/${runId}`;
      } else if (context['extract-ticket']?.suspendPayload) {
        response.suspendedStep = 'extract-ticket';
        response.suspendPayload = context['extract-ticket'].suspendPayload;
      } else if (context['classify-ticket']?.suspendPayload) {
        response.suspendedStep = 'classify-ticket';
        response.suspendPayload = context['classify-ticket'].suspendPayload;
      }
    }

    if (status === 'success') {
      response.result = snapshot.result;
    }

    return c.json(response);
  },
});

export const resumeTicketRoute = registerApiRoute('/tickets/resume', {
  method: 'POST',
  handler: async (c) => {
    const { runId, stepId, resumeData } = await c.req.json();
    const mastra = c.get('mastra');
    const storage = mastra.getStorage();
    const workflowStore = await storage?.getStore('workflows');

    // Determine which workflow owns this suspended run BEFORE calling createRun
    // (createRun persists a phantom "pending" snapshot for the wrong workflow)
    const workflowKey = await findSuspendedWorkflowKey(workflowStore, runId);
    if (!workflowKey) {
      return c.json({ runId, status: 'error', message: 'No suspended workflow found for this runId' }, 404);
    }

    console.log(`[resume] Resuming ${workflowKey} run ${runId} at step ${stepId}, action=${resumeData?.action}`);
    const workflow = mastra.getWorkflow(workflowKey);
    const run = await workflow.createRun({ runId });
    const result = await run.resume({ step: stepId, resumeData });
    console.log(`[resume] Resume completed: status=${result.status}`);
    return c.json({ runId, status: result.status, result });
  },
});
