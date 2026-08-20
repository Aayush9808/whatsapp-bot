const express = require('express');
const path = require('path');
const botState = require('./botState');
const {
  buildConfig, validateRaw, saveConfig, loadConfig,
} = require('./setup');
const {
  startScheduler, pauseScheduler, resumeScheduler, stopScheduler,
} = require('./scheduler');

function createDashboard(waConn, { configPath } = {}) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/api/config', (req, res) => {
    res.json({ config: loadConfig(configPath) });
  });

  app.get('/api/status', (req, res) => {
    res.json({
      status: botState.status,
      sendCount: botState.sendCount,
      config: botState.config,
    });
  });

  app.get('/api/groups', async (req, res) => {
    const sock = waConn.getSock();
    if (!sock) {
      res.status(503).json({ error: 'WhatsApp not connected yet' });
      return;
    }
    try {
      const groups = await sock.groupFetchAllParticipating();
      const list = Object.values(groups).map((g) => ({ id: g.id, subject: g.subject }));
      res.json({ groups: list });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/start', (req, res) => {
    const raw = req.body || {};
    const errors = validateRaw(raw);
    if (errors.length > 0) {
      res.status(400).json({ errors });
      return;
    }
    const config = buildConfig(raw);
    saveConfig(config, configPath);
    startScheduler(waConn, config);
    res.json({ config });
  });

  app.post('/api/pause', (req, res) => {
    pauseScheduler();
    res.json({ status: botState.status });
  });

  app.post('/api/resume', (req, res) => {
    resumeScheduler();
    res.json({ status: botState.status });
  });

  app.post('/api/stop', (req, res) => {
    stopScheduler();
    res.json({ status: botState.status });
  });

  app.get('/api/logs/stream', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    res.write(`data: ${JSON.stringify({
      type: 'status', status: botState.status, sendCount: botState.sendCount,
    })}\n\n`);
    botState.logs.forEach((entry) => {
      res.write(`data: ${JSON.stringify({ type: 'log', ...entry, sendCount: botState.sendCount })}\n\n`);
    });

    const onLog = (entry) => {
      res.write(`data: ${JSON.stringify({ type: 'log', ...entry, sendCount: botState.sendCount })}\n\n`);
    };
    const onStatus = (status) => {
      res.write(`data: ${JSON.stringify({ type: 'status', status, sendCount: botState.sendCount })}\n\n`);
    };
    botState.on('log', onLog);
    botState.on('status', onStatus);

    const keepAlive = setInterval(() => res.write(':\n\n'), 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      botState.removeListener('log', onLog);
      botState.removeListener('status', onStatus);
    });
  });

  return app;
}

function startDashboard(waConn, port = process.env.PORT || 3000) {
  const app = createDashboard(waConn);
  return new Promise((resolve, reject) => {
    const server = app.listen(port, () => {
      console.log(`\nDashboard running at http://localhost:${port}\n`);
      resolve(server);
    });
    server.on('error', reject);
  });
}

module.exports = { createDashboard, startDashboard };
