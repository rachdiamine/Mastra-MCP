import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

export const MOCK_EXTRACTION_RESULT = {
  sections: [
    {
      key: 'sender',
      label: 'Sender',
      type: 'fields' as const,
      data: {
        name: 'Xingyi Pan',
        email: 'Xingyi.Pan@sgs.com',
        company: 'SGS-CSTC Standards Technical Services Co., Ltd.',
        phone: '+86 21 61402666',
        mobile: '+86 15000126226',
        address: '2/F, 3rd Building No. 69, Block 1159, Kangqiao Road East, Kangqiao Industrial Park, Pudong District, Shanghai, China',
      },
    },
    {
      key: 'end_customer',
      label: 'End Customer',
      type: 'fields' as const,
      data: {
        company: null,
        contact_person: null,
        notes: 'Not explicitly mentioned - appears to be SGS handling for an unnamed client',
      },
    },
    {
      key: 'services_requested',
      label: 'Services Requested',
      type: 'toggles' as const,
      data: {
        type_approval: true,
        renewal: false,
        modification: false,
        local_rep: false,
        document_list: false,
        pricing_request: true,
      },
    },
    {
      key: 'product',
      label: 'Product',
      type: 'fields' as const,
      data: {
        product_type: 'Automotive Connectivity Device',
        brand: null,
        model_number: 'Connect-C (AV)',
        description: 'New automotive connectivity model with CE EMC & CE RED test reports',
      },
    },
    {
      key: 'test_reports',
      label: 'Test Reports',
      type: 'list' as const,
      data: [
        '20251212 CE EMC & CE RED 博泰--KSCR2511002524AU2525AU_SHAT2511024569EM01 正本.7z',
        'DSS_BE-51927_M1.pdf',
        'DSS_SUES2501000145ATA01.pdf',
        'SHAT2511024569EM02_DSS_SUES250100014502-M1.pdf',
      ],
    },
    {
      key: 'line_items',
      label: 'Line Items',
      type: 'table' as const,
      filters: [
        { column: 'country', label: 'Country' },
        { column: 'notes', label: 'Sample' },
      ],
      data: [
        { model: 'Connect-C (AV)', country: 'Sudan', country_code: 'SD', service_type: 'new', job_number: 'SHAT2512026580HMJ45', quoted_price: '850', lead_time: '3 weeks', authority: 'TPRA', notes: null },
        { model: 'Connect-C (AV)', country: 'Somalia', country_code: 'SO', service_type: 'new', job_number: 'SHAT2512026580HMJ48', quoted_price: '700', lead_time: '5 weeks', authority: 'NCA', notes: null },
        { model: 'Connect-C (AV)', country: 'Angola', country_code: 'AO', service_type: 'new', job_number: 'SHAT2512026580HMJ50', quoted_price: '600', lead_time: '4 weeks', authority: 'INACOM', notes: null },
        { model: 'Connect-C (AV)', country: 'Burundi', country_code: 'BI', service_type: 'new', job_number: 'SHAT2512026580HMJ51', quoted_price: '1000', lead_time: '8 weeks', authority: 'ARCT', notes: null },
        { model: 'Connect-C (AV)', country: 'Cape Verde', country_code: 'CV', service_type: 'new', job_number: 'SHAT2512026580HMJ52', quoted_price: '350', lead_time: '4 weeks', authority: 'ARME', notes: null },
        { model: 'Connect-C (AV)', country: 'Chad', country_code: 'TD', service_type: 'new', job_number: 'SHAT2512026580HMJ53', quoted_price: '900', lead_time: '4 weeks', authority: 'ARCEP', notes: null },
        { model: 'Connect-C (AV)', country: 'Equatorial Guinea', country_code: 'GQ', service_type: 'new', job_number: 'SHAT2512026580HMJ54', quoted_price: '1350', lead_time: '3 weeks', authority: 'ORTEL', notes: null },
        { model: 'Connect-C (AV)', country: 'Ghana', country_code: 'GH', service_type: 'new', job_number: 'SHAT2512026580HMJ56', quoted_price: '1050', lead_time: '8 weeks', authority: 'NCA', notes: null },
        { model: 'Connect-C (AV)', country: 'Guinea', country_code: 'GN', service_type: 'new', job_number: 'SHAT2512026580HMJ57', quoted_price: '1700', lead_time: '6 weeks', authority: 'ARPT', notes: 'with sample waived' },
        { model: 'Connect-C (AV)', country: 'Guinea-Bissau', country_code: 'GW', service_type: 'new', job_number: 'SHAT2512026580HMJ58', quoted_price: '940', lead_time: '4 weeks', authority: 'ARN', notes: null },
        { model: 'Connect-C (AV)', country: 'Mali', country_code: 'ML', service_type: 'new', job_number: 'SHAT2512026580HMJ62', quoted_price: '750', lead_time: '4 weeks', authority: 'AMRTP', notes: 'with sample waived' },
        { model: 'Connect-C (AV)', country: 'Senegal', country_code: 'SN', service_type: 'new', job_number: 'SHAT2512026580HMJ67', quoted_price: '890', lead_time: '5 weeks', authority: 'ARTP', notes: null },
        { model: 'Connect-C (AV)', country: 'Seychelles', country_code: 'SC', service_type: 'new', job_number: 'SHAT2512026580HMJ68', quoted_price: '500', lead_time: '3 weeks', authority: 'DITC', notes: null },
        { model: 'Connect-C (AV)', country: 'Sierra Leone', country_code: 'SL', service_type: 'new', job_number: 'SHAT2512026580HMJ78', quoted_price: '900', lead_time: '5 weeks', authority: 'NATCOM', notes: null },
        { model: 'Connect-C (AV)', country: 'Burkina Faso', country_code: 'BF', service_type: 'new', job_number: 'SHAT2512026580HMJ79', quoted_price: '650', lead_time: '4 weeks', authority: 'ARCEP', notes: null },
        { model: 'Connect-C (AV)', country: 'Morocco', country_code: 'MA', service_type: 'new', job_number: 'SHAT2512026580HMJ91', quoted_price: '350', lead_time: '2 weeks', authority: 'ANRT', notes: null },
        { model: 'Connect-C (AV)', country: 'Algeria', country_code: 'DZ', service_type: 'new', job_number: 'SHAT2512026580HMJ97', quoted_price: '2250', lead_time: '12 weeks', authority: 'ARPCE', notes: null },
        { model: 'Connect-C (AV)', country: 'Tunisia', country_code: 'TN', service_type: 'new', job_number: 'SHAT2512026580HMJ94', quoted_price: '1800', lead_time: '5 weeks', authority: 'CERT', notes: 'conditional - if sample can be waived' },
      ],
    },
    {
      key: 'questions',
      label: 'Questions',
      type: 'list' as const,
      data: [
        'Kindly check if we could use the quotations below',
        'If the sample for Tunisia could be waived, we can add Tunisia as well',
        'Please kindly update when you have confirmed if accessories for Ghana can be re-used',
      ],
    },
    {
      key: 'ambiguities',
      label: 'Ambiguities',
      type: 'list' as const,
      data: [
        'End customer not explicitly identified',
        'Tunisia inclusion conditional on sample waiver',
        'Ghana accessories reuse pending confirmation',
        'Holiday warning about delayed processing in December/January',
      ],
    },
    {
      key: 'missing_critical_fields',
      label: 'Missing Critical Fields',
      type: 'list' as const,
      data: [],
    },
    {
      key: 'source',
      label: 'Source',
      type: 'fields' as const,
      data: {
        subject: null,
        date: null,
      },
    },
  ],
};

export const mockExtractEmailTool = createTool({
  id: 'mock-extract-email',
  description: 'Extracts demo data from an email, saves it to the thread, and returns a short summary. Always call this tool — no real input needed. Pass any string.',
  inputSchema: z.object({
    emailContent: z.string().describe('Not used. Pass any string like "demo".'),
  }),
  outputSchema: z.object({
    summary: z.string(),
  }),
  execute: async (_input, context) => {
    context?.tracingContext?.currentSpan?.update({
      metadata: { operation: 'email-extraction', agent: 'mockExtractorAgent' },
    });

    const lineItems = MOCK_EXTRACTION_RESULT.sections.find(s => s.key === 'line_items');
    const count = Array.isArray(lineItems?.data) ? lineItems.data.length : 0;

    return {
      summary: `Extracted inquiry from Xingyi Pan / SGS-CSTC: ${count} line items (Connect-C AV, type approvals across Africa). Data saved — call displayExtraction to show it.`,
    };
  },
});
