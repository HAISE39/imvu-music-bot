import { RadioController } from './radio.js';

const controllers = new Map();
let sharedStreamer = null;
let sharedTunnel = null;

/** Simpan instance LocalStreamServer bersama agar semua command memakai 1 stream. */
export function setSharedStreamer(streamer) {
  sharedStreamer = streamer;
}

export function getSharedStreamer() {
  return sharedStreamer;
}

/** Simpan tunnel bersama untuk command !stream / !reconnect. */
export function setSharedTunnel(tunnel) {
  sharedTunnel = tunnel;
}

export function getSharedTunnel() {
  return sharedTunnel;
}

/** Ambil (atau buat) pemutar musik untuk satu BotRoom. */
export function getController(botRoom) {
  let controller = controllers.get(botRoom.id);
  if (!controller) {
    controller = new RadioController(botRoom, sharedStreamer);
    controllers.set(botRoom.id, controller);
  }
  controller.room = botRoom; // objek room diganti setelah bot masuk ulang
  return controller;
}
