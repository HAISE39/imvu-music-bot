import { youtubeId } from '../music/youtube.js';
import { isStreamUrl } from '../music/stream.js';
import { findSongs, request } from './shared.js';

export function registerPlay(bot, getController) {
  bot.command(
    'play',
    {
      description: 'Play a song, or add it to the queue',
      usage: 'song title or YouTube link',
      aliases: ['p'],
      sources: ['room'],
      cooldown: 3000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('▶ Usage: !play song title or YouTube link');

      if (isStreamUrl(input) && !youtubeId(input)) {
        // URL bebas membuat server membuka alamat apa pun, jadi hanya untuk moderator.
        if (ctx.role === 'everyone') return ctx.reply('❌ Only moderators can play direct links. Use a song title or YouTube link.');
        return request(ctx, getController(ctx.source), { title: input, url: input });
      }

      const [track] = (await findSongs(ctx, input, 1)) ?? [];
      if (track) return request(ctx, getController(ctx.source), track);
    }
  );
}
