import { existsSync } from 'node:fs';
import { Bot } from '@imvu/bot';
import { loginClient } from './src/client.js';
import { registerCommands } from './src/commands/index.js';
import { registerEvents } from './src/events.js';
import { getController, joinRoom, diagnoseRadio } from './src/room.js';
import { isDropboxConfigured, listDropboxAudio, dropboxFolderLabel } from './src/music/dropbox.js';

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
  process.exit(1);
}

// Cek sumber lagu Dropbox sekali saat start supaya masalah kredensial/folder langsung terlihat di log.
if (isDropboxConfigured()) {
  try {
    const files = await listDropboxAudio({ force: true });
    console.log(`Dropbox music source ready: ${files.length} MP3 file(s) in folder "${dropboxFolderLabel()}".`);
  } catch (error) {
    console.warn(`Dropbox music source check failed: ${error.message}`);
  }
} else {
  console.warn(
    'Dropbox music is not set up: set DROPBOX_APP_KEY, DROPBOX_APP_SECRET and DROPBOX_REFRESH_TOKEN to enable !play <song title> and !search.'
  );
}

const bot = new Bot({ client, prefix, admins, ims: false });
registerCommands(bot, getController);
registerEvents(bot, { welcomeMessage });

try {
  const botRoom = await joinRoom(bot, roomId);
  const controller = await getController(botRoom);
  if (controller) {
    console.log(
      `Radio ready for room "${botRoom.name}". Station: ${controller.radio.stationUrl || '(none)'} (${controller.radio.status}).`
    );
  } else {
    const detail = await diagnoseRadio(botRoom);
    console.warn(
      `Room "${botRoom.name}" has no radio (${detail}). Add a radio station in the room settings in IMVU; the bot will pick it up on the next command.`
    );
  }
} catch (error) {
  console.error(`Could not join room ${roomId}:`, error?.message || error);
  process.exit(1);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    void bot.stop().then(() => process.exit(0));
  });
}

process.on('unhandledRejection', (error) => {
  console.error('Unhandled rejection:', error);
});
