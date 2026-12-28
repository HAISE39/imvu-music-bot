import { NO_RADIO_REPLY } from '../room.js';
import { findSongs, formatDuration } from './request.js';
import { setChoices } from '../music/choices.js';

export function registerSearch(bot, getController) {
  bot.command(
    'search',
    {
      description: 'Search songs on YouTube and show a numbered list',
      usage: '<song title>',
      aliases: ['find'],
      sources: ['room'],
      cooldown: 2000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('Usage: !search <song title>');

      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);
      const tracks = await findSongs(ctx, input, 5);
      if (!tracks) return;

      setChoices(ctx.source.id, input, tracks);
      const list = tracks.map((track, i) => `${i + 1}. ${track.title} (${formatDuration(track.duration)})`).join(' | ');
      return ctx.reply(
        `Found ${tracks.length} songs for "${input}" on YouTube: ${list} - Reply !pick <number> to play.`
      );
    }
  );
}
