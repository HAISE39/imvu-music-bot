/** Antrean track untuk radio. Satu track sedang diputar, sisanya menunggu. */
export class Queue {
  #upcoming = [];
  #current = null;

  get current() {
    return this.#current;
  }

  get size() {
    return this.#upcoming.length;
  }

  get upcoming() {
    return [...this.#upcoming];
  }

  add(track) {
    this.#upcoming.push(track);
  }

  /** Ambil track berikutnya sebagai track yang sedang diputar. */
  next() {
    this.#current = this.#upcoming.shift() ?? null;
    return this.#current;
  }

  /** Ganti track yang sedang diputar tanpa mengubah daftar antrean. */
  replaceCurrent(track) {
    this.#current = track;
  }

  /** Hapus lagu antrean nomor `position` (mulai dari 1). Null jika tidak ada. */
  remove(position) {
    const index = position - 1;
    if (!Number.isInteger(index) || index < 0 || index >= this.#upcoming.length) return null;
    return this.#upcoming.splice(index, 1)[0];
  }

  /** Acak urutan lagu yang menunggu di antrean. */
  shuffle() {
    for (let i = this.#upcoming.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.#upcoming[i], this.#upcoming[j]] = [this.#upcoming[j], this.#upcoming[i]];
    }
  }

  /** Kosongkan lagu yang menunggu; track yang sedang diputar tetap. Jumlah yang dihapus. */
  clearUpcoming() {
    const count = this.#upcoming.length;
    this.#upcoming = [];
    return count;
  }

  /** Kosongkan antrean dan lupakan track yang sedang diputar. */
  clear() {
    this.#upcoming = [];
    this.#current = null;
  }
}
