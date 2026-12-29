import { setChoices } from '../music/choices.js';
import { searchCard } from '../view.js';
import { findSongs } from './shared.js';

export function registerSearch(bot) {
  bot.command(
    'search',
    {
      description: 'Show 5 songs from YouTube, then choose one with !pick',
      usage: 'song title',
      aliases: ['find'],
      sources: ['room'],
      cooldown: 2000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('🔎 Usage: !search song title');
      const tracks = await findSongs(ctx, input, 5);
      if (!tracks) return;
      setChoices(ctx.source.id, ctx.author.id, input, tracks);
      return ctx.reply(searchCard(input, tracks));
    }
  );
}
