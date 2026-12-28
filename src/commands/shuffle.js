import { NO_RADIO_REPLY } from '../room.js';

export function registerShuffle(bot, getController) {
  bot.command(
    'shuffle',
    {
      description: 'Shuffle the songs in the queue',
      aliases: ['shufflequeue'],
      permission: 'moderator',
      sources: ['room'],
      cooldown: 1000,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      if (controller.queue.size < 2) return ctx.reply('Need at least 2 songs in the queue to shuffle.');
      controller.shuffle();
      return ctx.reply('Queue shuffled.');
    }
  );
}
