import { resolveTrack } from '../music/search.js';
import { searchAudiusTracks } from '../music/audius.js';
import { setChoices, clearChoices } from '../music/choices.js';
import { NO_RADIO_REPLY } from '../room.js';

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, '0');
  return `${minutes}:${rest}`;
}

export function registerPlay(bot, getController) {
  bot.command(
    'play',
    {
      description: 'Put a track on the room radio',
      usage: '<mp3 url | song title | station name>',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 3000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('Usage: !play <mp3 url | song title | station name>');

      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      const playTrack = async (track) => {
        const result = await controller.play(track);
        return result === 'queued' ? `Queued: ${track.title}` : `Now playing: ${track.title}`;
      };

      // URL stream MP3 langsung, atau nama stasiun di stations.json.
      const track = resolveTrack(input);
      if (track) {
        clearChoices(ctx.source.id);
        return ctx.reply(await playTrack(track));
      }

      // Bukan URL dan bukan nama stasiun: cari judul lagu di Audius.
      let tracks;
      try {
        tracks = await searchAudiusTracks(input);
      } catch (error) {
        console.error('Audius search failed:', error.message);
        return ctx.reply('Could not search songs right now. Try again, or use !play <mp3 url>.');
      }

      if (tracks.length === 0) {
        return ctx.reply(
          `No song or station matches "${input}". Try another title, an MP3 stream URL, or !stations.`
        );
      }

      if (tracks.length === 1) {
        clearChoices(ctx.source.id);
        return ctx.reply(await playTrack(tracks[0]));
      }

      // Lebih dari satu hasil: tampilkan daftar supaya pengguna bisa memilih lagu yang tepat.
      setChoices(ctx.source.id, input, tracks);
      const list = tracks
        .map((item, i) => `${i + 1}. ${item.title} (${formatDuration(item.duration)})`)
        .join(' | ');
      return ctx.reply(
        `Found ${tracks.length} songs for "${input}": ${list} - Reply !pick <number> to play.`
      );
    }
  );
}
