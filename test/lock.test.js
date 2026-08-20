const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { acquireLock, releaseLock, isProcessAlive } = require('../lib/lock');

const TESTDIR = process.argv[2];
const lockPath = path.join(TESTDIR, '.lock-test.pid');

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

check('acquireLock writes own pid when no lock exists', () => {
  if (fs.existsSync(lockPath)) fs.unlinkSync(lockPath);
  acquireLock(lockPath);
  assert.strictEqual(fs.readFileSync(lockPath, 'utf8').trim(), String(process.pid));
});

check('acquireLock throws if a live process holds the lock', () => {
  fs.writeFileSync(lockPath, String(process.pid)); // our own pid is definitely alive
  assert.throws(() => acquireLock(lockPath), /already running/);
});

check('acquireLock succeeds and overwrites when lock pid is stale (dead process)', () => {
  const deadPid = 999999; // astronomically unlikely to be a real running pid
  assert.strictEqual(isProcessAlive(deadPid), false);
  fs.writeFileSync(lockPath, String(deadPid));
  acquireLock(lockPath);
  assert.strictEqual(fs.readFileSync(lockPath, 'utf8').trim(), String(process.pid));
});

check('releaseLock removes lock file owned by this process', () => {
  fs.writeFileSync(lockPath, String(process.pid));
  releaseLock(lockPath);
  assert.strictEqual(fs.existsSync(lockPath), false);
});

check('releaseLock is a no-op if lock is owned by a different pid', () => {
  fs.writeFileSync(lockPath, '1');
  releaseLock(lockPath);
  assert.strictEqual(fs.existsSync(lockPath), true);
  fs.unlinkSync(lockPath);
});

console.log(`\n${passed} passed`);
if (process.exitCode === 1) {
  console.error('SOME TESTS FAILED');
} else {
  console.log('ALL TESTS PASSED');
}
