const fs = require('fs');
const path = require('path');

const LOCK_PATH = path.join(__dirname, '..', '.bot.pid');

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return false;
  }
}

function acquireLock(lockPath = LOCK_PATH) {
  if (fs.existsSync(lockPath)) {
    const existingPid = parseInt(fs.readFileSync(lockPath, 'utf8').trim(), 10);
    if (Number.isInteger(existingPid) && isProcessAlive(existingPid)) {
      throw new Error(
        `Bot is already running (PID ${existingPid}). Stop it first (Ctrl+C in that terminal), `
        + `or if you're sure it's not running, delete ${lockPath}`,
      );
    }
  }
  fs.writeFileSync(lockPath, String(process.pid));
}

function releaseLock(lockPath = LOCK_PATH) {
  if (!fs.existsSync(lockPath)) return;
  const pid = parseInt(fs.readFileSync(lockPath, 'utf8').trim(), 10);
  if (pid === process.pid) {
    fs.unlinkSync(lockPath);
  }
}

module.exports = { acquireLock, releaseLock, isProcessAlive, LOCK_PATH };
