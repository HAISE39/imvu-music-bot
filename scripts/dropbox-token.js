#!/usr/bin/env node
/**
 * Buat refresh token Dropbox untuk bot.
 *
 * Cara pakai:
 *   node scripts/dropbox-token.js            (mode panduan: URL ditampilkan, tempel kode/URL)
 *   node scripts/dropbox-token.js <KODE|URL> (langsung tukar)
 *
 * Butuh DROPBOX_APP_KEY dan DROPBOX_APP_SECRET dari app Dropbox kamu (tab Settings).
 * Baca dari .env di folder project atau dari environment.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  const envFile = path.join(ROOT, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
} catch {
  // .env tidak wajib jika env diisi lewat environment
}

const appKey = (process.env.DROPBOX_APP_KEY || '').trim();
const appSecret = (process.env.DROPBOX_APP_SECRET || '').trim();

printUsageIfMissingConfig();

function printUsageIfMissingConfig() {
  if (appKey && appSecret) return;
  console.error('DROPBOX_APP_KEY dan DROPBOX_APP_SECRET belum diisi.');
  console.error(`Isi keduanya di file ${path.join(ROOT, '.env')}, contoh:`);
  console.error('  DROPBOX_APP_KEY=xxxxxxxxxxxxxxx');
  console.error('  DROPBOX_APP_SECRET=xxxxxxxxxxxxxxx');
  console.error('Ambil di https://www.dropbox.com/developers/apps -> app Vusic -> tab Settings.');
  process.exit(1);
}

const authUrl = new URL('https://www.dropbox.com/oauth2/authorize');
authUrl.searchParams.set('client_id', appKey);
authUrl.searchParams.set('response_type', 'code');
authUrl.searchParams.set('token_access_type', 'offline');

/** Ambil kode dari input: kode mentah, URL redirect (?code=...), atau teks "code=...". */
function extractCode(input) {
  const text = String(input || '').trim().replace(/^['"]+|['"]+$/g, '');
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      return (url.searchParams.get('code') || '').trim();
    } catch {
      // biarkan lanjut ke pola di bawah
    }
  }
  const match = text.match(/(?:[?&#]|^)code=([^&\s#]+)/i);
  if (match) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return text;
}

function hintForError(body, status) {
  const error = body?.error || '';
  const description = (body?.error_description || '').toLowerCase();

  if (error === 'invalid_client') {
    return 'App key atau app secret salah. Salin ulang keduanya dari app Vusic -> tab Settings. Pastikan tidak ada spasi di awal/akhir.';
  }
  if (error === 'invalid_grant' && description.includes('expired')) {
    return 'Kode sudah kedaluwarsa atau sudah pernah dipakai. Kode hanya berlaku sekali dan sekitar 10 menit. Buka lagi URL otorisasi, klik Allow, lalu langsung tempel kodenya.';
  }
  if (error === 'invalid_grant' && (description.includes('malformed') || description.includes('refresh token'))) {
    return 'Pastikan yang ditempel adalah kode otorisasi, bukan access token atau refresh token lama.';
  }
  if (description.includes('redirect_uri')) {
    return 'Redirect URI di URL otorisasi tidak cocok dengan yang terdaftar di app. Hapus Redirect URI di tab Settings app kamu, lalu buka URL otorisasi tanpa parameter redirect_uri.';
  }
  if (description.includes('code doesn\'t exist') || description.includes('code does not exist')) {
    return 'Kode tidak ditemukan. Pastikan menyalin seluruh kode dengan benar, tanpa spasi atau tanda kutip.';
  }
  return `Dropbox menolak permintaan (HTTP ${status}). Periksa pesan di atas.`;
}

function warnIfAbnormal() {
  const lookLikeKey = /^[a-z0-9]{15}$/i.test(appKey);
  const lookLikeSecret = /^[a-z0-9]{15}$/i.test(appSecret);
  if (!lookLikeKey) console.warn('Peringatan: DROPBOX_APP_KEY bentuknya tidak seperti biasanya (15 huruf/angka).');
  if (!lookLikeSecret) console.warn('Peringatan: DROPBOX_APP_SECRET bentuknya tidak seperti biasanya (15 huruf/angka).');
  if (appKey === appSecret) console.warn('Peringatan: app key dan app secret sama. Itu bukan pasangan yang benar.');
}

async function main() {
  warnIfAbnormal();

  let input = process.argv.slice(2).join(' ').trim();

  console.log('Buka URL ini di browser (login ke akun Dropbox kamu):');
  console.log(authUrl.toString());
  console.log('');
  console.log('Klik Allow. Jika muncul kode di layar, salin kodenya.');
  console.log('Jika browser pindah ke alamat lain (misalnya localhost) dan halaman gagal dibuka,');
  console.log('salin SELURUH alamat di bar URL browser. Script ini bisa mengambil kodenya.');
  console.log('');

  if (!input) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    input = await rl.question('Tempel kode atau URL redirect di sini: ');
    rl.close();
  }

  const code = extractCode(input);
  if (!code) {
    console.error('Kode otorisasi kosong. Ulangi dan salin kode dari halaman Dropbox atau URL redirect.');
    process.exit(1);
  }

  const params = new URLSearchParams({
    code,
    grant_type: 'authorization_code',
    client_id: appKey,
    client_secret: appSecret,
  });

  const response = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const reason = body?.error_description || body?.error || `HTTP ${response.status}`;
    console.error('');
    console.error('Gagal menukar kode jadi token:', reason);
    console.error(hintForError(body, response.status));
    process.exit(1);
  }

  if (!body?.refresh_token) {
    console.error('');
    console.error('Dropbox tidak memberi refresh_token.');
    console.error('Pastikan URL otorisasi di atas memakai token_access_type=offline, lalu ulangi dengan kode baru.');
    process.exit(1);
  }

  // Pastikan refresh token benar-benar bisa dipakai meminta access token baru.
  try {
    const check = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: body.refresh_token,
        client_id: appKey,
        client_secret: appSecret,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!check.ok) {
      const checkBody = await check.json().catch(() => null);
      const reason = checkBody?.error_description || checkBody?.error || `HTTP ${check.status}`;
      console.error('');
      console.error('Refresh token didapat, tapi uji coba gagal:', reason);
      console.error('Pastikan app key dan app secret cocok dengan app yang sama.');
      process.exit(1);
    }
  } catch (error) {
    console.warn('');
    console.warn('Token didapat, tapi uji coba tidak bisa dijalankan:', error.message);
  }

  console.log('');
  console.log('Berhasil. Simpan baris ini sebagai DROPBOX_REFRESH_TOKEN (jangan dibagikan):');
  console.log('');
  console.log(body.refresh_token);
  console.log('');
  console.log('Di Wispbyte: buka tab Startup -> Server Configuration -> isi DROPBOX_REFRESH_TOKEN, lalu restart.');
  console.log('Di komputer: isi baris DROPBOX_REFRESH_TOKEN=... di file .env.');
}

await main();
