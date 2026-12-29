import { existsSync } from 'node:fs';
import { Bot } from '@imvu/bot';
import { loginClient } from './src/client.js';
import { registerCommands } from './src/commands/index.js';
import { registerEvents } from './src/events.js';
import { apiKey, registerAiChat } from './src/ai.js';
import { Roles } from './src/roles.js';
import { CoopActions } from './src/coop.js';
import { Motion } from './src/motion.js';
import { Seats } from './src/seats.js';
import { getController, setSharedStreamer, setSharedTunnel } from './src/room.js';
import { LocalStreamServer, getStreamConfig } from './src/music/localstream.js';
import { QuickTunnel } from './src/music/tunnel.js';
import { TailscaleFunnel } from './src/music/funnel.js';
import { cleanCookieCopies } from './src/music/source.js';
import { ytdlpBinary } from './src/music/youtube.js';

// Muat file .env kalau ada (Node 22: process.loadEnvFile). Env dari panel tidak ditimpa.
try {
  if (existsSync('.env')) process.loadEnvFile('.env');
} catch (error) {
  console.warn('Could not load .env:', error.message);
}

const username = (process.env.IMVU_USERNAME || '').trim();
const password = process.env.IMVU_PASSWORD || '';
const roomId = (process.env.IMVU_ROOM_ID || '').trim();
const prefix = process.env.COMMAND_PREFIX || '!';
const admins = (process.env.BOT_ADMINS || '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);
const welcomeMessage = process.env.WELCOME_MESSAGE ?? '';
const welcomeDelay = Number(process.env.WELCOME_DELAY_SECONDS || 3);
const welcomeDelayMs = 1000 * (Number.isFinite(welcomeDelay) && welcomeDelay >= 0 ? welcomeDelay : 3);

if (!username || !roomId) {
  console.error('Set IMVU_USERNAME, IMVU_PASSWORD and IMVU_ROOM_ID (env panel or .env file).');
  process.exit(1);
}

cleanCookieCopies();
// Siapkan yt-dlp dari awal supaya !play pertama tidak menunggu unduhan.
ytdlpBinary().catch((error) => console.warn(error.message));

// 1. Server MP3 lokal (encoder ffmpeg persisten, endpoint /stream.mp3).
const streamConfig = getStreamConfig();
const streamer = new LocalStreamServer(streamConfig);
setSharedStreamer(streamer);
try {
  await streamer.start();
} catch (error) {
  console.error(`Could not start the local MP3 stream server: ${error.message}`);
  process.exit(1);
}

// 2. Link HTTPS untuk radio IMVU: Tailscale Funnel, atau Cloudflare Quick Tunnel kalau TUNNEL=cloudflare.
const useTailscale = (process.env.TUNNEL || '').trim().toLowerCase() !== 'cloudflare';
const tunnel = useTailscale
  ? new TailscaleFunnel({ port: streamConfig.port })
  : new QuickTunnel({ host: streamConfig.host, port: streamConfig.port });
setSharedTunnel(tunnel);
tunnel.onUrlChange = (url) => {
  streamer.setPublicUrl(url);
  // Bot tidak mengubah radio room. Pemilik room memasang link ini sendiri.
  console.log(`Stream link for the room radio (set it yourself in IMVU): ${streamer.listenUrl}`);
};
try {
  await tunnel.start();
} catch (error) {
  console.warn(`Tunnel failed to start: ${error.message}`);
  console.warn('The bot will keep retrying the tunnel. Use !reconnect or check the console log.');
}

let client;
try {
  client = await loginClient({
    username,
    password,
    twoFactorCode: (process.env.IMVU_TWO_FACTOR_CODE || '').trim() || undefined,
  });
  console.log(`Logged in as ${client.account.username}.`);
} catch (error) {
  console.error('Login failed:', error?.message || error);
  tunnel.destroy();
  streamer.destroy();
  process.exit(1);
}

const bot = new Bot({ client, prefix, admins, ims: false });
const roles = new Roles();
const seats = new Seats(bot);
const motion = new Motion(seats);
const coop = new CoopActions(client);
coop.load().then(
  (actions) => console.log(`Coop actions: ${actions.join(', ')}`),
  (error) => console.warn('Could not load the coop action list, only hug is available:', error.message)
);
registerCommands(bot, getController, { roles, seats, motion, coop });
registerEvents(bot, { welcomeMessage, welcomeDelayMs });
registerAiChat(bot, { prefix, roles });
if (!apiKey()) console.log('AI chat is off until INFERWAY_API_KEY or the file inferway.key is set.');

try {
  const botRoom = await bot.join(roomId);
  getController(botRoom).wakePlaylist();
} catch (error) {
  console.error(`Could not join room ${roomId}:`, error?.message || error);
  tunnel.destroy();
  streamer.destroy();
  process.exit(1);
}

// @imvu/bot menyerah setelah 3 kali gagal masuk ulang. Coba terus, kecuali bot dikeluarkan orang.
bot.on('roomLeave', (room, reason) => {
  if (reason === 'booted' || reason === 'left') return;
  const retry = setInterval(async () => {
    try {
      getController(await bot.join(roomId));
      clearInterval(retry);
    } catch (error) {
      console.warn(`Could not rejoin room ${roomId}:`, error.message);
    }
  }, 60_000);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    tunnel.destroy();
    streamer.destroy();
    void bot.stop().then(() => process.exit(0));
  });
}

process.on('unhandledRejection', (error) => {
  console.error('Unhandled rejection:', error);
});
