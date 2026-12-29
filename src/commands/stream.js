import { getSharedStreamer, getSharedTunnel } from '../room.js';
import { card } from '../view.js';

export function registerStream(bot) {
  bot.command(
    'stream',
    {
      description: 'Show the stream link and status',
      aliases: ['url', 'radioinfo'],
      permission: 'moderator',
      sources: ['room'],
      cooldown: 2000,
    },
    (ctx) => {
      const streamer = getSharedStreamer();
      const tunnel = getSharedTunnel();
      return ctx.reply(
        card(
          `📡 STREAM ${streamer.status.toUpperCase()} • ${streamer.config.bitrate} kbps • ${streamer.listenerCount} listening`,
          streamer.listenUrl ? `🔗 ${streamer.listenUrl}` : `⏳ ${tunnel?.name || 'Tunnel'} link is not ready yet. Try !reconnect.`
        )
      );
    }
  );

  bot.command(
    'reconnect',
    {
      description: 'Restart the tunnel behind the stream link',
      permission: 'moderator',
      sources: ['room'],
      cooldown: 5000,
    },
    async (ctx) => {
      const tunnel = getSharedTunnel();
      try {
        await tunnel.restart();
        return ctx.reply(
          tunnel.name === 'Tailscale'
            ? '🔄 Tunnel restarted. The same link comes back in a moment.'
            : '🔄 Tunnel restarted. The link changes: check !stream, then set it in the room radio yourself.'
        );
      } catch (error) {
        console.error('Tunnel restart failed:', error.message);
        return ctx.reply('❌ Tunnel restart failed. Check the console log.');
      }
    }
  );
}
