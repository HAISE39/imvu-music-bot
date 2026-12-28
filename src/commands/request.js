import { searchDropboxAudio, isDropboxConfigured, DROPBOX_NOT_SETUP_REPLY } from '../music/dropbox.js';
import { setChoices, clearChoices } from '../music/choices.js';

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, '0');
  return `${minutes}:${rest}`;
}

/**
 * Alur !play untuk judul lagu: cari di Dropbox. Satu hasil langsung diputar,
 * lebih dari satu hasil ditampilkan sebagai daftar untuk !pick.
 */
export async function offerDropboxSong(ctx, controller, input) {
  if (!isDropboxConfigured()) return ctx.reply(DROPBOX_NOT_SETUP_REPLY);

  let tracks;
  try {
    tracks = await searchDropboxAudio(input);
  } catch (error) {
    console.error('Dropbox search failed:', error.message);
    return ctx.reply('Could not search songs in Dropbox right now. Check the console log, or use !play <mp3 url>.');
  }

  if (tracks.length === 0) {
    return ctx.reply(`No song matches "${input}" in Dropbox. Try another title, an MP3 stream URL, or !stations.`);
  }

  if (tracks.length === 1) {
    clearChoices(ctx.source.id);
    const result = await controller.play(tracks[0]);
    return ctx.reply(result === 'queued' ? `Queued: ${tracks[0].title}` : `Now playing: ${tracks[0].title}`);
  }

  setChoices(ctx.source.id, input, tracks);
  const list = tracks
    .map((track, i) => `${i + 1}. ${track.title}${track.duration > 0 ? ` (${formatDuration(track.duration)})` : ''}`)
    .join(' | ');
  return ctx.reply(`Found ${tracks.length} songs for "${input}" in Dropbox: ${list} - Reply !pick <number> to play.`);
}
