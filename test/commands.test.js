import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Bot } from '@imvu/bot';
import { registerCommands } from '../src/commands/index.js';
import { setChoices } from '../src/music/choices.js';
import { Queue } from '../src/music/queue.js';

/** Jalankan command lewat dispatcher asli @imvu/bot dengan room tiruan. */
function setup() {
  const bot = new Bot({ client: { users: { resolve: (id) => ({ id, displayName: `User ${id}` }) } }, ims: false });
  const played = [];
  const queue = new Queue();
  const controller = {
    queue,
    current: { title: 'Now', duration: 200, request: true, requestedBy: 'Ana' },
    elapsedSeconds: 45,
    playlist: { enabled: true, size: 0, tracks: [] },
    play(track, requestedBy) {
      played.push(track);
      queue.add({ ...track, requestedBy });
      return { status: 'queued', position: queue.size };
    },
  };
  registerCommands(bot, () => controller, {});
  const said = [];
  const room = {
    type: 'room', id: 'r1', name: 'r', participant: () => null,
    roleOf: async (id) => (id === 'mod' ? 'moderator' : 'everyone'),
    say: async (text) => void said.push(text),
  };
  const send = async (userId, text) => {
    said.length = 0;
    await bot.onMessage(room, { userId, text });
    await new Promise((resolve) => setTimeout(resolve, 10));
    return said.join('\n');
  };
  return { send, played, queue };
}

const results = [
  { type: 'youtube', title: 'Lock In', url: 'https://youtube.com/watch?v=aaaaaaaaaaa', duration: 126 },
  { type: 'youtube', title: 'Clock In', url: 'https://youtube.com/watch?v=bbbbbbbbbbb', duration: 163 },
];


test('any user can play, search and pick; each user picks from their own results', async () => {
  const { send, played } = setup();
  assert.match(await send('1', '!play'), /Usage/);
  assert.match(await send('2', '!search'), /Usage/);
  setChoices('r1', '1', 'lock', results);
  setChoices('r1', '2', 'clock', [results[1]]);
  assert.equal(await send('1', '!pick 1'), '✅ ADDED TO QUEUE #1\n💿 Lock In\n⏱ 2:06 • 👤 User 1');
  await send('2', '!pick 1');
  assert.deepEqual(played.map((t) => t.title), ['Lock In', 'Clock In']);
  assert.match(await send('3', '!queue'), /1\. Lock In • 2:06 • 👤 User 1\n2\. Clock In • 2:43 • 👤 User 2/);
});

test('users cannot open arbitrary links, change the playlist or control playback', async () => {
  const { send, played, queue } = setup();
  assert.match(await send('1', '!play http://127.0.0.1:8080/x.mp3'), /Only moderators/);
  assert.match(await send('1', '!playlist clear'), /Only moderators/);
  queue.add(results[0]);
  assert.equal(await send('1', '!clear'), '');
  assert.equal(queue.size, 1);
  assert.equal(played.length, 0);
  assert.match(await send('mod', '!play https://example.com/a.mp3'), /ADDED/);
});

test('help hides moderator commands from users and explains one command', async () => {
  const { send } = setup();
  assert.doesNotMatch(await send('1', '!help'), /!skip/);
  assert.match(await send('mod', '!help'), /!skip/);
  assert.match(await send('1', '!help s'), /!skip[\s\S]*Moderators only/);
});

test('no code can change the room radio', () => {
  const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`);
  for (const file of ['index.js', ...files]) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /setStation|RoomRadio|update_radio|start_radio|stop_radio/, file);
  }
});
