const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');

const DEFAULT_CONFIG = {
  guilds: {}
};

function ensureConfig() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(CONFIG_PATH)) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8');
  }
}

function loadConfig() {
  ensureConfig();
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      guilds: parsed.guilds || {}
    };
  } catch {
    return { guilds: {} };
  }
}

function saveConfig(config) {
  ensureConfig();
  const tempPath = `${CONFIG_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(config, null, 2), 'utf8');
  fs.renameSync(tempPath, CONFIG_PATH);
}

function getGuildConfig(guildId) {
  const config = loadConfig();
  if (!config.guilds[guildId]) {
    config.guilds[guildId] = {
      lines: {}, // { channelId: { imageUrl, dividerText } }
      autoreact: {
        enabled: true,
        rules: [] // [{ id, trigger, emoji }]
      },
      ticket: {
        categoryId: null,
        logChannelId: null,
        supportRoleId: null,
        counter: 0,
        tickets: {} // { channelId: { ownerId, createdAt } }
      },
      giveaways: {} // { messageId: { channelId, prize, winnersCount, endsAt, hostId, entries: [], ended: false } }
    };
    saveConfig(config);
  }
  return config.guilds[guildId];
}

function updateGuildConfig(guildId, updater) {
  const config = loadConfig();
  const current = config.guilds[guildId] || {
    lines: {},
    autoreact: { enabled: true, rules: [] },
    ticket: { categoryId: null, logChannelId: null, supportRoleId: null, counter: 0, tickets: {} },
    giveaways: {}
  };
  const updated = updater(current) || current;
  config.guilds[guildId] = updated;
  saveConfig(config);
  return updated;
}

module.exports = {
  loadConfig,
  saveConfig,
  getGuildConfig,
  updateGuildConfig
};
