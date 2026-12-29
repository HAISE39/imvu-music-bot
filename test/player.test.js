import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import ffmpeg from 'ffmpeg-static';
import { LocalStreamServer } from '../src/music/localstream.js';
import { Playlist } from '../src/music/playlist.js';
import { TrackSource } from '../src/music/source.js';
import { RadioController } from '../src/radio.js';

const dir = mkdtempSync(path.join(os.tmpdir(), 'player-'));
const ytdlp = path.join(dir, 'yt-dlp');
const quiet = { log() {}, warn() {}, error() {} };
const PORT = 18977;
let streamer;

/** Nada murni `hz` sepanjang `seconds`, seperti audio dari YouTube. */
function tone(name, hz, seconds) {
  spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=${hz}:duration=${seconds}`, '-c:a', 'libopus', path.join(dir, `${name}.webm`)]);
}

/** yt-dlp tiruan. URL: fake:nama, fake:nama:cut (putus di 60%, hanya sekali), fake:nama:block. */
function writeFakeYtdlp() {
  writeFileSync(
    ytdlp,
    `#!${process.execPath}
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), dir = ${JSON.stringify(dir)};
const [, name, mode] = args.at(-1).split(':');
const jar = args[args.indexOf('--cookies') + 1];
if (args.includes('--cookies')) fs.appendFileSync(jar, '.youtube.com\\tTRUE\\t/\\tTRUE\\t0\\tfresh-' + name + '\\t1\\n');
fs.appendFileSync(path.join(dir, 'calls'), args.at(-1) + '\\n');
if (mode === 'block') { console.error("ERROR: Sign in to confirm you're not a bot"); process.exit(1); }
const data = fs.readFileSync(path.join(dir, name + '.webm'));
const flag = path.join(dir, name + '.cut');
setTimeout(() => {
  if (mode === 'cut' && !fs.existsSync(flag)) {
    fs.writeFileSync(flag, '');
    process.stdout.write(data.subarray(0, data.length * 0.6), () => { console.error('ERROR: connection reset'); process.exit(1); });
  } else process.stdout.write(data);
}, 300);
`
  );
  chmodSync(ytdlp, 0o755);
}

function listen() {
  const chunks = [];
  const req = http.get(`http://127.0.0.1:${PORT}/stream.mp3`, (res) => res.on('data', (c) => chunks.push(c)));
  req.on('error', () => {});
  return { stop: () => req.destroy(), mp3: () => Buffer.concat(chunks) };
}

/** Detik terdengarnya nada `hz` di MP3 yang diterima listener. */
function heard(mp3, hz) {
  const pcm = spawnSync(ffmpeg, ['-loglevel', 'quiet', '-f', 'mp3', '-i', 'pipe:0', '-f', 's16le', '-ac', '1', '-ar', '8000', 'pipe:1'], { input: mp3, maxBuffer: 1e9 }).stdout;
  const samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~1)));
  let blocks = 0;
  for (let at = 0; at + 800 <= samples.length; at += 800) {
    let re = 0, im = 0;
    for (let i = 0; i < 800; i++) {
      re += samples[at + i] * Math.cos((2 * Math.PI * hz * i) / 8000);
      im += samples[at + i] * Math.sin((2 * Math.PI * hz * i) / 8000);
    }
    if (Math.hypot(re, im) / 400 > 500) blocks++;
  }
  return blocks / 10;
}

function controller(tracks = [], options = {}) {
  const said = [];
  const playlist = new Playlist(path.join(dir, `playlist-${Math.random()}.json`));
  playlist.add(tracks);
  const c = new RadioController({ say: async (text) => void said.push(text) }, streamer, {
    playlist,
    createSource: async (track) => new TrackSource({ ytdlpPath: ytdlp, url: track.url }),
    ...options,
  });
  return { c, said, playlist };
}
const song = (name, duration, mode = '') => ({ type: 'soundcloud', title: name, url: `fake:${name}${mode && `:${mode}`}`, duration });
async function until(check, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (check()) return;
  assert.fail(`timed out: ${check}`);
}

const original = { ...console };
before(async () => {
  Object.assign(console, quiet);
  tone('one', 400, 4);
  tone('two', 700, 3);
  tone('mix', 1000, 30);
  tone('long', 1300, 6);
  writeFakeYtdlp();
  streamer = new LocalStreamServer({ host: '127.0.0.1', port: PORT, bitrate: 128, stationName: 't', path: '/stream.mp3' });
  await streamer.start();
});
after(() => {
  streamer.destroy();
  Object.assign(console, original);
});

test('request replaces the playlist, the queue follows, then the playlist returns', async () => {
  const { c, said } = controller([song('mix', 30)]);
  const ear = listen();
  await until(() => said.some((t) => t.includes('mix')));
  assert.match(said[0], /Playlist/);

  assert.deepEqual(c.play(song('one', 4), 'Ana'), { status: 'loading' });
  assert.equal(c.playing.title, 'mix', 'playlist keeps playing while the request loads');
  assert.deepEqual(c.play(song('two', 3), 'Budi'), { status: 'queued', position: 1 });
  await until(() => said.filter((t) => t.includes('NOW PLAYING')).length === 4);
  assert.match(said[1], /one[\s\S]*Ana/);
  assert.match(said[2], /two[\s\S]*Budi/);
  assert.match(said[3], /mix[\s\S]*Playlist/);
  await sleep(500);
  ear.stop();
  const mp3 = ear.mp3();
  assert.ok(Math.abs(heard(mp3, 400) - 4) <= 0.4, `song one was heard for ${heard(mp3, 400)}s of 4s`);
  assert.ok(Math.abs(heard(mp3, 700) - 3) <= 0.4, `song two was heard for ${heard(mp3, 700)}s of 3s`);
  c.stop();
  await sleep(300);
  assert.equal(c.current, null, '!stop also holds the playlist');
  c.destroy();
});

test('a download that breaks halfway resumes and plays the whole song', async () => {
  const { c, said } = controller();
  const ear = listen();
  c.play(song('long', 6, 'cut'), 'Ana');
  await until(() => c.playing);
  await until(() => !c.current);
  await sleep(300);
  ear.stop();
  const seconds = heard(ear.mp3(), 1300);
  assert.ok(seconds >= 5.4 && seconds <= 7.2, `heard ${seconds}s of 6s`);
  assert.equal(said.length, 1, 'announced once');
  c.destroy();
});

test('failing songs are skipped and a failing playlist does not loop', async () => {
  const { c, said } = controller([song('a', 5, 'block'), song('b', 5, 'block')]);
  const ear = listen();
  c.play(song('one', 4, 'block'), 'Ana');
  await until(() => c.playlistRetryAt > 0);
  assert.equal(c.current, null);
  assert.deepEqual(said, ['❌ Could not play: one']);
  ear.stop();
  c.destroy();
});

test('the playlist waits until somebody listens', async () => {
  await until(() => streamer.listenerCount === 0);
  const { c } = controller([song('mix', 30)]);
  c.wakePlaylist();
  assert.equal(c.current, null);
  const ear = listen();
  await until(() => c.playing?.title === 'mix');
  ear.stop();
  c.destroy();
});

test('yt-dlp works on a cookie copy; only a finished download updates cookies.txt', async () => {
  const jar = path.join(dir, 'cookies.txt');
  writeFileSync(jar, '# Netscape HTTP Cookie File\n');
  process.env.YTDLP_COOKIES = jar;
  const blocked = new TrackSource({ ytdlpPath: ytdlp, url: 'fake:one:block', useCookies: true });
  await assert.rejects(blocked.ready, /not a bot/);
  assert.doesNotMatch(readFileSync(jar, 'utf8'), /fresh/);
  const good = new TrackSource({ ytdlpPath: ytdlp, url: 'fake:one', useCookies: true });
  await good.ready;
  await until(() => /fresh-one/.test(readFileSync(jar, 'utf8')));
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('cookies.txt.')), []);
  delete process.env.YTDLP_COOKIES;
});

test('playlist survives a restart and skips duplicates', () => {
  const file = path.join(dir, 'saved.json');
  const first = new Playlist(file);
  assert.equal(first.add([song('one', 4), song('two', 3), song('one', 4)], 'Ana'), 2);
  first.setEnabled(false);
  const second = new Playlist(file);
  assert.equal(second.enabled, false);
  assert.deepEqual([second.next().title, second.next().title, second.next().title], ['one', 'two', 'one']);
  assert.equal(second.remove(1).title, 'one');
  assert.equal(second.size, 1);
  assert.ok(existsSync(file));
});
