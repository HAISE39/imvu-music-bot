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
      if (!controller) return ctx.reply('This room has no radio.');
      await controller.stop();
      return ctx.reply('Radio stopped. Queue cleared.');
    }
  );
}
