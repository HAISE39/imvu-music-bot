import { card, helpCard, nowPlayingCard, queueCard } from '../view.js';

/** Command yang hanya menampilkan informasi, untuk semua user. */
export function registerInfo(bot, getController) {
  const commands = new Map();
  const original = bot.command.bind(bot);
  // Catat semua command supaya "!help nama" bisa menjelaskannya.
  bot.command = (name, options, handler) => {
    commands.set(name, options);
    return original(name, options, handler);
  };

  bot.command(
    'help',
    { description: 'Show the commands', usage: 'command name' },
    (ctx) => {
      const name = ctx.args[0]?.replace(bot.prefix, '').toLowerCase();
      if (!name) return ctx.reply(helpCard(bot.prefix, ctx.role !== 'everyone', ctx.role === 'owner' || ctx.role === 'admin'));
      const found = [...commands].find(([key, options]) => key === name || options.aliases?.includes(name));
      if (!found) return ctx.reply(`❌ No command "${name}". Try ${bot.prefix}help`);
      const [key, options] = found;
      return ctx.reply(
        card(
          `ℹ ${bot.prefix}${key}${options.usage ? ` ${options.usage}` : ''}`,
          options.description,
          options.aliases?.length && `🔁 Also: ${options.aliases.map((alias) => bot.prefix + alias).join(', ')}`,
          options.permission === 'owner' ? '👑 Room owner only' : options.permission === 'moderator' && '🛠 Moderators only'
        )
      );
    }
  );

  bot.command(
    'queue',
    { description: 'Show the queue and who requested each song', usage: 'page', aliases: ['q'], sources: ['room'], cooldown: 1000 },
    (ctx) => {
      const c = getController(ctx.source);
      if (!c.current && c.queue.size === 0) return ctx.reply('📜 The queue is empty. Add a song: !play song title');
      return ctx.reply(
        queueCard({ current: c.current, paused: c.paused, elapsed: c.elapsedSeconds, upcoming: c.queue.upcoming, page: ctx.args[0] })
      );
    }
  );

  bot.command(
    'nowplaying',
    { description: 'Show the song that is playing', aliases: ['np', 'playing'], sources: ['room'], cooldown: 1000 },
    (ctx) => {
      const c = getController(ctx.source);
      if (!c.current) return ctx.reply('ℹ Nothing is playing. Start one: !play song title');
      return ctx.reply(nowPlayingCard(c.current, { elapsed: c.elapsedSeconds, waiting: c.queue.size, paused: c.paused }));
    }
  );
}
