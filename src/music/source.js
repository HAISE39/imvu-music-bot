/**
 * Sumber audio satu lagu dari yt-dlp.
 *
 * yt-dlp dijalankan sekali dan seluruh audio terkompresi langsung ditampung di RAM
 * (sekitar 1 MB per menit). Unduhan tidak pernah ditahan mengikuti kecepatan putar,
 * karena koneksi yang ditahan lama diputus YouTube dan lagunya berhenti di tengah.
 * Sumber juga bisa dibuat lebih awal supaya lagu berikutnya mulai tanpa jeda.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';

const MAX_SPOOL_BYTES = 256 * 1024 * 1024;
let cookieCopies = 0;

export function killQuietly(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  try {
    proc.kill('SIGTERM');
  } catch {
    return;
  }
  const timer = setTimeout(() => {
    if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
  }, 1500);
  timer.unref?.();
}

/** Path cookies YouTube: YTDLP_COOKIES, atau ./cookies.txt kalau ada. Kosong jika tidak ada. */
export function cookiesFile() {
  const file = (process.env.YTDLP_COOKIES || '').trim() || './cookies.txt';
  return existsSync(file) ? file : '';
}

/**
 * yt-dlp menulis ulang file cookies saat selesai. Tiap proses memakai salinan sendiri,
 * lalu salinan dari proses yang sukses menggantikan file asli. Jadi cookies terus
 * diperbarui, dan proses yang dihentikan di tengah tidak merusaknya.
 */
function borrowCookies(file) {
  const copy = `${file}.${process.pid}-${++cookieCopies}.tmp`;
  copyFileSync(file, copy);
  return {
    copy,
    giveBack(success) {
      try {
        if (success && /\.youtube\.com\t/.test(readFileSync(copy, 'utf8'))) renameSync(copy, file);
        else rmSync(copy, { force: true });
      } catch (error) {
        console.warn('Could not save refreshed YouTube cookies:', error.message);
      }
    },
  };
}

/** Hapus salinan cookies yang tertinggal saat bot dimatikan di tengah unduhan. */
export function cleanCookieCopies() {
  const file = cookiesFile();
  if (!file) return;
  const { dir, base } = path.parse(path.resolve(file));
  for (const name of readdirSync(dir)) {
    if (name.startsWith(`${base}.`) && /\.\d+-\d+\.tmp$/.test(name)) rmSync(path.join(dir, name), { force: true });
  }
}

export class TrackSource {
  #chunks = [];
  #bytes = 0;
  #out = null;
  #finished = false;
  #destroyed = false;
  #error = '';

  constructor({ ytdlpPath, url, useCookies = false }) {
    /** Pesan error jika unduhan putus setelah sebagian audio diterima. */
    this.failure = '';
    const args = [
      '--no-playlist',
      '--no-warnings',
      '--no-progress',
      '--js-runtimes', `node:${process.execPath}`,
      '-f', 'bestaudio/best',
      '--socket-timeout', '15',
      '--retries', '10',
      '--fragment-retries', '10',
    ];
    const main = useCookies ? cookiesFile() : '';
    const cookies = main ? borrowCookies(main) : null;
    if (cookies) args.push('--cookies', cookies.copy);
    args.push('-o', '-', url);

    /** Selesai saat audio pertama tiba; gagal jika yt-dlp berhenti tanpa audio. */
    this.ready = new Promise((resolve, reject) => {
      const proc = spawn(ytdlpPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      this.proc = proc;

      proc.stdout.on('data', (chunk) => {
        if (this.#destroyed) return;
        this.#bytes += chunk.length;
        if (this.#bytes > MAX_SPOOL_BYTES) {
          this.#error = 'audio file is too large';
          killQuietly(proc);
          return;
        }
        if (this.#out) this.#out.write(chunk);
        else this.#chunks.push(chunk);
        resolve();
      });
      proc.stderr.on('data', (chunk) => {
        this.#error = (this.#error + chunk).slice(-1500);
      });
      const finish = (code, message) => {
        if (this.#finished) return;
        this.#finished = true;
        cookies?.giveBack(code === 0);
        if (code !== 0) this.failure = (message || this.#error || `yt-dlp exited with code ${code}`).trim();
        if (this.#bytes === 0) reject(new Error(this.failure || 'yt-dlp returned no audio'));
        this.#out?.end();
      };
      proc.on('error', (error) => finish(1, `yt-dlp error: ${error.message}`));
      proc.on('close', (code) => finish(code));
    });
    // Lagu yang disiapkan lebih awal boleh gagal sebelum ada yang menunggunya.
    this.ready.catch(() => {});
  }

  /** Alirkan semua audio (yang sudah dan yang akan diterima) ke stdin decoder. */
  pipeTo(writable) {
    this.#out = writable;
    for (const chunk of this.#chunks) writable.write(chunk);
    this.#chunks = [];
    if (this.#finished) writable.end();
  }

  destroy() {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#chunks = [];
    this.#out = null;
    killQuietly(this.proc);
  }
}
