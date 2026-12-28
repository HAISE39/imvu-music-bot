import { NO_RADIO_REPLY } from '../room.js';

export function registerStop(bot, getController) {
  bot.command(
    'stop',
    {
      description: 'Stop the radio and clear the queue',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 2000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);
      await controller.stop();
      return ctx.reply('Radio stopped. Queue cleared.');
    }
  );
}
