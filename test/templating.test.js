const assert = require('assert');
const { applyTemplate } = require('../lib/sender');
const { validateRaw } = require('../lib/setup');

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

check('applyTemplate replaces {n} with the send number', () => {
  assert.strictEqual(applyTemplate('Send #{n}', 1), 'Send #1');
  assert.strictEqual(applyTemplate('Send #{n}', 42), 'Send #42');
});

check('applyTemplate replaces multiple occurrences', () => {
  assert.strictEqual(applyTemplate('{n} of {n}', 3), '3 of 3');
});

check('applyTemplate is a no-op when {n} is absent', () => {
  assert.strictEqual(applyTemplate('Hello there', 5), 'Hello there');
});

check('validateRaw passes for a valid text+dm+manual config', () => {
  const errors = validateRaw({
    messageType: 'text',
    text: 'Send #{n}',
    interval: { hours: 0, minutes: 10, seconds: 0 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '15551234567',
  });
  assert.deepStrictEqual(errors, []);
});

check('validateRaw catches empty text', () => {
  const errors = validateRaw({
    messageType: 'text',
    text: '   ',
    interval: { hours: 0, minutes: 10, seconds: 0 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '15551234567',
  });
  assert.ok(errors.some((e) => /empty/i.test(e)));
});

check('validateRaw catches negative interval components', () => {
  const errors = validateRaw({
    messageType: 'text',
    text: 'hi',
    interval: { hours: 0, minutes: -5, seconds: 0 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '15551234567',
  });
  assert.ok(errors.some((e) => /interval/i.test(e)));
});

check('validateRaw catches all-zero interval (hours=0, minutes=0, seconds=0)', () => {
  const errors = validateRaw({
    messageType: 'text',
    text: 'hi',
    interval: { hours: 0, minutes: 0, seconds: 0 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '15551234567',
  });
  assert.ok(errors.some((e) => /interval/i.test(e) && /greater than 0/i.test(e)));
});

check('validateRaw accepts a seconds-only interval (0h 0m 10s)', () => {
  const errors = validateRaw({
    messageType: 'text',
    text: 'hi',
    interval: { hours: 0, minutes: 0, seconds: 10 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: '15551234567',
  });
  assert.deepStrictEqual(errors, []);
});

check('validateRaw catches missing group selection', () => {
  const errors = validateRaw({
    messageType: 'text',
    text: 'hi',
    interval: { hours: 0, minutes: 10, seconds: 0 },
    stopType: 'manual',
    targetType: 'group',
  });
  assert.ok(errors.some((e) => /group/i.test(e)));
});

check('validateRaw catches invalid phone number', () => {
  const errors = validateRaw({
    messageType: 'text',
    text: 'hi',
    interval: { hours: 0, minutes: 10, seconds: 0 },
    stopType: 'manual',
    targetType: 'dm',
    phoneNumber: 'abc',
  });
  assert.ok(errors.some((e) => /phone/i.test(e)));
});

console.log(`\n${passed} passed`);
if (process.exitCode === 1) {
  console.error('SOME TESTS FAILED');
} else {
  console.log('ALL TESTS PASSED');
}
