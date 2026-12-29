/** Hasil !search per user di tiap room, untuk !pick. Berlaku 2 menit. */
const TTL_MS = 120000;
const pending = new Map(); // roomId -> Map(userId -> { query, tracks, expiresAt })

export function setChoices(roomId, userId, query, tracks) {
  const room = pending.get(roomId) ?? new Map();
  room.delete(userId); // supaya selalu jadi yang terakhir di urutan Map
  room.set(userId, { query, tracks, expiresAt: Date.now() + TTL_MS });
  pending.set(roomId, room);
}

/** Hasil pencarian milik user itu sendiri; kalau tidak ada, hasil terbaru di room. */
export function getChoices(roomId, userId) {
  const room = pending.get(roomId);
  if (!room) return null;
  for (const [id, entry] of room) {
    if (entry.expiresAt <= Date.now()) room.delete(id);
  }
  return room.get(userId) ?? [...room.values()].at(-1) ?? null;
}
