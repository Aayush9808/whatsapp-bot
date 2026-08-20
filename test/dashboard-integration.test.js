const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createDashboard } = require('../lib/dashboard');
const botState = require('../lib/botState');

const TESTDIR = process.argv[2];
const PORT = 4173;
const BASE = `http://localhost:${PORT}`;
const stickerFile = path.join(TESTDIR, 'sticker.webp');

const sentMessages = [];
const fakeSock = {
  sendMessage: async (jid, content) => {
    sentMessages.push({ jid, content, at: Date.now() });
  },
  groupFetchAllParticipating: async () => ({
    '111@g.us': { id: '111@g.us', subject: 'Family Group' },
    '222@g.us': { id: '222@g.us', subject: 'Work Chat' },
  }),
};
const fakeWaConn = { getSock: () => fakeSock };

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.stack}`);
    process.exitCode = 1;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const testConfigPath = path.join(TESTDIR, 'dashboard-test-config.json');
  const app = createDashboard(fakeWaConn, { configPath: testConfigPath });
  const server = await new Promise((resolve) => {
    const s = app.listen(PORT, () => resolve(s));
  });

  await check('GET /api/status starts as stopped', async () => {
    const res = await fetch(`${BASE}/api/status`);
    const data = await res.json();
    assert.strictEqual(data.status, 'stopped');
  });

  await check('GET /api/groups returns the fake groups', async () => {
    const res = await fetch(`${BASE}/api/groups`);
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.groups.length, 2);
    assert.strictEqual(data.groups[1].subject, 'Work Chat');
  });

  await check('POST /api/start with missing text returns 400 with errors', async () => {
    const res = await fetch(`${BASE}/api/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageType: 'text',
        text: '',
        interval: { hours: 0, minutes: 10, seconds: 0 },
        stopType: 'manual',
        targetType: 'dm',
        phoneNumber: '15551234567',
      }),
    });
    const data = await res.json();
    assert.strictEqual(res.status, 400);
    assert.ok(data.errors.some((e) => /empty/i.test(e)));
  });

  await check('POST /api/start with valid DM+manual config starts scheduler, sends immediately, applies {n}', async () => {
    const res = await fetch(`${BASE}/api/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageType: 'text',
        text: 'Reminder #{n}',
        interval: { hours: 0, minutes: 15, seconds: 0 },
        stopType: 'manual',
        targetType: 'dm',
        phoneNumber: '15551234567',
      }),
    });
    assert.strictEqual(res.status, 200);

    await sleep(50); // let the async immediate tick() send resolve

    const statusRes = await fetch(`${BASE}/api/status`);
    const status = await statusRes.json();
    assert.strictEqual(status.status, 'running');
    assert.strictEqual(status.sendCount, 1);

    assert.strictEqual(sentMessages.length, 1);
    assert.strictEqual(sentMessages[0].jid, '15551234567@s.whatsapp.net');
    assert.strictEqual(sentMessages[0].content.text, 'Reminder #1');
  });

  await check('POST /api/pause sets status to paused', async () => {
    const res = await fetch(`${BASE}/api/pause`, { method: 'POST' });
    const data = await res.json();
    assert.strictEqual(data.status, 'paused');
  });

  await check('POST /api/resume sets status back to running', async () => {
    const res = await fetch(`${BASE}/api/resume`, { method: 'POST' });
    const data = await res.json();
    assert.strictEqual(data.status, 'running');
  });

  await check('POST /api/stop sets status to stopped', async () => {
    const res = await fetch(`${BASE}/api/stop`, { method: 'POST' });
    const data = await res.json();
    assert.strictEqual(data.status, 'stopped');
  });

  await check('POST /api/start with group target resolves correct JID', async () => {
    sentMessages.length = 0;
    const res = await fetch(`${BASE}/api/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageType: 'sticker',
        stickerPath: stickerFile,
        interval: { hours: 0, minutes: 5, seconds: 0 },
        stopType: 'count',
        stopCount: 1,
        targetType: 'group',
        selectedGroup: { id: '222@g.us', subject: 'Work Chat' },
      }),
    });
    assert.strictEqual(res.status, 200);
    await sleep(50);
    assert.strictEqual(sentMessages.length, 1);
    assert.strictEqual(sentMessages[0].jid, '222@g.us');
    assert.ok(Buffer.isBuffer(sentMessages[0].content.sticker));

    // stopCount was 1, so it should auto-stop after this single send
    const statusRes = await fetch(`${BASE}/api/status`);
    const status = await statusRes.json();
    assert.strictEqual(status.status, 'stopped');
  });

  await check('0h 0m 10s interval actually sends roughly every 10 seconds (not minute-only)', async () => {
    sentMessages.length = 0;
    const res = await fetch(`${BASE}/api/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageType: 'text',
        text: 'Fast tick #{n}',
        interval: { hours: 0, minutes: 0, seconds: 10 },
        stopType: 'manual',
        targetType: 'dm',
        phoneNumber: '15551234567',
      }),
    });
    assert.strictEqual(res.status, 200);

    const t0 = Date.now();
    console.log('  ...waiting ~22s in real time to observe sends at a 10-second interval');
    await sleep(22000);
    await fetch(`${BASE}/api/stop`, { method: 'POST' });

    const gaps = [];
    for (let i = 1; i < sentMessages.length; i += 1) {
      gaps.push(sentMessages[i].at - sentMessages[i - 1].at);
    }
    console.log(`  send count: ${sentMessages.length}, gaps (ms): ${JSON.stringify(gaps)}`);

    assert.ok(
      sentMessages.length >= 3,
      `expected at least 3 sends in 22s at a 10s interval, got ${sentMessages.length} (elapsed ${Date.now() - t0}ms)`,
    );
    gaps.forEach((gap, i) => {
      assert.ok(gap >= 8000 && gap <= 13000, `gap #${i + 1} was ${gap}ms, expected ~10000ms`);
    });
  });

  await check('GET /api/logs/stream responds with SSE content-type and live data', async () => {
    const controller = new AbortController();
    const res = await fetch(`${BASE}/api/logs/stream`, { signal: controller.signal });
    assert.strictEqual(res.headers.get('content-type'), 'text/event-stream');
    const reader = res.body.getReader();
    const { value } = await reader.read();
    const chunk = Buffer.from(value).toString('utf8');
    assert.ok(chunk.includes('"type":"status"') || chunk.includes('"type":"log"'));
    controller.abort();
  });

  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
  botState.setStatus('stopped');
  if (fs.existsSync(testConfigPath)) fs.unlinkSync(testConfigPath);

  console.log(`\n${passed} passed`);
  if (process.exitCode === 1) {
    console.error('SOME TESTS FAILED');
  } else {
    console.log('ALL TESTS PASSED');
  }
}

run();
