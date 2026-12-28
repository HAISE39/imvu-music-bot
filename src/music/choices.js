/** Daftar pilihan lagu dari hasil pencarian, disimpan sebentar per room untuk !pick. */
const TTL_MS = 120000;
const pending = new Map();

/** Simpan daftar pilihan lagu untuk satu room. */
export function setChoices(roomId, query, tracks) {
  pending.set(roomId, { query, tracks, expiresAt: Date.now() + TTL_MS });
}

/** Ambil daftar pilihan yang masih berlaku (kedaluwarsa setelah 2 menit). */
export function getChoices(roomId) {
  const entry = pending.get(roomId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pending.delete(roomId);
    return null;
  }
  return entry;
}

/** Hapus daftar pilihan untuk satu room. */
export function clearChoices(roomId) {
  pending.delete(roomId);
}
