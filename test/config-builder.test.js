const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { buildConfig, saveConfig, loadConfig } = require('../lib/setup');

const TESTDIR = process.argv[2];
const stickerFile = path.join(TESTDIR, 'sticker.webp');

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err.message}`);
    process.exitCode = 1;
  }
}

// Scenario 1: text only, DM, stop after count
check('text + DM + count-stop', () => {
  const config = buildConfig({
    messageType: 'text',
    text: 'Hello from bot',
    interval: { hours: 0, minutes: 10, seconds: 0 },
    stopType: 'count',
    stopCount: 5,
    targetType: 'dm',
    phoneNumber: '+1 (555) 123-4567',
  });
  assert.strictEqual(config.messageType, 'text');
  assert.strictEqual(config.text, 'Hello from bot');
  assert.strictEqual(config.stickerPath, undefined);
  assert.strictEqual(config.intervalSeconds, 600);
  assert.deepStrictEqual(config.stopCondition, { type: 'count', value: 5 });
  assert.strictEqual(config.target.jid, '15551234567@s.whatsapp.net');
  assert.strictEqual(config.target.label, '+15551234567');
});

// Scenario 2: sticker only, group, stop at date
check('sticker + Group + date-stop', () => {
  const config = buildConfig({
    messageType: 'sticker',
    stickerPath: stickerFile,
    interval: { hours: 0, minutes: 15, seconds: 0 },
    stopType: 'date',
    stopDate: '2026-08-25 18:00',
    targetType: 'group',
    selectedGroup: { id: '222@g.us', subject: 'Work Chat' },
  });
  assert.strictEqual(config.messageType, 'sticker');
  assert.strictEqual(config.text, undefined);
  assert.strictEqual(config.stickerPath, path.resolve(stickerFile));
  assert.strictEqual(config.intervalSeconds, 900);
  assert.strictEqual(config.stopCondition.type, 'date');
  assert.strictEqual(new Date(config.stopCondition.value).toISOString(), config.stopCondition.value);
  assert.strictEqual(config.target.jid, '222@g.us');
  assert.strictEqual(config.target.label, 'Work Chat');
});

// Scenario 3: both, DM, manual stop (never)
check('both + DM + manual-stop', () => {
  const config = buildConfig({
    messageType: 'both',
    text: 'Ping!',
    stickerPath: stickerFile,
    interval: { hours: 0, minutes: 30, seconds: 0 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '447911123456',
  });
  assert.strictEqual(config.messageType, 'both');
  assert.strictEqual(config.text, 'Ping!');
  assert.strictEqual(config.stickerPath, path.resolve(stickerFile));
  assert.strictEqual(config.intervalSeconds, 1800);
  assert.deepStrictEqual(config.stopCondition, { type: 'manual', value: null });
  assert.strictEqual(config.target.jid, '447911123456@s.whatsapp.net');
});

// Scenario 3b: combined hours + minutes + seconds
check('interval combines hours + minutes + seconds correctly', () => {
  const config = buildConfig({
    messageType: 'text',
    text: 'Combo interval',
    interval: { hours: 1, minutes: 2, seconds: 30 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '15551234567',
  });
  assert.strictEqual(config.intervalSeconds, 1 * 3600 + 2 * 60 + 30);
});

// Scenario 3c: seconds-only interval (the case that used to silently break)
check('seconds-only interval (0h 0m 10s) produces 10 total seconds', () => {
  const config = buildConfig({
    messageType: 'text',
    text: 'Fast interval',
    interval: { hours: 0, minutes: 0, seconds: 10 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '15551234567',
  });
  assert.strictEqual(config.intervalSeconds, 10);
});

// Scenario 4: save + load round trip
check('saveConfig + loadConfig round trip', () => {
  const config = buildConfig({
    messageType: 'text',
    text: 'Round trip test',
    interval: { hours: 0, minutes: 20, seconds: 0 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '19998887777',
  });
  const tmpPath = path.join(TESTDIR, 'roundtrip-config.json');
  saveConfig(config, tmpPath);
  assert.ok(fs.existsSync(tmpPath));
  const loaded = loadConfig(tmpPath);
  assert.deepStrictEqual(loaded, config);
  fs.unlinkSync(tmpPath);
});

// Scenario 5: loadConfig returns null when file missing
check('loadConfig returns null for missing file', () => {
  const missing = path.join(TESTDIR, 'does-not-exist.json');
  assert.strictEqual(loadConfig(missing), null);
});

console.log(`\n${passed} passed`);
if (process.exitCode === 1) {
  console.error('SOME TESTS FAILED');
} else {
  console.log('ALL TESTS PASSED');
}
