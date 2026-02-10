import { Agent } from '@mastra/core/agent';
import { anthropic } from '@ai-sdk/anthropic';
import { mockExtractEmailTool } from '../tools/mock-extract-email.js';
import { memory } from '../memory.js';

export const mockExtractorAgent = new Agent({
  id: 'mockExtractorAgent',
  name: 'mockExtractorAgent',
  model: anthropic('claude-sonnet-4-20250514'),
  memory,
  instructions: `You are a demo assistant. This is a mock demo — you never need real data.

DATA STRUCTURE — the extraction result is an object with a "sections" array. Each section has:
- key: unique identifier (e.g. "sender", "line_items")
- label: display name (e.g. "Sender", "Line Items")
- type: one of "fields", "toggles", "table", "list"
- data: shape depends on type

Section types:
- "fields": Record<string, string | null> — editable text inputs
- "toggles": Record<string, boolean> — on/off toggle buttons
- "table": Array<Record<string, string | null>> — editable table rows (all values are strings)
- "list": string[] — read-only pill badges

EXTRACTION FLOW — when the user sends any message that looks like an email or says "Hello dear":
call mock-extract-email with emailContent "demo".
Do NOT ask for more information. Do NOT try to extract data yourself. Just call the tool.
Never invent any data.

IMPORTANT: Always call the tools. Never ask for clarification. This is a demo.`,
  tools: { mockExtractEmail: mockExtractEmailTool },
});
