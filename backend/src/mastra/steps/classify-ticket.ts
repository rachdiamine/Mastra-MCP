import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { classifyInquiry } from '../agents/emailExtractor.js';
import { addTicketComment, updateTicketFields } from '../lib/zoho-desk.js';

const APP_BASE = process.env.MASTRA_APP_URL || `http://localhost:${process.env.MASTRA_PORT || 4111}`;

// Load classification → Zoho Desk picklist mapping from external config
// Source: src/mastra/steps/ → ../../../data/ = backend/data/
// Bundled: .mastra/output/ → ../../data/ = backend/data/
const __dirname = dirname(fileURLToPath(import.meta.url));
function loadClassificationMap(): Record<string, string> {
  const srcPath = resolve(__dirname, '../../../data/classification-map.json');
  if (existsSync(srcPath)) return JSON.parse(readFileSync(srcPath, 'utf-8'));
  return JSON.parse(readFileSync(resolve(__dirname, '../../data/classification-map.json'), 'utf-8'));
}
const CLASSIFICATION_LABELS = loadClassificationMap();

export const classifyTicketStep = createStep({
  id: 'classify-ticket',
  inputSchema: z.object({
    reducedTicket: z.any(),
  }),
  outputSchema: z.object({
    classification: z.any(),
  }),
  stateSchema: z.object({
    reducedTicket: z.any().optional(),
    classification: z.any().optional(),
  }),
  resumeSchema: z.object({
    confirmedClassification: z.any(),
  }),
  suspendSchema: z.object({
    reason: z.string(),
    proposedClassification: z.any().nullable(),
    ticketSubject: z.string(),
  }),
  execute: async ({ inputData, resumeData, suspend, state, setState, tracingContext }) => {
    const { reducedTicket } = inputData;

    // If human already confirmed, use their classification
    if (resumeData?.confirmedClassification) {
      console.log('[classify-ticket] Using human-confirmed classification');
      const classification = resumeData.confirmedClassification;
      await setState({ ...state, classification });
      return { classification };
    }

    const emailContent = `Subject: ${reducedTicket.subject}\n\n${reducedTicket.content}`;

    let classification;
    try {
      classification = await classifyInquiry(emailContent, { tracingContext });
      console.log('[classify-ticket] Classification result:', JSON.stringify(classification, null, 2));
    } catch (error: any) {
      console.error('[classify-ticket] Classification failed:', error.message);
      console.error('[classify-ticket] Input was:', emailContent.slice(0, 500));
      if (error.responseBody) console.error('[classify-ticket] Raw response body:', String(error.responseBody).slice(0, 1000));
      if (error.text) console.error('[classify-ticket] Raw text:', String(error.text).slice(0, 1000));

      // Suspend for human classification instead of crashing the workflow
      return await suspend({
        reason: `AI classification failed: ${error.message}. Please classify manually.`,
        proposedClassification: null,
        ticketSubject: reducedTicket.subject,
      });
    }

    // Suspend if confidence is low
    if (classification.confidence < 0.5) {
      console.log(`[classify-ticket] Low confidence (${classification.confidence}), suspending for human review`);
      return await suspend({
        reason: `Low confidence (${classification.confidence}). Please confirm or correct the classification.`,
        proposedClassification: classification,
        ticketSubject: reducedTicket.subject,
      });
    }

    // --- Post classification comment to Zoho Desk (fire-and-forget) ---
    const ticketId = reducedTicket.id;
    if (ticketId) {
      const label = CLASSIFICATION_LABELS[classification.type] || classification.type;
      const feedbackUrl = `${APP_BASE}/feedback/${encodeURIComponent(ticketId)}/classify-ticket`;
      const comment = [
        `<b>Auto-Classification:</b> ${label}`,
        `<br>Confidence: ${Math.round(classification.confidence * 100)}%`,
        classification.countries?.length ? `<br>Countries: ${classification.countries.join(', ')}` : '',
        classification.language ? `<br>Language: ${classification.language}` : '',
        `<br><br>If you disagree with this classification, <a href="${feedbackUrl}">submit feedback here</a>.`,
      ].join('');

      // Fire-and-forget: don't block the workflow if Desk API fails
      Promise.all([
        addTicketComment({ ticketId, content: comment, isPublic: false }).catch((err: any) => {
          console.error('[classify-ticket] Failed to post Desk comment:', err.message);
        }),
        updateTicketFields({ ticketId, fields: {
          classification: label,
          priority: classification.priority ? classification.priority.charAt(0).toUpperCase() + classification.priority.slice(1) : undefined,
          cf: {
            ...(classification.countries?.length ? { cf_countrycode: classification.countries } : {}),
          },
        } }).catch((err: any) => {
          console.error('[classify-ticket] Failed to update Desk ticket fields:', err.message);
        }),
      ]);
    }

    await setState({ ...state, classification });
    return { classification };
  },
});
