export function registerSkip(bot, getController) {
  bot.command(
    'skip',
    {
      description: 'Skip to the next track in the queue',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 2000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply('This room has no radio.');
      const next = await controller.skip();
      return ctx.reply(
        next ? `Skipped. Now playing: ${next.title}` : 'Queue is empty. Radio stopped.'
      );
    }
  );
}
