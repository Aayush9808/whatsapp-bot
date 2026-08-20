const { sendMessage } = require('./sender');
const botState = require('./botState');

const POLL_MS = 1000;

let intervalHandle = null;
let sendCount = 0;
let lastSent = null;
let currentConfig = null;

function formatInterval(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const parts = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return parts.join(' ');
}

async function sendOnce(waConn) {
  const n = sendCount + 1;
  try {
    await sendMessage(waConn, currentConfig, n);
    sendCount = n;
    lastSent = new Date();
    botState.sendCount = sendCount;
    botState.log(`Sent message #${sendCount} to ${currentConfig.target.label}`);
  } catch (err) {
    botState.log(`Send failed: ${err.message}`);
  }

  const stop = currentConfig.stopCondition;
  if (stop.type === 'count' && sendCount >= stop.value) {
    botState.log(`Reached send limit of ${stop.value}. Stopping.`);
    stopScheduler();
  }
}

function tick(waConn) {
  if (!intervalHandle || botState.status !== 'running') return;

  const stop = currentConfig.stopCondition;
  if (stop.type === 'date' && new Date() >= new Date(stop.value)) {
    botState.log(`Reached scheduled stop time (${stop.value}). Stopping.`);
    stopScheduler();
    return;
  }

  const intervalMs = currentConfig.intervalSeconds * 1000;
  if (!lastSent || Date.now() - lastSent.getTime() >= intervalMs) {
    sendOnce(waConn);
  }
}

function startScheduler(waConn, config) {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }

  currentConfig = config;
  sendCount = 0;
  lastSent = null;
  botState.config = config;
  botState.sendCount = 0;
  botState.setStatus('running');
  botState.log(`Started: every ${formatInterval(config.intervalSeconds)} -> ${config.target.label}`);

  intervalHandle = setInterval(() => tick(waConn), POLL_MS);
  tick(waConn);
}

function pauseScheduler() {
  if (!intervalHandle || botState.status !== 'running') return;
  botState.setStatus('paused');
  botState.log('Paused.');
}

function resumeScheduler() {
  if (!intervalHandle || botState.status !== 'paused') return;
  botState.setStatus('running');
  botState.log('Resumed.');
}

function stopScheduler() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
  botState.setStatus('stopped');
  botState.log('Stopped.');
}

module.exports = {
  startScheduler, pauseScheduler, resumeScheduler, stopScheduler, formatInterval,
};
