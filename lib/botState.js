const EventEmitter = require('events');

const MAX_LOG_ENTRIES = 200;

class BotState extends EventEmitter {
  constructor() {
    super();
    this.status = 'stopped'; // 'stopped' | 'running' | 'paused'
    this.config = null;
    this.sendCount = 0;
    this.logs = [];
  }

  log(message) {
    const entry = { time: new Date().toISOString(), message };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOG_ENTRIES) this.logs.shift();
    console.log(`[${new Date(entry.time).toLocaleString()}] ${message}`);
    this.emit('log', entry);
  }

  setStatus(status) {
    this.status = status;
    this.emit('status', status);
  }
}

module.exports = new BotState();
