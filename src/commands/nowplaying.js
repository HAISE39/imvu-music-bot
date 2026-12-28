import { NO_RADIO_REPLY } from '../room.js';

export function registerNowPlaying(bot, getController) {
  bot.command(
    'nowplaying',
    {
      description: 'Show the track that is playing',
      aliases: ['np', 'playing'],
      sources: ['room'],
      cooldown: 1000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      const current = controller.current;
      if (!current) return ctx.reply('Nothing is playing.');

      const waiting = controller.queue.size;
      return ctx.reply(
        `Now playing: ${current.title}${waiting > 0 ? ` (${waiting} in queue)` : ''}`
      );
    }
  );
}
