/**
 * Posisi avatar bot di room (!here milik owner room).
 *
 * Di IMVU, avatar berada di "seat" milik sebuah furnitur. Client menyiarkan posisinya
 * lewat chat: "*msg SeatAssignment 3 <cid> <seat> <furni>" (3 = pengirim sendiri). Bot memakai baris yang sama.
 *
 * Bot hanya pindah lewat takeOver() (!here): bot menempati seat owner setelah owner
 * meninggalkan seat itu. Tidak ada jalan lain yang memindahkan bot.
 */
const SEAT_LINE = /^\*msg SeatAssignment (\S+) (\d+) (-?\d+) (-?\d+)\s*$/;
const RESEND_MS = 4000;
// Siaran rutin tiap client; perintah "*" lain dicatat untuk mempelajari format aksi berdua.
const ROUTINE = /^\*(putOnOutfit|uid|imvu:isPureUser|imvu:trigger|msg SeatAssignment)\b/;
const MAX_SAMPLES = 40;
const POLL_MS = 500;
const REFRESH_EVERY = 10; // cek ulang posisi owner ke server sekitar tiap 5 detik
const WAIT_MS = 10 * 60_000;

export class Seats {
  #rooms = new Map(); // roomId -> { known, mine, pending, listener }
  #sampled = false;
  #samples = new Set();

  constructor(bot, { pollMs = POLL_MS, waitMs = WAIT_MS, refreshEvery = REFRESH_EVERY } = {}) {
    this.bot = bot;
    this.pollMs = pollMs;
    this.waitMs = waitMs;
    this.refreshEvery = refreshEvery;
    const watch = (room) =>
      void this.#watch(room).catch((error) => console.warn('Could not watch room seats:', error.message));
    bot.on('roomJoin', watch);
    bot.on('roomRejoin', watch);
    // User baru belum tahu posisi bot, jadi posisinya disiarkan ulang.
    bot.on('participantJoin', (participant, room) => {
      setTimeout(() => {
        const { mine } = this.#state(room.id);
        if (mine) void this.#announce(room, mine).catch(() => {});
      }, RESEND_MS).unref?.();
    });
  }

  #state(roomId) {
    if (!this.#rooms.has(roomId)) {
      this.#rooms.set(roomId, { known: new Map(), mine: null, pending: null, listener: null });
    }
    return this.#rooms.get(roomId);
  }

  async #watch(room) {
    const state = this.#state(room.id);
    state.listener?.close();
    this.#cancel(state);
    state.mine = null;
    const { imqQueue, imqMessagesMount } = room.session.chat;
    state.listener = await this.bot.client.realtime.listen(imqQueue, imqMessagesMount, ({ message }) =>
      this.hear(room.id, message)
    );
  }

  /** Pelajari format dan seat yang ada dari siaran client lain. */
  hear(roomId, raw) {
    let line = '';
    try {
      line = String((typeof raw === 'string' ? JSON.parse(raw) : raw)?.message ?? '');
    } catch {
      return;
    }
    const me = String(this.bot.client.rest.cid);
    if (!new RegExp(`^\\*msg \\S+ \\d+ ${me}\\b`).test(line)) this.#sample(line);
    const match = line.match(SEAT_LINE);
    if (!match || match[2] === me) return;
    if (!this.#sampled) {
      this.#sampled = true;
      console.log(`Seat sample: ${line}`);
    }
    const state = this.#state(roomId);
    this.#remember(state, match[4], Number(match[3]));
  }

  #sample(line) {
    if (!line.startsWith('*') || ROUTINE.test(line) || this.#samples.size >= MAX_SAMPLES) return;
    // "*use" dengan daftar panjang hanyalah siaran outfit.
    if (/^\*use\s/.test(line) && line.trim().split(/\s+/).length > 5) return;
    // Satu contoh per jenis aksi, bukan per pasangan orang.
    const kind = line.match(/^\*msg (\S+)/)?.[1] ?? line.split(/\s/, 1)[0];
    if (this.#samples.has(kind)) return;
    this.#samples.add(kind);
    const text = line.replace(/[\p{Cc}]/gu, ' ').slice(0, 200);
    console.log(`Action sample: ${text}`);
  }

  #remember(state, furni, seat) {
    if (!state.known.has(furni)) state.known.set(furni, new Set());
    state.known.get(furni).add(seat);
  }

  #cancel(state) {
    const pending = state.pending;
    if (!pending) return;
    state.pending = null;
    clearTimeout(pending.timer);
    pending.end?.('cancelled');
  }

  /**
   * !here: ambil alih seat yang sedang dipakai owner. Kalau owner masih duduk di situ,
   * bot menunggu sampai seat itu kosong, baru pindah. Dipanggil lagi = ganti target.
   * @returns {Promise<'moved' | 'waiting' | 'no-seat'>}
   */
  async takeOver(room, userId) {
    const ownerId = String(userId);
    const target = room.participant(ownerId);
    if (!target) return 'no-seat';
    if (!Number(target.seatFurniId)) await target.refresh?.().catch(() => {});
    const furni = String(target.seatFurniId || '');
    const seat = Number(target.seatNumber) || 0;
    if (!furni || !seat) return 'no-seat';

    const state = this.#state(room.id);
    this.#cancel(state);
    this.#remember(state, furni, seat);
    const free = () => !this.#occupied(room, furni, seat);
    if (free()) {
      await this.#sit(room, state, furni, seat);
      return 'moved';
    }

    const pending = { timer: null, end: null };
    state.pending = pending;
    let ticks = 0;
    const tick = async () => {
      if (state.pending !== pending) return;
      ticks++;
      if (ticks % this.refreshEvery === 0) await target.refresh?.().catch(() => {});
      if (state.pending !== pending) return;
      if (free()) {
        state.pending = null;
        pending.end?.('moved');
        await this.#sit(room, state, furni, seat).catch((error) => console.warn('Could not take the seat:', error.message));
        return;
      }
      pending.timer = setTimeout(tick, this.pollMs).unref?.();
    };
    pending.timer = setTimeout(tick, this.pollMs).unref?.();
    // Batas tunggu supaya tidak menunggu selamanya kalau owner tidak pernah pindah.
    const expiry = setTimeout(() => {
      if (state.pending === pending) this.#cancel(state);
    }, this.waitMs).unref?.();
    const stop = pending.end;
    pending.end = (result) => {
      clearTimeout(expiry);
      stop?.(result);
    };
    return 'waiting';
  }

  /** Apakah seat dipakai orang lain (bukan bot). */
  #occupied(room, furni, seat) {
    const me = String(this.bot.client.rest.cid);
    for (const [id, other] of room.participants) {
      if (String(id) === me) continue;
      if (String(other.seatFurniId || '') === furni && Number(other.seatNumber) === seat) return true;
    }
    return false;
  }

  async #sit(room, state, furni, seat) {
    await this.#announce(room, { seat, furni: furni });
    state.mine = { seat, furni };
    // Catatan server dibaca client yang baru masuk; siaran chat hanya untuk yang sudah di room.
    await this.bot.client
      .request(room.session.participantUrl, { method: 'POST', data: { seat_number: seat, seat_furni_id: Number(furni) } })
      .catch((error) => console.warn('Could not save the bot seat:', error.message));
  }

  #announce(room, { seat, furni }) {
    return room.say(`*msg SeatAssignment 3 ${this.bot.client.rest.cid} ${seat} ${furni}`);
  }
}
