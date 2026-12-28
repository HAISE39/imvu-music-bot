import { NO_RADIO_REPLY } from '../room.js';
import { searchDropboxAudio, isDropboxConfigured, DROPBOX_NOT_SETUP_REPLY } from '../music/dropbox.js';
import { setChoices } from '../music/choices.js';

export function registerSearch(bot, getController) {
  bot.command(
    'search',
    {
      description: 'Search songs in Dropbox and show a numbered list',
      usage: '<song title>',
      aliases: ['find'],
      sources: ['room'],
      cooldown: 2000,
    },
    async (ctx) => {
      const input = ctx.argText.trim();
      if (!input) return ctx.reply('Usage: !search <song title>');

      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);
      if (!isDropboxConfigured()) return ctx.reply(DROPBOX_NOT_SETUP_REPLY);

      let tracks;
      try {
        tracks = await searchDropboxAudio(input);
      } catch (error) {
        console.error('Dropbox search failed:', error.message);
        return ctx.reply('Could not search songs in Dropbox right now. Check the console log.');
      }

      if (tracks.length === 0) {
        return ctx.reply(`No song matches "${input}" in Dropbox. Try another title.`);
      }

      setChoices(ctx.source.id, input, tracks);
      const list = tracks.map((track, i) => `${i + 1}. ${track.title}`).join(' | ');
      return ctx.reply(
        `Found ${tracks.length} songs for "${input}" in Dropbox: ${list} - Reply !pick <number> to play.`
      );
    }
  );
}
