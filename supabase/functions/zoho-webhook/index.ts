// ============================================================================
// TYPES
// ============================================================================

interface ReducedTicket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  channel: string;
  sentiment: string | null;
  createdTime: string;
  webUrl: string;
  contact: {
    name: string;
    email: string | null;
    account: string | null;
  };
  assignee: {
    name: string;
    email: string | null;
  };
  customFields?: Record<string, string>;
  messages: ParsedMessage[];
  signatures: Record<string, string>;
}

interface ParsedMessage {
  from: string;
  datetime: string;
  body: string;
}

// ============================================================================
// REDUCER
// ============================================================================

function reduceTicketWebhook(webhook: any): ReducedTicket {
  const p = webhook.payload ?? webhook;

  const customFields = Object.fromEntries(
    Object.entries(p.cf || {}).filter(
      ([_, v]) => v != null && v !== "false" && v !== ""
    )
  );

  const latestAuthor =
    p.firstThread?.author?.name ??
    [p.assignee?.firstName, p.assignee?.lastName].filter(Boolean).join(" ");

  const { messages, signatures } = parseEmailThread(
    p.firstThread?.content,
    latestAuthor,
    p.createdTime
  );

  return {
    id: p.id,
    subject: p.subject,
    status: p.status,
    priority: p.priority,
    channel: p.channel,
    sentiment: p.sentiment ?? null,
    createdTime: p.createdTime,
    webUrl: p.webUrl,
    contact: {
      name: [p.contact?.firstName, p.contact?.lastName].filter(Boolean).join(" "),
      email: p.contact?.email ?? null,
      account: p.contact?.account?.accountName ?? null,
    },
    assignee: {
      name: [p.assignee?.firstName, p.assignee?.lastName].filter(Boolean).join(" "),
      email: p.assignee?.email ?? null,
    },
    customFields: Object.keys(customFields).length > 0 ? customFields : undefined,
    messages,
    signatures,
  };
}

// ============================================================================
// HTML THREAD PARSER
// ============================================================================

const REPLY_SEPARATOR_RE =
  /----\s*on\s+(.+?)\s+(?:<b>\s*)?"?([^"<]+)"?\s*(?:&lt;|<)([^>&]+)(?:&gt;|>)\s*(?:<\/b>\s*)?wrote\s*----/gi;

const LEGAL_PATTERNS = [
  /this\s+message\s+is\s+the\s+property\s+of[\s\S]{0,500}?notify\s+us\s+immediately\.?/gi,
  /the\s+mail\s+and\/or\s+attachments\s+are\s+confidential[\s\S]{0,500}?delete\s+this\s+message[\s\S]{0,200}?attachments\.?/gi,
  /please\s+do\s+not\s+print\s+this\s+email\s+unless[\s\S]{0,50}?necessary\.?/gi,
  /attention!\s*external\s+mail[\s\S]{0,100}?attachments!?/gi,
];

const KOREAN_LEGAL_RE = /상기\s*메일은[\s\S]{0,2000}?삭제하여\s*주십시오\.?/g;

function parseEmailThread(
  html: string | null,
  latestAuthor: string,
  ticketCreatedTime: string
): { messages: ParsedMessage[]; signatures: Record<string, string> } {
  if (!html) return { messages: [], signatures: {} };

  const agentSig = extractSignHolder(html);

  const htmlNoSig = html.replace(
    /<div\s+title="sign_holder::start">[\s\S]*?<div\s+title="sign_holder::end"><\/div>/gi,
    ""
  );

  const separators: { datetime: string; author: string; index: number; matchLength: number }[] = [];
  const separatorRe = new RegExp(REPLY_SEPARATOR_RE.source, "gi");
  let match: RegExpExecArray | null;

  while ((match = separatorRe.exec(htmlNoSig)) !== null) {
    separators.push({
      datetime: parseEmailDatetime(match[1].trim()),
      author: match[2].trim(),
      index: match.index,
      matchLength: match[0].length,
    });
  }

  const messages: ParsedMessage[] = [];
  const signatures: Record<string, string> = {};

  const firstEnd = separators.length > 0 ? separators[0].index : htmlNoSig.length;
  const firstBody = cleanSegment(htmlNoSig.substring(0, firstEnd));
  if (firstBody) {
    messages.push({ from: latestAuthor, datetime: ticketCreatedTime, body: firstBody });
  }

  if (agentSig) signatures[latestAuthor] = agentSig;

  for (let i = 0; i < separators.length; i++) {
    const start = separators[i].index + separators[i].matchLength;
    const end = i + 1 < separators.length ? separators[i + 1].index : htmlNoSig.length;
    const { body, signature } = extractBodyAndSignature(htmlNoSig.substring(start, end));

    if (body) {
      messages.push({ from: separators[i].author, datetime: separators[i].datetime, body });
    }
    if (signature && !signatures[separators[i].author]) {
      signatures[separators[i].author] = signature;
    }
  }

  return { messages, signatures };
}

// ============================================================================
// HELPERS
// ============================================================================

function extractSignHolder(html: string): string | null {
  const match = html.match(
    /<div\s+title="sign_holder::start"><\/div>([\s\S]*?)<div\s+title="sign_holder::end"><\/div>/i
  );
  if (!match) return null;
  return stripLegalBoilerplate(htmlToText(match[1])) || null;
}

function extractBodyAndSignature(html: string): { body: string; signature: string | null } {
  const text = cleanSegment(html);
  if (!text) return { body: "", signature: null };

  const signoffRe =
    /(?:^|\n)\s*(?:kind\s+regards|best\s+regards|regards|sincerely|thank\s*you|thanks)\s*[,.]?\s*\n/im;
  const signoffMatch = text.match(signoffRe);

  if (signoffMatch && signoffMatch.index != null) {
    const body = text.substring(0, signoffMatch.index).trim();
    const signature = stripLegalBoilerplate(
      text.substring(signoffMatch.index + signoffMatch[0].length).trim()
    );
    return { body: body || text, signature: signature || null };
  }
  return { body: text, signature: null };
}

function cleanSegment(html: string): string {
  return stripLegalBoilerplate(htmlToText(html)).trim();
}

function htmlToText(html: string): string {
  return html
    .replace(/<img[^>]*>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<blockquote[^>]*>/gi, "")
    .replace(/<\/blockquote>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#\d+;/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n/g, "\n\n")
    .trim();
}

function stripLegalBoilerplate(text: string): string {
  let cleaned = text;
  for (const pattern of LEGAL_PATTERNS) {
    cleaned = cleaned.replace(new RegExp(pattern.source, "gi"), "");
  }
  cleaned = cleaned.replace(new RegExp(KOREAN_LEGAL_RE.source, "g"), "");
  cleaned = cleaned.replace(/SNS에서[\s\S]{0,100}?확인하세요\s*/g, "");
  cleaned = cleaned.replace(
    /PS:\s*following\s+the\s+rebranding[\s\S]{0,300}?regulx\.?\s*/gi,
    ""
  );
  return cleaned.replace(/\n\s*\n\s*\n/g, "\n\n").trim();
}

function parseEmailDatetime(raw: string): string {
  try {
    const date = new Date(raw);
    if (!isNaN(date.getTime())) return date.toISOString();
  } catch { /* fall through */ }
  return raw;
}

