/**
 * Sumber lagu dari Dropbox (app key + secret key + refresh token).
 * Bot hanya membaca folder lagu (default: seluruh App folder) lalu membuat
 * link stream sementara saat lagu diputar. Radio IMVU hanya memutar MP3.
 */

const API_BASE = 'https://api.dropboxapi.com/2';
const TOKEN_URL = 'https://api.dropbox.com/oauth2/token';
const LIST_TTL_MS = 5 * 60_000;
const LINK_TTL_MS = 30 * 60_000; // link Dropbox berlaku 4 jam; cache 30 menit cukup
const AUDIO_EXTENSIONS = new Set(['mp3']);

/** Balasan saat Dropbox belum diatur. */
export const DROPBOX_NOT_SETUP_REPLY =
  'Dropbox music is not set up. Add DROPBOX_APP_KEY, DROPBOX_APP_SECRET and DROPBOX_REFRESH_TOKEN in the server settings, then restart the bot. Or use !play <mp3 url>.';

function env(name) {
  return (process.env[name] || '').trim();
}

export function dropboxConfig() {
  return {
    appKey: env('DROPBOX_APP_KEY'),
    appSecret: env('DROPBOX_APP_SECRET'),
    refreshToken: env('DROPBOX_REFRESH_TOKEN'),
    accessToken: env('DROPBOX_ACCESS_TOKEN'),
    folder: env('DROPBOX_FOLDER'),
  };
}

/** True jika kredensial Dropbox sudah lengkap. */
export function isDropboxConfigured() {
  const config = dropboxConfig();
  if (config.refreshToken) return Boolean(config.appKey && config.appSecret);
  return Boolean(config.accessToken);
}

/** Nama folder untuk log, misalnya "/" atau "/Vusic". */
export function dropboxFolderLabel() {
  return normalizeFolder(dropboxConfig().folder) || '/';
}

function normalizeFolder(value) {
  let folder = (value || '').trim();
  if (!folder || folder === '/') return '';
  if (!folder.startsWith('/')) folder = `/${folder}`;
  return folder.replace(/\/+$/, '');
}

let tokenCache = null; // { value, expiresAt }

/** Ambil access token Dropbox: tukar refresh token, atau pakai access token langsung. */
async function getAccessToken() {
  const config = dropboxConfig();

  if (config.refreshToken) {
    if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.value;

    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: config.refreshToken,
      client_id: config.appKey,
      client_secret: config.appSecret,
    });
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.access_token) {
      const reason = body?.error_description || body?.error || `HTTP ${response.status}`;
      throw new Error(`Dropbox token refresh failed: ${reason}`);
    }
    const expiresIn = Number(body.expires_in) > 0 ? Number(body.expires_in) : 14_400;
    tokenCache = { value: body.access_token, expiresAt: Date.now() + expiresIn * 1000 };
    return tokenCache.value;
  }

  if (config.accessToken) return config.accessToken;
  throw new Error('Dropbox is not configured');
}

/** Panggil endpoint RPC Dropbox (JSON in, JSON out). */
async function rpc(endpoint, payload) {
  const token = await getAccessToken();
  const response = await fetch(`${API_BASE}/${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = body?.error_summary || `HTTP ${response.status}`;
    if (response.status === 401) tokenCache = null;
    throw new Error(`Dropbox ${endpoint} failed: ${reason}`);
  }
  return body;
}

function isAudioName(name) {
  const ext = String(name || '').toLowerCase().split('.').pop();
  return AUDIO_EXTENSIONS.has(ext);
}

/** Ubah nama file menjadi judul: buang ekstensi dan garis bawah. */
function titleFromName(name) {
  return String(name || '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[._\-[\]()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

let listCache = null; // { key, at, files }

/** Kosongkan cache daftar file (dipakai pengujian). */
export function clearDropboxCache() {
  listCache = null;
  linkCache.clear();
}

/**
 * Daftar semua file MP3 di folder Dropbox (rekursif). Hasil disimpan 5 menit
 * supaya perintah berikutnya tidak memanggil API lagi.
 * @returns {Promise<Array<{title: string, path: string}>>}
 */
export async function listDropboxAudio({ force = false } = {}) {
  const folder = normalizeFolder(dropboxConfig().folder);
  if (!force && listCache && listCache.key === folder && Date.now() - listCache.at < LIST_TTL_MS) {
    return listCache.files;
  }

  let result = await rpc('files/list_folder', {
    path: folder,
    recursive: true,
    include_non_downloadable_files: false,
    limit: 2000,
  });
  const entries = [...(result?.entries || [])];
  while (result?.has_more && result?.cursor) {
    result = await rpc('files/list_folder/continue', { cursor: result.cursor });
    entries.push(...(result?.entries || []));
  }

  const files = entries
    .filter((entry) => entry && entry['.tag'] === 'file' && isAudioName(entry.name))
    .map((entry) => ({
      title: titleFromName(entry.name),
      path: entry.path_lower || entry.path_display,
    }))
    .filter((file) => file.path);

  listCache = { key: folder, at: Date.now(), files };
  return files;
}

const linkCache = new Map(); // path -> { url, at }

async function getTemporaryLinkUrl(filePath) {
  const cached = linkCache.get(filePath);
  if (cached && Date.now() - cached.at < LINK_TTL_MS) return cached.url;

  const body = await rpc('files/get_temporary_link', { path: filePath });
  if (!body?.link) throw new Error('Dropbox did not return a temporary link');
  linkCache.set(filePath, { url: body.link, at: Date.now() });
  return body.link;
}

/**
 * Cari lagu Dropbox berdasarkan judul file. Semua kata pada pencarian harus
 * ada di judul file. Mengembalikan track yang siap diputar (URL diambil saat
 * lagu mulai diputar lewat resolve()).
 * @returns {Promise<Array<{title: string, path: string, duration: number, resolve: () => Promise<string>}>>}
 */
export async function searchDropboxAudio(query, limit = 5) {
  const text = normalizeText(query);
  if (!text) return [];

  const files = await listDropboxAudio();
  const words = text.split(' ').filter(Boolean);
  if (words.length === 0) return [];

  const scored = [];
  for (const file of files) {
    const name = normalizeText(file.title);
    if (!words.every((word) => name.includes(word))) continue;
    let score = 0;
    if (name === text) score += 100;
    if (name.includes(text)) score += 20;
    for (const word of words) {
      score += name.startsWith(word) ? 2 : 1;
    }
    scored.push({ file, score });
  }

  scored.sort((a, b) => b.score - a.score || a.file.title.localeCompare(b.file.title));

  return scored.slice(0, limit).map(({ file }) => ({
    title: file.title,
    path: file.path,
    duration: 0,
    resolve: () => getTemporaryLinkUrl(file.path),
  }));
}
