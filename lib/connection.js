const {
  default: makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const inquirer = require('inquirer');
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');

const AUTH_DIR = path.join(__dirname, '..', 'auth');
const HANDSHAKE_BUFFER_MS = 3000;

class WhatsAppConnection extends EventEmitter {
  constructor() {
    super();
    this.sock = null;
    this.phoneNumber = null;
    this.isShuttingDown = false;
  }

  getSock() {
    return this.sock;
  }

  shutdown() {
    this.isShuttingDown = true;
    this.sock?.end(undefined);
  }

  async start() {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: false,
      browser: Browsers.ubuntu('Chrome'),
    });

    this.sock = sock;
    sock.ev.on('creds.update', saveCreds);

    // Registered before any pairing attempt so a fast connection close
    // during handshake is never missed by the reconnect logic below.
    sock.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect } = update;

      if (connection === 'open') {
        console.log('WhatsApp connected.');
        this.emit('open', sock);
      }

      if (connection === 'close') {
        if (this.isShuttingDown) {
          return;
        }

        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        if (loggedOut) {
          console.error('\nLogged out of WhatsApp. Clearing stale session — restart to pair again.\n');
          fs.rmSync(AUTH_DIR, { recursive: true, force: true });
          process.exit(1);
        } else {
          console.log('Connection lost, reconnecting in 3s...');
          setTimeout(() => {
            this.start().catch((err) => console.error('Reconnect attempt failed:', err.message));
          }, 3000);
        }
      }
    });

    if (!state.creds.registered) {
      if (!this.phoneNumber) {
        const { phoneNumber } = await inquirer.prompt([{
          type: 'input',
          name: 'phoneNumber',
          message: 'Enter the WhatsApp phone number for this bot (country code, digits only, e.g. 15551234567):',
          validate: (v) => /^\d{7,15}$/.test(v.trim()) || 'Enter digits only, with country code, no + or spaces',
        }]);
        this.phoneNumber = phoneNumber.trim();
      }

      try {
        // requestPairingCode needs WhatsApp's internal handshake finished, not
        // just the raw socket open — that finish isn't publicly observable, so
        // we wait for the transport, then give the handshake a moment to settle.
        await sock.waitForSocketOpen();
        await new Promise((resolve) => setTimeout(resolve, HANDSHAKE_BUFFER_MS));

        const code = await sock.requestPairingCode(this.phoneNumber);
        const formatted = code.match(/.{1,4}/g).join('-');

        console.log('\n========================================');
        console.log(`   PAIRING CODE: ${formatted}`);
        console.log('========================================');
        console.log('On your phone: WhatsApp > Settings > Linked Devices > Link a Device');
        console.log('> "Link with phone number instead" > enter this code within 60 seconds.\n');
      } catch (err) {
        console.log(`Pairing code request failed (${err.message}). Will retry automatically on reconnect.`);
      }
    }
  }
}

module.exports = new WhatsAppConnection();
module.exports.AUTH_DIR = AUTH_DIR;
