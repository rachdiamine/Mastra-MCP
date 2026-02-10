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
