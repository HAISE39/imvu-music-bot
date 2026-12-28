import { resolveTrack } from '../music/search.js';

export function registerPlay(bot, getController) {
  bot.command(
    'play',
    {
      description: 'Put a track on the room radio',
      usage: '<mp3 url | station name>',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 3000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('Usage: !play <mp3 url | station name>');

      const track = resolveTrack(input);
      if (!track) {
        return ctx.reply(
          `No station matches "${input}". Use an MP3 stream URL, or type !stations to see the list.`
        );
      }

      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply('This room has no radio.');

      const result = await controller.play(track);
      return ctx.reply(
        result === 'queued' ? `Queued: ${track.title}` : `Now playing: ${track.title}`
      );
    }
  );
}
