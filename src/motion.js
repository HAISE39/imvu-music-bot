/**
 * Gerakan avatar bot: hanya animasi di tempat, tidak pernah memindahkan bot.
 * Bot hanya pindah lewat !here milik owner room (lihat seats.js).
 * Animasinya diputar aplikasi tiap penonton setelah membaca baris "*imvu:trigger <kata>".
 */
const TRIGGER_WORD = /^[\p{L}\p{N}_.:-]{1,40}$/u;
// Satu gerakan memakai 2 baris dari jatah 3 baris per 5 detik, jadi harus dijarangkan.
const GAP_MS = 10_000;

/** Pilih gerakan dari isi jawaban bot. */
export function moodFor(text) {
  if (/wk(wk)+|ha(ha)+|hehe|😂|🤣/iu.test(text)) return 'smile';
  if (/(?<!\p{L})(ogah|males|malas|nggak|enggak|gak|ga|tidak|jangan|no|nope)(?!\p{L})/iu.test(text)) return 'nope';
  return 'nod';
}

export class Motion {
  #last = new Map(); // roomId -> waktu gerakan terakhir

  constructor(seats, { gapMs = GAP_MS } = {}) {
    this.gapMs = gapMs;
  }

  /** Tahan gerakan otomatis selama jeda, karena avatar sedang dipakai aksi lain. */
  hold(room) {
    this.#last.set(room.id, Date.now());
  }

  /**
   * Mainkan animasi di tempat. Tidak pernah melempar error: chat tetap jalan tanpa gerakan.
   * @returns {Promise<boolean>} false jika dilewati karena jeda, kata tidak sah, atau gagal terkirim.
   */
  async perform(room, target, word, { force = false } = {}) {
    if (!TRIGGER_WORD.test(word)) return false;
    const now = Date.now();
    if (!force && now - (this.#last.get(room.id) ?? -Infinity) < this.gapMs) return false;
    this.#last.set(room.id, now);
    try {
      await room.say(`*imvu:trigger ${word}`);
      return true;
    } catch (error) {
      console.warn('Avatar motion failed:', error.message);
      return false;
    }
  }
}
