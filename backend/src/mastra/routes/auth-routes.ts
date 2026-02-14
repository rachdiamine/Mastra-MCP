import { registerApiRoute } from '@mastra/core/server';
import { randomUUID } from 'crypto';
import {
  setOAuthState,
  getOAuthState,
  setSession,
  clearSession,
  fetchZohoUserProfile,
  type ZohoSession,
} from '../lib/zoho-auth.js';
import { getAppBaseUrl } from '../lib/data-path.js';

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function getOAuthConfig() {
  const clientId = process.env.ZOHO_SSO_CLIENT_ID;
  const clientSecret = process.env.ZOHO_SSO_CLIENT_SECRET;
  const accountsUrl = process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.com';
  const redirectUri = process.env.ZOHO_SSO_REDIRECT_URI || `${getAppBaseUrl()}/auth/callback`;

  if (!clientId || !clientSecret) {
    throw new Error('Missing ZOHO_SSO_CLIENT_ID or ZOHO_SSO_CLIENT_SECRET — create a Server-based Application in Zoho API Console');
  }

  return { clientId, clientSecret, accountsUrl, redirectUri };
}

// ---------------------------------------------------------------------------
// GET /auth/login — Redirect to Zoho OAuth consent screen
// ---------------------------------------------------------------------------

export const authLoginRoute = registerApiRoute('/auth/login', {
  method: 'GET',
  handler: async (c) => {
    const { clientId, accountsUrl, redirectUri } = getOAuthConfig();
    const state = randomUUID();
    const redirectTo = c.req.query('redirect_to') || '/';

    await setOAuthState(c, state, redirectTo);

    const authUrl = new URL(`${accountsUrl}/oauth/v2/auth`);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('scope', 'AaaServer.profile.Read');
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('access_type', 'online');
    authUrl.searchParams.set('prompt', 'consent');
    authUrl.searchParams.set('state', state);

    const target = authUrl.toString();
    console.log('[auth] Redirecting to Zoho login, redirect_to=%s, url=%s', redirectTo, target);
    // Client-side redirect: avoids proxy following the 302 to Zoho internally
    return c.html(`<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${target}"><script>window.location.href=${JSON.stringify(target)}</script></head><body>Redirecting to Zoho login…</body></html>`);
  },
});

// ---------------------------------------------------------------------------
// GET /auth/callback — Exchange code for token, create session
// ---------------------------------------------------------------------------

export const authCallbackRoute = registerApiRoute('/auth/callback', {
  method: 'GET',
  handler: async (c) => {
    const code = c.req.query('code');
    const returnedState = c.req.query('state');
    const accountsServer = c.req.query('accounts-server'); // Zoho returns datacenter

    if (!code || !returnedState) {
      return c.json({ error: 'Missing code or state parameter' }, 400);
    }

    // Validate CSRF state BEFORE exchanging code
    const { state: storedState, redirectTo } = await getOAuthState(c);
    if (!storedState || storedState !== returnedState) {
      console.error('[auth] CSRF state mismatch: stored=%s returned=%s', storedState, returnedState);
      return c.json({ error: 'Invalid state parameter (CSRF check failed)' }, 400);
    }

    const { clientId, clientSecret, accountsUrl, redirectUri } = getOAuthConfig();
    const tokenUrl = `${accountsServer || accountsUrl}/oauth/v2/token`;

    try {
      // Exchange authorization code for access token
      const tokenRes = await fetch(tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          code,
        }),
      });

      const tokenData = await tokenRes.json();

      if (!tokenRes.ok || tokenData.error) {
        console.error('[auth] Token exchange failed:', JSON.stringify(tokenData));
        return c.json({ error: `Token exchange failed: ${tokenData.error || tokenRes.statusText}` }, 400);
      }

      // Fetch user profile using the one-time access token
      const userProfile = await fetchZohoUserProfile(
        tokenData.access_token,
        accountsServer || accountsUrl,
      );

      console.log('[auth] Authenticated user: %s (%s)', userProfile.name, userProfile.email);

      // Create session cookie (no Zoho tokens stored)
      const session: ZohoSession = {
        userId: userProfile.userId,
        email: userProfile.email,
        name: userProfile.name,
        expiresAt: Date.now() + SESSION_DURATION_MS,
      };

      await setSession(c, session);
      // Client-side redirect: ensures Set-Cookie header reaches the browser
      // (Mastra Cloud proxy follows 302s internally, swallowing cookies)
      return c.html(`<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${redirectTo}"><script>window.location.href=${JSON.stringify(redirectTo)}</script></head><body>Redirecting…</body></html>`);
    } catch (err: any) {
      console.error('[auth] Callback error:', err.message);
      return c.json({ error: err.message }, 500);
    }
  },
});

// ---------------------------------------------------------------------------
// GET /auth/logout — Clear session
// ---------------------------------------------------------------------------

export const authLogoutRoute = registerApiRoute('/auth/logout', {
  method: 'GET',
  handler: async (c) => {
    clearSession(c);
    return c.html(`<!DOCTYPE html>
<html><head><title>Logged out</title>
<style>body{font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f5f5f5;margin:0;}
.card{background:#fff;padding:2rem;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,0.08);text-align:center;}
</style></head>
<body><div class="card"><h2>Logged out</h2><p>You have been signed out. Close this tab or <a href="/auth/login">log in again</a>.</p></div></body></html>`);
  },
});
