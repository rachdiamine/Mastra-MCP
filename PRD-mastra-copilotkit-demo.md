# PRD: Mastra + CopilotKit Integration Demo

## Overview

Build a simple demo application that demonstrates how a Mastra AI agent can interact with a React frontend using CopilotKit. The agent will process user input, call a tool that returns predefined JSON, and then trigger a frontend action to display the results in the UI.

## Goals

1. **Learn the integration pattern** between Mastra (AI agent framework) and CopilotKit (React AI UI toolkit)
2. **Demonstrate agent-to-UI communication** using `useCopilotAction`
3. **Keep it simple** - no LLM calls for the extraction logic, just return predefined data

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         FRONTEND (React)                         │
│  ┌─────────────────┐    ┌─────────────────────────────────────┐ │
│  │  CopilotChat    │    │  Extraction Display Panel           │ │
│  │  (user input)   │    │  (renders JSON from agent)          │ │
│  └────────┬────────┘    └──────────────────▲──────────────────┘ │
│           │                                │                     │
│           │         useCopilotAction       │                     │
│           │         "displayExtraction"    │                     │
│           │                                │                     │
│  ┌────────▼────────────────────────────────┴──────────────────┐ │
│  │                    CopilotKit Provider                      │ │
│  │                    runtimeUrl="/copilot"                    │ │
│  └─────────────────────────────┬──────────────────────────────┘ │
└────────────────────────────────┼────────────────────────────────┘
                                 │ HTTP (AG-UI Protocol)
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                      BACKEND (Node.js + Hono)                    │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │                    /copilot endpoint                        ││
│  │                    (CopilotKit Runtime)                     ││
│  └──────────────────────────┬──────────────────────────────────┘│
│                             │                                    │
│  ┌──────────────────────────▼──────────────────────────────────┐│
│  │                    @ag-ui/mastra                            ││
│  │              getLocalAgents({ mastra })                     ││
│  └──────────────────────────┬──────────────────────────────────┘│
│                             │                                    │
│  ┌──────────────────────────▼──────────────────────────────────┐│
│  │                    Mastra Instance                          ││
│  │  ┌────────────────────────────────────────────────────────┐ ││
│  │  │              mockExtractorAgent                        │ ││
│  │  │  - Uses mock-extract-email tool                        │ ││
│  │  │  - Returns predefined JSON                             │ ││
│  │  │  - Calls displayExtraction action                      │ ││
│  │  └────────────────────────────────────────────────────────┘ ││
│  └─────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

## Key Concept: useCopilotAction

The `useCopilotAction` hook registers frontend functions that the agent can call. This is how the agent updates the UI:

```tsx
// Frontend registers an action
useCopilotAction({
  name: 'displayExtraction',
  description: 'Display extraction result in UI',
  parameters: [
    { name: 'extraction', type: 'object', required: true }
  ],
  handler: async ({ extraction }) => {
    setExtractionState(extraction); // Updates React state
    return 'Displayed in UI';
  },
});
```

```typescript
// Agent instructions tell it to call the action
instructions: `When extracting an email:
1. Use the mock-extract-email tool
2. Call displayExtraction with the result to update the UI`
```

## Technical Requirements

### Dependencies

**Backend:**
```json
{
  "@mastra/core": "^1.2.0",
  "@ag-ui/mastra": "^1.0.0",
  "@copilotkit/runtime": "^1.51.3",
  "@hono/node-server": "^1.19.9",
  "hono": "^4.11.8",
  "zod": "^3.x"
}
```

**Frontend:**
```json
{
  "@copilotkit/react-core": "^1.51.3",
  "@copilotkit/react-ui": "^1.51.3"
}
```

**IMPORTANT - Version Overrides:**
If using npm workspaces, add to root package.json:
```json
{
  "overrides": {
    "@ag-ui/client": "0.0.44",
    "@ag-ui/core": "0.0.44",
    "@ag-ui/encoder": "0.0.44",
    "@ag-ui/proto": "0.0.44"
  }
}
```

### Environment Variables

```env
ANTHROPIC_API_KEY=your-key-here
MASTRA_PORT=4111
```

## Implementation Details

### 1. Mock Extractor Agent (backend)

```typescript
import { Mastra } from '@mastra/core';
import { Agent } from '@mastra/core/agent';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

// Predefined extraction result (no LLM needed)
const MOCK_EXTRACTION_RESULT = {
  sender: { name: null, email: null, company: null },
  services_requested: { type_approval: true, pricing_request: true },
  target_markets: [
    { country: 'Nigeria', country_code: 'NG' },
    { country: 'Ghana', country_code: 'GH' },
  ],
  product: { type: '4G T-Box', brand: null, model: null },
  questions: ['Which countries require local testing?'],
  missing_fields: ['sender_contact', 'model_number'],
};

// Tool that returns mock data
const mockExtractEmailTool = createTool({
  id: 'mock-extract-email',
  description: 'Extract structured info from email text',
  inputSchema: z.object({
    emailContent: z.string(),
  }),
  outputSchema: z.object({
    extraction: z.any(),
  }),
  execute: async () => {
    return { extraction: MOCK_EXTRACTION_RESULT };
  },
});

// Agent that uses the tool and calls frontend action
const mockExtractorAgent = new Agent({
  id: 'mock-extractor',
  name: 'Mock Email Extractor',
  model: 'anthropic/claude-sonnet-4-20250514',
  instructions: `You are an email extraction assistant.

When a user provides email text:
1. Call startProcessing to show loading indicator
2. Use mock-extract-email tool to extract data
3. Call displayExtraction with the extraction result
4. Summarize what was extracted

IMPORTANT: You MUST call displayExtraction after extracting.`,
  tools: { mockExtractEmail: mockExtractEmailTool },
});

// Mastra instance
const mastra = new Mastra({
  agents: { mockExtractorAgent },
});
```

### 2. CopilotKit Server Endpoint (backend)

```typescript
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  CopilotRuntime,
  copilotRuntimeNodeHttpEndpoint,
  ExperimentalEmptyAdapter,
} from '@copilotkit/runtime';
import { getLocalAgents } from '@ag-ui/mastra';

const app = new Hono();

app.use('*', cors({ origin: '*' }));

app.all('/copilot', async (c) => {
  const agents = getLocalAgents({
    mastra,
    resourceId: 'demo-user',
  });

  const runtime = new CopilotRuntime({ agents });

  const handler = copilotRuntimeNodeHttpEndpoint({
    endpoint: '/copilot',
    runtime,
    serviceAdapter: new ExperimentalEmptyAdapter(),
  });

  // Convert Hono request to Web API Request
  const url = new URL(c.req.url);
  const body = c.req.method !== 'GET' ? await c.req.text() : undefined;
  const webRequest = new Request(url.toString(), {
    method: c.req.method,
    headers: Object.fromEntries(c.req.raw.headers),
    body,
  });

  const response = await handler(webRequest);
  return new Response(response.body, {
    status: response.status,
    headers: response.headers,
  });
});

serve({ fetch: app.fetch, port: 4111 });
```

### 3. Frontend Demo Page (React)

```tsx
import { useState } from 'react';
import { CopilotKit, useCopilotAction } from '@copilotkit/react-core';
import { CopilotChat } from '@copilotkit/react-ui';
import '@copilotkit/react-ui/styles.css';

function DemoContent() {
  const [extraction, setExtraction] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Action: Show loading state
  useCopilotAction({
    name: 'startProcessing',
    description: 'Show loading indicator',
    parameters: [],
    handler: async () => {
      setIsProcessing(true);
      return 'Loading started';
    },
  });

  // Action: Display extraction result
  useCopilotAction({
    name: 'displayExtraction',
    description: 'Display extraction in UI panel',
    parameters: [
      { name: 'extraction', type: 'object', required: true },
    ],
    handler: async ({ extraction: data }) => {
      setExtraction(data);
      setIsProcessing(false);
      return 'Displayed in UI';
    },
  });

  // Action: Clear extraction
  useCopilotAction({
    name: 'clearExtraction',
    description: 'Clear the extraction panel',
    parameters: [],
    handler: async () => {
      setExtraction(null);
      return 'Cleared';
    },
  });

  return (
    <div style={{ display: 'flex', gap: '1rem', height: '80vh' }}>
      {/* Chat Panel */}
      <div style={{ flex: 1 }}>
        <CopilotChat
          labels={{
            title: 'Email Extractor',
            initial: 'Paste an email and I\'ll extract the data.',
          }}
        />
      </div>

      {/* Extraction Panel */}
      <div style={{ flex: 1, padding: '1rem', background: '#f5f5f5' }}>
        <h2>Extraction Result</h2>
        {isProcessing && <p>Extracting...</p>}
        {!extraction && !isProcessing && <p>No extraction yet.</p>}
        {extraction && <pre>{JSON.stringify(extraction, null, 2)}</pre>}
      </div>
    </div>
  );
}

export function CopilotDemoPage() {
  return (
    <CopilotKit
      runtimeUrl="http://localhost:4111/copilot"
      agent="mockExtractorAgent"
    >
      <DemoContent />
    </CopilotKit>
  );
}
```

## User Flow

1. User opens the demo page
2. User types: "Extract this email: Hi, we need type approval for our 4G product in Nigeria and Ghana..."
3. Agent receives the message
4. Agent calls `startProcessing` action → UI shows loading spinner
5. Agent uses `mock-extract-email` tool → Gets predefined JSON
6. Agent calls `displayExtraction({ extraction: result })` → UI renders the data
7. Agent responds with a summary: "I've extracted the email. Found 2 target markets..."

## File Structure

```
project/
├── backend/
│   ├── src/
│   │   ├── server.ts          # Hono + CopilotKit endpoint
│   │   └── agents/
│   │       └── mock-extractor.ts
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   └── pages/
│   │       └── CopilotDemoPage.tsx
│   └── package.json
└── package.json               # (optional) workspace root
```

## Known Issues & Solutions

### 1. @ag-ui Version Mismatch
**Problem:** Zod validation error `{ "delta": "Required" }`
**Solution:** Add version overrides in package.json (see Dependencies section)

### 2. Monorepo Module Resolution
**Problem:** `Cannot find package '@mastra/core'` when running from workspace
**Solution:** Either install all dependencies at root level, or run the server from a directory where node_modules contains all required packages

### 3. CORS Issues
**Problem:** Frontend can't reach backend
**Solution:** Enable CORS with `origin: '*'` on the Hono server

## Testing

1. Start backend: `npx tsx backend/src/server.ts`
2. Start frontend: `npm run dev` (Vite)
3. Open http://localhost:5173
4. Type: "Extract this: We need approval for 4G device in Nigeria"
5. Verify:
   - Loading indicator appears
   - JSON renders in right panel
   - Agent provides summary

## Next Steps (After Demo Works)

1. Replace mock tool with real LLM extraction
2. Add more frontend actions (edit extraction, save to database)
3. Add memory/persistence with Mastra storage
4. Integrate with Mastra Studio for debugging
