import { searchYouTube } from '../music/youtube.js';
import { queuedCard, shortTitle, userName } from '../view.js';

/** Cari lagu di YouTube; balas sendiri kalau gagal atau kosong. */
export async function findSongs(ctx, input, limit) {
  try {
    const tracks = await searchYouTube(input, limit);
    if (tracks.length) return tracks;
    await ctx.reply(`❌ No song found for "${shortTitle(input)}". Long videos and live streams are skipped.`);
  } catch (error) {
    console.error('YouTube search failed:', error.message);
    await ctx.reply('❌ YouTube search failed. Try again in a moment.');
  }
  return null;
}

/** Putar atau antrekan lagu. Kartu "NOW PLAYING" dikirim controller saat audionya keluar. */
export function request(ctx, controller, track) {
  const requestedBy = userName(ctx.author);
  const result = controller.play(track, requestedBy);
  return ctx.reply(
    result.status === 'queued'
      ? queuedCard({ ...track, requestedBy }, result.position)
      : `⏳ Loading: ${shortTitle(track.title)}`
  );
}
