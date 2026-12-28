export function registerPause(bot, getController) {
  bot.command(
    'pause',
    {
      description: 'Pause the radio (keeps the queue)',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 1000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply('This room has no radio.');
      const paused = await controller.pause();
      return ctx.reply(paused ? 'Paused. Use !resume to continue.' : 'Nothing is playing.');
    }
  );
}
