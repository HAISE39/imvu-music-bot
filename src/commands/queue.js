import { NO_RADIO_REPLY } from '../room.js';

export function registerQueue(bot, getController) {
  bot.command(
    'queue',
    {
      description: 'Show the current track and the queue',
      sources: ['room'],
      cooldown: 1000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      const current = controller.current;
      if (!current) return ctx.reply('Queue is empty.');

      const upcoming = controller.queue.upcoming;
      const lines = [`Now: ${current.title}`];
      if (upcoming.length > 0) {
        lines.push(
          `Next: ${upcoming.map((track, i) => `${i + 1}. ${track.title}`).join(' | ')}`
        );
      }
      return ctx.reply(lines.join(' - '));
    }
  );
}
