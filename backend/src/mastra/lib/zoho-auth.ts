// Zoho SSO — OAuth session management via signed cookies
// User tokens are NOT stored. We fetch the profile once, then rely on the session cookie.

import { getSignedCookie, setSignedCookie, deleteCookie } from 'hono/cookie';
import type { Context } from 'hono';

const COOKIE_SECRET = process.env.ZOHO_SSO_SECRET || 'dev-secret-change-me';
const SESSION_COOKIE = 'zoho_session';
const STATE_COOKIE = 'oauth_state';
const REDIRECT_COOKIE = 'auth_redirect';
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days in seconds

export interface ZohoSession {
  userId: string;
  email: string;
  name: string;
  expiresAt: number; // ms timestamp
}

export async function getSession(c: Context): Promise<ZohoSession | null> {
  const raw = await getSignedCookie(c, COOKIE_SECRET, SESSION_COOKIE);
  if (!raw || raw === false) return null;

  try {
    const session: ZohoSession = JSON.parse(raw as string);
    if (Date.now() > session.expiresAt) return null;
    return session;
  } catch {
    return null;
  }
}

export async function setSession(c: Context, session: ZohoSession): Promise<void> {
  await setSignedCookie(c, SESSION_COOKIE, JSON.stringify(session), COOKIE_SECRET, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });
}

export function clearSession(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

export async function setOAuthState(c: Context, state: string, redirectTo: string): Promise<void> {
  await setSignedCookie(c, STATE_COOKIE, state, COOKIE_SECRET, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Lax',
    maxAge: 600, // 10 minutes
    path: '/',
  });
  await setSignedCookie(c, REDIRECT_COOKIE, redirectTo, COOKIE_SECRET, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Lax',
    maxAge: 600,
    path: '/',
  });
}

export async function getOAuthState(c: Context): Promise<{ state: string | null; redirectTo: string }> {
  const state = await getSignedCookie(c, COOKIE_SECRET, STATE_COOKIE);
  const redirectTo = await getSignedCookie(c, COOKIE_SECRET, REDIRECT_COOKIE);

  // Clean up temp cookies
  deleteCookie(c, STATE_COOKIE, { path: '/' });
  deleteCookie(c, REDIRECT_COOKIE, { path: '/' });

  return {
    state: (state && state !== false) ? state as string : null,
    redirectTo: (redirectTo && redirectTo !== false) ? redirectTo as string : '/',
  };
}

export async function fetchZohoUserProfile(
  accessToken: string,
  accountsUrl: string,
): Promise<{ userId: string; email: string; name: string }> {
  const res = await fetch(`${accountsUrl}/oauth/user/info`, {
    headers: { Authorization: `Zoho-oauthtoken ${accessToken}` },
  });

  if (!res.ok) {
    const text = await res.text();
    console.error('[zoho-auth] User profile fetch failed:', res.status, text);
    throw new Error(`Failed to fetch Zoho user profile: ${res.status}`);
  }

  const data = await res.json();
  return {
    userId: data.ZUID || data.sub || data.user_id || 'unknown',
    email: data.Email || data.email || 'unknown',
    name: data.Display_Name || data.name || data.Email || 'Unknown User',
  };
}
