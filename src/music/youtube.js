/**
 * yts  : cari lagu di YouTube (paket yt-search)
 * ytdl : stream audio langsung dari YouTube (program yt-dlp + ffmpeg-static)
 * Audio langsung di-stream ke server MP3 milik bot (src/music/localstream.js).
 */
import { spawn } from 'node:child_process';
import { chmod, mkdir, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import yts from 'yt-search';
import { killQuietly } from './source.js';

const BIN_DIR = path.resolve('bin');
const UPDATE_AFTER_MS = 3 * 24 * 60 * 60_000;
const YOUTUBE_URL = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)|youtu\.be\/)([\w-]{11})/i;

const PLAYLIST_ID = /[?&]list=((?:PL|OL|UU|LL|FL)[\w-]+)/;

const maxSeconds = () => Number(process.env.MAX_SONG_MINUTES || 10) * 60;

export const youtubeId = (text) => String(text).match(YOUTUBE_URL)?.[1] ?? null;
export const youtubePlaylistId = (text) => String(text).match(PLAYLIST_ID)?.[1] ?? null;

/** Lokasi yt-dlp; diunduh otomatis dari rilis resmi GitHub, diperbarui tiap 3 hari. */
let binaryPromise = null;
let binaryCheckedAt = 0;

export function ytdlpBinary() {
  if (process.env.YTDLP_PATH) return Promise.resolve(process.env.YTDLP_PATH);
  if (!binaryPromise || Date.now() - binaryCheckedAt > UPDATE_AFTER_MS) {
    binaryCheckedAt = Date.now();
    binaryPromise = installYtdlp().catch((error) => {
      binaryPromise = null;
      throw error;
    });
  }
  return binaryPromise;
}

async function installYtdlp() {
  const asset =
    process.platform === 'win32' ? 'yt-dlp.exe'
    : process.platform === 'darwin' ? 'yt-dlp_macos'
    : process.arch === 'arm64' ? 'yt-dlp_linux_aarch64'
    : 'yt-dlp_linux';
  const file = path.join(BIN_DIR, asset);
  const info = await stat(file).catch(() => null);
  if (info && Date.now() - info.mtimeMs < UPDATE_AFTER_MS) return file;

  try {
    const response = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`, {
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await mkdir(BIN_DIR, { recursive: true });
    await writeFile(`${file}.tmp`, Buffer.from(await response.arrayBuffer()));
    await chmod(`${file}.tmp`, 0o755);
    await rename(`${file}.tmp`, file);
  } catch (error) {
    if (!info) throw new Error(`Could not download yt-dlp: ${error.message}`);
    console.warn('yt-dlp update failed, using old copy:', error.message);
  }
  return file;
}

function toTrack(video) {
  return {
    type: 'youtube',
    title: video.title,
    url: video.url,
    videoId: video.videoId,
    duration: video.seconds,
  };
}

/** Cari lagu di YouTube. Siaran live dan video melebihi MAX_SONG_MINUTES dilewati. */
export async function searchYouTube(query, limit = 5) {
  const id = youtubeId(query);
  const videos = id ? [await yts({ videoId: id })] : (await yts(query)).videos;
  return videos
    .filter((v) => v && v.seconds > 0 && v.seconds <= maxSeconds())
    .slice(0, limit)
    .map(toTrack);
}

/** Jalankan yt-dlp dan kembalikan stdout (pencarian SoundCloud dan isi playlist). */
function ytdlpPrint(ytdlpPath, args, timeoutMs = 25_000) {
  return new Promise((resolve) => {
    const proc = spawn(ytdlpPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const timer = setTimeout(() => killQuietly(proc), timeoutMs);
    timer.unref?.();
    proc.stdout.on('data', (chunk) => {
      out += chunk.toString();
    });
    proc.stderr.on('data', () => {});
    proc.on('error', () => {
      clearTimeout(timer);
      resolve('');
    });
    proc.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
}

/** Isi playlist YouTube (publik atau tidak terdaftar). Video terlalu panjang dan live dilewati. */
export async function fetchYouTubePlaylist(listId, limit) {
  const out = await ytdlpPrint(await ytdlpBinary(), [
    '--no-warnings',
    '--flat-playlist',
    '--playlist-end', String(limit),
    '--print', '%(title)s\t%(duration)s\t%(id)s',
    `https://www.youtube.com/playlist?list=${listId}`,
  ], 60_000);
  return out.split('\n').flatMap((line) => {
    const [title, rawDuration, id] = line.split('\t');
    const duration = Math.round(Number(rawDuration));
    if (!title || !/^[\w-]{11}$/.test(id || '') || !(duration > 0 && duration <= maxSeconds())) return [];
    return [{ type: 'youtube', title, url: `https://youtube.com/watch?v=${id}`, videoId: id, duration }];
  });
}

const TITLE_NOISE_WORDS =
  /^(official|lyric|lyrics|video|audio|visualizer|music|full|clip|hd|hq|mv|4k|m\/v|explicit|clean|remaster|remastered|live)$/;
const ALT_VERSION_RE = /\b(slowed|reverb|remix|cover|nightcore|sped\s*up|speed\s*up|8d|bass\s*boost|karaoke|instrumental|loop|1\s*hour|hour\s*loop)\b/i;

function titleTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && !TITLE_NOISE_WORDS.test(word));
}

/** Cari lagu di SoundCloud (cadangan saat YouTube memblokir server). */
export async function searchSoundCloud(query, limit = 8) {
  const ytdlpPath = await ytdlpBinary();
  const out = await ytdlpPrint(ytdlpPath, [
    '--no-warnings',
    '--flat-playlist',
    '--print',
    '%(title)s\t%(duration)s\t%(webpage_url)s',
    `scsearch${limit}:${query}`,
  ]);
  const max = maxSeconds();
  const tracks = [];
  for (const line of out.split('\n')) {
    const [title, rawDuration, url] = line.split('\t');
    const seconds = Math.round(Number(rawDuration));
    if (!title || !url || !/^https:\/\/soundcloud\.com\//.test(url.trim())) continue;
    if (!Number.isFinite(seconds) || seconds < 20 || seconds > max) continue;
    tracks.push({ type: 'soundcloud', title: title.trim(), url: url.trim(), duration: seconds });
  }
  return tracks;
}

/** Pilih hasil SoundCloud yang paling cocok dengan judul & durasi lagu asal. */
export async function findSoundCloudMatch({ title, duration = 0 }) {
  const query = String(title || '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!query) return null;
  const results = await searchSoundCloud(query);
  const wantTokens = [...new Set(titleTokens(title))];
  const wantAlt = ALT_VERSION_RE.test(title);
  let best = null;
  for (const track of results) {
    const have = new Set(titleTokens(track.title));
    const matched = wantTokens.filter((word) => have.has(word)).length;
    const recall = wantTokens.length ? matched / wantTokens.length : 0;
    const precision = have.size ? matched / have.size : 0;
    if (recall < 0.6) continue;
    let score = (2 * precision * recall) / (precision + recall || 1);
    if (duration > 0) score -= Math.min(0.2, (Math.abs(track.duration - duration) / duration) * 0.2);
    if (!wantAlt && ALT_VERSION_RE.test(track.title)) score -= 0.3;
    if (!best || score > best.score) best = { track, score };
  }
  return best && best.score >= 0.55 ? best.track : null;
}
