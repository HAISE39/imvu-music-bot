import { resolveTrack } from '../music/search.js';
import { searchAudius } from '../music/audius.js';

export function registerPlay(bot, getController) {
  bot.command(
    'play',
    {
      description: 'Put a track on the room radio',
      usage: '<mp3 url | song title | station name>',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 3000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('Usage: !play <mp3 url | station name>');

      let track = resolveTrack(input);
      if (!track) {
        // Bukan URL dan bukan nama stasiun: cari judul lagu di Audius.
        try {
          track = await searchAudius(input);
        } catch (error) {
          console.error('Audius search failed:', error.message);
          return ctx.reply('Could not search songs right now. Try again, or use !play <mp3 url>.');
        }
      }
      if (!track) {
        return ctx.reply(
          `No song or station matches "${input}". Try another title, an MP3 stream URL, or !stations.`
        );
      }

      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply('This room has no radio.');

      const result = await controller.play(track);
      return ctx.reply(
        result === 'queued' ? `Queued: ${track.title}` : `Now playing: ${track.title}`
      );
    }
  );
}
