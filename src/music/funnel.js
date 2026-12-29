/**
 * Tailscale Funnel: link HTTPS tetap https://<nama>.<tailnet>.ts.net untuk server MP3 bot.
 *
 * tailscaled berjalan dalam mode userspace-networking, jadi tidak butuh root.
 * Kalau belum login, link login dan link pengaktifan Funnel dicetak ke Console.
 * Folder .tailscale/ menyimpan kunci mesin: jangan dibagikan dan jangan di-commit.
 */
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const DOWNLOADS = 'https://pkgs.tailscale.com/stable';
const ARCHES = { x64: 'amd64', arm64: 'arm64', arm: 'arm' };
const RESTART_DELAYS_MS = [5000, 15_000, 60_000, 300_000];
const SOCKET_WAIT_MS = 30_000;
// Cukup lama supaya sempat membuka link login atau link pengaktifan dari Console.
const APPROVAL_TIMEOUT_MS = 15 * 60_000;
// Dokumentasi Tailscale: nama DNS publik Funnel bisa butuh sampai 10 menit.
const DNS_WAIT_MS = 10 * 60_000;
const POLL_MS = 5000;
const APPROVAL_URL = /https:\/\/login\.tailscale\.com\/\S+/g;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref());

/** Folder berisi program tailscale dan tailscaled; diunduh sekali dari situs resmi Tailscale. */
async function binaryDir() {
  if (process.env.TAILSCALE_DIR) return path.resolve(process.env.TAILSCALE_DIR);
  const dir = path.resolve('bin', 'tailscale');
  if (existsSync(path.join(dir, 'tailscaled')) && existsSync(path.join(dir, 'tailscale'))) return dir;

  const arch = ARCHES[process.arch];
  if (process.platform !== 'linux' || !arch) {
    throw new Error('Automatic Tailscale download is only for Linux. Set TAILSCALE_DIR.');
  }
  const get = async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
    if (!response.ok) throw new Error(`Could not download Tailscale: HTTP ${response.status} for ${url}`);
    return response;
  };
  const index = await (await get(`${DOWNLOADS}/?mode=json`)).json();
  const file = index.Tarballs?.[arch];
  if (!file) throw new Error(`Tailscale has no download for ${arch}`);
  const archive = Buffer.from(await (await get(`${DOWNLOADS}/${file}`)).arrayBuffer());
  const expected = (await (await get(`${DOWNLOADS}/${file}.sha256`)).text()).trim().split(/\s+/)[0];
  if (createHash('sha256').update(archive).digest('hex') !== expected) {
    throw new Error('Tailscale download is damaged (checksum mismatch)');
  }

  await mkdir(dir, { recursive: true });
  const tgz = path.join(dir, file);
  await writeFile(tgz, archive);
  await run('tar', ['-xzf', tgz, '-C', dir, '--strip-components=1']);
  await rm(tgz);
  await chmod(path.join(dir, 'tailscale'), 0o755);
  await chmod(path.join(dir, 'tailscaled'), 0o755);
  return dir;
}

/** Antarmukanya sama dengan QuickTunnel, jadi index.js dan command chat memakai keduanya. */
export class TailscaleFunnel {
  constructor({ port, stateDir = '.tailscale' } = {}) {
    this.name = 'Tailscale';
    this.port = port;
    this.stateDir = path.resolve(stateDir);
    this.socket = path.join(this.stateDir, 'tailscaled.sock');
    this.url = '';
    this.publicUrl = '';
    this.lastError = '';
    this.onUrlChange = null;
    this.stopped = true;
    this.daemon = null;
    this.command = null;
    this.binDir = '';
    this.attempt = 0;
    this.token = 0;
  }

  get status() {
    if (this.publicUrl) return 'online';
    return this.stopped ? 'offline' : this.url ? 'waiting-dns' : 'connecting';
  }

  /** Langsung kembali; login dan Funnel disiapkan di belakang supaya bot tetap masuk room. */
  async start() {
    this.stopped = false;
    void this.#connect(++this.token);
    return this.url;
  }

  async restart() {
    this.#kill();
    this.attempt = 0;
    return this.start();
  }

  destroy() {
    this.stopped = true;
    this.token++;
    this.#kill();
  }

  #kill() {
    this.command?.kill();
    this.command = null;
    const daemon = this.daemon;
    this.daemon = null;
    daemon?.kill();
    this.url = '';
    this.publicUrl = '';
  }

  #stale(token) {
    return this.stopped || token !== this.token;
  }

  async #connect(token) {
    try {
      this.binDir = await binaryDir();
      if (this.#stale(token)) return;
      await this.#startDaemon(token);
      if (this.#stale(token)) return;

      if ((await this.#status()).BackendState !== 'Running') {
        await this.#login(token);
        if (this.#stale(token)) return;
      }
      await this.#cli(['funnel', '--bg', '--yes', `http://127.0.0.1:${this.port}`]);
      if (this.#stale(token)) return;

      const name = String((await this.#status()).Self?.DNSName || '').replace(/\.$/, '');
      if (!name) throw new Error('Tailscale gave no DNS name. Enable MagicDNS and HTTPS in the admin console.');
      this.url = `https://${name}`;
      this.attempt = 0;
      this.lastError = '';
      console.log(`Tailscale Funnel URL: ${this.url} (waiting until it is reachable...)`);
      await this.#publish(token);
    } catch (error) {
      if (this.#stale(token)) return;
      this.lastError = error.message;
      console.warn(`Tailscale Funnel failed: ${error.message}`);
      this.#retry(token);
    }
  }

  #retry(token) {
    this.#kill();
    const delay = RESTART_DELAYS_MS[Math.min(this.attempt++, RESTART_DELAYS_MS.length - 1)];
    console.log(`Restarting Tailscale in ${delay / 1000}s...`);
    setTimeout(() => {
      if (!this.#stale(token)) void this.#connect(token);
    }, delay).unref();
  }

  async #startDaemon(token) {
    await mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    await rm(this.socket, { force: true });
    const daemon = spawn(
      path.join(this.binDir, 'tailscaled'),
      ['--tun=userspace-networking', `--statedir=${this.stateDir}`, `--socket=${this.socket}`, '--port=0'],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );
    this.daemon = daemon;
    let tail = '';
    daemon.stderr.on('data', (chunk) => (tail = (tail + chunk).slice(-600)));
    const exited = (reason) => {
      if (this.daemon !== daemon || this.#stale(token)) return;
      this.lastError = `tailscaled stopped (${reason}): ${tail.trim().split('\n').at(-1) || ''}`;
      console.warn(this.lastError);
      this.#retry(++this.token);
    };
    daemon.on('error', (error) => exited(error.message));
    daemon.on('exit', (code, signal) => exited(signal || `code ${code}`));

    const deadline = Date.now() + SOCKET_WAIT_MS;
    while (!existsSync(this.socket)) {
      if (this.#stale(token)) return;
      if (Date.now() > deadline) throw new Error('tailscaled did not start in time');
      await sleep(200);
    }
  }

  async #login(token) {
    const args = ['up', `--hostname=${process.env.TS_HOSTNAME || 'imvu-bot'}`, '--accept-dns=false'];
    const key = (process.env.TS_AUTHKEY || '').trim();
    const keyFile = path.join(this.stateDir, 'authkey');
    if (key) {
      // Lewat file supaya kunci tidak muncul di daftar proses atau pesan error.
      await writeFile(keyFile, key, { mode: 0o600 });
      args.push(`--auth-key=file:${keyFile}`);
    }
    try {
      if (!this.#stale(token)) await this.#cli(args);
    } finally {
      await rm(keyFile, { force: true });
    }
  }

  async #status() {
    const { stdout } = await run(path.join(this.binDir, 'tailscale'), [`--socket=${this.socket}`, 'status', '--json'], {
      timeout: 30_000,
    });
    return JSON.parse(stdout);
  }

  /** Jalankan command tailscale; link persetujuan yang muncul diteruskan ke Console. */
  #cli(args) {
    return new Promise((resolve, reject) => {
      const child = spawn(path.join(this.binDir, 'tailscale'), [`--socket=${this.socket}`, ...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.command = child;
      const shown = new Set();
      let output = '';
      const onOutput = (chunk) => {
        output = (output + chunk).slice(-1500);
        for (const url of output.match(APPROVAL_URL) || []) {
          // Tunggu sampai barisnya lengkap supaya link tidak terpotong.
          if (shown.has(url) || !new RegExp(`${url.replace(/[.?+*]/g, '\\$&')}\\s`).test(output)) continue;
          shown.add(url);
          console.log(`ACTION NEEDED, open this link to approve Tailscale: ${url}`);
        }
      };
      child.stdout.on('data', onOutput);
      child.stderr.on('data', onOutput);
      const timer = setTimeout(() => child.kill(), APPROVAL_TIMEOUT_MS);
      timer.unref();
      child.on('error', reject);
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`tailscale ${args[0]} failed: ${output.trim().split('\n').slice(-3).join(' | ') || `code ${code}`}`));
      });
    });
  }

  /** Pasang link setelah bisa dibuka, atau setelah 10 menit kalau server tidak bisa mengeceknya sendiri. */
  async #publish(token) {
    const deadline = Date.now() + DNS_WAIT_MS;
    let reachable = false;
    while (!reachable && Date.now() < deadline) {
      if (this.#stale(token)) return;
      try {
        const response = await fetch(`${this.url}/stream.mp3`, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
        reachable = response.ok;
      } catch {
        // DNS atau sertifikat belum siap
      }
      if (!reachable) await sleep(POLL_MS);
    }
    if (this.#stale(token)) return;
    if (!reachable) console.warn(`Could not open ${this.url} from this server. Test it in a browser.`);
    this.publicUrl = this.url;
    this.onUrlChange?.(this.url);
  }
}
