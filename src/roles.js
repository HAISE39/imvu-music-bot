/**
 * Role per user untuk sikap bot di obrolan (contoh: !setrole alarta adik).
 * Kuncinya ID akun, bukan nama: nama tampilan bisa ditiru orang lain atau berubah.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const MAX_ROLES = 200;
const MAX_ROLE_LENGTH = 40;

const cleanText = (text, max) =>
  [...String(text || '').replace(/["\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');

export class Roles {
  constructor(file = process.env.ROLES_FILE || 'roles.json') {
    this.file = file;
    this.entries = new Map(); // id -> { name, role }
    try {
      if (existsSync(file)) this.entries = new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8'))));
    } catch (error) {
      console.error('Could not read roles.json:', error.message);
      // Simpan file rusak supaya tidak tertimpa oleh role berikutnya.
      renameSync(file, `${file}.broken`);
    }
  }

  get(id) {
    return this.entries.get(String(id))?.role || '';
  }

  /** False jika role kosong atau daftar penuh. */
  set(id, name, role) {
    const clean = cleanText(role, MAX_ROLE_LENGTH);
    if (!clean || (!this.entries.has(String(id)) && this.entries.size >= MAX_ROLES)) return false;
    this.entries.set(String(id), { name: cleanText(name, 60), role: clean });
    this.#save();
    return true;
  }

  remove(id) {
    const removed = this.entries.delete(String(id));
    if (removed) this.#save();
    return removed;
  }

  list() {
    return [...this.entries.values()];
  }

  #save() {
    writeFileSync(`${this.file}.tmp`, JSON.stringify(Object.fromEntries(this.entries), null, 2));
    renameSync(`${this.file}.tmp`, this.file);
  }
}
