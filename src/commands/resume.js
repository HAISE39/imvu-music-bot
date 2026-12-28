import { NO_RADIO_REPLY } from '../room.js';

export function registerResume(bot, getController) {
  bot.command(
    'resume',
    {
      description: 'Resume the paused radio',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 1000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);
      const resumed = await controller.resume();
      return ctx.reply(
        resumed ? `Resumed: ${controller.current.title}` : 'Nothing to resume. Use !play first.'
      );
    }
  );
}
