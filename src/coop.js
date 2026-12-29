/**
 * Aksi berdua IMVU (pelukan, tos, dan sejenisnya), dimainkan kedua avatar sekaligus.
 * Format terekam dari client asli di room (2026-12-30):
 *   "*msg TwoPartyAction:/hug 3 <cid pelaku> 2 <cid partner>"   (3 = pengirim sendiri, 2 = orang lain)
 */
const COMMAND = /^\/?([\w-]{1,40})$/;
const PAGE = 50;
const MAX_PAGES = 4;

export class CoopActions {
  // Yang sudah terbukti di room tetap ada walau katalog IMVU gagal dibaca.
  #commands = new Map([['hug', 'hug']]); // nama kecil -> command

  constructor(client) {
    this.client = client;
  }

  /** Command untuk nama pertama yang dikenal, atau null. */
  find(names) {
    for (const name of names) {
      const command = this.#commands.get(name.toLowerCase());
      if (command) return command;
    }
    return null;
  }

  /** Mainkan aksi bot dengan partner. Melempar error jika gagal terkirim. */
  async perform(room, partnerId, command) {
    await room.say(`*msg TwoPartyAction:/${command} 3 ${this.client.rest.cid} 2 ${partnerId}`);
  }

  /** Ambil daftar aksi berdua dari katalog IMVU, seperti yang dilakukan client web. */
  async load() {
    for (const category of await this.#pages('/action_category', { type: 'coop' })) {
      const url = category.relations?.actions;
      if (!url) continue;
      for (const { data } of await this.#pages(url)) {
        // Aksi AP/VIP/khusus teman bisa ditolak client lain, jadi tidak dipakai.
        if (!data?.name || data.requires_ap || data.requires_vip || data.requires_friend) continue;
        const command = String(data.pitcher_action ?? '').match(COMMAND)?.[1];
        const name = String(data.name).toLowerCase();
        if (command && !this.#commands.has(name)) this.#commands.set(name, command);
      }
    }
    return [...this.#commands].map(([name, command]) => `${name}=/${command}`);
  }

  async #pages(url, params = {}) {
    const items = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await this.client.rest.collection(url, { params: { ...params, start_index: items.length, limit: PAGE } });
      items.push(...result.items);
      if (result.items.length === 0 || items.length >= result.totalCount) break;
    }
    return items;
  }
}
