#!/usr/bin/env node
/**
 * Tukar kode otorisasi Dropbox menjadi refresh token.
 *
 * 1. Buka URL ini di browser (ganti APP_KEY):
 *    https://www.dropbox.com/oauth2/authorize?client_id=APP_KEY&response_type=code&token_access_type=offline
 * 2. Izinkan akses, salin kode yang muncul.
 * 3. Jalankan: node scripts/dropbox-token.js <KODE>
 *    (DROPBOX_APP_KEY dan DROPBOX_APP_SECRET dibaca dari .env atau environment)
 * 4. Simpan hasilnya sebagai DROPBOX_REFRESH_TOKEN.
 */
import { existsSync } from 'node:fs';

try {
  if (existsSync('.env')) process.loadEnvFile('.env');
} catch {
  // .env tidak wajib jika env diisi lewat panel hosting
}

const code = (process.argv[2] || '').trim();
const appKey = (process.env.DROPBOX_APP_KEY || '').trim();
const appSecret = (process.env.DROPBOX_APP_SECRET || '').trim();

if (!code || !appKey || !appSecret) {
  console.error('Usage: node scripts/dropbox-token.js <authorization code>');
  console.error('Set DROPBOX_APP_KEY and DROPBOX_APP_SECRET in .env or the environment first.');
  console.error('Get a code from: https://www.dropbox.com/oauth2/authorize?client_id=APP_KEY&response_type=code&token_access_type=offline');
  process.exit(1);
}

const params = new URLSearchParams({
  code,
  grant_type: 'authorization_code',
  client_id: appKey,
  client_secret: appSecret,
});

const response = await fetch('https://api.dropbox.com/oauth2/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: params,
});
const body = await response.json().catch(() => null);

if (!response.ok) {
  const reason = body?.error_description || body?.error || `HTTP ${response.status}`;
  console.error('Failed to get token:', reason);
  process.exit(1);
}

if (!body?.refresh_token) {
  console.error('Dropbox did not return a refresh_token.');
  console.error('Open the authorization URL with token_access_type=offline and use a new code.');
  process.exit(1);
}

console.log('Save this as DROPBOX_REFRESH_TOKEN (keep it secret):');
console.log(body.refresh_token);
