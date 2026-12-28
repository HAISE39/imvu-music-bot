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

  /** Kosongkan antrean dan lupakan track yang sedang diputar. */
  clear() {
    this.#upcoming = [];
    this.#current = null;
  }
}
