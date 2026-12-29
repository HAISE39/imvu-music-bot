import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { cleanMentions, cleanReply, isAddressed, registerAiChat } from '../src/ai.js';
import { moodFor } from '../src/motion.js';
import { registerEvents } from '../src/events.js';

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

function setup(answer = () => ({ choices: [{ message: { content: 'Apaan sih.' } }] })) {
  process.env.INFERWAY_API_KEY = 'test-key';
  const bot = new EventEmitter();
  const requests = [];
  const said = [];
  registerAiChat(bot, {
    fetchImpl: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body), auth: options.headers.Authorization });
      const data = answer();
      return { ok: !data.error, status: data.error ? 402 : 200, json: async () => data };
    },
  });
  const hear = async (text, userId = '1') => {
    bot.emit('message', {
      text,
      author: { id: userId, displayName: `User ${userId}` },
      source: { type: 'room', id: 'r1', participant: (id) => `p${id}` },
      reply: async (reply) => void said.push(reply),
    });
    await tick();
  };
  return { hear, said, requests };
}

test('only messages that name the bot are answered', () => {
  for (const text of ['bot', 'Peju, lagi apa?', 'halo PejuManis', 'peju manis sini', 'eh BOT!', '@Guest_PejuManis']) {
    assert.ok(isAddressed(text), text);
  }
  for (const text of ['halo semua', 'botol kosong', 'robot', 'pejuang']) assert.ok(!isAddressed(text), text);
});

test('the reply is one short line that cannot start a command', () => {
  assert.equal(cleanReply('<think>hmm\nok</think>\n\nPejuManis: Ogah.'), 'Ogah.');
  assert.equal(cleanReply('!skip\ndong'), 'skip dong');
  assert.equal(cleanReply('*imvu:trigger x'), 'imvu:trigger x');
  assert.equal(cleanReply('<think>belum selesai'), '');
  assert.ok(cleanReply('panjang '.repeat(100)).length <= 301);
});

test('chat is sent to Inferway with history; other talk and commands are not sent', async () => {
  const { hear, said, requests } = setup();
  await hear('halo semua');
  await hear('!play lagu bot');
  assert.equal(requests.length, 0);
  await hear('bot lagi apa', '1');
  await hear('peju serius?', '2');
  await hear('bot cepetan', '2'); // cooldown per user
  assert.deepEqual(said, ['@User 1 Apaan sih.', '@User 2 Apaan sih.']);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://api.inferway.ai/v1/chat/completions');
  assert.equal(requests[0].auth, 'Bearer test-key');
  assert.match(requests[0].body.messages[0].content, /PejuManis/);
  assert.equal(requests[0].body.reasoning_effort, 'none');
  assert.deepEqual(requests[1].body.messages.slice(1).map((m) => m.content), [
    'User 1: bot lagi apa',
    'Apaan sih.',
    'User 2: peju serius?',
  ]);
});

test('the asker is tagged; only users in the room can be tagged', async () => {
  assert.equal(cleanMentions('@Ana woi @budi_1. sini @hantu', [{ username: 'Budi_1', tag: '✨ Budi ✨' }], 'ana'), 'woi @✨ Budi ✨. sini hantu');

  process.env.INFERWAY_API_KEY = 'test-key';
  const bot = new EventEmitter();
  bot.client = { account: { username: 'Guest_PejuManis' } };
  let system = '';
  registerAiChat(bot, {
    fetchImpl: async (url, options) => {
      system = JSON.parse(options.body).messages[0].content;
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '@budi dipanggil tuh.' } }] }) };
    },
  });
  const said = [];
  const participants = new Map(['Ana', 'Budi', 'Guest_PejuManis'].map((username) => [username, { user: { username, displayName: `✨ ${username}` } }]));
  bot.emit('message', {
    text: 'bot tag budi dong',
    author: { id: '1', username: 'Ana', displayName: '✨ Ana' },
    source: { type: 'room', id: 'r1', participants },
    reply: async (reply) => void said.push(reply),
  });
  await tick();
  assert.deepEqual(said, ['@✨ Ana @✨ Budi dipanggil tuh.']);
  assert.match(system, /: Ana \(✨ Ana\), Budi \(✨ Budi\)\./);
});

test('self-harm messages get a fixed serious reply without calling the model', async () => {
  const { hear, said, requests } = setup();
  await hear('bot gue pengen mati rasanya');
  await hear('peju aku mau bunuh diri');
  assert.equal(requests.length, 0);
  assert.equal(said.length, 2);
  assert.match(said[0], /119 ext 8/);
});

test('a role changes the prompt only for that user id', async () => {
  process.env.INFERWAY_API_KEY = 'test-key';
  const bot = new EventEmitter();
  const prompts = [];
  registerAiChat(bot, {
    roles: { get: (id) => (id === '7' ? 'BigBoss' : '') },
    fetchImpl: async (url, options) => {
      prompts.push(JSON.parse(options.body).messages[0].content);
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Ya.' } }] }) };
    },
  });
  for (const id of ['7', '8']) {
    // Nama tampilan yang meniru tidak mendapat role.
    bot.emit('message', { text: 'bot', author: { id, displayName: 'HAISE39' }, source: { type: 'room', id: 'r' }, reply: async () => {} });
    await tick();
  }
  assert.match(prompts[0], /adalah "BigBoss" bagimu/);
  assert.doesNotMatch(prompts[1], /role dari moderator/);
});

test('an API error gives one short notice, not one per message', async () => {
  const { hear, said } = setup(() => ({ error: { message: 'add credit' } }));
  await hear('bot', '1');
  await hear('bot', '2');
  assert.deepEqual(said, ['@User 1 Lagi males mikir. Coba lagi nanti.']);
});

test('welcome waits, and is skipped when the user already left', async () => {
  const bot = new EventEmitter();
  bot.client = { users: { fetch: async () => ({ displayName: 'Nama' }) } };
  registerEvents(bot, { welcomeMessage: 'Halo {name}', welcomeDelayMs: 80 });
  const said = [];
  const present = new Set(['1']);
  const room = { name: 'r', participant: (id) => present.has(id), say: async (text) => void said.push(text) };
  bot.emit('participantJoin', { userId: '1' }, room);
  bot.emit('participantJoin', { userId: '2' }, room);
  await tick(30);
  assert.deepEqual(said, []);
  await tick(150);
  assert.deepEqual(said, ['Halo Nama']);
});

test('an AI answer only replies with text: no movement and no avatar action', async () => {
  const { hear, said } = setup();
  await hear('bot lagi apa', '1');
  assert.deepEqual(said, ['@User 1 Apaan sih.']);
  assert.equal(moodFor('Ogah, males.'), 'nope');
  assert.equal(moodFor('wkwkwk iya'), 'smile');
});
