require('dotenv').config();
const {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  MessageFlags
} = require('discord.js');
const { getGuildConfig, updateGuildConfig, loadConfig } = require('./utils/storage');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction]
});

const activeTimers = new Map();

// إعدادات لوحة التكت حسب الصورة والإيموجي المرسل
const TICKET_BANNER_URL =
  process.env.TICKET_BANNER_URL ||
  'https://cdn.discordapp.com/attachments/1563453457367699487/1584912006979395744/Untitled53_20261222143403.png?ex=6b2bbfd4&is=6b2a6e54&hm=79e7d928dd15d3d8d658a1222890a5adbde8a0a41748f5aae3f5b1fd6ce0600c&8e&is=6b2a6d0e&hm=dd69925e5c837717c9f6f9641e32bb00bb8b4737bd0c13e44f5258c2ec7e3888&';

const TICKET_EMOJI = {
  id: '1580940177273266256',
  name: 'emoji_3'
};

function buildTicketPanelComponents() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket_open')
      .setLabel('كلمنا الحين')
      .setEmoji(TICKET_EMOJI)
      .setStyle(ButtonStyle.Secondary)
  );
  return [row];
}

function parseDurationToMs(input) {
  const match = input.trim().toLowerCase().match(/^(\d+)\s*(s|m|h|d)$/);
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
  };
  return value * multipliers[unit];
}

function pickRandomWinners(entries, count) {
  const unique = [...new Set(entries)];
  for (let i = unique.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [unique[i], unique[j]] = [unique[j], unique[i]];
  }
  return unique.slice(0, Math.min(count, unique.length));
}

const commands = [
  // /line
  new SlashCommandBuilder()
    .setName('line')
    .setDescription('إدارة نظام الخط التلقائي في الرومات')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('تفعيل الخط في روم')
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('الروم المستهدف').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
        .addStringOption((opt) => opt.setName('image').setDescription('رابط صورة الخط (اختياري)').setRequired(false))
        .addStringOption((opt) => opt.setName('text').setDescription('نص فاصل بديل (اختياري)').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('حذف إعداد الخط')
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('الروم المراد إزالته').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('عرض الرومات المفعّل فيها الخط')),

  // /autoreact
  new SlashCommandBuilder()
    .setName('autoreact')
    .setDescription('إدارة نظام التفاعل التلقائي')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('إضافة تفاعل تلقائي')
        .addStringOption((opt) => opt.setName('trigger').setDescription('الكلمة أو العبارة المفتاحية').setRequired(true))
        .addStringOption((opt) => opt.setName('emoji').setDescription('الإيموجي (Unicode أو <:name:id>)').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('حذف تفاعل')
        .addStringOption((opt) => opt.setName('trigger').setDescription('الكلمة المراد حذف تفاعلها').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('عرض التفاعلات'))
    .addSubcommand((sub) =>
      sub
        .setName('toggle')
        .setDescription('تشغيل أو إيقاف النظام')
        .addBooleanOption((opt) => opt.setName('enabled').setDescription('true للتشغيل / false للإيقاف').setRequired(true))
    ),

  // /lock & /unlock
  new SlashCommandBuilder()
    .setName('lock')
    .setDescription('قفل روم الحالي أو المحدد')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('الروم المراد قفله').addChannelTypes(ChannelType.GuildText).setRequired(false)
    )
    .addStringOption((opt) => opt.setName('reason').setDescription('سبب القفل').setRequired(false)),

  new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('فتح روم مقفل')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('الروم المراد فتحه').addChannelTypes(ChannelType.GuildText).setRequired(false)
    ),

  // /ticket
  new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('إدارة نظام التذاكر')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('setup')
        .setDescription('حفظ إعدادات التكت')
        .addChannelOption((opt) =>
          opt.setName('panel_channel').setDescription('روم إرسال لوحة التكت').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
        .addChannelOption((opt) =>
          opt.setName('category').setDescription('كاتيجوري فتح التذاكر').addChannelTypes(ChannelType.GuildCategory).setRequired(true)
        )
        .addRoleOption((opt) => opt.setName('support_role').setDescription('رتبة الدعم الفني').setRequired(true))
        .addChannelOption((opt) =>
          opt.setName('log_channel').setDescription('روم سجل التذاكر').addChannelTypes(ChannelType.GuildText).setRequired(false)
        )
    ),

  // /giveaway
  new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('إدارة الجيفاوي')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('start')
        .setDescription('بدء جيفاوي جديدة')
        .addStringOption((opt) => opt.setName('duration').setDescription('المدة مثل: 30m, 2h, 1d').setRequired(true))
        .addIntegerOption((opt) => opt.setName('winners').setDescription('عدد الفائزين').setMinValue(1).setMaxValue(20).setRequired(true))
        .addStringOption((opt) => opt.setName('prize').setDescription('الجائزة').setRequired(true))
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('روم الجيفاوي').addChannelTypes(ChannelType.GuildText).setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('end')
        .setDescription('إنهاء جيفاوي فوراً')
        .addStringOption((opt) => opt.setName('message_id').setDescription('معرّف رسالة الجيفاوي').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('reroll')
        .setDescription('إعادة سحب فائزين لجيفاوي منتهية')
        .addStringOption((opt) => opt.setName('message_id').setDescription('معرّف رسالة الجيفاوي').setRequired(true))
    )
].map((cmd) => cmd.toJSON());

async function finishGiveaway(guildId, messageId) {
  if (activeTimers.has(messageId)) {
    clearTimeout(activeTimers.get(messageId));
    activeTimers.delete(messageId);
  }

  const guildCfg = getGuildConfig(guildId);
  const gw = guildCfg.giveaways?.[messageId];
  if (!gw || gw.ended) return;

  updateGuildConfig(guildId, (cfg) => {
    if (cfg.giveaways[messageId]) cfg.giveaways[messageId].ended = true;
    return cfg;
  });

  try {
    const guild = await client.guilds.fetch(guildId);
    const channel = await guild.channels.fetch(gw.channelId);
    const msg = await channel.messages.fetch(messageId);

    const winners = pickRandomWinners(gw.entries || [], gw.winnersCount || 1);
    const winnersText = winners.length ? winners.map((id) => `<@${id}>`).join(', ') : 'لا يوجد مشاركون كافون';

    const endedEmbed = EmbedBuilder.from(msg.embeds[0] || new EmbedBuilder())
      .setColor(0x57f287)
      .setFooter({ text: 'انتهت الجيفاوي' });

    await msg.edit({ embeds: [endedEmbed], components: [] });
    await channel.send(`🎉 انتهت جيفاوي **${gw.prize}**! الفائزون: ${winnersText}`);
  } catch (err) {
    console.error('Giveaway finish error:', err);
  }
}

function scheduleGiveaways() {
  const config = loadConfig();
  for (const [guildId, guildCfg] of Object.entries(config.guilds || {})) {
    for (const [messageId, gw] of Object.entries(guildCfg.giveaways || {})) {
      if (gw.ended) continue;
      const remaining = gw.endsAt - Date.now();
      if (remaining <= 0) {
        finishGiveaway(guildId, messageId);
      } else {
        const timer = setTimeout(() => finishGiveaway(guildId, messageId), remaining);
        activeTimers.set(messageId, timer);
      }
    }
  }
}

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);

  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(process.env.CLIENT_ID), { body: commands });
  console.log('Slash commands registered.');

  scheduleGiveaways();
});

client.on('messageCreate', async (message) => {
  if (!message.guild || message.author.bot) return;

  const guildCfg = getGuildConfig(message.guild.id);

  // 1) Auto-Line
  const lineCfg = guildCfg.lines?.[message.channel.id];
  if (lineCfg) {
    try {
      if (lineCfg.imageUrl) {
        await message.channel.send({ content: lineCfg.imageUrl });
      } else {
        await message.channel.send({ content: lineCfg.dividerText || '━━━━━━━━━━━━━━━━━━━━' });
      }
    } catch (err) {
      console.error('Line send error:', err);
    }
  }

  // 2) Auto-React
  if (guildCfg.autoreact?.enabled) {
    const contentLower = message.content.toLowerCase();
    for (const rule of guildCfg.autoreact.rules || []) {
      if (contentLower.includes(rule.trigger.toLowerCase())) {
        try {
          await message.react(rule.emoji);
        } catch (err) {
          console.error(`React failed for ${rule.emoji}:`, err.message);
        }
      }
    }
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isButton()) {
    const guildId = interaction.guildId;
    if (!guildId) return;

    // Ticket open
    if (interaction.customId === 'ticket_open') {
      const cfg = getGuildConfig(guildId);
      if (!cfg.ticket?.categoryId) {
        return interaction.reply({ content: 'نظام التذاكر غير مُعد بعد.', flags: MessageFlags.Ephemeral });
      }

      const existing = Object.entries(cfg.ticket.tickets || {}).find(([, t]) => t.ownerId === interaction.user.id);
      if (existing) {
        return interaction.reply({ content: `لديك تذكرة مفتوحة بالفعل: <#${existing[0]}>`, flags: MessageFlags.Ephemeral });
      }

      const ticketNum = (cfg.ticket.counter || 0) + 1;
      const channel = await interaction.guild.channels.create({
        name: `ticket-${ticketNum}`,
        type: ChannelType.GuildText,
        parent: cfg.ticket.categoryId,
        permissionOverwrites: [
          { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: interaction.user.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
          },
          ...(cfg.ticket.supportRoleId
            ? [
                {
                  id: cfg.ticket.supportRoleId,
                  allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
                }
              ]
            : [])
        ]
      });

      updateGuildConfig(guildId, (g) => {
        g.ticket.counter = ticketNum;
        g.ticket.tickets[channel.id] = { ownerId: interaction.user.id, createdAt: Date.now() };
        return g;
      });

      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('ticket_close')
          .setLabel('إغلاق التذكرة')
          .setEmoji(TICKET_EMOJI)
          .setStyle(ButtonStyle.Danger)
      );

      await channel.send({
        content: `مرحباً <@${interaction.user.id}> ${cfg.ticket.supportRoleId ? `<@&${cfg.ticket.supportRoleId}>` : ''}`,
        embeds: [
          new EmbedBuilder()
            .setTitle(`تذكرة #${ticketNum}`)
            .setDescription('اشرح طلبك أو مشكلتك وسيتم الرد عليك قريباً.')
            .setColor(0x111214)
            .setImage(TICKET_BANNER_URL)
        ],
        components: [closeRow]
      });

      return interaction.reply({ content: `تم فتح تذكرتك: ${channel}`, flags: MessageFlags.Ephemeral });
    }

    // Ticket close
    if (interaction.customId === 'ticket_close') {
      const cfg = getGuildConfig(guildId);
      const ticketData = cfg.ticket?.tickets?.[interaction.channel.id];

      updateGuildConfig(guildId, (g) => {
        delete g.ticket.tickets[interaction.channel.id];
        return g;
      });

      if (cfg.ticket?.logChannelId) {
        const logCh = await interaction.guild.channels.fetch(cfg.ticket.logChannelId).catch(() => null);
        if (logCh) {
          await logCh.send({
            embeds: [
              new EmbedBuilder()
                .setTitle('إغلاق تذكرة')
                .addFields(
                  { name: 'الروم', value: interaction.channel.name, inline: true },
                  { name: 'صاحب التذكرة', value: ticketData ? `<@${ticketData.ownerId}>` : 'غير معروف', inline: true },
                  { name: 'أغلقها', value: `<@${interaction.user.id}>`, inline: true }
                )
                .setColor(0xed4245)
            ]
          });
        }
      }

      await interaction.reply({ content: 'سيتم حذف التذكرة خلال 3 ثوانٍ...' });
      setTimeout(() => interaction.channel.delete().catch(() => {}), 3000);
      return;
    }

    // Giveaway join
    if (interaction.customId === 'giveaway_join') {
      const cfg = getGuildConfig(guildId);
      const gw = cfg.giveaways?.[interaction.message.id];
      if (!gw || gw.ended) {
        return interaction.reply({ content: 'هذه الجيفاوي انتهت.', flags: MessageFlags.Ephemeral });
      }

      const alreadyJoined = gw.entries.includes(interaction.user.id);
      updateGuildConfig(guildId, (g) => {
        const target = g.giveaways[interaction.message.id];
        if (!target) return g;
        if (alreadyJoined) {
          target.entries = target.entries.filter((id) => id !== interaction.user.id);
        } else {
          target.entries.push(interaction.user.id);
        }
        return g;
      });

      return interaction.reply({
        content: alreadyJoined ? 'تم إنسحابك من الجيفاوي.' : 'تم تسجيل دخولك في الجيفاوي! 🎉',
        flags: MessageFlags.Ephemeral
      });
    }
    return;
  }

  if (!interaction.isChatInputCommand() || !interaction.guild) return;

  const guildId = interaction.guild.id;
  const { commandName } = interaction;

  // /line
  if (commandName === 'line') {
    const sub = interaction.options.getSubcommand();
    if (sub === 'set') {
      const channel = interaction.options.getChannel('channel', true);
      const imageUrl = interaction.options.getString('image') || null;
      const dividerText = interaction.options.getString('text') || '━━━━━━━━━━━━━━━━━━━━';

      updateGuildConfig(guildId, (g) => {
        g.lines[channel.id] = { imageUrl, dividerText };
        return g;
      });

      return interaction.reply({ content: `تم تفعيل الخط في ${channel}.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'remove') {
      const channel = interaction.options.getChannel('channel', true);
      updateGuildConfig(guildId, (g) => {
        delete g.lines[channel.id];
        return g;
      });
      return interaction.reply({ content: `تم حذف إعداد الخط من ${channel}.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'list') {
      const cfg = getGuildConfig(guildId);
      const entries = Object.entries(cfg.lines || {});
      if (!entries.length) {
        return interaction.reply({ content: 'لا توجد رومات مفعّل فيها الخط حالياً.', flags: MessageFlags.Ephemeral });
      }
      const list = entries.map(([chId, val]) => `• <#${chId}> — ${val.imageUrl ? 'صورة' : 'نص فاصل'}`).join('\n');
      return interaction.reply({
        embeds: [new EmbedBuilder().setTitle('رومات الخط المفعّلة').setDescription(list).setColor(0x2b2d31)],
        flags: MessageFlags.Ephemeral
      });
    }
  }

  // /autoreact
  if (commandName === 'autoreact') {
    const sub = interaction.options.getSubcommand();
    if (sub === 'add') {
      const trigger = interaction.options.getString('trigger', true).trim();
      const emoji = interaction.options.getString('emoji', true).trim();

      updateGuildConfig(guildId, (g) => {
        g.autoreact.rules = g.autoreact.rules.filter((r) => r.trigger.toLowerCase() !== trigger.toLowerCase());
        g.autoreact.rules.push({ id: Date.now().toString(), trigger, emoji });
        return g;
      });

      return interaction.reply({ content: `تمت إضافة التفاعل: **${trigger}** → ${emoji}`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'remove') {
      const trigger = interaction.options.getString('trigger', true).trim().toLowerCase();
      updateGuildConfig(guildId, (g) => {
        g.autoreact.rules = g.autoreact.rules.filter((r) => r.trigger.toLowerCase() !== trigger);
        return g;
      });
      return interaction.reply({ content: `تم حذف التفاعل الخاص بـ **${trigger}**.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'list') {
      const cfg = getGuildConfig(guildId);
      const rules = cfg.autoreact?.rules || [];
      if (!rules.length) {
        return interaction.reply({ content: 'لا توجد تفاعلات مسجلة.', flags: MessageFlags.Ephemeral });
      }
      const description = rules.map((r, i) => `${i + 1}. **${r.trigger}** → ${r.emoji}`).join('\n');
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`التفاعلات التلقائية (${cfg.autoreact.enabled ? 'مفعّل' : 'متوقف'})`)
            .setDescription(description)
            .setColor(0x5865f2)
        ],
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === 'toggle') {
      const enabled = interaction.options.getBoolean('enabled', true);
      updateGuildConfig(guildId, (g) => {
        g.autoreact.enabled = enabled;
        return g;
      });
      return interaction.reply({
        content: enabled ? 'تم تشغيل نظام التفاعل التلقائي.' : 'تم إيقاف نظام التفاعل التلقائي.',
        flags: MessageFlags.Ephemeral
      });
    }
  }

  // /lock & /unlock
  if (commandName === 'lock' || commandName === 'unlock') {
    const channel = interaction.options.getChannel('channel') || interaction.channel;
    const reason = interaction.options.getString('reason') || 'إجراء إداري';
    const isLock = commandName === 'lock';

    await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, {
      SendMessages: isLock ? false : null
    });

    return interaction.reply({
      content: isLock ? `🔒 تم قفل ${channel} — السبب: ${reason}` : `🔓 تم فتح ${channel}`
    });
  }

  // /ticket setup
  if (commandName === 'ticket') {
    const panelChannel = interaction.options.getChannel('panel_channel', true);
    const category = interaction.options.getChannel('category', true);
    const supportRole = interaction.options.getRole('support_role', true);
    const logChannel = interaction.options.getChannel('log_channel');

    updateGuildConfig(guildId, (g) => {
      g.ticket.categoryId = category.id;
      g.ticket.supportRoleId = supportRole.id;
      g.ticket.logChannelId = logChannel ? logChannel.id : null;
      return g;
    });

    await panelChannel.send({
      content: TICKET_BANNER_URL,
      components: buildTicketPanelComponents()
    });

    return interaction.reply({
      content: `تم حفظ إعدادات التكت وإرسال اللوحة بنفس الشكل في ${panelChannel}.`,
      flags: MessageFlags.Ephemeral
    });
  }

  // /giveaway
  if (commandName === 'giveaway') {
    const sub = interaction.options.getSubcommand();

    if (sub === 'start') {
      const durationStr = interaction.options.getString('duration', true);
      const winnersCount = interaction.options.getInteger('winners', true);
      const prize = interaction.options.getString('prize', true);
      const channel = interaction.options.getChannel('channel') || interaction.channel;

      const durationMs = parseDurationToMs(durationStr);
      if (!durationMs) {
        return interaction.reply({ content: 'صيغة المدة غير صحيحة. استخدم مثل: `30m`, `2h`, `1d`.', flags: MessageFlags.Ephemeral });
      }

      const endsAt = Date.now() + durationMs;
      const embed = new EmbedBuilder()
        .setTitle(`🎉 جيفاوي: ${prize}`)
        .setDescription(`اضغط على الزر للمشاركة.\nينتهي: <t:${Math.floor(endsAt / 1000)}:R>\nعدد الفائزين: **${winnersCount}**`)
        .setColor(0xfee75c);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('giveaway_join').setLabel('دخول الجيفاوي').setStyle(ButtonStyle.Success)
      );

      const msg = await channel.send({ embeds: [embed], components: [row] });

      updateGuildConfig(guildId, (g) => {
        g.giveaways[msg.id] = {
          channelId: channel.id,
          prize,
          winnersCount,
          endsAt,
          hostId: interaction.user.id,
          entries: [],
          ended: false
        };
        return g;
      });

      const timer = setTimeout(() => finishGiveaway(guildId, msg.id), durationMs);
      activeTimers.set(msg.id, timer);

      return interaction.reply({ content: `تم إطلاق الجيفاوي في ${channel}.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'end') {
      const messageId = interaction.options.getString('message_id', true);
      await finishGiveaway(guildId, messageId);
      return interaction.reply({ content: 'تم إنهاء الجيفاوي.', flags: MessageFlags.Ephemeral });
    }

    if (sub === 'reroll') {
      const messageId = interaction.options.getString('message_id', true);
      const cfg = getGuildConfig(guildId);
      const gw = cfg.giveaways?.[messageId];
      if (!gw) {
        return interaction.reply({ content: 'لم يتم العثور على هذه الجيفاوي.', flags: MessageFlags.Ephemeral });
      }
      const winners = pickRandomWinners(gw.entries || [], gw.winnersCount || 1);
      const text = winners.length ? winners.map((id) => `<@${id}>`).join(', ') : 'لا يوجد مشاركون';
      return interaction.reply({ content: `🔁 إعادة سحب الجيفاوي (**${gw.prize}**): ${text}` });
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
