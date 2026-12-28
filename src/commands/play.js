import { resolveTrack } from '../music/search.js';
import { clearChoices } from '../music/choices.js';
import { NO_RADIO_REPLY } from '../room.js';
import { offerDropboxSong } from './request.js';

export function registerPlay(bot, getController) {
  bot.command(
    'play',
    {
      description: 'Play a song: Dropbox title, station name, or MP3 URL',
      usage: '<song title | station name | mp3 url>',
      aliases: ['p'],
      permission: 'moderator',
      sources: ['room'],
      cooldown: 3000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('Usage: !play <song title | station name | mp3 url>');

      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      // URL stream MP3 langsung, atau nama stasiun di stations.json.
      const track = resolveTrack(input);
      if (track) {
        clearChoices(ctx.source.id);
        const result = await controller.play(track);
        return ctx.reply(result === 'queued' ? `Queued: ${track.title}` : `Now playing: ${track.title}`);
      }

      // Bukan URL dan bukan nama stasiun: cari judul lagu di Dropbox.
      return offerDropboxSong(ctx, controller, input);
    }
  );
}
