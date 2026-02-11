import { registerApiRoute } from '@mastra/core/server';

export const processTicketRoute = registerApiRoute('/tickets/process', {
  method: 'POST',
  handler: async (c) => {
    const body = await c.req.json();
    const mastra = c.get('mastra');
    const workflow = mastra.getWorkflow('ticketProcessingWorkflow');
    const run = await workflow.createRun();
    console.log(`[ticket-process] Started workflow run: ${run.runId}`);
    const result = await run.start({ inputData: { rawPayload: body } });
    console.log(`[ticket-process] Run ${run.runId} finished with status: ${result.status}`);
    if (result.status === 'suspended') {
      console.log(`[ticket-process] Suspended steps:`, JSON.stringify(result.suspended));
      console.log(`[ticket-process] Resume with: POST /tickets/resume {"runId":"${run.runId}","stepId":"classify-ticket","resumeData":{...}}`);
    }
    return c.json({ runId: run.runId, status: result.status, result });
  },
});

export const ticketStatusRoute = registerApiRoute('/tickets/:runId/status', {
  method: 'GET',
  handler: async (c) => {
    const runId = c.req.param('runId');
    const mastra = c.get('mastra');
    const storage = mastra.getStorage();
    const workflowStore = await storage?.getStore('workflows');
    // Try both workflow names (full pipeline or standalone test)
    let snapshot = await workflowStore?.loadWorkflowSnapshot({
      runId,
      workflowName: 'ticket-processing',
    });
    if (!snapshot) {
      snapshot = await workflowStore?.loadWorkflowSnapshot({
        runId,
        workflowName: 'quote-test',
      });
    }

    if (!snapshot) {
      return c.json({ runId, status: 'running' });
    }

    const status = snapshot.status;
    const response: Record<string, any> = { runId, status };

    if (status === 'suspended') {
      const context = snapshot.context || {};
      if (context['create-quote']?.suspendPayload) {
        response.suspendedStep = 'create-quote';
        response.suspendPayload = context['create-quote'].suspendPayload;
        response.reviewUrl = `/quote-review/${runId}`;
      } else if (context['classify-ticket']?.suspendPayload) {
        response.suspendedStep = 'classify-ticket';
        response.suspendPayload = context['classify-ticket'].suspendPayload;
        response.reviewUrl = `/review/${runId}`;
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
    // Try ticket-processing first, fall back to quote-test
    let workflow;
    try {
      workflow = mastra.getWorkflow('ticketProcessingWorkflow');
      const run = await workflow.createRun({ runId });
      const result = await run.resume({ step: stepId, resumeData });
      return c.json({ runId, status: result.status, result });
    } catch {
      // Not a ticket-processing run — try quote-test
      workflow = mastra.getWorkflow('quoteTestWorkflow');
      const run = await workflow.createRun({ runId });
      const result = await run.resume({ step: stepId, resumeData });
      return c.json({ runId, status: result.status, result });
    }
  },
});
