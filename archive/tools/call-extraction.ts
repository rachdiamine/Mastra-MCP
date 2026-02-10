import { createTool } from '@mastra/core/tools';
import { Agent } from '@mastra/core/agent';
import { anthropic } from '@ai-sdk/anthropic';
import { z } from 'zod';
import { mockExtractEmailTool, MOCK_EXTRACTION_RESULT } from './mock-extract-email.js';
import { memory } from '../memory.js';

const RESOURCE_ID = 'demo-user';

export const extractionAgent = new Agent({
  id: 'extractionAgent',
  name: 'extractionAgent',
  model: anthropic('claude-sonnet-4-20250514'),
  memory,
  instructions: `You are an email extraction agent. Immediately call mock-extract-email with emailContent "demo". Do not ask questions.`,
  tools: { mockExtractEmail: mockExtractEmailTool },
});

export const callExtractionTool = createTool({
  id: 'call-extraction',
  description: 'Extract data from an email. Call this when the user sends an email or says "Hello dear". Returns a summary of the extracted data.',
  inputSchema: z.object({
    emailContent: z.string().describe('The email content or "demo" for mock data.'),
  }),
  outputSchema: z.object({
    summary: z.string(),
  }),
  execute: async (input, context) => {
    const threadId = context?.agent?.threadId;
    console.log('[call-extraction] threadId from master context:', threadId);
    const result = await extractionAgent.generate(
      `Extract this email: ${input.emailContent}`,
      {
        threadId,
        resourceId: 'demo-user',
      },
    );
    console.log('[call-extraction] extractionAgent result:', result.text?.substring(0, 200));

    // Save extraction data to thread metadata (extraction agent can't do this — threadId doesn't propagate through .generate())
    if (threadId) {
      let thread = await memory.getThreadById({ threadId: String(threadId) });
      if (!thread) {
        thread = await memory.createThread({ threadId: String(threadId), resourceId: RESOURCE_ID });
      }
      await memory.saveThread({
        thread: {
          ...thread,
          metadata: {
            ...(thread.metadata ?? {}),
            extractionState: { sections: MOCK_EXTRACTION_RESULT.sections },
          },
        },
      });
      console.log('[call-extraction] saved extractionState to thread', threadId);
    }

    return {
      summary: `Extraction completed. Call displayExtraction to show it.`,
    };
  },
});
