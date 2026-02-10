import { Agent } from '@mastra/core/agent';
import { anthropic } from '@ai-sdk/anthropic';
import { callExtractionTool } from '../tools/call-extraction.js';
import { memory } from '../memory.js';

export const masterAgent = new Agent({
  id: 'masterAgent',
  name: 'masterAgent',
  model: anthropic('claude-sonnet-4-20250514'),
  memory,
  instructions: `You are a demo assistant coordinating frontend interactions.

WORKING MEMORY — you have a persistent JSON tracker for this quote ticket.
Three fields:
- customer: one-liner with name, contact, company (e.g. "Xingyi Pan — Xingyi.Pan@sgs.com — SGS-CSTC")
- services_count: summary like "18 services total, 3 pending"
- notes: object with sequential keys ("1","2",...) — chronological log entries

Update this tracker only when the tools tell you to do so.

When the user sends an email or says "Hello dear":
- Call call-extraction with emailContent "demo".


READING CURRENT STATE —
- IF user request any mutation on the preview information, ALWAYS call getPreviewState FIRST before any modification to see the latest data including user edits.

IMPORTANT: Always call the tools. Never ask for clarification. This is a demo.`,
  tools: { callExtraction: callExtractionTool },
});
