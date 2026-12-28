import { searchYouTube } from '../music/youtube.js';
import { getSharedStreamer } from '../room.js';

export const formatDuration = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export const STREAM_NOT_SETUP_REPLY =
  'The stream server is not running. Check the console log for stream or Cloudflare tunnel errors, then restart the bot.';

/** Cari lagu di YouTube memakai yt-search; balas sendiri kalau gagal/kosong. */
export async function findSongs(ctx, input, limit) {
  if (!getSharedStreamer()) {
    await ctx.reply(STREAM_NOT_SETUP_REPLY);
    return null;
  }
  try {
    const tracks = await searchYouTube(input, limit);
    if (tracks.length) return tracks;
    await ctx.reply(`No song found for "${input}" (long videos and live streams are skipped).`);
  } catch (error) {
    console.error('YouTube search failed:', error.message);
    await ctx.reply('YouTube search failed. Check the console log.');
  }
  return null;
}

/** Putar/antrekan track dan beri tahu hasilnya. */
export async function playTrack(ctx, controller, track) {
  if (track.type === 'youtube' && !controller.current) {
    await ctx.reply(`Loading: ${track.title}...`);
  }
  try {
    const result = await controller.play(track);
    return ctx.reply(result === 'queued' ? `Queued: ${track.title}` : `Now playing: ${track.title}`);
  } catch (error) {
    console.error('Play failed:', error.stderr || error.message);
    return ctx.reply(`Could not play: ${track.title}. Check the console log.`);
  }
}
