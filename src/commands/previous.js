import { NO_RADIO_REPLY } from '../room.js';

export function registerPrevious(bot, getController) {
  bot.command(
    'previous',
    {
      description: 'Play the previous track again',
      aliases: ['prev'],
      permission: 'moderator',
      sources: ['room'],
      cooldown: 2000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);
      const prev = await controller.previous();
      return ctx.reply(prev ? `Replaying: ${prev.title}` : 'No previous track.');
    }
  );
}
