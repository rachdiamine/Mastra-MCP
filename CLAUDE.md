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

Use `resolveDataPath()` from `lib/data-path.ts` — it handles all environments:

```ts
import { resolveDataPath } from '../lib/data-path.js';
const filePath = resolveDataPath('classification-map.json');
const dirPath = resolveDataPath('rules');
```

The resolver tries three locations in order:
1. `../../../data/` — source mode (`mastra dev`, unbundled)
2. `../../data/` — bundled local (`mastra start`, 2 levels up from `.mastra/output/`)
3. `./data/` — bundled cloud (`mastra build` copies `src/mastra/public/*` → `.mastra/output/`)

### Deploying data files to Mastra Cloud

Data files must be duplicated in `src/mastra/public/data/` (in addition to `backend/data/`).
`mastra build` copies `src/mastra/public/*` into `.mastra/output/` (flattened, without the `public/` wrapper).
Keep both copies in sync — the source `data/` is used in dev, `public/data/` is deployed.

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
