import { getSharedStreamer, getSharedTunnel } from '../room.js';

export function registerStream(bot) {
  bot.command(
    'stream',
    {
      description: 'Show the stream HTTPS URL (Cloudflare tunnel) and status',
      aliases: ['url', 'radioinfo'],
      sources: ['room'],
      cooldown: 2000,
    },
    (ctx) => {
      const streamer = getSharedStreamer();
      const tunnel = getSharedTunnel();
      if (!streamer) {
        return ctx.reply('The stream server is not running. Check the console log.');
      }
      if (!streamer.listenUrl) {
        const waiting = tunnel?.url
          ? `Cloudflare DNS is still publishing ${new URL(tunnel.url).hostname}; the link will be set automatically when ready.`
          : 'The Cloudflare tunnel is not connected yet. Try !reconnect or check the console log.';
        return ctx.reply(`Stream is [${streamer.status.toUpperCase()}] at ${streamer.config.bitrate}kbps MP3. ${waiting}`);
      }
      return ctx.reply(
        `Stream [${streamer.status.toUpperCase()}] ${streamer.config.bitrate}kbps MP3, ${streamer.listenerCount} listener(s): ${streamer.listenUrl}`
      );
    }
  );

  bot.command(
    'reconnect',
    {
      description: 'Restart the Cloudflare tunnel (gives a new HTTPS link and re-sets the room radio)',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 5000,
    },
    async (ctx) => {
      const streamer = getSharedStreamer();
      const tunnel = getSharedTunnel();
      if (!streamer || !tunnel) {
        return ctx.reply('The Cloudflare tunnel is not running. Check the console log.');
      }
      try {
        await tunnel.restart();
        return ctx.reply(
          'Tunnel restarted. The new link will be set in the room radio automatically when Cloudflare DNS is ready (watch Console or !stream).'
        );
      } catch (error) {
        console.error('Tunnel restart failed:', error.message);
        return ctx.reply('Tunnel reconnect failed. Check the console log.');
      }
    }
  );
}
