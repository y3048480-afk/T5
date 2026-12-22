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
  MessageFlags,
  PresenceUpdateStatus
} = require('discord.js');
const { getGuildConfig, updateGuildConfig, loadConfig } = require('./utils/storage');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction]
});

const activeTimers = new Map();

const RULES_CHANNEL_ID = '1571628878865367252';

const TICKET_BANNER_URL =
  process.env.TICKET_BANNER_URL ||
  'https://cdn.discordapp.com/attachments/1563453457367699487/1584916292480008212/Untitled44_20261208175248-1.png?ex=6b2bc3d2&is=6b2a7252&hm=82c51dd2208e541ec6f33fd485b4e75cbe120908ad1b670b8a6c2fbebcc8b9fc&';

const GIVEAWAY_BANNER_URL = process.env.GIVEAWAY_BANNER_URL || null;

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

function parseHexColorStrict(input, fallback = 0xd97706) {
  if (!input) return { ok: true, value: fallback };
  const clean = input.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { ok: false, value: fallback };
  }
  return { ok: true, value: parseInt(clean, 16) };
}

function isValidHttpUrl(input) {
  if (!input) return true;
  try {
    const url = new URL(input.trim());
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function buildGiveawayEmbed(gw, { ended = false, winners = [] } = {}) {
  const entriesCount = (gw.entries || []).length;
  const endsUnix = Math.floor(gw.endsAt / 1000);

  const embed = new EmbedBuilder()
    .setColor(ended ? 0x22c55e : 0xf59e0b)
    .setAuthor({ name: ended ? 'GIVEAWAY ENDED • انتهت الجيفاوي' : 'GIVEAWAY • جيفاوي جديدة' })
    .setTitle(`🎁 ${gw.prize}`)
    .setDescription(
      ended
        ? `تم إغلاق السحب بنجاح.\n**الفائزون:** ${
            winners.length ? winners.map((id) => `<@${id}>`).join(' • ') : 'لا يوجد مشاركون كافون'
          }`
        : `اضغط على زر **دخول السحب** للمشاركة الفورية، ويمكنك الضغط مرة أخرى للانسحاب.\n\n⏳ **ينتهي:** <t:${endsUnix}:R> (<t:${endsUnix}:f>)`
    )
    .addFields(
      { name: '🏆 الفائزون', value: `\`${gw.winnersCount}\``, inline: true },
      { name: '👥 المشاركون', value: `\`${entriesCount}\``, inline: true },
      { name: '👑 المضيف', value: `<@${gw.hostId}>`, inline: true }
    )
    .setTimestamp(ended ? new Date() : new Date(gw.endsAt))
    .setFooter({
      text: ended ? `معرّف السحب: ${gw.messageId || '—'}` : 'ينتهي في'
    });

  if (GIVEAWAY_BANNER_URL) {
    embed.setImage(GIVEAWAY_BANNER_URL);
  }

  return embed;
}

function buildGiveawayComponents(disabled = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('giveaway_join')
        .setLabel('دخول السحب')
        .setEmoji('🎉')
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('giveaway_participants')
        .setLabel('المشاركون')
        .setEmoji('👥')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled)
    )
  ];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

  // /clear
  new SlashCommandBuilder()
    .setName('clear')
    .setDescription('حذف عدد من الرسائل في الروم')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((opt) =>
      opt.setName('amount').setDescription('عدد الرسائل (1 - 100)').setMinValue(1).setMaxValue(100).setRequired(true)
    ),

  // /embed
  new SlashCommandBuilder()
    .setName('embed')
    .setDescription('إرسال رسالة Embed مخصصة')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((opt) => opt.setName('title').setDescription('عنوان الإيمبد').setRequired(true))
    .addStringOption((opt) => opt.setName('description').setDescription('وصف الإيمبد').setRequired(true))
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('الروم المستهدف').addChannelTypes(ChannelType.GuildText).setRequired(false)
    )
    .addStringOption((opt) => opt.setName('color').setDescription('لون Hex مثل: #d97706 أو d97706').setRequired(false))
    .addStringOption((opt) => opt.setName('image').setDescription('رابط صورة (اختياري)').setRequired(false))
    .addStringOption((opt) => opt.setName('footer').setDescription('نص سفلي (اختياري)').setRequired(false)),

  // /broadcast
  new SlashCommandBuilder()
    .setName('broadcast')
    .setDescription('إرسال برودكاست بالخاص للأعضاء')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt
        .setName('target')
        .setDescription('الفئة المستهدفة')
        .setRequired(true)
        .addChoices(
          { name: 'الأونلاين فقط', value: 'online' },
          { name: 'جميع أعضاء السيرفر', value: 'all' }
        )
    )
    .addStringOption((opt) => opt.setName('message').setDescription('نص الرسالة').setRequired(true)),

  // /welcome
  new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('إعدادات رسالة الترحيب')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('تحديد روم الترحيب')
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('روم الترحيب').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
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

  const winners = pickRandomWinners(gw.entries || [], gw.winnersCount || 1);

  updateGuildConfig(guildId, (cfg) => {
    if (cfg.giveaways[messageId]) {
      cfg.giveaways[messageId].ended = true;
      cfg.giveaways[messageId].winners = winners;
    }
    return cfg;
  });

  try {
    const guild = await client.guilds.fetch(guildId);
    const channel = await guild.channels.fetch(gw.channelId);
    const msg = await channel.messages.fetch(messageId);

    const endedEmbed = buildGiveawayEmbed({ ...gw, messageId }, { ended: true, winners });
    await msg.edit({ embeds: [endedEmbed], components: buildGiveawayComponents(true) });

    const winnersText = winners.length ? winners.map((id) => `<@${id}>`).join(', ') : 'لا يوجد مشاركون كافون';
    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle('🎊 مبروك للفائزين!')
          .setDescription(`**الجائزة:** ${gw.prize}\n**الفائزون:** ${winnersText}`)
      ]
    });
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

client.on('guildMemberAdd', async (member) => {
  const guildCfg = getGuildConfig(member.guild.id);
  const welcomeChannelId = guildCfg.welcome?.channelId;
  if (!welcomeChannelId) return;

  const channel = await member.guild.channels.fetch(welcomeChannelId).catch(() => null);
  if (!channel) return;

  const memberCount = member.guild.memberCount;
  const welcomeMessage = [
    `نورت السيرفر يا <@${member.id}>`,
    `انت العضو رقم : **${memberCount}**`,
    `لا تنسي قرائة القوانين من هون <#${RULES_CHANNEL_ID}>`
  ].join('\n');

  await channel.send({ content: welcomeMessage }).catch(() => {});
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
            .setTitle(`تذكرة #${ticketNum} 🎫`)
            .setDescription(`مرحباً <@${interaction.user.id}>، من فضلك اكتب منتجك و انتظر البائع.`)
            .setColor(0xd97706)
            .setImage(TICKET_BANNER_URL)
            .setFooter({ text: 'سيتم الرد عليك في أقرب وقت ممكن.' })
        ],
        components: [closeRow]
      });

      return interaction.reply({ content: `تم فتح تذكرتك بنجاح: ${channel}`, flags: MessageFlags.Ephemeral });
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

      const alreadyJoined = (gw.entries || []).includes(interaction.user.id);
      const updated = updateGuildConfig(guildId, (g) => {
        const target = g.giveaways[interaction.message.id];
        if (!target) return g;
        target.entries = target.entries || [];
        if (alreadyJoined) {
          target.entries = target.entries.filter((id) => id !== interaction.user.id);
        } else {
          target.entries.push(interaction.user.id);
        }
        return g;
      });

      const nextGw = updated.giveaways[interaction.message.id];
      await interaction.message
        .edit({
          embeds: [buildGiveawayEmbed({ ...nextGw, messageId: interaction.message.id })],
          components: buildGiveawayComponents(false)
        })
        .catch(() => {});

      return interaction.reply({
        content: alreadyJoined ? 'تم انسحابك من الجيفاوي.' : 'تم تسجيل دخولك في الجيفاوي بنجاح! 🎉',
        flags: MessageFlags.Ephemeral
      });
    }

    // Giveaway participants preview
    if (interaction.customId === 'giveaway_participants') {
      const cfg = getGuildConfig(guildId);
      const gw = cfg.giveaways?.[interaction.message.id];
      if (!gw) {
        return interaction.reply({ content: 'بيانات الجيفاوي غير متاحة.', flags: MessageFlags.Ephemeral });
      }
      const uniqueEntries = [...new Set(gw.entries || [])];
      const preview = uniqueEntries.length
        ? uniqueEntries.slice(0, 25).map((id) => `• <@${id}>`).join('\n')
        : 'لا يوجد مشاركون حتى الآن.';

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xf59e0b)
            .setTitle(`قائمة المشاركين (${uniqueEntries.length})`)
            .setDescription(preview)
        ],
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

  // /clear
  if (commandName === 'clear') {
    const amount = interaction.options.getInteger('amount', true);
    const deleted = await interaction.channel.bulkDelete(amount, true);
    return interaction.reply({
      content: `تم حذف **${deleted.size}** رسالة.`,
      flags: MessageFlags.Ephemeral
    });
  }

  // /embed
  if (commandName === 'embed') {
    const title = interaction.options.getString('title', true);
    const description = interaction.options.getString('description', true);
    const channel = interaction.options.getChannel('channel') || interaction.channel;
    const rawColor = interaction.options.getString('color');
    const image = interaction.options.getString('image')?.trim() || null;
    const footer = interaction.options.getString('footer') || null;

    const parsedColor = parseHexColorStrict(rawColor);
    if (!parsedColor.ok) {
      return interaction.reply({
        content: 'صيغة لون الـ Hex غير صحيحة. اكتبها مثل `#d97706` أو `d97706`.',
        flags: MessageFlags.Ephemeral
      });
    }

    if (!isValidHttpUrl(image)) {
      return interaction.reply({
        content: 'رابط الصورة لازم يبدأ بـ `https://` أو `http://`.',
        flags: MessageFlags.Ephemeral
      });
    }

    const embed = new EmbedBuilder()
      .setTitle(title)
      .setDescription(description)
      .setColor(parsedColor.value);

    if (image) embed.setImage(image);
    if (footer) embed.setFooter({ text: footer });

    try {
      await channel.send({ embeds: [embed] });
      return interaction.reply({
        content: `تم إرسال الإيمبد في ${channel}.`,
        flags: MessageFlags.Ephemeral
      });
    } catch {
      return interaction.reply({
        content: 'تعذر إرسال الإيمبد؛ تأكد من صلاحيات البوت في الروم أو صحة رابط الصورة.',
        flags: MessageFlags.Ephemeral
      });
    }
  }

  // /broadcast
  if (commandName === 'broadcast') {
    const target = interaction.options.getString('target', true);
    const text = interaction.options.getString('message', true);

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const members = await interaction.guild.members.fetch();

    const filtered = members.filter((m) => {
      if (m.user.bot) return false;
      if (target === 'online') {
        const status = m.presence?.status;
        return status && status !== PresenceUpdateStatus.Offline;
      }
      return true;
    });

    let sent = 0;
    let failed = 0;

    for (const member of filtered.values()) {
      try {
        await member.send(text);
        sent++;
      } catch {
        failed++;
      }
      await sleep(350);
    }

    return interaction.editReply({
      content: `اكتمل البرودكاست (${target === 'online' ? 'أونلاين فقط' : 'الجميع'}): تم الإرسال لـ **${sent}** وفشل لـ **${failed}**.`
    });
  }

  // /welcome
  if (commandName === 'welcome') {
    const channel = interaction.options.getChannel('channel', true);
    updateGuildConfig(guildId, (g) => {
      g.welcome = { channelId: channel.id };
      return g;
    });
    return interaction.reply({ content: `تم تحديد روم الترحيب: ${channel}.`, flags: MessageFlags.Ephemeral });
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

    const panelEmbed = new EmbedBuilder()
      .setTitle('للشراء فك تذكرة من الضغط علي كلمنا الان')
      .setDescription('يرجى الضغط على الزر بالأسفل لفتح تذكرة مباشرة مع البائع.')
      .setColor(0xd97706)
      .setImage(TICKET_BANNER_URL)
      .setFooter({ text: 'نظام التذاكر المباشر للطلبات والاستفسارات' });

    await panelChannel.send({
      embeds: [panelEmbed],
      components: buildTicketPanelComponents()
    });

    return interaction.reply({
      content: `تم حفظ إعدادات التكت وإرسال لوحة الشراء بنجاح في ${panelChannel}.`,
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
        return interaction.reply({
          content: 'صيغة المدة غير صحيحة. استخدم مثل: `30m`, `2h`, `1d`.',
          flags: MessageFlags.Ephemeral
        });
      }

      const endsAt = Date.now() + durationMs;
      const gwData = {
        channelId: channel.id,
        prize,
        winnersCount,
        endsAt,
        hostId: interaction.user.id,
        entries: [],
        ended: false
      };

      const msg = await channel.send({
        embeds: [buildGiveawayEmbed(gwData)],
        components: buildGiveawayComponents(false)
      });

      updateGuildConfig(guildId, (g) => {
        g.giveaways[msg.id] = { ...gwData, messageId: msg.id };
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
      const text = winners.length ? winners.map((id) => `<@${id}>`).join(' • ') : 'لا يوجد مشاركون';

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x3b82f6)
            .setTitle('🔁 إعادة سحب الجيفاوي')
            .setDescription(`**الجائزة:** ${gw.prize}\n**الفائزون الجدد:** ${text}`)
        ]
      });
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
