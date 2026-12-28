import { RadioController } from './radio.js';

const controllers = new Map();

/** Ambil (atau buat) pengendali radio untuk satu BotRoom. Null jika room tidak punya radio. */
export async function getController(botRoom) {
  const id = botRoom.id;
  if (controllers.has(id)) return controllers.get(id);

  const radio = await botRoom.room.radio();
  if (!radio) return null;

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
