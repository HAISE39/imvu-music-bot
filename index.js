import { existsSync } from 'node:fs';
import { Bot } from '@imvu/bot';
import { loginClient } from './src/client.js';
import { registerCommands } from './src/commands/index.js';
import { registerEvents } from './src/events.js';
import {
  getController,
  joinRoom,
  diagnoseRadio,
  setSharedStreamer,
  setSharedTunnel,
  refreshRoomRadios,
} from './src/room.js';
import { LocalStreamServer, getStreamConfig } from './src/music/localstream.js';
import { QuickTunnel } from './src/music/tunnel.js';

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

if (!username || !roomId) {
  console.error('Set IMVU_USERNAME, IMVU_PASSWORD and IMVU_ROOM_ID (env panel or .env file).');
  process.exit(1);
}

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

// 2. Cloudflare Quick Tunnel -> link HTTPS gratis untuk radio IMVU.
const tunnel = new QuickTunnel({ host: streamConfig.host, port: streamConfig.port });
setSharedTunnel(tunnel);
tunnel.onUrlChange = (url) => {
  streamer.setPublicUrl(url);
  console.log(`IMVU room radio stream URL: ${streamer.listenUrl}`);
  void refreshRoomRadios();
};
try {
  await tunnel.start();
} catch (error) {
  console.warn(`Cloudflare tunnel failed to start: ${error.message}`);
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
registerCommands(bot, getController);
registerEvents(bot, { welcomeMessage });

try {
  const botRoom = await joinRoom(bot, roomId);
  const controller = await getController(botRoom);
  if (controller) {
    await controller.ensureRoomRadio().catch((error) => {
      console.warn(`Could not auto-set IMVU room radio URL: ${error.message}`);
    });
    console.log(
      `Radio ready for room "${botRoom.name}". Station: ${controller.radio.stationUrl || '(none)'} (${controller.radio.status}).`
    );
  } else {
    const detail = await diagnoseRadio(botRoom);
    console.warn(
      `Room "${botRoom.name}" has no radio (${detail}). Add ${streamer.listenUrl || 'the !stream link'} in the room settings in IMVU; the bot will pick it up on the next command.`
    );
  }
  if (!streamer.listenUrl) {
    console.log('The stream URL will be set automatically in the room radio once Cloudflare DNS is ready.');
  }
} catch (error) {
  console.error(`Could not join room ${roomId}:`, error?.message || error);
  tunnel.destroy();
  streamer.destroy();
  process.exit(1);
}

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
