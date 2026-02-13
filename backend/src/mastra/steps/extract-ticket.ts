import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { extractInquiry } from '../agents/emailExtractor.js';
import { upsertStatusComment, formatStatusLine } from '../lib/zoho-desk.js';

export const extractTicketStep = createStep({
  id: 'extract-ticket',
  inputSchema: z.object({
    classification: z.any(),
  }),
  outputSchema: z.object({
    extraction: z.any(),
  }),
  stateSchema: z.object({
    reducedTicket: z.any().optional(),
    extraction: z.any().optional(),
    deskCommentId: z.string().optional(),
    aiStatusLog: z.array(z.string()).optional(),
  }),
  suspendSchema: z.object({
    reason: z.string(),
    ticketSubject: z.string(),
    errorMessage: z.string().optional(),
  }),
  resumeSchema: z.object({
    action: z.enum(['retry']),
  }),
  execute: async ({ inputData, resumeData, suspend, state, setState, tracingContext }) => {
    const { classification } = inputData;
    const reducedTicket = state.reducedTicket;

    if (classification.type !== 'quote_request') {
      console.log(`[extract-ticket] Skipping extraction (type=${classification.type})`);
      return { extraction: null };
    }

    const emailContent = `Subject: ${reducedTicket?.subject || ''}\n\n${reducedTicket?.content || ''}`;

    // On resume with retry, re-attempt extraction
    if (resumeData?.action === 'retry') {
      console.log('[extract-ticket] Retrying extraction after human resume');
    }

    const ticketId = reducedTicket?.id;
    const appBase = process.env.MASTRA_APP_URL || `http://localhost:${process.env.MASTRA_PORT || 4111}`;
    const feedbackLinks: Array<{ label: string; url: string }> = ticketId
      ? [{ label: 'Feedback', url: `${appBase}/feedback/${ticketId}/extract-ticket` }]
      : [];
    let deskCommentId = state.deskCommentId;
    let aiStatusLog = state.aiStatusLog || [];

    try {
      const extraction = await extractInquiry(emailContent, { tracingContext });
      console.log('[extract-ticket] Extraction result:', JSON.stringify(extraction, null, 2));

      // Update status comment with extraction summary
      if (ticketId) {
        const items = extraction.line_items?.length || 0;
        const countries = extraction.line_items
          ? [...new Set(extraction.line_items.map((li: any) => li.country_code).filter(Boolean))].join(',')
          : '';
        const line = formatStatusLine(`Extracted: ${items} item(s)${countries ? ` | ${countries}` : ''}`);
        aiStatusLog = [line, ...aiStatusLog];

        try {
          deskCommentId = await upsertStatusComment({ ticketId, statusLines: aiStatusLog, links: feedbackLinks, commentId: deskCommentId });
        } catch (err: any) {
          console.error('[extract-ticket] Status comment failed:', err.message);
        }
      }

      await setState({ ...state, extraction, deskCommentId, aiStatusLog });
      return { extraction };
    } catch (error: any) {
      console.error('[extract-ticket] Extraction failed:', error.message);
      console.error('[extract-ticket] Input was:', emailContent.slice(0, 500));
      if (error.responseBody) console.error('[extract-ticket] Raw response body:', String(error.responseBody).slice(0, 1000));
      if (error.text) console.error('[extract-ticket] Raw text:', String(error.text).slice(0, 1000));

      // Update status comment with failure
      if (ticketId) {
        const line = formatStatusLine(`Extraction FAILED — retry needed`);
        aiStatusLog = [line, ...aiStatusLog];

        try {
          deskCommentId = await upsertStatusComment({ ticketId, statusLines: aiStatusLog, links: feedbackLinks, commentId: deskCommentId });
        } catch (err: any) {
          console.error('[extract-ticket] Status comment failed:', err.message);
        }

        await setState({ ...state, deskCommentId, aiStatusLog });
      }

      // Suspend so the user is notified and can retry
      return await suspend({
        reason: `AI extraction failed: ${error.message}. Resume to retry.`,
        ticketSubject: reducedTicket?.subject || '',
        errorMessage: error.message,
      });
    }
  },
});
