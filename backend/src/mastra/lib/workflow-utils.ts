/**
 * Shared workflow helpers for finding and resolving workflow snapshots.
 * Used by both HTTP routes and Inngest functions.
 */

// Helper: find the best snapshot for a runId across both workflows.
// Prefers suspended/success/failed over pending (which can be phantom from createRun).
export async function findSnapshot(workflowStore: any, runId: string) {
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
export async function findSuspendedWorkflowKey(workflowStore: any, runId: string): Promise<string | null> {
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
