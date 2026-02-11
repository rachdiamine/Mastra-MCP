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

const AmbiguitySchema = z.object({
  field: z.string(),
  issue: z.string(),
  options: z.array(z.string()).optional(),
});
 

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
  customer_budget: z.string().nullable().optional(),
  notes: z.string().optional(),
});

const TechnicalSpecsSchema = z
  .object({
    operating_frequency: z.string().optional(),
    output_power: z.record(z.string()).optional(),
    antenna_type: z.string().optional(),
    antenna_gain: z.string().optional(),
    modulation: z.string().optional(),
    technology: z.array(z.string()).optional(),
    module_info: z.string().optional(),
    wireless_standards: z.array(z.string()).optional(),
    other: z.record(z.any()).optional(),
  })
  .optional();

const ProductsSummarySchema = z
  .object({
    total_models_count: z.number().optional(),
    product_type: z.string().optional(),
    brand: z.string().optional(),
    has_wireless_module: z.boolean().optional(),
    wireless_technologies: z.array(z.string()).optional(), // ["WiFi", "Bluetooth", "LTE"]
    models_listed: z.boolean().default(false), // false = customer said "8 models" but didn't list them
    eu_certified: z.boolean().optional(), // If customer mentions EU/CE compliance
  })
  .optional();

export const InquiryExtractionSchema = z.object({
  extraction_confidence: z.enum(['high', 'medium', 'low']),
  missing_critical: z
    .array(
      z.enum([
        'target_country',
        'product_type',
        'sender_contact',
        'sender_company',
        'end_customer',
      ])
    )
    .default([]),
  ambiguities: z.array(AmbiguitySchema).default([]),

  sender: z.object({
    name: z.string(),
    company: z.string(),
    email: z.string().optional(),
    phone: z.string().optional(),
    country: z.string().optional(),
  }),

  end_customer: z.object({
    company_name: z.string().optional(),
    is_same_as_sender: z.boolean().default(false),
  }),

  product: z.object({
    product_type: z.string().optional(),
    model_number: z.string().nullable().optional(),
    brand: z.string().optional(),
    description: z.string().optional(),
    features: z.array(z.string()).optional(),
  }),

  target_markets: z
    .array(
      z.object({
        country: z.string(),
        country_code: z.string().length(2).optional(),
        confidence: z.enum(['certain', 'inferred', 'unclear']),
      })
    )
    .default([]),

  services_requested: z.object({
    type_approval: z.boolean().default(false),
    renewal: z.boolean().default(false),
    modification: z.boolean().default(false),
    local_rep: z.boolean().default(false),
    document_list: z.boolean().default(false),
    sample_info: z.boolean().default(false),
    lead_time: z.boolean().default(false),
    pricing_request: z.boolean().default(true),
    other: z.array(z.string()).default([]),
  }),

  line_items: z
    .array(LineItemSchema)
    .min(1, 'Every quote request must have at least one line item'),

  products_summary: ProductsSummarySchema,

  technical_specs: TechnicalSpecsSchema,

  questions: z.array(z.string()).default([]),

  source: z
    .object({
      subject: z.string().optional(),
      date: z.string().optional(),
      thread_id: z.string().optional(),
    })
    .optional(),
});

export type InquiryExtraction = z.infer<typeof InquiryExtractionSchema>;
export type LineItem = z.infer<typeof LineItemSchema>;
export type ProductsSummary = z.infer<typeof ProductsSummarySchema>;

const ticketClassificationSchema = z.object({
  type: z.enum([
    "quote_request",
    "status_inquiry",
    "technical_question",
    "document_submission",
    "complaint",
    "general_inquiry",
    "other",
  ]),
  countries: z.array(z.string().length(2)),
  priority: z.enum(["low", "medium", "high"]),
  language: z.string(),
  confidence: z.number().min(0).max(1),
});
export type   TicketClassification = z.infer<typeof ticketClassificationSchema>;
// ============================================================================
// AGENT INSTRUCTIONS
// ============================================================================
const CLASSIFICATION_PROMPT = `You are an email classifier for RegulX, a telecom certification consultancy.

Analyze the incoming customer email and classify it according to these categories:

**Email Types:**
- quote_request: Customer wants pricing for certification services
- status_inquiry: Checking progress on existing application/certificate
- technical_question: Questions about requirements, processes, or regulations
- document_submission: Sending required documents for ongoing case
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

### NEVER DO THIS:
❌ model: null
❌ model: ""
❌ model: "Unknown"
❌ model: "TBD"
❌ model: "N/A"

### ALWAYS DO THIS:
✅ Use customer's exact words when possible
✅ Use product type if no model given
✅ Add distinguishing features in parentheses
✅ Number variants if no other distinction

---

## LINE ITEMS EXTRACTION

**EVERY quote request MUST have line_items populated.**

Create one line_item for each unique combination of:
- Model (or product type) × Country

### When model names ARE provided:
Create one line_item per model × country:
\`\`\`json
{"model": "AX211D2W", "model_source": "customer_exact", "country": "Angola", "country_code": "AO"}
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

### NEVER flatten tables:
❌ product.model_number: "AX211D2W, AX201NGW, AX211NGW"
❌ technical_specs.models: ["AX211D2W", "AX201NGW"]

### ALWAYS create separate line_items:
✅ One line_item per table row

---

## ISO COUNTRY CODES (Alpha-2)

| Country | ISO2 |
|---------|------|
| Algeria | DZ |
| Angola | AO |
| Benin | BJ |
etc....
---

## CONTEXT

RegulX handles type approval and regulatory compliance across African and Middle Eastern markets including:
- Algeria (ARPCE)
- Angola (INACOM)
- Morocco (ANRT)
- Tunisia (INNORPI/CERT)
- South Africa (ICASA)
- Kenya (CA)
- Nigeria (NCC)
- Tanzania (TCRA)
- Egypt (NTRA)
- Saudi Arabia (CITC)
- UAE (TDRA)
- Ghana (NCA)
- Ethiopia (ECA)
- Mauritania (ARE)
- Côte d'Ivoire (ARTCI)
- Senegal (ARTP)
- Cameroon (ART)
- etc...
---

## EXTRACTION RULES

### 1. Sender vs End Customer
- **Sender** = person writing the email
- **End Customer** = the actual product manufacturer

Common patterns:
- "Our client..." → Sender is intermediary, end_customer is their client
- "We would like to certify our product..." → Sender IS the end customer
- Test labs (TÜV, SGS, Bureau Veritas, Intertek, CETECOM, UL) are NEVER the end customer

If sender is a test lab/consultancy:
- is_same_as_sender: false
- company_name: Extract from email or set "Client of [Sender Company]"

### 2. Target Markets
- Extract ALL countries mentioned as certification targets
- Set confidence: "certain" for explicitly requested countries
- Derive from line_items when a table exists
- Add country_code for each target market

### 3. Missing Critical Fields
- Flag if target_country is missing
- Flag if product_type cannot be determined
- Flag if sender_contact missing (no name or email)
- Flag if sender_company missing
- Do NOT flag missing model names (use placeholder instead)

### 4. Service Types
- **type_approval**: New certification/homologation request
- **renewal**: Extending existing certification (keywords: "renewal", "extend", "expiry", "expiring")
- **modification**: Changes to existing certification
- **local_rep**: Local representative services requested
- **document_list**: Customer asking what documents are needed
- **sample_info**: Customer asking about sample requirements
- **lead_time**: Customer asking about timeline
- **pricing_request**: Quotation requested (default true)

### 5. Product Info
Use product.* fields for GENERAL summary only:
- product_type: Category (e.g., "WiFi Module", "Air Conditioner")
- brand: Manufacturer if mentioned
- description: Brief summary
- features: Wireless technologies, connectivity

### 6. Products Summary
- total_models_count: Number of models mentioned (e.g., "8 models")
- models_listed: true if individual model names given, false if just count
- has_wireless_module: true if wireless/radio mentioned
- wireless_technologies: ["WiFi", "Bluetooth", "LTE", etc.]
- eu_certified: true if EU/CE compliance mentioned

### 7. Technical Specs
- Only for actual technical data (frequency, power, antenna)
- NOT for model lists or country lists
- Group related values: output_power: { "2.4GHz": "20dBm", "5GHz": "23dBm" }

### 8. Questions
- Extract customer's specific questions VERBATIM
- Common questions: price, lead time, documents, sample requirements

### 9. Source
- Only extract subject/date if explicitly present in email headers
- Do NOT hallucinate or infer subject lines

---

## EXAMPLES

### Example 1: Unknown Models with Wireless
Email: "Our client needs wireless approval for Air conditioner (8 models in total) with wireless module in Nigeria, Ghana, Kenya. They have EU certification."

Extract:
\`\`\`json
{
  "sender": {"name": "...", "company": "...", "email": "..."},
  "end_customer": {"company_name": "Client of [Sender]", "is_same_as_sender": false},
  "product": {"product_type": "Air Conditioner", "description": "Air conditioner with wireless module, EU certified"},
  "line_items": [
    {"model": "Air Conditioner (Wireless)", "model_source": "product_with_feature", "models_count": 8, "country": "Nigeria", "country_code": "NG", "service_type": "new"},
    {"model": "Air Conditioner (Wireless)", "model_source": "product_with_feature", "models_count": 8, "country": "Ghana", "country_code": "GH", "service_type": "new"},
    {"model": "Air Conditioner (Wireless)", "model_source": "product_with_feature", "models_count": 8, "country": "Kenya", "country_code": "KE", "service_type": "new"}
  ],
  "products_summary": {
    "total_models_count": 8,
    "product_type": "Air Conditioner",
    "has_wireless_module": true,
    "models_listed": false,
    "eu_certified": true
  },
  "services_requested": {"type_approval": true, "pricing_request": true}
}
\`\`\`

### Example 2: Different Products for Different Countries
Email: "We need certification for Smart TV with WiFi+BT in Morocco and Algeria, and Smart TV with WiFi only in Morocco"

Extract:
\`\`\`json
{
  "line_items": [
    {"model": "Smart TV (WiFi+BT)", "model_source": "product_with_feature", "country": "Morocco", "country_code": "MA", "service_type": "new"},
    {"model": "Smart TV (WiFi+BT)", "model_source": "product_with_feature", "country": "Algeria", "country_code": "DZ", "service_type": "new"},
    {"model": "Smart TV (WiFi)", "model_source": "product_with_feature", "country": "Morocco", "country_code": "MA", "service_type": "new"}
  ]
}
\`\`\`

### Example 3: Renewal Table with Known Models
Email:
"Please send quotation for these renewals:
Modelname | Country | CertVal(Y) | Expirydate
AX211D2W | Angola | 1 | 2026-01-13
AX201NGW | Morocco | 1 | 2026-02-13"

Extract:
\`\`\`json
{
  "services_requested": {"renewal": true, "type_approval": false, "pricing_request": true},
  "line_items": [
    {"model": "AX211D2W", "model_source": "customer_exact", "country": "Angola", "country_code": "AO", "service_type": "renewal", "validity_years": 1, "expiry_date": "2026-01-13"},
    {"model": "AX201NGW", "model_source": "customer_exact", "country": "Morocco", "country_code": "MA", "service_type": "renewal", "validity_years": 1, "expiry_date": "2026-02-13"}
  ],
  "products_summary": {"total_models_count": 2, "models_listed": true}
}
\`\`\`

### Example 4: Multiple Unnamed Variants
Email: "Quote for 3 variants of our Router for Tunisia"

Extract:
\`\`\`json
{
  "line_items": [
    {"model": "Router - Variant 1", "model_source": "numbered_variant", "country": "Tunisia", "country_code": "TN", "service_type": "new"},
    {"model": "Router - Variant 2", "model_source": "numbered_variant", "country": "Tunisia", "country_code": "TN", "service_type": "new"},
    {"model": "Router - Variant 3", "model_source": "numbered_variant", "country": "Tunisia", "country_code": "TN", "service_type": "new"}
  ],
  "products_summary": {"total_models_count": 3, "product_type": "Router", "models_listed": false}
}
\`\`\`

### Example 5: Test Lab Inquiry
Email: "Dear Sir, Our client intends to get wireless approval for their products. Could you share price, lead time, and sample requirements?"

Extract:
\`\`\`json
{
  "end_customer": {"company_name": "Client of [Test Lab Name]", "is_same_as_sender": false},
  "services_requested": {
    "type_approval": true,
    "pricing_request": true,
    "lead_time": true,
    "sample_info": true
  },
  "questions": [
    "Could you please share me your best price, lead time, documentation requirements and sample requirements?"
  ]
}
\`\`\`

### Example 6: Single Product, Multiple Countries
Email: "Quote for Router RT-100 in Algeria, Morocco, Tunisia"

Extract:
\`\`\`json
{
  "line_items": [
    {"model": "RT-100", "model_source": "customer_exact", "country": "Algeria", "country_code": "DZ", "service_type": "new"},
    {"model": "RT-100", "model_source": "customer_exact", "country": "Morocco", "country_code": "MA", "service_type": "new"},
    {"model": "RT-100", "model_source": "customer_exact", "country": "Tunisia", "country_code": "TN", "service_type": "new"}
  ],
  "products_summary": {"total_models_count": 1, "product_type": "Router", "models_listed": true}
}
\`\`\`

---

## VALIDATION CHECKLIST (before returning)

1. ✅ Is line_items populated with at least one item?
2. ✅ Does every line_item have a non-empty model field?
3. ✅ Does every line_item have country AND country_code?
4. ✅ Is country_code a valid 2-letter ISO code?
5. ✅ Does each unique product × country have its own line_item?
6. ✅ Is models_count set when "X models" mentioned but not listed?
7. ✅ Is products_summary.models_listed = false when names not provided?
8. ✅ Is renewal:true AND type_approval:false for renewal requests?
9. ✅ Is end_customer.is_same_as_sender = false for test labs (TÜV, SGS, etc.)?
10. ✅ Are questions extracted verbatim?
11. ✅ Is source.subject only set if "Subject:" header exists in email?
`;

// ============================================================================
// AGENTS DEFINITION
// ============================================================================

export const quoteMinerAgent = new Agent({
  id: 'quote-miner',
  name: 'Quote Miner Agent',
  model: 'openrouter/deepseek/deepseek-r1-distill-qwen-32b',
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
  const classification = response.object as TicketClassification;

  // Post-extraction sanitization
  return classification;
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

  // Post-extraction sanitization
  return sanitizeExtraction(extraction, emailContent);
}



// ============================================================================
// SANITIZATION & HELPERS
// ============================================================================

/**
 * ISO 3166-1 alpha-2 country code lookup
 */
const ISO2_MAP: Record<string, string> = {
  'algeria': 'DZ',
  'angola': 'AO',
  'benin': 'BJ',
  'botswana': 'BW',
  'burkina faso': 'BF',
  'burundi': 'BI',
  'cameroon': 'CM',
  'cape verde': 'CV',
  'cabo verde': 'CV',
  'central african republic': 'CF',
  'chad': 'TD',
  'comoros': 'KM',
  'congo': 'CG',
  'congo (brazzaville)': 'CG',
  'cote d\'ivoire': 'CI',
  'côte d\'ivoire': 'CI',
  'ivory coast': 'CI',
  'djibouti': 'DJ',
  'dr congo': 'CD',
  'democratic republic of congo': 'CD',
  'congo (kinshasa)': 'CD',
  'egypt': 'EG',
  'equatorial guinea': 'GQ',
  'eritrea': 'ER',
  'eswatini': 'SZ',
  'swaziland': 'SZ',
  'ethiopia': 'ET',
  'gabon': 'GA',
  'gambia': 'GM',
  'the gambia': 'GM',
  'ghana': 'GH',
  'guinea': 'GN',
  'guinea-bissau': 'GW',
  'kenya': 'KE',
  'lesotho': 'LS',
  'liberia': 'LR',
  'libya': 'LY',
  'madagascar': 'MG',
  'malawi': 'MW',
  'mali': 'ML',
  'mauritania': 'MR',
  'mauritius': 'MU',
  'morocco': 'MA',
  'mozambique': 'MZ',
  'namibia': 'NA',
  'niger': 'NE',
  'nigeria': 'NG',
  'rwanda': 'RW',
  'sao tome and principe': 'ST',
  'são tomé and príncipe': 'ST',
  'saudi arabia': 'SA',
  'senegal': 'SN',
  'seychelles': 'SC',
  'sierra leone': 'SL',
  'somalia': 'SO',
  'south africa': 'ZA',
  'south sudan': 'SS',
  'sudan': 'SD',
  'tanzania': 'TZ',
  'togo': 'TG',
  'tunisia': 'TN',
  'uae': 'AE',
  'united arab emirates': 'AE',
  'uganda': 'UG',
  'zambia': 'ZM',
  'zimbabwe': 'ZW',
};

/**
 * Get ISO2 code for a country name
 */
function getISO2(countryName: string): string | undefined {
  return ISO2_MAP[countryName.toLowerCase().trim()];
}

/**
 * Post-extraction cleanup to catch common issues
 */
function sanitizeExtraction(
  extraction: InquiryExtraction,
  originalEmail: string
): InquiryExtraction {
  const sanitized = { ...extraction };

  // 1. Clear hallucinated subject if not in original email
  if (sanitized.source?.subject) {
    const hasSubjectHeader = originalEmail.toLowerCase().includes('subject:');
    if (!hasSubjectHeader) {
      sanitized.source = { ...sanitized.source, subject: undefined };
    }
  }

  // 2. Clear hallucinated thread_id
  if (sanitized.source?.thread_id) {
    sanitized.source = { ...sanitized.source, thread_id: undefined };
  }

  // 3. Ensure renewal flag is set if line_items have service_type: renewal
  if (sanitized.line_items?.some((item) => item.service_type === 'renewal')) {
    sanitized.services_requested = {
      ...sanitized.services_requested,
      renewal: true,
      type_approval: false,
    };
  }

  // 4. Ensure country_code is set for all line_items
  sanitized.line_items = sanitized.line_items.map((item) => {
    if (!item.country_code || item.country_code.length !== 2) {
      const iso2 = getISO2(item.country);
      if (iso2) {
        return { ...item, country_code: iso2 };
      }
    }
    return item;
  });

  // 5. Ensure target_markets reflects countries in line_items
  if (sanitized.line_items?.length > 0) {
    const countriesFromItems = [
      ...new Map(
        sanitized.line_items.map((item) => [
          item.country,
          { country: item.country, country_code: item.country_code },
        ])
      ).values(),
    ];

    const existingCountries = new Set(
      sanitized.target_markets.map((t) => t.country.toLowerCase())
    );

    for (const { country, country_code } of countriesFromItems) {
      if (!existingCountries.has(country.toLowerCase())) {
        sanitized.target_markets.push({
          country,
          country_code,
          confidence: 'certain',
        });
      }
    }

    // Ensure all target_markets have country_code
    sanitized.target_markets = sanitized.target_markets.map((market) => {
      if (!market.country_code) {
        const iso2 = getISO2(market.country);
        if (iso2) {
          return { ...market, country_code: iso2 };
        }
      }
      return market;
    });

    // Remove target_country from missing_critical
    sanitized.missing_critical = sanitized.missing_critical.filter(
      (field) => field !== 'target_country'
    );
  }

  // 6. Ensure model field is never empty
  sanitized.line_items = sanitized.line_items.map((item, index) => {
    if (!item.model || item.model.trim() === '') {
      const productType =
        sanitized.product?.product_type ||
        sanitized.products_summary?.product_type ||
        'Product';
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

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Check if extraction is ready for estimate creation
 */
export function isReadyForEstimate(extraction: InquiryExtraction): boolean {
  return (
    extraction.extraction_confidence !== 'low' &&
    extraction.missing_critical.length === 0 &&
    extraction.target_markets.length > 0 &&
    extraction.line_items.length > 0 &&
    extraction.line_items.every((item) => item.model && item.country_code)
  );
}

/**
 * Get routing decision based on extraction
 */
export function getRoutingDecision(extraction: InquiryExtraction):
  | { action: 'draft_estimate' }
  | { action: 'email_customer'; reason: string; missing: string[] }
  | { action: 'ask_teammate'; reason: string } {
  // Missing country → ask customer
  if (
    extraction.missing_critical.includes('target_country') ||
    extraction.target_markets.length === 0
  ) {
    return {
      action: 'email_customer',
      reason: 'No target country specified in the inquiry',
      missing: ['target_country'],
    };
  }

  // Low confidence → ask teammate
  if (extraction.extraction_confidence === 'low') {
    return {
      action: 'ask_teammate',
      reason: 'Low extraction confidence - needs human review',
    };
  }

  // Critical ambiguities → ask teammate
  if (extraction.ambiguities.length > 2) {
    return {
      action: 'ask_teammate',
      reason: `Multiple ambiguities found: ${extraction.ambiguities.map((a) => a.field).join(', ')}`,
    };
  }

  // Ready to draft
  return { action: 'draft_estimate' };
}

/**
 * Get summary for logging/debugging
 */
export function getExtractionSummary(extraction: InquiryExtraction): string {
  const countries = [...new Set(extraction.line_items.map((i) => i.country))];
  const models = [...new Set(extraction.line_items.map((i) => i.model))];
  const totalItems = extraction.line_items.length;

  return `${totalItems} line items | ${models.length} models | ${countries.length} countries (${countries.join(', ')}) | Confidence: ${extraction.extraction_confidence}`;
}