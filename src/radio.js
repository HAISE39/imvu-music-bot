import { Queue } from './music/queue.js';

/** Jeda kecil setelah durasi lagu habis, supaya stream sempat selesai. */
const END_BUFFER_MS = 1500;
const HISTORY_LIMIT = 20;

/**
 * Pengendali radio satu room.
 * Radio IMVU hanya memutar MP3. Setiap perubahan (setStation, start, stop)
 * butuh hak owner atau moderator room.
 *
 * Track yang punya durasi dijadwalkan lanjut otomatis ke antrean berikutnya
 * saat habis. Track Dropbox tidak punya durasi, jadi moderator memakai !skip.
 * Stasiun radio tanpa durasi dibiarkan terus berbunyi.
 */
export class RadioController {
  constructor(room, radio) {
    this.room = room; // BotRoom
    this.radio = radio; // RoomRadio dari @imvu/client
    this.queue = new Queue();
    this.history = [];
    this.timer = null;
    this.startedAt = 0;
    this.remainingMs = 0;
  }

  get current() {
    return this.queue.current;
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
    }, ms + END_BUFFER_MS);
    this.timer.unref?.();
  }

  async startTrack(track, { remember = true } = {}) {
    this.clearTimer();
    this.remainingMs = 0;
    // Track Dropbox belum punya URL: minta link sementara tepat sebelum diputar.
    const url = typeof track.resolve === 'function' ? await track.resolve() : track.url;
    await this.radio.setStation(url, track.title);
    await this.radio.start();
    if (remember) {
      this.history.push(track);
      if (this.history.length > HISTORY_LIMIT) this.history.shift();
    }
    if (track.duration > 0) this.scheduleAdvance(track.duration * 1000);
  }

  /** Dipanggil saat lagu selesai: putar antrean berikutnya, atau matikan radio. */
  async advance() {
    const next = this.queue.next();
    if (!next) {
      this.clearTimer();
      this.remainingMs = 0;
      await this.radio.stop();
      return null;
    }
    await this.startTrack(next);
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
    await this.startTrack(this.queue.next());
    return 'playing';
  }

  /**
   * Lewati track sekarang dan putar track berikutnya.
   * @returns {Promise<{title: string, url: string} | null>} null jika antrean habis.
   */
  async skip() {
    this.clearTimer();
    const next = this.queue.next();
    if (!next) {
      this.queue.clear();
      this.remainingMs = 0;
      await this.radio.stop();
      return null;
    }
    await this.startTrack(next);
    return next;
  }

  /** Putar lagi track sebelumnya. Null jika belum ada riwayat. */
  async previous() {
    if (this.history.length < 2) return null;
    this.history.pop(); // buang track yang sedang diputar
    const prev = this.history[this.history.length - 1];
    this.queue.replaceCurrent(prev);
    await this.startTrack(prev, { remember: false });
    return prev;
  }

  /** Hapus lagu antrean nomor `position` (mulai dari 1). */
  remove(position) {
    return this.queue.remove(position);
  }

  /** Acak urutan antrean. */
  shuffle() {
    this.queue.shuffle();
  }

  /** Kosongkan antrean yang menunggu (track sekarang tetap). */
  clearQueue() {
    return this.queue.clearUpcoming();
  }

  /** Matikan radio dan kosongkan antrean. */
  async stop() {
    this.clearTimer();
    this.queue.clear();
    this.history = [];
    this.remainingMs = 0;
    await this.radio.stop();
  }

  /** Radio IMVU tidak punya pause, jadi pause = stop. Antrean tetap disimpan. */
  async pause() {
    if (!this.current) return false;
    this.clearTimer();
    if (this.remainingMs > 0) {
      this.remainingMs = Math.max(0, this.remainingMs - (Date.now() - this.startedAt));
    }
    await this.radio.stop();
    return true;
  }

  /** Lanjutkan track yang sedang diputar. */
  async resume() {
    if (!this.current) return false;
    await this.radio.start();
    if (this.remainingMs > 0) this.scheduleAdvance(Math.max(this.remainingMs, 1000));
    return true;
  }
}
