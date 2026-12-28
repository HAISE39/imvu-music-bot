import { resolveTrack } from '../music/search.js';
import { clearChoices } from '../music/choices.js';
import { NO_RADIO_REPLY } from '../room.js';
import { findSongs, playTrack } from './request.js';
import { youtubeId } from '../music/youtube.js';

export function registerPlay(bot, getController) {
  bot.command(
    'play',
    {
      description: 'Play a song: YouTube title/link, station name, or MP3 URL',
      usage: '<song title | station name | mp3 url>',
      aliases: ['p'],
      permission: 'moderator',
      sources: ['room'],
      cooldown: 3000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('Usage: !play <song title | station name | mp3 url>');

      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      // URL MP3 langsung atau nama stasiun. Link YouTube diproses di bawah.
      const direct = youtubeId(input) ? null : resolveTrack(input);
      const track = direct ?? (await findSongs(ctx, input, 1))?.[0];
      if (!track) return;
      clearChoices(ctx.source.id);
      return playTrack(ctx, controller, track);
    }
  );
}
