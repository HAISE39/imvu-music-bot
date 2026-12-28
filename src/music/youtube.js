/**
 * yts  : cari lagu di YouTube (paket yt-search)
 * ytdl : stream audio langsung dari YouTube (program yt-dlp + ffmpeg-static)
 * Audio langsung di-stream ke server MP3 milik bot (src/music/localstream.js).
 */
import { chmod, mkdir, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import yts from 'yt-search';

const BIN_DIR = path.resolve('bin');
const UPDATE_AFTER_MS = 3 * 24 * 60 * 60_000;
const YOUTUBE_URL = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)|youtu\.be\/)([\w-]{11})/i;

const maxSeconds = () => Number(process.env.MAX_SONG_MINUTES || 10) * 60;

export const youtubeId = (text) => String(text).match(YOUTUBE_URL)?.[1] ?? null;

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
