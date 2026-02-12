# Claude Code Project Notes

## Platform

- **OS**: Windows 11
- **Shell**: Use Windows-compatible commands (no `bash`-only syntax). Use `&&` for chaining, backslashes in native paths.
- **Node**: ESM modules (`"type": "module"` in package.json)

## Mastra Bundling & Data File Paths

Mastra bundles all source files into a single `.mastra/output/index.mjs`. This means:

- `__dirname` at runtime points to `.mastra/output/`, NOT the original source directory.
- `process.cwd()` points to `src/mastra/public/`, NOT the backend root.
- **Neither can be used directly** to resolve paths to `backend/data/`.

### Pattern for loading data files

Use the try-source-then-bundled pattern (same as `rule-engine.ts`, `normalizer.ts`, `pricelist.ts`, `customers.ts`):

```ts
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadMyData(): MyType {
  // Source location: src/mastra/lib/ -> ../../../data/ = backend/data/
  const srcPath = resolve(__dirname, '../../../data/my-file.json');
  if (existsSync(srcPath)) return JSON.parse(readFileSync(srcPath, 'utf-8'));
  // Bundled location: .mastra/output/ -> ../../data/ = backend/data/
  return JSON.parse(readFileSync(resolve(__dirname, '../../data/my-file.json'), 'utf-8'));
}
```

**Adjust the `../` count based on the source file's depth:**
- From `src/mastra/lib/*.ts` -> `../../../data/` (3 levels up)
- From `src/mastra/steps/*.ts` -> `../../../data/` (3 levels up)
- From `src/mastra/routes/*.ts` -> `../../../data/` (3 levels up)
- Bundled always: `../../data/` (2 levels up from `.mastra/output/`)

### Data directory structure

```
backend/
  data/
    aliases/          # Lexicon aliases (normalizer)
    itemlist/         # Pricelist CSVs, contacts CSV
    rules/            # Country-specific pricing/validation rules (JSON)
    sample/           # Sample webhook payloads for testing
    classification-map.json   # AI type -> Zoho Desk classification picklist
    country-codes.txt         # ISO 3166-1 alpha-2 codes (all countries)
```

## Zoho Integration

### Two APIs, shared OAuth token

- **Zoho Books** (`lib/zoho.ts`): Estimates, customers, items
- **Zoho Desk** (`lib/zoho-desk.ts`): Ticket comments, field updates

Both share the same OAuth refresh token (via `getAccessToken()` exported from `zoho.ts`). The refresh token must include scopes for both APIs.

### Required env vars

```
ZOHO_CLIENT_ID=
ZOHO_CLIENT_SECRET=
ZOHO_REFRESH_TOKEN=          # Must include both Books and Desk scopes
ZOHO_BOOKS_ORGANIZATION_ID=
ZOHO_DESK_ORGANIZATION_ID=
ZOHO_ACCOUNTS_URL=https://accounts.zoho.com   # optional
ZOHO_DESK_API_BASE=https://desk.zoho.com       # optional
```

## Workflow Architecture

Steps communicate via shared state (`setState`/`state`). Each step returns only its own output; shared data flows through the state bus.

```
reduce -> output: { reducedTicket }    setState: { reducedTicket }
classify -> output: { classification } setState: { classification }
extract -> output: { extraction }      setState: { extraction }
create-quote -> suspends for review    setState: { deviceContext }
```
