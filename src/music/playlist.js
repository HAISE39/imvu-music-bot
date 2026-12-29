/** Playlist cadangan room: diputar bergiliran saat tidak ada request. Disimpan di playlist.json. */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export const MAX_PLAYLIST = 300;

export class Playlist {
  #tracks = [];
  #index = 0;

  constructor(file = (process.env.PLAYLIST_FILE || '').trim() || 'playlist.json') {
    this.file = file;
    this.enabled = true;
    if (!existsSync(file)) return;
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'));
      this.enabled = data.enabled !== false;
      this.#tracks = (Array.isArray(data.tracks) ? data.tracks : []).filter((t) => t?.title && t?.url);
    } catch (error) {
      console.error(`Could not read ${file}:`, error.message);
      // Simpan file rusak supaya tidak tertimpa saat playlist diubah.
      renameSync(file, `${file}.broken`);
    }
  }

  get size() {
    return this.#tracks.length;
  }

  get tracks() {
    return [...this.#tracks];
  }

  #save() {
    const data = JSON.stringify({ enabled: this.enabled, tracks: this.#tracks }, null, 2);
    writeFileSync(`${this.file}.tmp`, data);
    renameSync(`${this.file}.tmp`, this.file);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.#save();
  }

  /** Tambah lagu; lagu yang sudah ada dilewati. Mengembalikan jumlah yang masuk. */
  add(tracks, addedBy = '') {
    const known = new Set(this.#tracks.map((t) => t.url));
    let added = 0;
    for (const { type, title, url, duration } of tracks) {
      if (known.has(url) || this.#tracks.length >= MAX_PLAYLIST) continue;
      known.add(url);
      this.#tracks.push({ type, title, url, duration, addedBy });
      added++;
    }
    if (added) this.#save();
    return added;
  }

  remove(position) {
    const index = position - 1;
    if (!Number.isInteger(index) || index < 0 || index >= this.#tracks.length) return null;
    const [removed] = this.#tracks.splice(index, 1);
    if (index < this.#index) this.#index--;
    this.#save();
    return removed;
  }

  clear() {
    const count = this.#tracks.length;
    this.#tracks = [];
    this.#index = 0;
    this.#save();
    return count;
  }

  shuffle() {
    for (let i = this.#tracks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.#tracks[i], this.#tracks[j]] = [this.#tracks[j], this.#tracks[i]];
    }
    this.#index = 0;
    this.#save();
  }

  /** Lagu berikutnya tanpa memajukan giliran. */
  peek() {
    return this.#tracks[this.#index % this.#tracks.length] ?? null;
  }

  next() {
    const track = this.peek();
    if (track) this.#index = (this.#index + 1) % this.#tracks.length;
    return track;
  }
}
