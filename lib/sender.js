const fs = require('fs');

function applyTemplate(text, n) {
  return text.replace(/\{n\}/g, n);
}

async function sendMessage(waConn, config, n) {
  const sock = waConn.getSock();
  if (!sock) throw new Error('WhatsApp socket not connected');

  const jid = config.target.jid;

  if (config.messageType === 'text' || config.messageType === 'both') {
    await sock.sendMessage(jid, { text: applyTemplate(config.text, n) });
  }

  if (config.messageType === 'sticker' || config.messageType === 'both') {
    await sock.sendMessage(jid, { sticker: fs.readFileSync(config.stickerPath) });
  }
}

module.exports = { sendMessage, applyTemplate };
