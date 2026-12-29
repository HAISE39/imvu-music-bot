import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Bot } from '@imvu/bot';
import { registerCommands } from '../src/commands/index.js';
import { Roles } from '../src/roles.js';
import { CoopActions } from '../src/coop.js';
import { Motion } from '../src/motion.js';
import { Seats } from '../src/seats.js';

const person = (id, username, displayName, seatNumber = 0, seatFurniId = 0) => ({
  user: { id, username, displayName }, seatNumber, seatFurniId,
});

function setup() {
  const people = new Map([
    ['1', person('1', 'budi', '✨ Budi Keren ✨', 1, 55)],
    ['mod', person('mod', 'HAISE39', 'Haise', 2, 55)],
    ['99', person('99', 'Guest_PejuManis', 'PejuManis', 1, 7)],
  ]);
  const remote = { id: '500', username: 'alarta', displayName: 'Alarta' };
  const requests = [];
  const client = {
    rest: { cid: 99 },
    request: async (url, options) => void requests.push({ url, ...options }),
    users: { resolve: (id) => people.get(id)?.user, fetch: async (id) => (id === '500' ? remote : null) },
    utils: {
      id: async (name) => {
        if (name !== 'alarta') throw new Error('not found');
        return '500';
      },
    },
  };
  const bot = new Bot({ client, ims: false });
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'roles-')), 'roles.json');
  const roles = new Roles(file);
  const seats = new Seats(bot, { pollMs: 30 });
  registerCommands(bot, () => ({}), { roles, seats, motion: new Motion(seats, { arriveMs: 1 }), coop: new CoopActions(client) });
  const said = [];
  const room = {
    type: 'room', id: 'r1', name: 'r', participants: people, session: { participantUrl: '/me' },
    participant: (id) => people.get(id),
    roleOf: async (id) => (id === 'mod' ? 'owner' : 'everyone'),
    say: async (text) => void said.push(text),
  };
  const send = async (userId, text) => {
    said.length = 0;
    await bot.onMessage(room, { userId, text });
    await new Promise((resolve) => setTimeout(resolve, 20));
    return said.join('\n');
  };
  return { send, room, roles, seats, file, requests, people, said };
}

test('roles follow the account id, survive a restart and are for moderators', async () => {
  const { send, roles, file } = setup();
  assert.equal(await send('1', '!setrole budi BigBoss'), '');
  assert.equal(await send('mod', '!setrole HAISE39 BigBoss'), '🏷 Haise sekarang: BigBoss');
  assert.equal(await send('mod', '!setrole alarta adik kesayangan'), '🏷 Alarta sekarang: adik kesayangan'); // sedang tidak di room
  assert.match(await send('mod', '!setrole hantu x'), /tidak ketemu/);
  assert.equal(roles.get('mod'), 'BigBoss');
  assert.equal(new Roles(file).get('500'), 'adik kesayangan');
  assert.match(await send('1', '!roles'), /Haise: BigBoss\n• Alarta: adik kesayangan/);
  await send('mod', '!delrole alarta');
  assert.equal(new Roles(file).get('500'), '');
});

test('actions only target people in the room, by username, display name or id', async () => {
  const { send } = setup();
  assert.equal(await send('mod', '!hug budi'), [
    '*msg TwoPartyAction:/hug 3 99 2 1',
    '/me memeluk @✨ Budi Keren ✨ 🤗 (dari Haise)',
  ].join('\n'));
  assert.match(await send('1', '!hug'), /^\*msg TwoPartyAction:\/hug 3 99 2 1\n/); // tanpa nama: ke yang mengetik
  assert.match(await send('1', '!slap @Haise'), /^\/me menabok @Haise/);
  assert.match(await send('1', '!pat 1'), /@✨ Budi Keren ✨ 🫳$/);
  assert.match(await send('1', '!poke orang lain'), /tidak ada di room/);
});

test('!here is for the owner only and takes the owner seat after the owner moves away', async () => {
  const { send, requests, people, said } = setup();
  assert.equal(await send('1', '!here'), ''); // bukan owner room
  assert.equal(
    await send('mod', '!here'),
    '📍 Oke, bot nunggu tempat lu kosong. Begitu lu pindah, bot duduk di situ'
  );
  // Owner masih di seat 2 furni 55 (Budi di seat 1): bot belum pindah.
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.equal(requests.length, 0);
  assert.equal(said.length, 1);
  people.get('mod').seatNumber = 5;
  people.get('mod').seatFurniId = 77; // owner pindah tempat
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.deepEqual(said.slice(1), ['*msg SeatAssignment 3 99 2 55']);
  assert.deepEqual(requests[0], { url: '/me', method: 'POST', data: { seat_number: 2, seat_furni_id: 55 } });
});

test('!here says the seat is unknown when the owner is not seated', async () => {
  const { send, people } = setup();
  people.get('mod').seatFurniId = 0;
  assert.match(await send('mod', '!here'), /belum kebaca/);
});

test('!gerak plays an action in place; the bot never walks to anyone', async () => {
  const { send, people } = setup();
  assert.equal(await send('1', '!gerak nod'), '');
  assert.equal(await send('mod', '!gerak Nod'), '*imvu:trigger nod');
  people.get('mod').seatFurniId = 77; // mod pindah tempat: bot tetap diam
  await new Promise((resolve) => setTimeout(resolve, 3000)); // cooldown command
  assert.equal(await send('mod', '!gerak clap'), '*imvu:trigger clap');
  await new Promise((resolve) => setTimeout(resolve, 3000));
  assert.match(await send('mod', '!gerak clap *boot 1 2'), /satu kata/);
});

test('motions keep a gap, and a failed send never throws', async () => {
  const { room, people } = setup();
  const said = [];
  room.say = async (text) => void said.push(text);
  const motion = new Motion({ approach: async () => false });
  assert.equal(await motion.perform(room, people.get('1'), 'nod'), true);
  assert.equal(await motion.perform(room, people.get('1'), 'nod'), false);
  assert.deepEqual(said, ['*imvu:trigger nod']);
  room.say = async () => { throw new Error('offline'); };
  assert.equal(await motion.perform(room, people.get('1'), 'nod', { force: true }), false);
});

test('coop actions come from the IMVU catalog; restricted ones and odd commands are skipped', async () => {
  const calls = [];
  const pages = {
    '/action_category': [{ relations: { actions: '/c1' } }, { relations: {} }],
    '/c1': [
      { data: { name: 'Hi-5', pitcher_action: '/hi5' } },
      { data: { name: 'Slap', pitcher_action: 'slap' } },
      { data: { name: 'Blow Kiss', pitcher_action: '/kiss', requires_ap: true } },
      { data: { name: 'Punch', pitcher_action: '/x 1 *boot 2' } },
    ],
  };
  const client = {
    rest: {
      cid: 99,
      collection: async (url, { params }) => {
        calls.push([url, params.type]);
        return { items: pages[url], totalCount: pages[url].length };
      },
    },
  };
  const coop = new CoopActions(client);
  assert.deepEqual(await coop.load(), ['hug=/hug', 'hi-5=/hi5', 'slap=/slap']);
  assert.deepEqual(calls, [['/action_category', 'coop'], ['/c1', undefined]]);
  assert.equal(coop.find(['Blow Kiss', 'Cheek Kiss']), null);
  assert.equal(coop.find(['Punch']), null);
  assert.equal(coop.find(['Hi-5']), 'hi5');
});

test('the console samples each action kind once, without routine lines or the bot itself', () => {
  const { seats } = setup();
  const logged = [];
  const log = console.log;
  console.log = (line) => logged.push(line);
  try {
    for (const message of [
      '*uid 368', '*imvu:isPureUser', '*msg TwoPartyAction:/hug 3 99 2 1', '*msg TwoPartyAction:/hug 3 1 2 5',
      '*msg TwoPartyAction:/hug 3 5 2 1', '*msg TwoPartyAction:/slap 3 5 2 1',
    ]) seats.hear('r1', { message });
  } finally {
    console.log = log;
  }
  assert.deepEqual(logged, ['Action sample: *msg TwoPartyAction:/hug 3 1 2 5', 'Action sample: *msg TwoPartyAction:/slap 3 5 2 1']);
});
