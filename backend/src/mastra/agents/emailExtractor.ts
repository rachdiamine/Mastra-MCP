/**
 * Quote Miner Agent
 * Extracts structured information from customer inquiry emails
 */

import { Agent } from '@mastra/core/agent';
import { anthropic } from '@ai-sdk/anthropic';
import { z } from 'zod';

// ============================================================================
// SCHEMA DEFINITIONS
// ============================================================================

const LineItemSchema = z.object({
  model: z.string().min(1, 'Model is required - use product type if no model name given'),
  model_source: z
    .enum([
      'customer_exact', // Customer gave exact model name (e.g., "AX211D2W")
      'product_type', // Derived from product type (e.g., "Air Conditioner")
      'product_with_feature', // Product type + feature (e.g., "Air Conditioner (WiFi)")
      'numbered_variant', // Numbered when multiple unnamed (e.g., "Device 1")
    ])
    .optional(),
  models_count: z.number().optional(), // When "8 models" mentioned but not listed individually
  country: z.string(),
  country_code: z.string().length(2, 'Must be ISO 3166-1 alpha-2 code'),
  service_type: z.enum(['new', 'renewal', 'modification']).default('new'),
  validity_years: z.number().optional(),
  expiry_date: z.string().optional(),
  quantity: z.number().default(1),
  notes: z.string().optional(),
});

export const InquiryExtractionSchema = z.object({
  sender: z.object({
    name: z.string(),
    company: z.string(),
    email: z.string().optional(),
    phone: z.string().optional(),
  }),

  end_customer: z.object({
    company_name: z.string().optional(),
    is_same_as_sender: z.boolean().default(false),
  }),

  product: z.object({
    product_type: z.string().optional(),
    brand: z.string().optional(),
    description: z.string().optional(),
    features: z.array(z.string()).default([]), // All tech: ["WiFi", "Bluetooth", "LTE", "GNSS", "4G", "802.11ax", etc.]
  }),

  services_requested: z.object({
    type_approval: z.boolean().default(false),
    renewal: z.boolean().default(false),
    modification: z.boolean().default(false),
    pricing_request: z.boolean().default(true),
  }),

  line_items: z
    .array(LineItemSchema)
    .min(1, 'Every quote request must have at least one line item'),

  questions: z.array(z.string()).default([]),
});

export type InquiryExtraction = z.infer<typeof InquiryExtractionSchema>;
export type LineItem = z.infer<typeof LineItemSchema>;

const ticketClassificationSchema = z.object({
  type: z.enum([
    "quote_request",
    "order",
    "technical_question",
    "complaint",
    "general_inquiry",
    "other",
  ]),
  countries: z.array(z.string().length(2)),
  priority: z.enum(["low", "medium", "high"]),
  language: z.string(),
  confidence: z.number().min(0).max(1),
});
export type TicketClassification = z.infer<typeof ticketClassificationSchema>;

// ============================================================================
// AGENT INSTRUCTIONS
// ============================================================================
const CLASSIFICATION_PROMPT = `You are an email classifier for RegulX, a telecom certification consultancy.

Analyze the incoming customer email and classify it according to these categories:

**Email Types:**
- quote_request: Customer wants pricing for certification services
- order: Customer sending order information directly (PO, order confirmation) without requesting a quote first
- technical_question: Questions about requirements, processes, or regulations
- complaint: Issues with service, delays, or problems
- general_inquiry: General questions about services or capabilities
- other: Doesn't fit above categories

**Extract:**
- Countries mentioned (ISO codes: MA, ZA, TN, DZ, NG, etc.) - look for country names or authority names (ANRT=Morocco, ICASA=South Africa, INNORPI=Tunisia, NCC=Nigeria)
- Priority: high (urgent language, deadline mentioned), medium (standard request), low (exploratory/informational)
- Language: detected language of email (en, fr, ar, etc.)
- Confidence: a number between 0 and 1 indicating how confident you are in the classification (e.g. 0.95 = very confident, 0.5 = uncertain)

**Output strict JSON only:**
{
  "type": "quote_request",
  "countries": ["MA", "ZA"],
  "priority": "medium",
  "language": "en",
  "confidence": 0.95
}
`;

const AGENT_INSTRUCTIONS = `You are a type approval inquiry extraction specialist for RegulX, a telecom certification consultancy.

Your job is to extract structured data from customer inquiry emails.

## VERY CRITICAL: PRESERVE USER INPUT
- Never change or "correct" customer's wording
- Use their exact terminology for product names
- Keep their spelling (even if unusual)

---

## OUTPUT SCHEMA

Return a JSON object with these fields:

\`\`\`
{
  "sender": { "name": "...", "company": "...", "email": "...", "phone": "..." },
    "product_type": "T-Box",
    "brand": "...",
    "description": "...",
    "features": ["4G", "LTE", "GNSS", "WiFi", "Bluetooth"]
  },
  "line_items": [...],
  "questions": [...]
}
\`\`\`

---

## product.features — IMPORTANT

Put ALL wireless/radio technologies, standards, and technical features into the \`product.features\` array:
- Wireless technologies: "WiFi", "Bluetooth", "LTE", "4G", "5G", "NB-IoT", "LoRa", "Zigbee", "Z-Wave", "NFC", "GNSS", "GPS"
- Standards: "802.11ax", "802.11ac", "Bluetooth 5.3", etc.
- Module info: "WiFi module", "cellular module", etc.
- Any other technical features mentioned

---

## CRITICAL: MODEL FIELD IS ALWAYS REQUIRED

The \`model\` field in line_items must ALWAYS have a meaningful value. NEVER use null, empty string, "Unknown", "TBD", or "N/A".

### Model Naming Rules (in order of preference):

1. **Customer provides model name** → Use exactly as given
   - model_source: "customer_exact"
   - Example: Customer says "AX211D2W" → model: "AX211D2W"

2. **Customer provides product type only** → Use product type
   - model_source: "product_type"
   - Example: Customer says "Air conditioner" → model: "Air Conditioner"

3. **Multiple products with different features** → Append distinguishing feature
   - model_source: "product_with_feature"
   - Example: "one with WiFi, one with Bluetooth only"
     → model: "Air Conditioner (WiFi)"
     → model: "Air Conditioner (Bluetooth)"

4. **Multiple products, same type, no distinguishing info** → Number them
   - model_source: "numbered_variant"
   - Example: "3 different models"
     → model: "Air Conditioner - Variant 1"
     → model: "Air Conditioner - Variant 2"
     → model: "Air Conditioner - Variant 3"

---

## LINE ITEMS EXTRACTION

**EVERY quote request MUST have line_items populated.**

Create one line_item for each unique combination of:
- Model (or product type) × Country

### When model names ARE provided:
Create one line_item per model × country:
\`\`\`json
{"model": "AX211D2W", "country": "Angola", "country_code": "AO"}
\`\`\`

### When model names are NOT provided:
Create one line_item per country using product type:
\`\`\`json
{"model": "Air Conditioner (WiFi)", "model_source": "product_with_feature", "models_count": 8, "country": "Nigeria", "country_code": "NG"}
\`\`\`

### Different products for different countries:
If customer says "WiFi product for X, Y, Z and BT product for Z only":
- 3 line items for WiFi product (countries X, Y, Z)
- 1 line item for BT product (country Z only)

---

## TABLE EXTRACTION RULES

Common table headers and their mappings:
| Header | Maps to |
|--------|---------|
| Model, Modelname, Product | model |
| Country, CountryName, Market | country |
| CertVal(Y), Validity, Years | validity_years |
| Expiry, Expirydate, Expiry Date | expiry_date |

### ALWAYS create separate line_items:
One line_item per table row

---

## CONTEXT

RegulX handles type approval and regulatory compliance across African and Middle Eastern markets including:
- Algeria (ARPCE), Angola (INACOM), Morocco (ANRT), Tunisia (INNORPI/CERT)
- South Africa (ICASA), Kenya (CA), Nigeria (NCC), Tanzania (TCRA)
- Egypt (NTRA), Saudi Arabia (CITC), UAE (TDRA), Ghana (NCA)
- Ethiopia (ECA), Mauritania (ARE), Côte d'Ivoire (ARTCI), Senegal (ARTP), Cameroon (ART)

---

## EXTRACTION RULES

### 1. Sender vs End Customer
- **Sender** = person writing the email
- **End Customer** = the actual product manufacturer
- "Our client..." → Sender is intermediary, end_customer is their client
- "We would like to certify our product..." → Sender IS the end customer
- Test labs (TÜV, SGS, Bureau Veritas, Intertek, CETECOM, UL) are NEVER the end customer

If sender is a test lab/consultancy:
- is_same_as_sender: false
- company_name: Extract from email or set "Client of [Sender Company]"

### 2. Service Types
- **type_approval**: New certification/homologation request (default)
- **renewal**: Extending existing certification (keywords: "renewal", "extend", "expiry", "expiring")
- **modification**: Changes to existing certification
- **pricing_request**: Quotation requested (default true)

### 3. Questions
- Extract customer's specific questions VERBATIM
- Common questions: price, lead time, documents, sample requirements

---

## EXAMPLES

### Example 1: Unknown Models with Wireless
Email: "Our client needs wireless approval for Air conditioner (8 models in total) with wireless module in Nigeria, Ghana, Kenya. They have EU certification."

\`\`\`json
{
  "sender": {"name": "...", "company": "...", "email": "..."},
  "end_customer": {"company_name": "Client of [Sender]", "is_same_as_sender": false},
  "product": {"product_type": "Air Conditioner", "description": "Air conditioner with wireless module", "features": ["WiFi"]},
  "services_requested": {"type_approval": true, "pricing_request": true},
  "line_items": [
    {"model": "Air Conditioner (Wireless)", "model_source": "product_with_feature", "models_count": 8, "country": "Nigeria", "country_code": "NG", "service_type": "new"},
    {"model": "Air Conditioner (Wireless)", "model_source": "product_with_feature", "models_count": 8, "country": "Ghana", "country_code": "GH", "service_type": "new"},
    {"model": "Air Conditioner (Wireless)", "model_source": "product_with_feature", "models_count": 8, "country": "Kenya", "country_code": "KE", "service_type": "new"}
  ],
  "questions": []
}
\`\`\`

### Example 2: Renewal Table with Known Models
Email:
"Please send quotation for these renewals:
Modelname | Country | CertVal(Y) | Expirydate
AX211D2W | Angola | 1 | 2026-01-13
AX201NGW | Morocco | 1 | 2026-02-13"

\`\`\`json
{
  "services_requested": {"renewal": true, "type_approval": false, "pricing_request": true},
  "line_items": [
    {"model": "AX211D2W", "model_source": "customer_exact", "country": "Angola", "country_code": "AO", "service_type": "renewal", "validity_years": 1, "expiry_date": "2026-01-13"},
    {"model": "AX201NGW", "model_source": "customer_exact", "country": "Morocco", "country_code": "MA", "service_type": "renewal", "validity_years": 1, "expiry_date": "2026-02-13"}
  ],
  "questions": []
}
\`\`\`

### Example 3: 4G T-Box for Multiple Countries
Email: "We got an enquiry about a 4G T-Box product. The technical is 4G only. Target countries: Tunisia, Ghana, Nigeria, Senegal..."

\`\`\`json
{
  "product": {"product_type": "T-Box", "description": "4G T-Box product", "features": ["4G", "LTE"]},
  "services_requested": {"type_approval": true, "pricing_request": true},
  "line_items": [
    {"model": "4G T-Box", "model_source": "product_type", "country": "Tunisia", "country_code": "TN", "service_type": "new"},
    {"model": "4G T-Box", "model_source": "product_type", "country": "Ghana", "country_code": "GH", "service_type": "new"},
    {"model": "4G T-Box", "model_source": "product_type", "country": "Nigeria", "country_code": "NG", "service_type": "new"},
    {"model": "4G T-Box", "model_source": "product_type", "country": "Senegal", "country_code": "SN", "service_type": "new"}
  ],
  "questions": ["Please advise all countries that require local test or sample inspection", "Please advise if any of these countries has any special requirement for 4G products"]
}
\`\`\`

---

## VALIDATION CHECKLIST (before returning)

1. Is line_items populated with at least one item?
2. Does every line_item have a non-empty model field?
3. Does every line_item have country AND country_code?
4. Is country_code a valid 2-letter ISO code?
5. Does each unique product × country have its own line_item?
6. Is renewal:true AND type_approval:false for renewal requests?
7. Is end_customer.is_same_as_sender = false for test labs (TÜV, SGS, etc.)?
8. Are questions extracted verbatim?
`;

// ============================================================================
// AGENTS DEFINITION
// ============================================================================

export const quoteMinerAgent = new Agent({
  id: 'quote-miner',
  name: 'Quote Miner Agent',
  model: 'openrouter/deepseek/deepseek-r1-0528',//anthropic('claude-sonnet-4-20250514'),//'openrouter/deepseek/deepseek-r1-distill-qwen-32b',
//'openrouter/deepseek/deepseek-r1-0528',
// anthropic('claude-sonnet-4-20250514'),
  instructions: AGENT_INSTRUCTIONS,
});

export const emailClassifier = new Agent({
  id : 'email-classifier',
  name : 'emailClassifier',
  instructions: CLASSIFICATION_PROMPT ,
  model:'openrouter/deepseek/deepseek-r1-0528',//'openrouter/deepseek/deepseek-r1-distill-qwen-32b',
});

// ============================================================================
// CLASSIFICATION FUNCTION
// ============================================================================
export async function classifyInquiry(
  emailContent: string,
  options?: { tracingContext?: any },
): Promise<TicketClassification> {
  const response = await emailClassifier.generate(emailContent, {
    structuredOutput: {
      schema: ticketClassificationSchema,
    },
    tracingContext: options?.tracingContext,
  });
  return response.object as TicketClassification;
}

// ============================================================================
// EXTRACTION FUNCTION
// ============================================================================

/**
 * Extract structured inquiry data from an email using the Quote Miner Agent
 */
export async function extractInquiry(
  emailContent: string,
  options?: { tracingContext?: any },
): Promise<InquiryExtraction> {
  const response = await quoteMinerAgent.generate(emailContent, {
    structuredOutput: {
      schema: InquiryExtractionSchema,
    },
    tracingContext: options?.tracingContext,
  });

  const extraction = response.object as InquiryExtraction;
  return sanitizeExtraction(extraction);
}

// ============================================================================
// SANITIZATION & HELPERS
// ============================================================================

const ISO2_MAP: Record<string, string> = {
  'algeria': 'DZ', 'angola': 'AO', 'benin': 'BJ', 'botswana': 'BW',
  'burkina faso': 'BF', 'burundi': 'BI', 'cameroon': 'CM', 'cape verde': 'CV',
  'cabo verde': 'CV', 'central african republic': 'CF', 'chad': 'TD',
  'comoros': 'KM', 'congo': 'CG', 'congo (brazzaville)': 'CG',
  'cote d\'ivoire': 'CI', 'côte d\'ivoire': 'CI', 'ivory coast': 'CI',
  'djibouti': 'DJ', 'dr congo': 'CD', 'democratic republic of congo': 'CD',
  'congo (kinshasa)': 'CD', 'egypt': 'EG', 'equatorial guinea': 'GQ',
  'eritrea': 'ER', 'eswatini': 'SZ', 'swaziland': 'SZ', 'ethiopia': 'ET',
  'gabon': 'GA', 'gambia': 'GM', 'the gambia': 'GM', 'ghana': 'GH',
  'guinea': 'GN', 'guinea-bissau': 'GW', 'kenya': 'KE', 'lesotho': 'LS',
  'liberia': 'LR', 'libya': 'LY', 'madagascar': 'MG', 'malawi': 'MW',
  'mali': 'ML', 'mauritania': 'MR', 'mauritius': 'MU', 'morocco': 'MA',
  'mozambique': 'MZ', 'namibia': 'NA', 'niger': 'NE', 'nigeria': 'NG',
  'rwanda': 'RW', 'sao tome and principe': 'ST', 'são tomé and príncipe': 'ST',
  'saudi arabia': 'SA', 'senegal': 'SN', 'seychelles': 'SC',
  'sierra leone': 'SL', 'somalia': 'SO', 'south africa': 'ZA',
  'south sudan': 'SS', 'sudan': 'SD', 'tanzania': 'TZ', 'togo': 'TG',
  'tunisia': 'TN', 'uae': 'AE', 'united arab emirates': 'AE',
  'uganda': 'UG', 'zambia': 'ZM', 'zimbabwe': 'ZW',
};

function getISO2(countryName: string): string | undefined {
  return ISO2_MAP[countryName.toLowerCase().trim()];
}

function sanitizeExtraction(extraction: InquiryExtraction): InquiryExtraction {
  const sanitized = { ...extraction };

  // Ensure renewal flag is set if line_items have service_type: renewal
  if (sanitized.line_items?.some((item) => item.service_type === 'renewal')) {
    sanitized.services_requested = {
      ...sanitized.services_requested,
      renewal: true,
      type_approval: false,
    };
  }

  // Ensure country_code is set for all line_items
  sanitized.line_items = sanitized.line_items.map((item) => {
    if (!item.country_code || item.country_code.length !== 2) {
      const iso2 = getISO2(item.country);
      if (iso2) {
        return { ...item, country_code: iso2 };
      }
    }
    return item;
  });

  // Ensure model field is never empty
  sanitized.line_items = sanitized.line_items.map((item, index) => {
    if (!item.model || item.model.trim() === '') {
      const productType = sanitized.product?.product_type || 'Product';
      return {
        ...item,
        model: `${productType} - Item ${index + 1}`,
        model_source: 'numbered_variant' as const,
      };
    }
    return item;
  });

  return sanitized;
}
