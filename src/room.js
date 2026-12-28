import { RoomRadio } from '@imvu/client';
import { RadioController } from './radio.js';

const controllers = new Map();
const warned = new Set();

/** Balasan saat room belum punya radio. */
export const NO_RADIO_REPLY =
  'This room has no radio. Add a radio station link in the room settings in IMVU first, then try again.';

/**
 * Cari media player radio milik room. Data room dimuat ulang supaya radio yang
 * baru ditambahkan lewat pengaturan room tetap ketemu tanpa restart bot.
 */
async function findRadio(botRoom) {
  const room = botRoom.room;
  const client = room.client;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const experience = room.relations?.media_experience;
      if (experience) {
        const exp = await client.resource(experience, attempt > 0 ? { force: true } : undefined);
        const players = exp.relations?.media_players;
        if (players) {
          const found = await client.resources(String(players), RoomRadio);
          const radio = found.find((player) => player.provider === 'web_radio');
          if (radio) return radio;
        }
      }
    } catch (error) {
      console.warn('Could not read room radio:', error.message);
    }
    if (attempt === 0) {
      try {
        await room.refresh();
      } catch (error) {
        console.warn('Could not refresh room data:', error.message);
        break;
      }
    }
  }
  return null;
}

/** Jelaskan di langkah mana radio tidak ditemukan, untuk log konsol. */
export async function diagnoseRadio(botRoom) {
  const room = botRoom.room;
  const client = room.client;
  const experience = room.relations?.media_experience;
  if (!experience) return 'room data has no media_experience link';
  try {
    const exp = await client.resource(experience, { force: true });
    const players = exp.relations?.media_players;
    if (!players) return `experience ${experience} has no media_players link`;
    const found = await client.resources(String(players), RoomRadio);
    if (found.length === 0) return `media_players ${players} is empty`;
    const list = found.map((p) => `${p.provider || '(no provider)'} at ${p.url}`).join(' | ');
    return `media_players ${players}: ${list}`;
  } catch (error) {
    return `could not read media experience: ${error.message}`;
  }
}

/** Ambil (atau buat) pengendali radio untuk satu BotRoom. Null jika room tidak punya radio. */
export async function getController(botRoom) {
  const id = botRoom.id;
  if (controllers.has(id)) return controllers.get(id);

  const radio = await findRadio(botRoom);
  if (!radio) {
    if (!warned.has(id)) {
      warned.add(id);
      console.warn(
        `Room "${botRoom.name}" has no radio: ${await diagnoseRadio(botRoom)}`
      );
    }
    return null;
  }

  warned.delete(id);
  const controller = new RadioController(botRoom, radio);
  controllers.set(id, controller);
  return controller;
}

/** Masuk ke room lalu siapkan pengendali radionya. */
export async function joinRoom(bot, roomId) {
  const botRoom = await bot.join(roomId);
  await getController(botRoom);
  return botRoom;
}
