import { registerApiRoute } from '@mastra/core/server';
import { getSession } from '../lib/zoho-auth.js';
import { findSnapshot, findSuspendedWorkflowKey } from '../lib/workflow-utils.js';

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
        console.log(`[status] create-quote context: status=${cq.status}, hasSuspendPayload=${!!cq.suspendPayload}`);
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
    const session = await getSession(c);
    if (!session) {
      return c.json({ error: 'Authentication required' }, 401);
    }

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

    // Inject authenticated user's name so workflow steps can attribute actions
    resumeData.userName = session.name;

    console.log(`[resume] Resuming ${workflowKey} run ${runId} at step ${stepId}, action=${resumeData?.action}, user=${session.name}`);
    const workflow = mastra.getWorkflow(workflowKey);
    const run = await workflow.createRun({ runId });
    const result = await run.resume({ step: stepId, resumeData });
    console.log(`[resume] Resume completed: status=${result.status}`);

    return c.json({ runId, status: result.status, result });
  },
});
