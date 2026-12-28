import { getChoices, clearChoices } from '../music/choices.js';
import { NO_RADIO_REPLY } from '../room.js';

export function registerPick(bot, getController) {
  bot.command(
    'pick',
    {
      description: 'Play one song from the list shown by !play',
      usage: '<number>',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 1500,
    },
    async (ctx) => {
      const controller = await getController(ctx.source);
      if (!controller) return ctx.reply(NO_RADIO_REPLY);

      const choice = getChoices(ctx.source.id);
      if (!choice) {
        return ctx.reply('No song list to pick from. Use !play <song title> first.');
      }

      const index = Number.parseInt(ctx.argText.trim(), 10);
      if (!Number.isInteger(index) || index < 1 || index > choice.tracks.length) {
        return ctx.reply(`Pick a number from 1 to ${choice.tracks.length}.`);
      }

      const track = choice.tracks[index - 1];
      clearChoices(ctx.source.id);
      const result = await controller.play(track);
      return ctx.reply(
        result === 'queued' ? `Queued: ${track.title}` : `Now playing: ${track.title}`
      );
    }
  );
}
