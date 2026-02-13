import { registerApiRoute } from '@mastra/core/server';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEstimate } from '../lib/zoho.js';
import { getAppBaseUrl } from '../lib/data-path.js';

/**
 * POST /quote-test — start a quote-test workflow with extraction data
 * Body: extraction JSON (or empty to use sample-extraction.json)
 */
export const quoteTestRoute = registerApiRoute('/quote-test', {
  method: 'POST',
  handler: async (c) => {
    let extraction;
    try {
      extraction = await c.req.json();
    } catch {
      extraction = null;
    }

    // If no body provided, load sample extraction
    if (!extraction || Object.keys(extraction).length === 0) {
      const __dirname = path.dirname(fileURLToPath(import.meta.url));
      let samplePath = path.resolve(__dirname, '../../../data/sample/sample-extraction.json');
      if (!fs.existsSync(samplePath)) {
        samplePath = path.resolve(__dirname, '../../data/sample/sample-extraction.json');
      }
      extraction = JSON.parse(fs.readFileSync(samplePath, 'utf-8'));
    }

    const mastra = c.get('mastra');
    const workflow = mastra.getWorkflow('quoteTestWorkflow');
    const run = await workflow.createRun();
    console.log(`[quote-test] Started run: ${run.runId}`);

    const result = await run.start({ inputData: { extraction } });
    console.log(`[quote-test] Run ${run.runId} → ${result.status}`);

    const response: Record<string, any> = {
      runId: run.runId,
      status: result.status,
    };

    if (result.status === 'suspended') {
      const appBase = getAppBaseUrl();
      response.reviewUrl = `/quote-review/${run.runId}`;
      response.message = `Open ${appBase}/quote-review/${run.runId} in your browser`;
    }

    return c.json(response);
  },
});

/**
 * POST /quote-test/:runId/resume — resume with save/generate
 */
export const quoteTestResumeRoute = registerApiRoute('/quote-test/:runId/resume', {
  method: 'POST',
  handler: async (c) => {
    const runId = c.req.param('runId');
    const { action, confirmedQuote } = await c.req.json();
    const mastra = c.get('mastra');
    const workflow = mastra.getWorkflow('quoteTestWorkflow');
    const run = await workflow.createRun({ runId });
    const result = await run.resume({
      step: 'create-quote',
      resumeData: { action, confirmedQuote },
    });
    return c.json({ runId, status: result.status, result });
  },
});

/**
 * GET /zoho/estimate/:estimateId — read an estimate from Zoho Books (debug)
 */
export const zohoEstimateRoute = registerApiRoute('/zoho/estimate/:estimateId', {
  method: 'GET',
  handler: async (c) => {
    const estimateId = c.req.param('estimateId');
    const estimate = await getEstimate(estimateId);
    return c.json(estimate);
  },
});
