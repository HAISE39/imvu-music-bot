import { NO_RADIO_REPLY } from '../room.js';

export function registerClear(bot, getController) {
  bot.command(
    'clear',
    {
      description: 'Clear the queue (the current track keeps playing)',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 1000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      const count = controller.clearQueue();
      if (count === 0) return ctx.reply('Queue is already empty.');
      return ctx.reply(`Queue cleared (${count} song${count === 1 ? '' : 's'} removed).`);
    }
  );
}
