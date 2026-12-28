/**
 * Server stream MP3 bawaan bot (Node.js 22+, tanpa dependency tambahan).
 *
 * Arsitektur:
 *   [yt-dlp / URL] -> [decoder ffmpeg -> PCM s16le 44.1kHz stereo]
 *        -> [PcmQueue + real-time pacer 50ms] (silence saat pause/idle)
 *        -> [1 encoder ffmpeg persisten -> MP3]
 *        -> [HTTP server: /stream.mp3 untuk semua listener]
 *
 * Cloudflare Quick Tunnel (src/music/tunnel.js) membungkus HTTP lokal ini
 * menjadi link https://xxxx.trycloudflare.com/stream.mp3 untuk radio IMVU.
 *
 * Keuntungan:
 *   - URL radio di room IMVU tetap (tidak ganti tiap lagu).
 *   - Saat !skip / !pause / !resume / lagu berganti, koneksi listener TIDAK putus.
 *   - Audio tidak ditulis ke disk.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import ffmpegPath from 'ffmpeg-static';

function resolveFfmpegPath() {
  const custom = (process.env.FFMPEG_PATH || '').trim();
  if (custom) return custom;
  if (ffmpegPath && existsSync(ffmpegPath)) return ffmpegPath;
  return 'ffmpeg';
}

const SAMPLE_RATE = 44100;
const CHANNELS = 2;
const BYTES_PER_SAMPLE = 2; // s16le
const BYTES_PER_SECOND = SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE; // 176400
const TICK_MS = 50;
const CHUNK_BYTES = (BYTES_PER_SECOND * TICK_MS) / 1000; // 8820 byte
const MAX_BUFFER_BYTES = BYTES_PER_SECOND * 8; // ~1.4 MB (hemat RAM di Wispbyte)
const RESUME_BUFFER_BYTES = BYTES_PER_SECOND * 4;
const MAX_CLIENT_BACKLOG_BYTES = 1024 * 1024; // listener lambat diputus, nanti sambung lagi
const SILENCE_CHUNK = Buffer.alloc(CHUNK_BYTES);

/** Baca konfigurasi server stream lokal dari environment variable. */
export function getStreamConfig() {
  const rawPort = Number.parseInt((process.env.STREAM_PORT || '8888').trim(), 10);
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort < 65536 ? rawPort : 8888;
  const host = (process.env.STREAM_HOST || '127.0.0.1').trim() || '127.0.0.1';
  const rawBitrate = Number.parseInt((process.env.STREAM_BITRATE || '128').trim(), 10);
  const bitrate = Number.isFinite(rawBitrate) && rawBitrate >= 32 && rawBitrate <= 320 ? rawBitrate : 128;
  const stationName = (process.env.STREAM_STATION_NAME || 'IMVU Music Bot').trim() || 'IMVU Music Bot';
  return { host, port, bitrate, stationName, path: '/stream.mp3' };
}

/** Antrean buffer PCM O(1) tanpa copy buffer besar. */
class PcmQueue {
  #chunks = [];
  #headOffset = 0;
  #length = 0;

  get length() {
    return this.#length;
  }

  push(chunk) {
    if (!chunk || chunk.length === 0) return;
    this.#chunks.push(chunk);
    this.#length += chunk.length;
  }

  clear() {
    this.#chunks = [];
    this.#headOffset = 0;
    this.#length = 0;
  }

  /** Ambil tepat `size` byte; sisanya diisi silence (0x00) jika kurang. */
  readExact(size) {
    if (this.#length === 0) return SILENCE_CHUNK;
    if (this.#chunks.length === 1 && this.#headOffset === 0 && this.#chunks[0].length === size) {
      const exact = this.#chunks.pop();
      this.#length = 0;
      return exact;
    }

    const out = Buffer.alloc(size);
    let written = 0;
    while (written < size && this.#chunks.length > 0) {
      const head = this.#chunks[0];
      const avail = head.length - this.#headOffset;
      const take = Math.min(avail, size - written);
      head.copy(out, written, this.#headOffset, this.#headOffset + take);
      written += take;
      this.#headOffset += take;
      this.#length -= take;
      if (this.#headOffset >= head.length) {
        this.#chunks.shift();
        this.#headOffset = 0;
      }
    }
    return out;
  }
}

function killQuietly(proc) {
  if (!proc || proc.killed) return;
  try {
    proc.kill('SIGTERM');
  } catch {
    // abaikan jika proses sudah berhenti
  }
  const timer = setTimeout(() => {
    try {
      if (!proc.killed && proc.exitCode === null) proc.kill('SIGKILL');
    } catch {
      // abaikan
    }
  }, 1500);
  timer.unref?.();
}

export class LocalStreamServer {
  constructor(config = getStreamConfig()) {
    this.config = config;
    this.server = null;
    this.clients = new Set();
    this.publicUrl = ''; // URL HTTPS dari Cloudflare Quick Tunnel

    this.encoder = null;
    this.pcmQueue = new PcmQueue();
    this.pacerTimer = null;
    this.nextTickNs = 0n;

    this.decoder = null;
    this.ytdlp = null;
    this.decoderEnded = false;
    this.decoderPaused = false;
    this.decodedBytes = 0;
    this.elapsedBytes = 0;
    this.trackToken = 0;
    this.state = 'idle'; // 'idle' | 'playing' | 'paused'
    this.currentMeta = null;
    this.stopped = false;
    this.listening = false;

    this.onTrackEnd = null;
    this.onTrackError = null;
  }

  get status() {
    if (this.state === 'playing') return 'playing';
    if (this.state === 'paused') return 'paused';
    return 'idle';
  }

  get elapsedSeconds() {
    return Math.floor(this.elapsedBytes / BYTES_PER_SECOND);
  }

  /** URL HTTPS lengkap untuk radio room IMVU (kosong jika tunnel belum siap). */
  get listenUrl() {
    return this.publicUrl ? `${this.publicUrl}${this.config.path}` : '';
  }

  /** Jumlah listener yang sedang tersambung ke /stream.mp3. */
  get listenerCount() {
    return this.clients.size;
  }

  setPublicUrl(url) {
    this.publicUrl = (url || '').replace(/\/+$/, '');
  }

  /** Jalankan server HTTP lokal, encoder persisten, dan pacer. */
  async start() {
    this.stopped = false;
    await this.#startServer();
    this.#startEncoder();
    this.#startPacer();
  }

  #startServer() {
    if (this.listening) return Promise.resolve();
    const { host, port, bitrate, stationName, path: streamPath } = this.config;

    const server = http.createServer((req, res) => {
      let pathname = '/';
      try {
        pathname = new URL(req.url || '/', 'http://localhost').pathname;
      } catch {
        // pakai '/'
      }

      const headers = {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'icy-name': stationName,
        'icy-br': String(bitrate),
      };

      if (req.method === 'HEAD' && (pathname === streamPath || pathname === '/')) {
        res.writeHead(200, headers);
        res.end();
        return;
      }

      if (req.method !== 'GET' || (pathname !== streamPath && pathname !== '/')) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end(`Not found. Use ${streamPath}`);
        return;
      }

      res.writeHead(200, headers);
      res.flushHeaders?.();
      req.socket?.setNoDelay?.(true);
      req.socket?.setKeepAlive?.(true, 30_000);

      const client = { res };
      this.clients.add(client);
      console.log(`Stream listener connected (${this.clients.size} active).`);

      const cleanup = () => {
        if (this.clients.delete(client)) {
          console.log(`Stream listener disconnected (${this.clients.size} active).`);
        }
      };
      req.on('close', cleanup);
      res.on('close', cleanup);
      res.on('error', cleanup);
    });

    server.keepAliveTimeout = 0;
    server.requestTimeout = 0;
    server.on('clientError', (error, socket) => {
      try {
        socket.destroy();
      } catch {
        // abaikan
      }
    });

    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.removeListener('error', reject);
        this.server = server;
        this.listening = true;
        console.log(
          `Local MP3 stream server ready at http://${host}:${port}${streamPath} (${bitrate} kbps).`
        );
        resolve();
      });
    });
  }

  #broadcast(mp3Chunk) {
    for (const client of this.clients) {
      const { res } = client;
      if (res.destroyed || res.writableEnded) {
        this.clients.delete(client);
        continue;
      }
      // Listener yang tertinggal jauh diputus supaya RAM bot aman; pemutar biasanya menyambung ulang.
      if (res.writableLength > MAX_CLIENT_BACKLOG_BYTES) {
        try {
          res.destroy();
        } catch {
          // abaikan
        }
        this.clients.delete(client);
        continue;
      }
      try {
        res.write(mp3Chunk);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  #startEncoder() {
    if (this.encoder && !this.encoder.killed) return;
    const proc = spawn(resolveFfmpegPath(), [
      '-hide_banner',
      '-loglevel', 'error',
      '-f', 's16le',
      '-ar', String(SAMPLE_RATE),
      '-ac', String(CHANNELS),
      // Tanpa ini ffmpeg menunggu ~5 detik sebelum mengeluarkan MP3 pertama.
      '-analyzeduration', '0',
      '-probesize', '32',
      '-i', 'pipe:0',
      '-codec:a', 'libmp3lame',
      '-b:a', `${this.config.bitrate}k`,
      '-ar', String(SAMPLE_RATE),
      '-ac', String(CHANNELS),
      '-write_xing', '0',
      '-id3v2_version', '0',
      '-f', 'mp3',
      'pipe:1',
    ], { stdio: ['pipe', 'pipe', 'pipe'] });

    this.encoder = proc;

    proc.stdin.on('error', () => {
      // abaikan EPIPE saat shutdown/restart
    });

    proc.stdout.on('data', (mp3Chunk) => {
      this.#broadcast(mp3Chunk);
    });

    proc.stderr.on('data', (chunk) => {
      const msg = chunk.toString().trim();
      if (msg) console.warn(`[ffmpeg-encoder] ${msg}`);
    });

    proc.on('close', (code) => {
      if (this.encoder === proc) {
        this.encoder = null;
        if (!this.stopped) {
          console.warn(`MP3 encoder exited (code ${code}), restarting...`);
          setTimeout(() => {
            if (!this.stopped) this.#startEncoder();
          }, 500).unref?.();
        }
      }
    });

    proc.on('error', (error) => {
      console.error(`Failed to start ffmpeg encoder: ${error.message}`);
    });
  }

  #startPacer() {
    if (this.pacerTimer) return;
    const intervalNs = BigInt(TICK_MS) * 1_000_000n;
    this.nextTickNs = process.hrtime.bigint() + intervalNs;

    const tick = () => {
      if (this.stopped) {
        this.pacerTimer = null;
        return;
      }

      this.#pushTick();

      const now = process.hrtime.bigint();
      this.nextTickNs += intervalNs;
      // Jika CPU sempat lag > 500 ms, reset jadwal supaya audio tidak mengejar terlalu cepat.
      if (now - this.nextTickNs > 500_000_000n) {
        this.nextTickNs = now + intervalNs;
      }
      const waitMs = Math.max(0, Number(this.nextTickNs - now) / 1_000_000);
      this.pacerTimer = setTimeout(tick, waitMs);
      this.pacerTimer.unref?.();
    };

    this.pacerTimer = setTimeout(tick, TICK_MS);
    this.pacerTimer.unref?.();
  }

  #pushTick() {
    let chunk = SILENCE_CHUNK;

    if (this.state === 'playing') {
      if (this.pcmQueue.length > 0) {
        chunk = this.pcmQueue.readExact(CHUNK_BYTES);
        this.elapsedBytes += CHUNK_BYTES;

        if (this.decoderPaused && this.decoder && this.pcmQueue.length <= RESUME_BUFFER_BYTES) {
          this.decoderPaused = false;
          this.decoder.stdout?.resume();
        }
      } else if (this.decoderEnded) {
        const finishedMeta = this.currentMeta;
        const hadAudio = this.decodedBytes > 0;
        this.#resetDecoderState();
        this.state = 'idle';
        this.currentMeta = null;
        if (hadAudio) {
          this.onTrackEnd?.(finishedMeta);
        }
      }
    }

    if (this.encoder && !this.encoder.killed && this.encoder.stdin.writable) {
      try {
        this.encoder.stdin.write(chunk);
      } catch {
        // abaikan
      }
    }
  }

  #resetDecoderState() {
    const oldYtdlp = this.ytdlp;
    const oldDecoder = this.decoder;
    this.ytdlp = null;
    this.decoder = null;
    this.decoderEnded = false;
    this.decoderPaused = false;
    this.decodedBytes = 0;
    this.elapsedBytes = 0;
    this.pcmQueue.clear();
    killQuietly(oldYtdlp);
    killQuietly(oldDecoder);
  }

  /** Putar audio lewat yt-dlp -> ffmpeg -> server MP3 (YouTube/SoundCloud, tanpa file sementara). */
  playYtdlp({ ytdlpPath, url, title, cookies }) {
    const token = ++this.trackToken;
    this.#resetDecoderState();
    this.state = 'playing';
    this.currentMeta = { title, url, type: 'youtube' };
    this.decoderEnded = false;

    const ytdlpArgs = [
      '--no-playlist',
      '--no-warnings',
      '--js-runtimes', `node:${process.execPath}`,
      '-f', 'bestaudio/best',
      '--retries', '3',
      '--fragment-retries', '3',
    ];
    if (cookies) ytdlpArgs.push('--cookies', cookies);
    ytdlpArgs.push('-o', '-', url);

    const ytdlp = spawn(ytdlpPath, ytdlpArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    const decoder = spawn(resolveFfmpegPath(), [
      '-hide_banner',
      '-loglevel', 'error',
      '-i', 'pipe:0',
      '-vn',
      '-f', 's16le',
      '-ar', String(SAMPLE_RATE),
      '-ac', String(CHANNELS),
      'pipe:1',
    ], { stdio: ['pipe', 'pipe', 'pipe'] });

    this.ytdlp = ytdlp;
    this.decoder = decoder;

    let ytdlpErr = '';
    let ffmpegErr = '';
    ytdlp.stderr.on('data', (chunk) => {
      ytdlpErr = (ytdlpErr + chunk.toString()).slice(-800);
    });
    decoder.stderr.on('data', (chunk) => {
      ffmpegErr = (ffmpegErr + chunk.toString()).slice(-800);
    });

    ytdlp.stdout.on('error', () => {});
    decoder.stdin.on('error', () => {});
    ytdlp.stdout.pipe(decoder.stdin);

    this.#attachDecoder(decoder, token, () => {
      const detail = (ytdlpErr || ffmpegErr || 'no audio decoded').trim();
      return new Error(detail);
    });

    ytdlp.on('error', (error) => {
      if (token !== this.trackToken) return;
      this.decoderEnded = true;
      if (this.decodedBytes === 0) {
        this.#resetDecoderState();
        this.state = 'idle';
        this.currentMeta = null;
        this.onTrackError?.(new Error(`yt-dlp error: ${error.message}`), { title, url });
      }
    });

    ytdlp.on('close', (code) => {
      if (token !== this.trackToken) return;
      if (code !== 0 && !decoder.stdin.destroyed) {
        decoder.stdin.end();
      }
    });
  }

  /** Alias lama untuk playYtdlp. */
  playYouTube(options) {
    return this.playYtdlp(options);
  }

  /** Putar URL stream audio langsung (MP3/radio/stations.json). */
  playUrl({ url, title }) {
    const token = ++this.trackToken;
    this.#resetDecoderState();
    this.state = 'playing';
    this.currentMeta = { title, url, type: 'stream' };
    this.decoderEnded = false;

    const decoder = spawn(resolveFfmpegPath(), [
      '-hide_banner',
      '-loglevel', 'error',
      '-reconnect', '1',
      '-reconnect_streamed', '1',
      '-reconnect_delay_max', '5',
      '-i', url,
      '-vn',
      '-f', 's16le',
      '-ar', String(SAMPLE_RATE),
      '-ac', String(CHANNELS),
      'pipe:1',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    this.decoder = decoder;

    let ffmpegErr = '';
    decoder.stderr.on('data', (chunk) => {
      ffmpegErr = (ffmpegErr + chunk.toString()).slice(-800);
    });

    this.#attachDecoder(decoder, token, () => new Error((ffmpegErr || 'stream could not be decoded').trim()));
  }

  #attachDecoder(decoder, token, getError) {
    decoder.stdout.on('data', (chunk) => {
      if (token !== this.trackToken) return;
      this.decodedBytes += chunk.length;
      this.pcmQueue.push(chunk);
      if (this.pcmQueue.length >= MAX_BUFFER_BYTES && !this.decoderPaused) {
        this.decoderPaused = true;
        decoder.stdout.pause();
      }
    });

    decoder.on('error', (error) => {
      if (token !== this.trackToken) return;
      const meta = this.currentMeta;
      this.#resetDecoderState();
      this.state = 'idle';
      this.currentMeta = null;
      this.onTrackError?.(new Error(`ffmpeg error: ${error.message}`), meta);
    });

    decoder.on('close', () => {
      if (token !== this.trackToken) return;
      if (this.decodedBytes === 0) {
        const meta = this.currentMeta;
        this.#resetDecoderState();
        this.state = 'idle';
        this.currentMeta = null;
        this.onTrackError?.(getError(), meta);
        return;
      }
      this.decoderEnded = true;
    });
  }

  /** Pause: tahan decoder & kirim silence agar listener IMVU tidak terputus. */
  pause() {
    if (this.state !== 'playing') return false;
    this.state = 'paused';
    this.decoder?.stdout?.pause();
    return true;
  }

  /** Resume: lanjutkan dari posisi tepat saat di-pause. */
  resume() {
    if (this.state !== 'paused') return false;
    this.state = 'playing';
    if (!this.decoderPaused) {
      this.decoder?.stdout?.resume();
    }
    return true;
  }

  /** Hentikan track aktif tetapi server MP3 tetap hidup (mengirim silence). */
  stopTrack() {
    this.trackToken++;
    this.#resetDecoderState();
    this.state = 'idle';
    this.currentMeta = null;
  }

  /** Matikan streamer sepenuhnya saat bot dimatikan. */
  destroy() {
    this.stopped = true;
    this.trackToken++;
    if (this.pacerTimer) {
      clearTimeout(this.pacerTimer);
      this.pacerTimer = null;
    }
    this.#resetDecoderState();
    for (const client of this.clients) {
      try {
        client.res.end();
      } catch {
        // abaikan
      }
    }
    this.clients.clear();
    if (this.server) {
      try {
        this.server.close();
      } catch {
        // abaikan
      }
      this.server = null;
      this.listening = false;
    }
    killQuietly(this.encoder);
    this.encoder = null;
  }
}
