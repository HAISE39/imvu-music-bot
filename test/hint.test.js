import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RadioController } from '../src/radio.js';

test('the room is told to rejoin when a song plays but radios are not connected', async () => {
  const said = [];
  const streamer = { listenerCount: 0, status: 'playing', elapsedSeconds: 0, playUrl() { this.onTrackStart(); }, stopTrack() {} };
  const room = { participants: { size: 4 }, say: async (text) => void said.push(text) };
  const controller = new RadioController(room, streamer, { playlist: { enabled: false, size: 0 } });
  const play = async (listeners) => {
    streamer.listenerCount = listeners;
    controller.stop();
    controller.play({ type: 'stream', title: 'Lagu', url: 'http://x', duration: 60 }, 'Ana');
    await new Promise((resolve) => setTimeout(resolve, 5));
    return said.at(-1);
  };
  assert.match(await play(0), /NOW PLAYING[\s\S]*Belum ada radio yang tersambung/);
  assert.match(await play(3), /NOW PLAYING(?![\s\S]*🔇)/); // semua orang (tanpa bot) tersambung
  assert.match(await play(1), /Tidak ada suara\? Keluar lalu masuk/);
  assert.doesNotMatch(await play(1), /🔇/); // cukup sekali
  controller.destroy();
});
