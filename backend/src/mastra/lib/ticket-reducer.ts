// ============================================================================
// TYPES
// ============================================================================

export interface ReducedTicket {
  orgId: string;
  id: string;
  ticketNumber: string;
  eventType: string;
  eventTime: number;
  threadCount: number;
  subject: string;
  status: string;
  priority: string;
  channel: string;
  sentiment: string | null;
  createdTime: string;
  webUrl: string;
  contact: {
    id: string;
    name: string;
    email: string | null;
    accountId: string | null;
    accountName: string | null;
  };
  assignee: {
    id: string;
    name: string;
    email: string | null;
  };
  content: string;
}

// ============================================================================
// REDUCER
// ============================================================================

export function reduceTicketWebhook(webhook: any): ReducedTicket {
  const p = webhook.payload ?? webhook;
  const rawHtml = p.firstThread?.content ?? p.description ?? '';
  const content = stripLegalBoilerplate(htmlToText(rawHtml)).trim();

  return {
    orgId: webhook.orgId ?? '',
    id: p.id,
    ticketNumber: p.ticketNumber ?? '',
    eventType: webhook.eventType ?? '',
    eventTime: webhook.eventTime ?? 0,
    threadCount: Number(p.threadCount) || 0,
    subject: p.subject,
    status: p.status,
    priority: p.priority,
    channel: p.channel,
    sentiment: p.sentiment ?? null,
    createdTime: p.createdTime,
    webUrl: p.webUrl,
    contact: {
      id: p.contactId ?? p.contact?.id ?? '',
      name: [p.contact?.firstName, p.contact?.lastName].filter(Boolean).join(' '),
      email: p.contact?.email ?? null,
      accountId: p.accountId ?? p.contact?.account?.id ?? null,
      accountName: p.contact?.account?.accountName ?? null,
    },
    assignee: {
      id: p.assigneeId ?? p.assignee?.id ?? '',
      name: [p.assignee?.firstName, p.assignee?.lastName].filter(Boolean).join(' '),
      email: p.assignee?.email ?? null,
    },
    content,
  };
}

// ============================================================================
// HELPERS
// ============================================================================

const LEGAL_PATTERNS = [
  /this\s+message\s+is\s+the\s+property\s+of[\s\S]{0,500}?notify\s+us\s+immediately\.?/gi,
  /the\s+mail\s+and\/or\s+attachments\s+are\s+confidential[\s\S]{0,500}?delete\s+this\s+message[\s\S]{0,200}?attachments\.?/gi,
  /please\s+do\s+not\s+print\s+this\s+email\s+unless[\s\S]{0,50}?necessary\.?/gi,
  /attention!\s*external\s+mail[\s\S]{0,100}?attachments!?/gi,
];

const KOREAN_LEGAL_RE = /상기\s*메일은[\s\S]{0,2000}?삭제하여\s*주십시오\.?/g;

function htmlToText(html: string): string {
  return html
    .replace(/<img[^>]*>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<blockquote[^>]*>/gi, '')
    .replace(/<\/blockquote>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#\d+;/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n/g, '\n\n')
    .trim();
}

function stripLegalBoilerplate(text: string): string {
  let cleaned = text;
  for (const pattern of LEGAL_PATTERNS) {
    cleaned = cleaned.replace(new RegExp(pattern.source, 'gi'), '');
  }
  cleaned = cleaned.replace(new RegExp(KOREAN_LEGAL_RE.source, 'g'), '');
  cleaned = cleaned.replace(/SNS에서[\s\S]{0,100}?확인하세요\s*/g, '');
  cleaned = cleaned.replace(
    /PS:\s*following\s+the\s+rebranding[\s\S]{0,300}?regulx\.?\s*/gi,
    '',
  );
  return cleaned.replace(/\n\s*\n\s*\n/g, '\n\n').trim();
}
