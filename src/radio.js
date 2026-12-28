import { Queue } from './music/queue.js';
import { findSoundCloudMatch, ytdlpBinary } from './music/youtube.js';

const HISTORY_LIMIT = 20;

/**
 * Pengendali radio satu room.
 *
 * Mode server stream bawaan + Cloudflare Quick Tunnel (utama):
 *   - Server MP3 lokal (LocalStreamServer) membungkus audio ke /stream.mp3.
 *   - Link HTTPS trycloudflare.com disetel SEKALI ke radio room IMVU.
 *   - Semua lagu YouTube, URL MP3, dan stations.json di-stream lewat server itu.
 *   - Saat ganti lagu / skip / pause / resume, URL IMVU TIDAK diganti dan koneksi tidak putus.
 *
 * Mode langsung (fallback jika streamer tidak tersedia):
 *   - Hanya bisa memutar URL MP3 langsung / stations.json dengan radio.setStation().
 */
export class RadioController {
  constructor(room, radio, streamer = null) {
    this.room = room; // BotRoom
    this.radio = radio; // RoomRadio dari @imvu/client
    this.streamer = streamer; // LocalStreamServer | null
    this.queue = new Queue();
    this.history = [];
    this.timer = null;
    this.startedAt = 0;
    this.remainingMs = 0;
    this.generation = 0;
    this.paused = false;
    this.roomRadioReady = false;

    if (this.streamer) {
      this.streamer.onTrackEnd = () => {
        void this.advance().catch((error) => console.error('Auto-next failed:', error.message));
      };
      this.streamer.onTrackError = (error, meta) => {
        void this.handleTrackError(error, meta).catch((err) =>
          console.error('Track error handler failed:', err.message)
        );
      };
    }
  }

  /** Lagu gagal diputar: coba cadangan SoundCloud untuk lagu YouTube, lalu lewati. */
  async handleTrackError(error, meta) {
    console.error(`Stream error for "${meta?.title || 'track'}":`, error.message);
    const current = this.queue.current;
    const isCurrent = Boolean(current && meta && current.url === meta.url);
    const fallbackOn = !/^(0|off|false|no)$/i.test((process.env.SOUNDCLOUD_FALLBACK || '').trim());

    if (isCurrent && current.type === 'youtube' && fallbackOn) {
      let match = null;
      try {
        match = await findSoundCloudMatch({ title: current.title, duration: current.duration });
      } catch (err) {
        console.warn('SoundCloud fallback search failed:', err.message);
      }
      if (match && this.queue.current === current) {
        console.log(`YouTube failed for "${current.title}"; trying SoundCloud: ${match.title}`);
        await this.room.say(`YouTube failed. Trying SoundCloud: ${match.title}`).catch(() => {});
        try {
          await this.startTrack(match, { remember: false });
          return;
        } catch (err) {
          console.error('SoundCloud fallback failed:', err.message);
        }
      }
    }

    await this.room
      .say(`Could not play: ${meta?.title || 'track'}. Skipping...`)
      .catch(() => {});
    await this.advance().catch((err) => console.error('Auto-skip failed:', err.message));
  }

  get current() {
    return this.queue.current;
  }

  get usesStreamer() {
    return Boolean(this.streamer);
  }

  get elapsedSeconds() {
    if (this.streamer) return this.streamer.elapsedSeconds;
    if (!this.startedAt || this.paused) return 0;
    return Math.floor((Date.now() - this.startedAt) / 1000);
  }

  clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  scheduleAdvance(ms) {
    this.clearTimer();
    if (!(ms > 0)) return;
    this.remainingMs = ms;
    this.startedAt = Date.now();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.advance().catch((error) => console.error('Auto-next failed:', error.message));
    }, ms);
    this.timer.unref?.();
  }

  /** Pastikan radio room IMVU mengarah ke link HTTPS stream bot (cukup 1 kali). */
  async ensureRoomRadio() {
    if (!this.streamer) return;
    const listenUrl = this.streamer.listenUrl;
    if (!listenUrl) return;

    const currentUrl = (this.radio.stationUrl || '').trim();
    const needsSet = currentUrl !== listenUrl;
    if (needsSet) {
      await this.radio.setStation(listenUrl, this.streamer.config.stationName || 'IMVU Music Bot');
    }
    if (needsSet || !this.roomRadioReady || this.radio.status !== 'playing') {
      await this.radio.start();
    }
    this.roomRadioReady = true;
  }

  async startTrack(track, { remember = true } = {}) {
    this.clearTimer();
    this.remainingMs = 0;
    const generation = ++this.generation;
    this.paused = false;

    if (this.streamer) {
      await this.ensureRoomRadio().catch((error) => {
        console.warn('Could not sync IMVU room radio URL:', error.message);
      });
      if (generation !== this.generation) return;

      if (track.type === 'youtube' || track.type === 'soundcloud') {
        const ytdlpPath = await ytdlpBinary();
        if (generation !== this.generation) return;
        this.streamer.playYtdlp({
          ytdlpPath,
          url: track.url,
          title: track.title,
          cookies: process.env.YTDLP_COOKIES || '',
        });
      } else {
        this.streamer.playUrl({
          url: track.url,
          title: track.title,
        });
      }

      if (remember) {
        this.history.push(track);
        if (this.history.length > HISTORY_LIMIT) this.history.shift();
      }
      return;
    }

    // Fallback tanpa server stream: pakai URL stream langsung pada radio IMVU.
    if (track.type === 'youtube' || track.type === 'soundcloud') {
      throw new Error('The local MP3 stream server is not running; YouTube songs cannot be played.');
    }
    await this.radio.setStation(track.url, track.title);
    if (!this.paused) await this.radio.start();
    if (remember) {
      this.history.push(track);
      if (this.history.length > HISTORY_LIMIT) this.history.shift();
    }
    if (track.duration > 0) {
      if (this.paused) this.remainingMs = track.duration * 1000;
      else this.scheduleAdvance(track.duration * 1000);
    }
  }

  /** Dipanggil saat lagu selesai: putar antrean berikutnya, atau idle (tetap on-air). */
  async advance() {
    const next = this.queue.next();
    if (!next) {
      this.clearTimer();
      this.remainingMs = 0;
      this.generation++;
      if (this.streamer) {
        this.streamer.stopTrack();
      } else {
        await this.radio.stop();
      }
      return null;
    }
    try {
      await this.startTrack(next);
    } catch (error) {
      console.error(`Skipping "${next.title}":`, error.message);
      if (this.current === next) return this.advance();
    }
    return next;
  }

  /**
   * Tambahkan track. Kalau belum ada yang diputar, langsung putar sekarang.
   * @returns {Promise<'playing'|'queued'>}
   */
  async play(track) {
    this.queue.add(track);
    if (this.current) {
      return 'queued';
    }
    const next = this.queue.next();
    try {
      await this.startTrack(next);
    } catch (error) {
      if (this.current === next) await this.advance();
      throw error;
    }
    return 'playing';
  }

  /** Lewati track sekarang dan putar track berikutnya. */
  async skip() {
    this.clearTimer();
    return this.advance();
  }

  /** Putar lagi track sebelumnya. Null jika belum ada riwayat. */
  async previous() {
    if (this.history.length < 2) return null;
    this.history.pop();
    const prev = this.history[this.history.length - 1];
    this.queue.replaceCurrent(prev);
    await this.startTrack(prev, { remember: false });
    return prev;
  }

  remove(position) {
    return this.queue.remove(position);
  }

  shuffle() {
    this.queue.shuffle();
  }

  clearQueue() {
    return this.queue.clearUpcoming();
  }

  /** Hentikan musik dan kosongkan antrean (server stream tetap siaga mengirim silence). */
  async stop() {
    this.clearTimer();
    this.queue.clear();
    this.generation++;
    this.history = [];
    this.remainingMs = 0;
    this.paused = false;
    if (this.streamer) {
      this.streamer.stopTrack();
    } else {
      await this.radio.stop();
    }
  }

  /** Pause: kirim silence agar listener IMVU tidak terputus. */
  async pause() {
    if (!this.current) return false;
    this.paused = true;
    if (this.streamer) {
      return this.streamer.pause();
    }
    this.clearTimer();
    if (this.remainingMs > 0) {
      this.remainingMs = Math.max(0, this.remainingMs - (Date.now() - this.startedAt));
    }
    await this.radio.stop();
    return true;
  }

  /** Lanjutkan track yang sedang di-pause. */
  async resume() {
    if (!this.current) return false;
    this.paused = false;
    if (this.streamer) {
      return this.streamer.resume();
    }
    await this.radio.start();
    if (this.remainingMs > 0) this.scheduleAdvance(Math.max(this.remainingMs, 1000));
    return true;
  }
}
