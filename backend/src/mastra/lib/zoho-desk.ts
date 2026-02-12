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
