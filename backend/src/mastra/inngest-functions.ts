import { inngest } from './inngest-init.js';

export const zohoTicketHandler = inngest.createFunction(
  { id: 'zoho-ticket-handler' },
  { event: 'zoho-desk/ticket.update' },
  async ({ event, step }) => {
    const result = await step.run('start-workflow', async () => {
      const { mastra } = await import('./index.js');
      const workflow = mastra.getWorkflow('ticketProcessingWorkflow');
      const run = await workflow.createRun();
      console.log(`[inngest] Starting workflow run: ${run.runId} for ticket ${event.data.ticketNumber}`);
      return await run.start({ inputData: { reducedTicket: event.data, runId: run.runId } });
    });
    console.log(`[inngest] Workflow completed with status: ${result.status}`);
    return result;
  }
);
