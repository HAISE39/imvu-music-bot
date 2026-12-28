/**
 * Cloudflare Quick Tunnel (cloudflared): membungkus server MP3 lokal menjadi
 * link HTTPS gratis https://xxxx.trycloudflare.com tanpa akun atau kartu kredit.
 *
 * Binary cloudflared diunduh otomatis ke folder ./bin (atau pakai CLOUDFLARED_PATH).
 * Link quick tunnel berganti setiap cloudflared dijalankan ulang; bot otomatis
 * menyetel ulang link itu ke radio room IMVU lewat callback onUrlChange.
 */
import { spawn } from 'node:child_process';
import { chmod, mkdir, rename, stat, writeFile } from 'node:fs/promises';
import https from 'node:https';
import { Resolver } from 'node:dns/promises';
import path from 'node:path';

const BIN_DIR = path.resolve('bin');
const UPDATE_AFTER_MS = 7 * 24 * 60 * 60_000;
const RESTART_DELAYS_MS = [3000, 8000, 15000, 30000];
const TUNNEL_URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i;
const DNS_POLL_MS = 5000;
const DNS_SLOW_POLL_MS = 15_000;
const DNS_SLOW_AFTER_MS = 10 * 60_000;
// Jika DNS Cloudflare tidak kunjung terbit, buat tunnel baru (nama baru lebih cepat terbit).
const DNS_ROTATE_AFTER_MS = 5 * 60_000;
const MAX_DNS_ROTATIONS = 2;

// Resolver langsung ke DNS publik: tidak terkena cache NXDOMAIN milik resolver sistem.
const publicResolver = new Resolver({ timeout: 4000, tries: 1 });
publicResolver.setServers(['1.1.1.1', '8.8.8.8']);

/** Ambil IP publik host tunnel (lewat DNS publik + DoH); kosong jika belum terbit. */
async function resolveHost(url) {
  const host = new URL(url).hostname;
  try {
    const addresses = await publicResolver.resolve4(host);
    if (addresses?.length) return addresses;
  } catch {
    // coba DoH
  }
  const endpoints = [
    `https://cloudflare-dns.com/dns-query?name=${host}&type=A`,
    `https://dns.google/resolve?name=${host}&type=A`,
  ];
  for (const endpoint of endpoints) {
    try {
      const body = await fetch(endpoint, {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(6000),
      }).then((res) => res.json());
      const addresses = (body?.Answer || [])
        .filter((answer) => answer.type === 1 && answer.data)
        .map((answer) => answer.data);
      if (addresses.length) return addresses;
    } catch {
      // coba endpoint berikutnya
    }
  }
  return [];
}

/** True jika namanya sudah terbit DAN Cloudflare edge sudah melayani tunnel (bukan 530). */
async function hostResolves(url) {
  const host = new URL(url).hostname;
  const addresses = await resolveHost(url);
  if (addresses.length === 0) return false;

  return new Promise((resolve) => {
    const req = https.request(
      {
        host: addresses[0],
        servername: host,
        port: 443,
        path: '/',
        method: 'HEAD',
        headers: { host },
        timeout: 8000,
      },
      (res) => {
        res.resume();
        resolve((res.statusCode || 0) >= 200 && (res.statusCode || 0) < 400);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
    req.end();
  });
}

function binaryAsset() {
  if (process.platform === 'linux') {
    if (process.arch === 'arm64') return 'cloudflared-linux-arm64';
    if (process.arch === 'arm') return 'cloudflared-linux-arm';
    return 'cloudflared-linux-amd64';
  }
  if (process.platform === 'win32') {
    return process.arch === 'arm64' ? 'cloudflared-windows-arm64.exe' : 'cloudflared-windows-amd64.exe';
  }
  return null; // macOS: isi CLOUDFLARED_PATH dengan binary cloudflared
}

let binaryPromise = null;
let binaryCheckedAt = 0;

/** Lokasi binary cloudflared; diunduh otomatis di Linux/Windows. */
export function cloudflaredBinary() {
  if (process.env.CLOUDFLARED_PATH) return Promise.resolve(process.env.CLOUDFLARED_PATH);
  if (!binaryPromise || Date.now() - binaryCheckedAt > UPDATE_AFTER_MS) {
    binaryCheckedAt = Date.now();
    binaryPromise = installCloudflared().catch((error) => {
      binaryPromise = null;
      throw error;
    });
  }
  return binaryPromise;
}

async function installCloudflared() {
  const asset = binaryAsset();
  if (!asset) {
    throw new Error(
      'Automatic cloudflared download is only for Linux/Windows. Install cloudflared and set CLOUDFLARED_PATH.'
    );
  }
  const file = path.join(BIN_DIR, asset);
  const info = await stat(file).catch(() => null);
  if (info && Date.now() - info.mtimeMs < UPDATE_AFTER_MS) return file;

  try {
    const response = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`, {
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await mkdir(BIN_DIR, { recursive: true });
    await writeFile(`${file}.tmp`, Buffer.from(await response.arrayBuffer()));
    await chmod(`${file}.tmp`, 0o755);
    await rename(`${file}.tmp`, file);
  } catch (error) {
    if (!info) throw new Error(`Could not download cloudflared: ${error.message}`);
    console.warn('cloudflared update failed, using old copy:', error.message);
  }
  return file;
}

function killQuietly(proc) {
  if (!proc || proc.killed) return;
  try {
    proc.kill('SIGTERM');
  } catch {
    // abaikan
  }
  const timer = setTimeout(() => {
    try {
      if (!proc.killed && proc.exitCode === null) proc.kill('SIGKILL');
    } catch {
      // abaikan
    }
  }, 2000);
  timer.unref?.();
}

export class QuickTunnel {
  constructor({ host = '127.0.0.1', port, protocol = '' } = {}) {
    this.host = host;
    this.port = port;
    // Kosong = otomatis: cloudflared mencoba QUIC lalu fallback ke http2 (TCP) jika UDP diblokir.
    this.protocol = String(protocol || process.env.CLOUDFLARED_PROTOCOL || '').trim().toLowerCase();
    if (this.protocol === 'auto') this.protocol = '';
    this.url = ''; // URL yang dicetak cloudflared
    this.publicUrl = ''; // URL yang sudah bisa di-resolve publik dan siap dipakai IMVU
    this.onUrlChange = null;
    this.dnsToken = 0;
    this.dnsRotations = 0;

    this.proc = null;
    this.stopped = true;
    this.connecting = false;
    this.restartAttempt = 0;
    this.restartTimer = null;
    this.lastError = '';
  }

  get status() {
    if (this.publicUrl) return 'online';
    if (this.url) return 'waiting-dns';
    return this.connecting ? 'connecting' : 'offline';
  }

  /**
   * Jalankan cloudflared dan tunggu link trycloudflare.com pertama muncul.
   * onUrlChange baru dipanggil setelah nama host tunnel bisa di-resolve publik,
   * karena sejak Des 2026 Cloudflare kadang butuh puluhan detik - beberapa menit
   * untuk mempublikasikan DNS quick tunnel.
   */
  async start() {
    this.stopped = false;
    this.dnsRotations = 0;
    return this.#spawn();
  }

  /** Matikan lalu jalankan ulang cloudflared (link HTTPS akan berganti). */
  async restart() {
    this.#killProc();
    this.restartAttempt = 0;
    this.dnsRotations = 0;
    this.#clearRestart();
    this.stopped = false;
    return this.#spawn();
  }

  destroy() {
    this.stopped = true;
    this.#clearRestart();
    this.#killProc();
  }

  #clearRestart() {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  #killProc() {
    const proc = this.proc;
    this.proc = null;
    this.connecting = false;
    this.url = '';
    this.publicUrl = '';
    this.dnsToken++;
    if (proc) killQuietly(proc);
  }

  /** Tunggu sampai DNS publik mengenal URL tunnel, lalu beri tahu onUrlChange sekali. */
  async #confirmDns(url) {
    const token = ++this.dnsToken;
    const startedAt = Date.now();
    let lastLog = 0;
    while (!this.stopped && token === this.dnsToken) {
      if (await hostResolves(url)) {
        if (this.stopped || token !== this.dnsToken) return;
        if (this.url !== url) return;
        this.publicUrl = url;
        console.log(`Cloudflare tunnel is reachable: ${url}`);
        this.onUrlChange?.(url);
        return;
      }
      const waited = Date.now() - startedAt;
      if (waited >= DNS_ROTATE_AFTER_MS && this.dnsRotations < MAX_DNS_ROTATIONS && this.proc) {
        this.dnsRotations++;
        const host = new URL(url).hostname;
        console.warn(
          `Cloudflare has not published ${host} after ${Math.round(waited / 1000)}s. Creating a new quick tunnel (${this.dnsRotations}/${MAX_DNS_ROTATIONS})...`
        );
        this.#killProc();
        this.#clearRestart();
        this.stopped = false;
        void this.#spawn().catch((error) => console.warn('Cloudflare tunnel respawn failed:', error.message));
        return;
      }
      if (waited - lastLog >= 30_000) {
        lastLog = waited;
        console.log(
          `Waiting for Cloudflare DNS to publish ${new URL(url).hostname} (${Math.round(waited / 1000)}s). Cloudflare can take several minutes; the bot keeps waiting and will set the link when it resolves.`
        );
      }
      await new Promise((resolve) =>
        setTimeout(resolve, waited >= DNS_SLOW_AFTER_MS ? DNS_SLOW_POLL_MS : DNS_POLL_MS)
      );
    }
  }

  #spawn() {
    if (this.stopped) return Promise.resolve('');
    if (this.connecting && this._startPromise) return this._startPromise;

    this.connecting = true;
    this._startPromise = (async () => {
      const binary = await cloudflaredBinary();
      if (this.stopped) return '';

      return new Promise((resolve, reject) => {
        const args = ['tunnel', '--no-autoupdate', '--url', `http://${this.host}:${this.port}`];
        if (this.protocol) args.push('--protocol', this.protocol);

        const proc = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        this.proc = proc;
        this.lastError = '';

        let settled = false;
        let stderrTail = '';
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          this.connecting = false;
          this._startPromise = null;
          killQuietly(proc);
          reject(new Error(`Timed out waiting for Cloudflare tunnel URL${stderrTail ? `: ${stderrTail.split('\n').pop()}` : ''}`));
          if (!this.stopped) this.#scheduleRestart();
        }, 60_000);
        timer.unref?.();

        const onOutput = (chunk) => {
          const text = chunk.toString();
          stderrTail = (stderrTail + text).slice(-1500);
          const match = stderrTail.match(TUNNEL_URL_RE);
          if (!match) return;
          const url = match[0].replace(/\/+$/, '');
          if (url !== this.url) {
            const isFirst = !settled;
            this.url = url;
            this.publicUrl = '';
            this.lastError = '';
            this.restartAttempt = 0;
            if (isFirst) {
              clearTimeout(timer);
              settled = true;
              this.connecting = false;
              this._startPromise = null;
              console.log(`Cloudflare Quick Tunnel URL: ${url} (waiting for public DNS...)`);
              resolve(url);
            } else {
              console.log(`Cloudflare Quick Tunnel URL changed: ${url} (waiting for public DNS...)`);
            }
            void this.#confirmDns(url);
          }
        };

        proc.stderr.on('data', onOutput);
        proc.stdout.on('data', onOutput);

        proc.on('error', (error) => {
          if (!settled) {
            clearTimeout(timer);
            settled = true;
            this.connecting = false;
            this._startPromise = null;
            reject(new Error(`Could not start cloudflared: ${error.message}`));
          }
          if (this.proc === proc) this.proc = null;
          if (!this.stopped) this.#scheduleRestart();
        });

        proc.on('close', (code) => {
          if (this.proc === proc) this.proc = null;
          if (!settled) {
            clearTimeout(timer);
            settled = true;
            this.connecting = false;
            this._startPromise = null;
            const detail = stderrTail.trim().split('\n').slice(-3).join(' | ');
            reject(new Error(`cloudflared exited (code ${code})${detail ? `: ${detail}` : ''}`));
          }
          if (this.stopped) return;
          if (this.url || this.publicUrl) {
            this.url = '';
            this.publicUrl = '';
            this.dnsToken++;
            console.warn('Cloudflare tunnel disconnected. Restarting...');
          }
          this.#scheduleRestart();
        });
      });
    })().catch((error) => {
      this.connecting = false;
      this._startPromise = null;
      this.lastError = error.message;
      throw error;
    });

    return this._startPromise;
  }

  #scheduleRestart() {
    if (this.stopped || this.restartTimer) return;
    const idx = Math.min(this.restartAttempt, RESTART_DELAYS_MS.length - 1);
    const delay = RESTART_DELAYS_MS[idx];
    this.restartAttempt++;
    console.log(`Restarting Cloudflare tunnel in ${Math.round(delay / 1000)}s...`);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.stopped) return;
      this.#spawn().catch((error) => console.warn('Cloudflare tunnel restart failed:', error.message));
    }, delay);
    this.restartTimer.unref?.();
  }
}
