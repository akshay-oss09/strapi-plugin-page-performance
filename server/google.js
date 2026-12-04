'use strict';

/**
 * Minimal Google API client for a service account (no googleapis dependency):
 * signs an RS256 JWT, exchanges it for an access token, and calls
 * the Search Console APIs with it.
 */

const crypto = require('crypto');

const SCOPES = 'https://www.googleapis.com/auth/webmasters.readonly';

// One token per service account email; reused until a minute before expiry.
const tokenCache = new Map();

const base64url = (input) =>
  Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Accepts either the full service-account JSON (as a string) or a separate
 * email + private key. Returns null when nothing usable is configured.
 */
function parseServiceAccount({ keyJson, clientEmail, privateKey } = {}) {
  let email = clientEmail || '';
  let key = privateKey || '';

  if (keyJson) {
    try {
      const parsed = typeof keyJson === 'string' ? JSON.parse(keyJson) : keyJson;
      email = parsed.client_email || email;
      key = parsed.private_key || key;
    } catch (err) {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
  }

  if (!email || !key) return null;
  return { clientEmail: email.trim(), privateKey: key.replace(/\\n/g, '\n').trim() };
}

async function getAccessToken(account) {
  const now = Math.floor(Date.now() / 1000);
  const cached = tokenCache.get(account.clientEmail);
  if (cached && cached.expiresAt > now + 60) return cached.token;

  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: account.clientEmail,
      scope: SCOPES,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(`${header}.${claims}`)
    .sign(account.privateKey, 'base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Google authentication failed: ${data.error_description || data.error || res.status}`);
  }

  tokenCache.set(account.clientEmail, {
    token: data.access_token,
    expiresAt: now + (data.expires_in || 3600),
  });
  return data.access_token;
}

/**
 * POST JSON to a Google API and return the parsed body, with a readable error on failure.
 */
async function googlePost(account, url, body, label) {
  const token = await getAccessToken(account);
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || res.statusText;
    if (res.status === 403) {
      throw new Error(
        `${label}: ${account.clientEmail} has no access (${message}). Add this email as a user in ${label}.`
      );
    }
    throw new Error(`${label} error (${res.status}): ${message}`);
  }
  return data;
}

module.exports = { parseServiceAccount, getAccessToken, googlePost };
