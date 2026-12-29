import { getChoices } from '../music/choices.js';
import { request } from './shared.js';

export function registerPick(bot, getController) {
  bot.command(
    'pick',
    {
      description: 'Play one song from your !search results',
      usage: 'number',
      sources: ['room'],
      cooldown: 1500,
    },
    (ctx) => {
      const choice = getChoices(ctx.source.id, ctx.author.id);
      if (!choice) return ctx.reply('🔎 Nothing to pick from. Use !search song title first.');

      const index = Number.parseInt(ctx.argText.trim(), 10);
      const track = choice.tracks[index - 1];
      if (!track) return ctx.reply(`👉 Pick a number from 1 to ${choice.tracks.length}.`);
      return request(ctx, getController(ctx.source), track);
    }
  );
}
