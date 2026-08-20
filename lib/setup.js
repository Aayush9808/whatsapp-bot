const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '..', 'config.json');

function buildTarget(raw) {
  if (raw.targetType === 'dm') {
    const digits = raw.phoneNumber.trim().replace(/\D/g, '');
    return { type: 'dm', jid: `${digits}@s.whatsapp.net`, label: `+${digits}` };
  }
  return { type: 'group', jid: raw.selectedGroup.id, label: raw.selectedGroup.subject };
}

function buildStopCondition(raw) {
  if (raw.stopType === 'date') {
    return { type: 'date', value: new Date(raw.stopDate).toISOString() };
  }
  if (raw.stopType === 'count') {
    return { type: 'count', value: raw.stopCount };
  }
  return { type: 'manual', value: null };
}

function buildIntervalSeconds(raw) {
  const interval = raw.interval || {};
  const hours = Number(interval.hours) || 0;
  const minutes = Number(interval.minutes) || 0;
  const seconds = Number(interval.seconds) || 0;
  return hours * 3600 + minutes * 60 + seconds;
}

function buildConfig(raw) {
  const config = { messageType: raw.messageType };

  if (raw.messageType === 'text' || raw.messageType === 'both') {
    config.text = raw.text;
  }
  if (raw.messageType === 'sticker' || raw.messageType === 'both') {
    config.stickerPath = path.resolve(raw.stickerPath.trim());
  }

  config.intervalSeconds = buildIntervalSeconds(raw);
  config.stopCondition = buildStopCondition(raw);
  config.target = buildTarget(raw);

  return config;
}

function validateRaw(raw) {
  const errors = [];

  if (!['text', 'sticker', 'both'].includes(raw.messageType)) {
    errors.push('messageType must be text, sticker, or both');
  }

  if (raw.messageType === 'text' || raw.messageType === 'both') {
    if (!raw.text || !raw.text.trim()) errors.push('Message text cannot be empty');
  }

  if (raw.messageType === 'sticker' || raw.messageType === 'both') {
    const p = (raw.stickerPath || '').trim();
    if (!p.toLowerCase().endsWith('.webp')) errors.push('Sticker file must be a .webp file');
    else if (!fs.existsSync(p)) errors.push(`Sticker file not found: ${p}`);
  }

  const intervalRaw = raw.interval || {};
  const hours = Number(intervalRaw.hours) || 0;
  const minutes = Number(intervalRaw.minutes) || 0;
  const seconds = Number(intervalRaw.seconds) || 0;

  if (
    !Number.isInteger(hours) || hours < 0
    || !Number.isInteger(minutes) || minutes < 0
    || !Number.isInteger(seconds) || seconds < 0
  ) {
    errors.push('Interval hours/minutes/seconds must be non-negative whole numbers');
  } else if (hours + minutes + seconds === 0) {
    errors.push('Interval must be greater than 0 — set at least one of hours, minutes, or seconds');
  }

  if (!['date', 'count', 'manual'].includes(raw.stopType)) {
    errors.push('stopType must be date, count, or manual');
  } else if (raw.stopType === 'date') {
    if (!raw.stopDate || Number.isNaN(Date.parse(raw.stopDate))) errors.push('Enter a valid stop date/time');
  } else if (raw.stopType === 'count') {
    const count = Number(raw.stopCount);
    if (!Number.isInteger(count) || count <= 0) errors.push('Stop count must be a positive whole number');
  }

  if (!['dm', 'group'].includes(raw.targetType)) {
    errors.push('targetType must be dm or group');
  } else if (raw.targetType === 'dm') {
    if (!/^\d{7,15}$/.test((raw.phoneNumber || '').trim())) {
      errors.push('Phone number must be digits only, with country code, no + or spaces');
    }
  } else if (raw.targetType === 'group') {
    if (!raw.selectedGroup || !raw.selectedGroup.id || !raw.selectedGroup.subject) {
      errors.push('Pick a group');
    }
  }

  return errors;
}

function saveConfig(config, configPath = CONFIG_PATH) {
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  return config;
}

function loadConfig(configPath = CONFIG_PATH) {
  if (!fs.existsSync(configPath)) return null;
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

module.exports = {
  buildConfig, validateRaw, saveConfig, loadConfig, CONFIG_PATH,
};
