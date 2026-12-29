import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { TailscaleFunnel } from '../src/music/funnel.js';

/** tailscale dan tailscaled tiruan: belum login, lalu mencetak link persetujuan saat "up". */
function fakeTailscale() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ts-'));
  const script = (name, body) => {
    writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(path.join(dir, name), 0o755);
  };
  script('tailscaled', `for a in "$@"; do case $a in --socket=*) touch "\${a#--socket=}";; esac; done\nexec sleep 30`);
  script('tailscale', `echo "$@" >> ${dir}/calls
case "$2" in
  status) if [ -f ${dir}/up ]; then echo '{"BackendState":"Running","Self":{"DNSName":"imvu-bot.example.ts.net."}}'; else echo '{"BackendState":"NeedsLogin"}'; fi ;;
  up) echo "To authenticate, visit:" >&2; echo "  https://login.tailscale.com/a/abc123" >&2; touch ${dir}/up ;;
esac`);
  return dir;
}

test('logs in, turns Funnel on and publishes the fixed link', { skip: process.platform === 'win32' }, async (t) => {
  const bin = fakeTailscale();
  const stateDir = path.join(mkdtempSync(path.join(os.tmpdir(), 'ts-state-')), 'state');
  process.env.TAILSCALE_DIR = bin;
  process.env.TS_AUTHKEY = 'tskey-secret';
  const logs = [];
  t.mock.method(console, 'log', (line) => logs.push(line));
  t.mock.method(globalThis, 'fetch', async () => new Response(null));

  const urls = [];
  const funnel = new TailscaleFunnel({ port: 8888, stateDir });
  funnel.onUrlChange = (url) => urls.push(url);
  t.after(() => {
    funnel.destroy();
    delete process.env.TAILSCALE_DIR;
    delete process.env.TS_AUTHKEY;
  });
  await funnel.start();
  await sleep(2500);

  assert.deepEqual(urls, ['https://imvu-bot.example.ts.net']);
  assert.equal(funnel.status, 'online');
  const calls = readFileSync(path.join(bin, 'calls'), 'utf8');
  assert.match(calls, /funnel --bg --yes http:\/\/127\.0\.0\.1:8888/);
  assert.doesNotMatch(calls, /tskey-secret/);
  assert.equal(existsSync(path.join(stateDir, 'authkey')), false);
  assert.ok(logs.some((line) => line.endsWith('https://login.tailscale.com/a/abc123')));
});
