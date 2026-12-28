import { NO_RADIO_REPLY } from '../room.js';

export function registerRemove(bot, getController) {
  bot.command(
    'remove',
    {
      description: 'Remove a song from the queue by its number',
      usage: '<queue number>',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 1000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      const position = Number.parseInt(ctx.argText.trim(), 10);
      if (!Number.isInteger(position) || position < 1) {
        return ctx.reply('Usage: !remove <queue number>');
      }

      const removed = controller.remove(position);
      return ctx.reply(
        removed ? `Removed: ${removed.title}` : `No song at position ${position}. Use !queue to see the list.`
      );
    }
  );
}
