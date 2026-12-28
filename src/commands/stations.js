import { loadStations } from '../music/search.js';

export function registerStations(bot) {
  bot.command(
    'stations',
    {
      description: 'List the stations you can play',
      sources: ['room'],
      cooldown: 1000,
    },
    (ctx) => {
      const stations = loadStations();
      if (stations.length === 0) {
        return ctx.reply('No stations configured. Add some to stations.json, or use !play <mp3 url>.');
      }
      return ctx.reply(`Stations: ${stations.map((station) => station.title).join(' | ')}`);
    }
  );
}
