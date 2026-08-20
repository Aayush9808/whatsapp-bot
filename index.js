const waConn = require('./lib/connection');
const { startDashboard } = require('./lib/dashboard');
const { stopScheduler } = require('./lib/scheduler');
const { acquireLock, releaseLock } = require('./lib/lock');

let dashboardServer = null;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nReceived ${signal}, shutting down...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Shutdown taking too long, forcing exit.');
    releaseLock();
    process.exit(1);
  }, 5000);
  forceExitTimer.unref();

  try {
    stopScheduler();
    if (dashboardServer) {
      // close() alone waits for keep-alive connections (e.g. the SSE log
      // stream) to end on their own, which can hang indefinitely.
      await new Promise((resolve) => {
        dashboardServer.close(resolve);
        dashboardServer.closeAllConnections();
      });
    }
    waConn.shutdown();
  } catch (err) {
    console.error('Error during shutdown:', err.message);
  } finally {
    releaseLock();
    clearTimeout(forceExitTimer);
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function main() {
  acquireLock();

  waConn.once('open', async () => {
    try {
      dashboardServer = await startDashboard(waConn);
    } catch (err) {
      console.error('Failed to start dashboard:', err.message);
      process.exit(1);
    }
  });

  await waConn.start();
}

main().catch((err) => {
  console.error('Fatal error:', err.message);
  releaseLock();
  process.exit(1);
});
