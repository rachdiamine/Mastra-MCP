import { registerApiRoute } from '@mastra/core/server';

export const processTicketRoute = registerApiRoute('/tickets/process', {
  method: 'POST',
  handler: async (c) => {
    const body = await c.req.json();
    const mastra = c.get('mastra');
    const workflow = mastra.getWorkflow('ticketProcessingWorkflow');
    const run = await workflow.createRun();
    console.log(`[ticket-process] Started workflow run: ${run.runId}`);

    // Fire and forget — return runId immediately
    run.start({ inputData: { rawPayload: body } }).then(result => {
      console.log(`[ticket-process] Run ${run.runId} finished: ${result.status}`);
      if (result.status === 'suspended') {
        console.log(`[ticket-process] Review at: /review/${run.runId}`);
      }
    }).catch(err => {
      console.error(`[ticket-process] Run ${run.runId} failed:`, err);
    });

    return c.json({ runId: run.runId, status: 'running' });
  },
});

export const ticketStatusRoute = registerApiRoute('/tickets/:runId/status', {
  method: 'GET',
  handler: async (c) => {
    const runId = c.req.param('runId');
    const mastra = c.get('mastra');
    const storage = mastra.getStorage();
    const workflowStore = await storage?.getStore('workflows');
    const snapshot = await workflowStore?.loadWorkflowSnapshot({
      runId,
      workflowName: 'ticket-processing',
    });

    if (!snapshot) {
      return c.json({ runId, status: 'running' });
    }

    const status = snapshot.status;
    const response: Record<string, any> = { runId, status };

    if (status === 'suspended') {
      const classifyStep = snapshot.context?.['classify-ticket'];
      response.reviewUrl = `/review/${runId}`;
      response.suspendedStep = 'classify-ticket';
      response.suspendPayload = classifyStep?.suspendPayload;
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
    const workflow = mastra.getWorkflow('ticketProcessingWorkflow');
    const run = await workflow.createRun({ runId });
    const result = await run.resume({
      step: stepId,
      resumeData,
    });
    return c.json({ runId, status: result.status, result });
  },
});
