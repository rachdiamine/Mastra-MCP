// Zoho Desk API — ticket comments, field updates
// Shares OAuth token with zoho.ts (Zoho Books). Requires refresh token
// regenerated with Desk scope: ZohoDesk.tickets.ALL

import { getAccessToken } from './zoho.js';

function getDeskConfig() {
  const orgId = process.env.ZOHO_DESK_ORGANIZATION_ID;
  const apiBase = process.env.ZOHO_DESK_API_BASE || 'https://desk.zoho.com';

  if (!orgId) {
    throw new Error('Missing ZOHO_DESK_ORGANIZATION_ID env var');
  }

  return { orgId, apiBase };
}

// ---------------------------------------------------------------------------
// Add a comment to a ticket
// ---------------------------------------------------------------------------

export async function addTicketComment(params: {
  ticketId: string;
  content: string;
  isPublic?: boolean;
  contentType?: 'plainText' | 'html';
}): Promise<{ commentId: string }> {
  const { orgId, apiBase } = getDeskConfig();
  const token = await getAccessToken();

  const body = {
    content: params.content,
    isPublic: params.isPublic ?? false,
    contentType: params.contentType ?? 'html',
  };

  console.log('[zoho-desk] Adding comment to ticket %s (public=%s)', params.ticketId, body.isPublic);

  const res = await fetch(`${apiBase}/api/v1/tickets/${params.ticketId}/comments`, {
    method: 'POST',
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      'Content-Type': 'application/json',
      orgId,
    },
    body: JSON.stringify(body),
  });

  const data = await res.json();

  if (!res.ok) {
    console.error('[zoho-desk] Add comment failed:', JSON.stringify(data));
    throw new Error(`Zoho Desk add comment failed (${res.status}): ${data.message || res.statusText}`);
  }

  console.log('[zoho-desk] Comment added: %s', data.id);
  return { commentId: data.id };
}

// ---------------------------------------------------------------------------
// Update ticket fields (standard or custom)
// ---------------------------------------------------------------------------

export async function updateTicketFields(params: {
  ticketId: string;
  fields: Record<string, any>;
}): Promise<void> {
  const { orgId, apiBase } = getDeskConfig();
  const token = await getAccessToken();

  console.log('[zoho-desk] Updating ticket %s fields: %s', params.ticketId, Object.keys(params.fields).join(', '));

  const res = await fetch(`${apiBase}/api/v1/tickets/${params.ticketId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      'Content-Type': 'application/json',
      orgId,
    },
    body: JSON.stringify(params.fields),
  });

  const data = await res.json();

  if (!res.ok) {
    console.error('[zoho-desk] Update ticket failed:', JSON.stringify(data));
    throw new Error(`Zoho Desk update ticket failed (${res.status}): ${data.message || res.statusText}`);
  }

  console.log('[zoho-desk] Ticket %s updated', params.ticketId);
}

// ---------------------------------------------------------------------------
// Update an existing comment
// ---------------------------------------------------------------------------

export async function updateTicketComment(params: {
  ticketId: string;
  commentId: string;
  content: string;
  contentType?: 'plainText' | 'html';
}): Promise<void> {
  const { orgId, apiBase } = getDeskConfig();
  const token = await getAccessToken();

  const body = {
    content: params.content,
    contentType: params.contentType ?? 'html',
  };

  console.log('[zoho-desk] Updating comment %s on ticket %s', params.commentId, params.ticketId);

  const res = await fetch(`${apiBase}/api/v1/tickets/${params.ticketId}/comments/${params.commentId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      'Content-Type': 'application/json',
      orgId,
    },
    body: JSON.stringify(body),
  });

  const data = await res.json();

  if (!res.ok) {
    console.error('[zoho-desk] Update comment failed:', JSON.stringify(data));
    throw new Error(`Zoho Desk update comment failed (${res.status}): ${data.message || res.statusText}`);
  }

  console.log('[zoho-desk] Comment %s updated', params.commentId);
}

// ---------------------------------------------------------------------------
// Timestamp helper for status lines
// ---------------------------------------------------------------------------

export function formatStatusLine(msg: string, actor?: string): string {
  const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const actorSuffix = actor ? ` (${actor})` : '';
  return `[${now}] ${msg}${actorSuffix}`;
}

// ---------------------------------------------------------------------------
// Upsert AI status comment — single evolving comment per ticket
// Creates on first call, updates on subsequent calls. Newest entry at top.
// ---------------------------------------------------------------------------

export async function upsertStatusComment(params: {
  ticketId: string;
  statusLines: string[];  // newest first, pre-formatted with timestamps (may contain HTML)
  links?: Array<{ label: string; url: string }>;
  questions?: string[];           // customer questions from extraction
  questionsHandled?: string[];    // questions marked as handled on review page
  commentId?: string;     // existing comment ID from state (update if present)
}): Promise<string> {
  const { ticketId, statusLines, links, questions, questionsHandled, commentId } = params;

  // Build HTML body
  const linesDivs = statusLines.map(l => `<div>${l}</div>`).join('\n');
  let html = `<div style="font-family:monospace;font-size:12px;line-height:1.8;">\n${linesDivs}`;

  // Questions checklist (between status lines and footer links)
  if (questions?.length) {
    const handledSet = new Set(questionsHandled || []);
    const qItems = questions.map(q => {
      const icon = handledSet.has(q) ? '&#9745;' : '&#9744;';
      const escaped = q.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<div>${icon} ${escaped}</div>`;
    }).join('\n');
    html += `\n<div style="margin-top:8px;border-top:1px solid #eee;padding-top:8px;">\n<div><b>Customer Questions:</b></div>\n${qItems}\n</div>`;
  }

  if (links?.length) {
    const anchors = links.map(l => `<a href="${l.url}">${l.label}</a>`).join(' &middot; ');
    html += `\n<hr style="margin:8px 0;border:none;border-top:1px solid #ddd;">\n<div>${anchors}</div>`;
  }
  html += '\n</div>';

  if (commentId) {
    await updateTicketComment({ ticketId, commentId, content: html, contentType: 'html' });
    return commentId;
  } else {
    const result = await addTicketComment({ ticketId, content: html, isPublic: false, contentType: 'html' });
    return result.commentId;
  }
}
