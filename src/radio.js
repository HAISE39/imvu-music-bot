import { Queue } from './music/queue.js';

/**
 * Pengendali radio satu room.
 * Radio IMVU hanya memutar MP3. Setiap perubahan (setStation, start, stop)
 * butuh hak owner atau moderator room.
 */
export class RadioController {
  constructor(room, radio) {
    this.room = room; // BotRoom
    this.radio = radio; // RoomRadio dari @imvu/client
    this.queue = new Queue();
  }

  get current() {
    return this.queue.current;
  }

  async startTrack(track) {
    await this.radio.setStation(track.url, track.title);
    await this.radio.start();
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
    const next = this.queue.next();
    if (!next) {
      this.queue.clear();
      await this.radio.stop();
      return null;
    }
    await this.startTrack(next);
    return next;
  }

  /** Matikan radio dan kosongkan antrean. */
  async stop() {
    this.queue.clear();
    await this.radio.stop();
  }

  /** Radio IMVU tidak punya pause, jadi pause = stop. Antrean tetap disimpan. */
  async pause() {
    if (!this.current) return false;
    await this.radio.stop();
    return true;
  }

  /** Lanjutkan track yang sedang diputar. */
  async resume() {
    if (!this.current) return false;
    await this.radio.start();
    return true;
  }
}
