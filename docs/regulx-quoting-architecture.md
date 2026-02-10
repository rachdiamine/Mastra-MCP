# RegulX Agentic Quoting Workflow — Architecture Design

## Overview

This document describes the architecture for an AI-powered quoting system for RegulX (Realtime International), a telecom certification consultancy. The system processes customer inquiries from Zoho Desk tickets, determines what items to quote, validates regulatory requirements, and produces quotes with expert-level advisories — all with human-in-the-loop confirmation.

The system is built with **Mastra** as the workflow framework and follows an incremental, learn-as-you-go approach to agentic systems.

---

## Current Workflow

The base workflow is a linear Mastra chain:

```typescript
import { createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import { reduceTicketStep } from '../steps/reduce-ticket.js';
import { classifyTicketStep } from '../steps/classify-ticket.js';
import { extractTicketStep } from '../steps/extract-ticket.js';
import { createQuoteStep } from '../steps/create-quote.js';

export const ticketProcessingWorkflow = createWorkflow({
  id: 'ticket-processing',
  inputSchema: z.object({
    rawPayload: z.any(),
  }),
  outputSchema: z.object({
    reducedTicket: z.any(),
    classification: z.any(),
    extraction: z.any(),
    quote: z.any(),
  }),
})
  .then(reduceTicketStep)
  .then(classifyTicketStep)
  .then(extractTicketStep)
  .then(createQuoteStep)
  .commit();
```

### Steps

| Step | Type | Description |
|------|------|-------------|
| `reduceTicketStep` | Pure function | Cleans and normalizes raw Zoho Desk webhook payload |
| `classifyTicketStep` | LLM | Classifies the inquiry type |
| `extractTicketStep` | LLM | Extracts structured quote information from ticket |
| `createQuoteStep` | HITL | Human confirms items, pricing, and generates final quote |

---

## Target Architecture

The workflow expands to include intelligence between extraction and the HITL screen:

```
receive ticket (webhook)
    ↓
reduce ticket (pure function)
    ↓
classify (LLM)
    ↓
extract (LLM)
    ↓
normalize (code — alias lookup)
    ↓
match items (code — pricing rules via rule engine)
    ↓
validate (code — validation rules via rule engine)
    ↓
HITL screen (human confirms/corrects + teaches the system)
    ↓
generate quote
```

### Design Principle: LLM reads, code reasons, human decides

| Layer | Tool | Why |
|-------|------|-----|
| Understanding the inquiry | LLM | Natural language, ambiguous, messy |
| Normalizing terminology | Code (lookup table) | Deterministic, auditable |
| Evaluating rules against data | Code (rule engine) | Deterministic, auditable, fast |
| Presenting results to human | UI | Confidence levels, advisories, overrides |

---

## Item Matching — The Three-Filter Funnel

The core intelligence for guessing what item to sell is a cascade of three filters:

### Filter 1 — Scheme + Deliverable (deterministic lookup)

A straightforward catalog query. "Renew + Certificate + Iraq" cuts the item catalog to a manageable subset. No intelligence needed, just good data modeling.

Inputs: `scheme` (new, renew, update), `deliverable` (certificate, import permit, company registration), `country`

### Filter 2 — Country Rules Engine (structured rules)

Country-specific rules that determine item variants based on device characteristics. These rules are finite, maintainable by consultants, and deterministic once known. When rules exist, they narrow candidates. When no rules exist, the system treats the quote as configuration-independent.

Example: Tunisia radio pricing depends on whether the device uses encryption technologies (WiFi, WWAN) or not.

### Filter 3 — LLM-Assisted Ranking (ambiguity only)

Only invoked when filters 1 and 2 leave genuine ambiguity (e.g., vague customer email, device straddling two categories). The LLM interprets the customer's language against remaining candidates and ranks them by likelihood.

**Expected distribution:** Deterministic logic handles ~70%, structured rules handle ~20%, LLM deals with the genuinely hard ~10%.

---

## Two Types of Rules

### Pricing Rules

Answer: "Which item do I sell and at what price?"

Example: WiFi device in Tunisia → encryption item → price X. Bluetooth-only device → non-encryption item → price Y.

### Validation Rules

Answer: "Should I even quote this, and what should I warn the customer about?"

Example: Device claims 4G but only supports B1 → red flag → consultant must warn customer.

**Validation rules protect reputation.** A pricing mistake is fixable. Quoting something that will be rejected makes you look like a non-knowledgeable consultant.

---

## Three Rule Outcomes

Rule evaluation produces three possible outcomes, not two:

| Outcome | Meaning | Action |
|---------|---------|--------|
| **Pass** | Everything checks out | Proceed normally |
| **Blocker** | Quote cannot be done | Flag to consultant, do not proceed |
| **Conditional** | Quote is valid but includes a caveat | Attach advisory message to the quote |

### Conditional Quotes

When information is missing but doesn't influence the price, the system generates a conditional quote with expert advisories. Example:

> **Conditions & Requirements:**
> - LTE approval in Tunisia requires support for both B1 and B20. Single-band approval is not accepted.
> - Device must comply with INNORPI encryption declaration requirements for WiFi.

This positions RegulX as the expert who anticipates problems, not a broker who just fills in prices.

### Rule Model with Missing Data Handling

```yaml
- id: "tn-4g-bands"
  when: { technology: "lte" }
  check: "must_include_all_bands: [B1, B20]"
  on_match_fail: "blocker"
  on_data_missing: "conditional"
  customer_message: >
    4G certification in Tunisia requires support for both B1 and B20.
    Single-band devices are not eligible for approval.
```

Engine logic:
1. Do I have the data to evaluate this rule?
   - **Yes, and it passes** → nothing to report
   - **Yes, and it fails** → blocker, flag to consultant
   - **No** → check `on_data_missing` → if `conditional`, attach `customer_message` to the quote

---

## Normalization Layer

### Problem

Customer emails use varied terminology: "LTE", "4G", "802.11abgn", "WiFi", "WLAN", "Bluetoth" (typo). The rule engine needs canonical terms.

### Solution — Normalize After Extraction

Let the extraction LLM output whatever it naturally understands. Then run a normalization step using a strict alias lookup table:

```yaml
technology_aliases:
  wifi:
    canonical: wifi
    aliases: [wifi, wi-fi, wlan, 802.11, 802.11abgn, 802.11ac, 802.11ax, wifi5, wifi6, wifi6e, wifi7]
    variants:
      wifi_6ghz: [wifi6e, 802.11ax_6ghz, 6e]
      wifi_5ghz: [wifi5, wifi6, 802.11ac, 802.11ax]
  lte:
    canonical: lte
    aliases: [lte, 4g, lte-a, lte_advanced, 4g_lte]
    properties:
      bands: [B1, B2, B3, B5, B7, B8, B20, B28, B38, B40, B41]
  5g_nr:
    canonical: 5g_nr
    aliases: [5g, 5g_nr, nr, 5g_nsa, 5g_sa]
  bluetooth:
    canonical: bluetooth
    aliases: [bluetooth, bt, ble, bt5, bluetooth_le]
  zigbee:
    canonical: zigbee
    aliases: [zigbee, 802.15.4]
  nfc:
    canonical: nfc
    aliases: [nfc, near_field]
```

### Why NOT Fuzzy Matching

In this domain, a false positive is dangerous:
- "NB-IoT" fuzzy-matches to "NFC" → completely different regulatory path
- "WLAN" fuzzy-matches to "WAN" → wrong quote

**Use generous aliases with strict matching.** Every variation seen in real emails goes into the alias table explicitly. Unrecognized terms go to an "unrecognized" bucket for human classification on the HITL screen.

Fuzzy matching is acceptable only as a **UI suggestion** to the human: "Unrecognized: 'Bluetoth' — did you mean **Bluetooth**?" The human confirms, the alias gets added.

---

## Knowledge Building — Learning From Every Quote

### Core Principle

**The operational workflow and the knowledge-building workflow are the same activity.** Consultants should never have two modes — "process quotes" and "maintain rules." Every quote processed is an opportunity to teach the system.

### Teaching Affordances Per Screen

| Context | What happens |
|---------|-------------|
| **Unrecognized term** | Consultant maps it to existing canonical term or declares new one — inline, one click |
| **Wrong item suggested** | Consultant changes item; system asks "Should this apply to all similar inquiries for this country?" |
| **Missing advisory** | Consultant types natural language rule right on the quote screen; LLM structures it |
| **False alarm advisory** | Consultant dismisses and optionally says why; feedback refines or deactivates the rule |

### Override Policy — Don't Block, Require Explanation

**Do NOT require rule approval before processing a quote.** This creates deadlock: quote is urgent → consultant can't proceed → customer waits → consultant resents the system.

**Instead:**
- Allow the override immediately
- Require the consultant to say why (short natural language, 10 seconds)
- This creates a **pending rule** that goes into a moderator review queue
- The quote goes out immediately
- The moderator reviews async (daily/weekly)

### Moderator Actions on Pending Rules

| Action | Effect |
|--------|--------|
| **Approve** | Rule goes live, all future quotes benefit |
| **Refine** | Edit scope/conditions, then approve |
| **Reject** | One-off exception, override stays on that quote but doesn't propagate |

### Three Governance Tiers

| Tier | Example | Approval |
|------|---------|----------|
| **Tier 1 — Aliases** | "Bluetoth" means Bluetooth | Auto-approved, no moderator needed |
| **Tier 2 — Pricing rules** | "This should be encryption category" | Moderator queue, applied immediately to current quote |
| **Tier 3 — Validation rules** | "This country doesn't allow module approval" | Moderator review required before going live |

### HITL Output Bundle

The HITL frontend sends back both the quote and knowledge updates:

```json
{
  "quote": { "...final confirmed quote..." },
  "knowledge_updates": [
    { "type": "alias", "raw": "Wi-SUN", "maps_to": "mesh_protocol", "confirmed": true },
    { "type": "validation_rule", "country": "egypt", "rule": "...", "source": "consultant note" },
    { "type": "pricing_override", "country": "iraq", "item": "...", "reason": "..." }
  ]
}
```

---

## LLM-Powered Rule Ingestion Engine

### Responsibility

Take unstructured consultant input → produce structured rule proposal → get confirmation. Single shared service, multiple entry points.

### Input Surfaces

```
Quote HITL screen (override) ──→
Moderator review              ──→  Rules Ingestion Engine (LLM)  ──→  Proposed rule  ──→  Confirm  ──→  Rules store
Consultant chat/form          ──→
Bulk import                   ──→
```

### What the LLM Needs as Context

For each call:
- **Consultant's natural language** — the raw input
- **Current country rules** — to avoid duplicates or contradictions
- **Current schema definition** — what fields exist, what values are valid
- **Quote context** (if from an override) — what the system suggested, what the consultant changed

### Output

```yaml
proposed_rule:
  type: pricing | validation | alias
  country: tunisia
  trigger: { technology: "lte", approval_type: "module" }
  outcome: blocker
  message: "Module-level approval not available in Tunisia"
  confidence: high
  source: "consultant override on quote Q-2025-0847"
```

Plus a human-readable interpretation:

> I understood this as: "When a device in Tunisia is submitted for module-level approval, block the quote. This applies to all device types and all technologies." Is that correct?

### Schema Evolution

When a consultant says something that doesn't fit the current schema (e.g., "In Egypt, approval is valid for 3 years"), the engine flags it:

> This rule refers to a concept (approval validity period) that isn't currently in the system. Options:
> 1. Add as free-text advisory for now (no structured evaluation)
> 2. Request schema extension (moderator/developer review)

Schema grows organically from real needs, not upfront design.

---

## Rule Engine — Implementation

### Recommended: json-rules-engine (TypeScript)

The most popular, well-maintained TypeScript rule engine. Rules are plain JSON — which means the LLM can generate them directly.

```json
{
  "conditions": {
    "all": [
      { "fact": "technology", "operator": "contains", "value": "lte" },
      { "fact": "country", "operator": "equal", "value": "tunisia" }
    ]
  },
  "event": {
    "type": "validation",
    "params": {
      "severity": "conditional",
      "message": "4G requires both B1 and B20"
    }
  }
}
```

### Why json-rules-engine Fits

| Need | Feature |
|------|---------|
| Pricing rules | Rules with `item_category` event |
| Validation rules | Rules with `blocker`/`conditional` event |
| Missing data handling | Custom fact that checks field presence |
| Rule priority | Built-in priority field |
| LLM rule generation | Output IS the JSON the engine consumes |
| Schema evolution | Custom operators added as needed |
| Conflict resolution | Priority + specificity (more specific rule wins) |

### The Key Advantage

The LLM rule ingestion engine outputs json-rules-engine JSON directly. No translation layer:

```
Consultant says something
    ↓
LLM generates json-rules-engine rule JSON
    ↓
Consultant confirms
    ↓
Rule stored as-is, no transformation needed
    ↓
Engine evaluates directly
```

### Alternatives Considered

| Engine | Pros | Cons for this use case |
|--------|------|----------------------|
| **json-rules-engine** | JSON rules, custom operators, priority, events | Best fit overall |
| **GoRules zen-engine** | Decision tables (spreadsheet-like), visual editor | More enterprise overhead, extra dependency |
| **json-logic-js** | Simple, portable expression evaluator | No engine behavior — you'd build priority/conflict/outcomes yourself |

### Important: Wrap It

Don't let the engine API leak into workflow code. Use a thin abstraction:

```typescript
interface RuleResult {
  item_candidates: ItemMatch[];
  blockers: Advisory[];
  conditionals: Advisory[];
  unresolved: UnresolvedFact[];
}

function evaluateQuote(
  deviceProfile: DeviceProfile,
  country: string,
  scheme: string
): RuleResult
```

The workflow calls this interface. Inside, it uses json-rules-engine. If you ever need to switch engines or add a decision table layer, you change internals without touching the workflow.

---

## What NOT to Build

### Knowledge Graph

Not needed for this use case. Your queries are predictable and always follow the same shape: given (country, scheme, deliverable, device characteristics) → what items can I sell? That's a lookup with conditional logic, not a graph traversal. A knowledge graph adds operational overhead (graph DB, query language, ontology) without solving the actual problem.

Revisit if: you have hundreds of countries with mutual recognition relationships, or consultants regularly need cross-cutting queries spanning multiple countries.

### Complex BRMS (Drools-style)

Your fact base is small (one device, one country, one scheme per evaluation). You don't need Rete algorithm, working memory management, or complex event processing. A simple loop through rules is fine.

### Upfront Exhaustive Schema

Don't try to anticipate every possible rule dimension today. Start with what you know matters, let the consultants' natural language drive schema evolution.

---

## Incremental Build Path

| Phase | What to Build | Value Added |
|-------|--------------|-------------|
| **1. Now** | Match-items step as pure deterministic lookup (scheme + deliverable only). HITL shows all matching items. | Filters catalog, reduces manual search |
| **2. Next** | Country rule files (JSON/YAML) for top 5-10 countries. json-rules-engine evaluates pricing + validation rules. | Automates item selection and adds expert advisories |
| **3. Then** | Normalization layer with alias table. Unrecognized terms flagged to HITL. | Handles messy input reliably |
| **4. Then** | LLM rule ingestion engine. Consultants teach the system from the quote screen. | Knowledge capture without separate admin workflow |
| **5. Then** | Moderator review queue with governance tiers. | Quality control on knowledge base |
| **6. Later** | LLM fallback for ambiguous item matching (the hard 10%). | Handles edge cases |
| **7. Later** | Corrections loop — assess if human corrections should auto-generate rule proposals. | System becomes increasingly autonomous |

---

## Country Rule File Structure

Example for Tunisia:

```yaml
tunisia:
  authority: INNORPI

  pricing_rules:
    radio:
      encryption_technologies: [wifi, wwan, lte, 5g_nr]
      rules:
        - match: { uses_encryption: true }
          item_category: "radio_encryption"
        - match: { uses_encryption: false }
          item_category: "radio_no_encryption"

  validation_rules:
    - id: "tn-4g-bands"
      when: { technology: "lte" }
      check: "must_include_all_bands: [B1, B20]"
      on_match_fail: "blocker"
      on_data_missing: "conditional"
      customer_message: >
        4G certification in Tunisia requires support for both B1 and B20.
        Single-band devices are not eligible for approval.

    - id: "tn-module-not-allowed"
      when: { approval_type: "module" }
      on_match_fail: "blocker"
      on_data_missing: "blocker"
      customer_message: >
        Module-level approval is not available in Tunisia.
        Only full device certification is accepted.
```

---

## Summary

The system is a **domain-specific expert system with LLM-powered knowledge acquisition**:

- **Rule execution** is a solved problem — use json-rules-engine with structured JSON rules
- **Rule authoring** is the innovation — LLM translates consultant natural language into structured rules
- **Knowledge grows from daily work** — every quote processed is an opportunity to teach the system
- **The HITL screen is the command center** — consultants confirm quotes AND build knowledge in the same gesture
- **Keep the data boring so the workflow can be smart** — JSON files, alias tables, deterministic evaluation
