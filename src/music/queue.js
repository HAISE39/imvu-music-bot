/** Antrean request yang menunggu diputar. */
export class Queue {
  #upcoming = [];

  get size() {
    return this.#upcoming.length;
  }

  get upcoming() {
    return [...this.#upcoming];
  }

  add(track) {
    this.#upcoming.push(track);
  }

  /** Ambil lagu berikutnya. Null jika kosong. */
  shift() {
    return this.#upcoming.shift() ?? null;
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

  /** Kosongkan antrean. Mengembalikan jumlah yang dihapus. */
  clear() {
    const count = this.#upcoming.length;
    this.#upcoming = [];
    return count;
  }
}
