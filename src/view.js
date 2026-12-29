/**
 * Tampilan pesan chat. Chat IMVU hanya teks: tidak ada kartu, gambar, atau tombol.
 * Tiap baris diawali simbol atau nomor supaya tetap terbaca kalau baris baru tidak ditampilkan.
 */
const MAX_TITLE = 48;

export function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(total / 60);
  const tail = String(total % 60).padStart(2, '0');
  if (minutes < 60) return `${minutes}:${tail}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${tail}`;
}

export function shortTitle(title, max = MAX_TITLE) {
  const text = [...String(title).replace(/\s+/g, ' ').trim()];
  return text.length > max ? `${text.slice(0, max - 1).join('').trimEnd()}…` : text.join('');
}

/** Gabungkan baris menjadi satu pesan. CHAT_MULTILINE=0 memakai satu baris. */
export function card(...lines) {
  const single = /^(0|off|false|no)$/i.test((process.env.CHAT_MULTILINE || '').trim());
  return lines.flat().filter(Boolean).join(single ? '  ' : '\n');
}

export const userName = (user) => user?.displayName || user?.username || 'Guest';

const length = (track) => (track.duration > 0 ? formatDuration(track.duration) : 'LIVE');
const owner = (track) => (track.request ? `👤 ${track.requestedBy || 'Guest'}` : '📻 Playlist');

export function progressBar(elapsed, duration, width = 12) {
  if (!(duration > 0)) return '';
  const at = Math.min(width - 1, Math.floor((elapsed / duration) * width));
  return `${formatDuration(elapsed)} ${'━'.repeat(at)}●${'─'.repeat(width - 1 - at)} ${formatDuration(duration)}`;
}

export function nowPlayingCard(track, { elapsed = null, waiting = 0, paused = false } = {}) {
  return card(
    paused ? '⏸ PAUSED' : '🎵 NOW PLAYING',
    `💿 ${shortTitle(track.title)}`,
    elapsed === null ? `⏱ ${length(track)} • ${owner(track)}` : [`⏱ ${progressBar(elapsed, track.duration) || length(track)}`, owner(track)],
    waiting > 0 && `📜 ${waiting} in queue`
  );
}

export function queuedCard(track, position) {
  return card(
    `✅ ADDED TO QUEUE #${position}`,
    `💿 ${shortTitle(track.title)}`,
    `⏱ ${length(track)} • 👤 ${track.requestedBy || 'Guest'}`
  );
}

export function searchCard(query, tracks) {
  return card(
    `🔎 RESULTS FOR "${shortTitle(query, 30)}"`,
    tracks.map((track, i) => `${i + 1}. ${shortTitle(track.title)} • ${length(track)}`),
    '👉 Type !pick 1 to play'
  );
}

/** Potong daftar panjang per halaman. */
export function paginate(items, page, size) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Number.parseInt(page, 10) || 1), pages);
  const start = (current - 1) * size;
  return { pages, page: current, start, items: items.slice(start, start + size) };
}

export function queueCard({ current, paused, elapsed, upcoming, page }) {
  const view = paginate(upcoming, page, 8);
  return card(
    `📜 QUEUE • ${upcoming.length} waiting`,
    current && `${paused ? '⏸' : '🎵'} ${shortTitle(current.title)} • ${owner(current)}`,
    current?.duration > 0 && `⏱ ${progressBar(elapsed, current.duration)}`,
    view.items.map(
      (track, i) => `${view.start + i + 1}. ${shortTitle(track.title, 40)} • ${length(track)} • 👤 ${track.requestedBy || 'Guest'}`
    ),
    view.page < view.pages && `👉 Next page: !queue ${view.page + 1}`
  );
}

export function playlistCard(playlist, page) {
  const view = paginate(playlist.tracks, page, 8);
  return card(
    `📻 PLAYLIST ${playlist.enabled ? 'ON' : 'OFF'} • ${playlist.size} songs`,
    playlist.size === 0
      ? '➕ Add songs: !playlist add song title, or a YouTube playlist link'
      : '💤 Plays when nobody requests a song',
    view.items.map((track, i) => `${view.start + i + 1}. ${shortTitle(track.title, 40)} • ${length(track)}`),
    view.page < view.pages && `👉 Next page: !playlist ${view.page + 1}`
  );
}

export function helpCard(prefix, isModerator, isOwner = false) {
  const p = prefix;
  return card(
    '🎧 MUSIC BOT',
    `▶ ${p}play song title or YouTube link`,
    `🔎 ${p}search song title, then ${p}pick 1`,
    `📜 ${p}queue • ${p}np • ${p}playlist`,
    `🤗 ${p}hug nama • ${p}pat • ${p}kiss • ${p}highfive • ${p}poke • ${p}slap • ${p}bonk`,
    isModerator && [
      `🛠 ${p}pause • ${p}resume • ${p}skip • ${p}previous • ${p}stop`,
      `🛠 ${p}remove 1 • ${p}clear • ${p}shuffle • ${p}stream • ${p}reconnect`,
      `🏷 ${p}setrole nama role • ${p}delrole nama • ${p}roles`,
      `📻 ${p}playlist add • remove • shuffle • clear • on • off`,
    ],
    isOwner && `👑 ${p}here`,
    '💬 Sebut bot / PejuManis buat ngobrol',
    `ℹ Details: ${p}help play`
  );
}
