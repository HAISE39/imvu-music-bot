import { NO_RADIO_REPLY } from '../room.js';

export function registerSkip(bot, getController) {
  bot.command(
    'skip',
    {
      description: 'Skip to the next track in the queue',
      aliases: ['s', 'next'],
      permission: 'moderator',
      sources: ['room'],
      cooldown: 2000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);
      const next = await controller.skip();
      return ctx.reply(
        next ? `Skipped. Now playing: ${next.title}` : 'Queue is empty. Stream is now idle.'
      );
    }
  );
}
