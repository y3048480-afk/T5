const {
  Client, GatewayIntentBits, Partials, REST, Routes,
  SlashCommandBuilder, PermissionFlagsBits, ChannelType,
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder,
  ButtonBuilder, ButtonStyle, PermissionsBitField
} = require("discord.js");
const fs = require("fs");
const path = require("path");

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID || "";
if (!TOKEN || !CLIENT_ID) throw new Error("Set DISCORD_TOKEN and CLIENT_ID in environment variables.");

const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "config.json");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const defaults = { guilds: {} };
function loadData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch { return structuredClone(defaults); }
}
let db = loadData();
function saveData() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}
function guildData(guildId) {
  if (!db.guilds[guildId]) {
    db.guilds[guildId] = { lineChannels: {}, autoReacts: {}, ticketPanel: null, ticketOptions: {}, tickets: {} };
    saveData();
  }
  return db.guilds[guildId];
}
function isAdmin(interaction) {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
         interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
}
function validUrl(value) {
  if (!value) return null;
  try { const u = new URL(value); return ["http:", "https:"].includes(u.protocol) ? value : null; }
  catch { return null; }
}
function cleanName(value) {
  return value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 90) || "ticket";
}
function adminOnly(interaction) {
  if (!isAdmin(interaction)) {
    interaction.reply({ content: "ليس لديك صلاحية إدارة إعدادات البوت.", ephemeral: true });
    return false;
  }
  return true;
}

const commands = [
  new SlashCommandBuilder().setName("line").setDescription("إعداد الخط التلقائي")
    .addSubcommand(s => s.setName("add").setDescription("تفعيل الخط في روم")
      .addChannelOption(o => o.setName("channel").setDescription("الروم").addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o => o.setName("image").setDescription("رابط صورة الخط").setRequired(true)))
    .addSubcommand(s => s.setName("remove").setDescription("إيقاف الخط في روم")
      .addChannelOption(o => o.setName("channel").setDescription("الروم").addChannelTypes(ChannelType.GuildText).setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("عرض رومات الخط"))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder().setName("autoreact").setDescription("إعداد التفاعل التلقائي")
    .addSubcommand(s => s.setName("add").setDescription("إضافة تفاعل تلقائي")
      .addChannelOption(o => o.setName("channel").setDescription("الروم").addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o => o.setName("emoji").setDescription("الإيموجي").setRequired(true)))
    .addSubcommand(s => s.setName("remove").setDescription("حذف التفاعل التلقائي")
      .addChannelOption(o => o.setName("channel").setDescription("الروم").addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o => o.setName("emoji").setDescription("الإيموجي المراد حذفه").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("عرض إعدادات التفاعل"))
    .addSubcommand(s => s.setName("toggle").setDescription("تشغيل أو إيقاف التفاعل"))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder().setName("clear").setDescription("حذف عدد من الرسائل")
    .addIntegerOption(o => o.setName("amount").setDescription("عدد الرسائل من 1 إلى 100").setMinValue(1).setMaxValue(100).setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder().setName("lock").setDescription("قفل روم ومنع الأعضاء من الكتابة")
    .addChannelOption(o => o.setName("channel").setDescription("الروم (اتركه فارغاً للروم الحالي)").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  new SlashCommandBuilder().setName("unlock").setDescription("فتح روم والسماح للأعضاء بالكتابة")
    .addChannelOption(o => o.setName("channel").setDescription("الروم (اتركه فارغاً للروم الحالي)").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  new SlashCommandBuilder().setName("ticket").setDescription("إدارة نظام التكت")
    .addSubcommand(s => s.setName("panel").setDescription("إنشاء لوحة التكت")
      .addChannelOption(o => o.setName("channel").setDescription("روم إرسال اللوحة").addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addStringOption(o => o.setName("title").setDescription("عنوان الإيمبد").setRequired(true))
      .addStringOption(o => o.setName("description").setDescription("وصف الإيمبد").setRequired(true))
      .addStringOption(o => o.setName("image").setDescription("رابط الصورة الرئيسية"))
      .addStringOption(o => o.setName("thumbnail").setDescription("رابط الصورة المصغرة"))
      .addStringOption(o => o.setName("color").setDescription("لون HEX مثل #5865F2")))
    .addSubcommand(s => s.setName("edit-panel").setDescription("تعديل لوحة التكت الحالية")
      .addStringOption(o => o.setName("title").setDescription("العنوان"))
      .addStringOption(o => o.setName("description").setDescription("الوصف"))
      .addStringOption(o => o.setName("image").setDescription("رابط الصورة الرئيسية"))
      .addStringOption(o => o.setName("thumbnail").setDescription("رابط الصورة المصغرة"))
      .addStringOption(o => o.setName("color").setDescription("لون HEX")))
    .addSubcommand(s => s.setName("add-option").setDescription("إضافة نوع تكت للقائمة")
      .addStringOption(o => o.setName("key").setDescription("معرّف إنجليزي قصير مثل support").setRequired(true))
      .addStringOption(o => o.setName("label").setDescription("اسم الخيار").setRequired(true))
      .addStringOption(o => o.setName("description").setDescription("وصف الخيار").setRequired(true))
      .addStringOption(o => o.setName("emoji").setDescription("إيموجي الخيار"))
      .addChannelOption(o => o.setName("category").setDescription("كاتيجوري التكت").addChannelTypes(ChannelType.GuildCategory).setRequired(true))
      .addRoleOption(o => o.setName("support-role").setDescription("رتبة الدعم").setRequired(true)))
    .addSubcommand(s => s.setName("edit-option").setDescription("تعديل نوع تكت")
      .addStringOption(o => o.setName("key").setDescription("معرّف الخيار").setRequired(true))
      .addStringOption(o => o.setName("label").setDescription("الاسم الجديد"))
      .addStringOption(o => o.setName("description").setDescription("الوصف الجديد"))
      .addStringOption(o => o.setName("emoji").setDescription("الإيموجي الجديد"))
      .addChannelOption(o => o.setName("category").setDescription("الكاتيجوري الجديدة").addChannelTypes(ChannelType.GuildCategory))
      .addRoleOption(o => o.setName("support-role").setDescription("رتبة الدعم الجديدة")))
    .addSubcommand(s => s.setName("remove-option").setDescription("حذف نوع تكت")
      .addStringOption(o => o.setName("key").setDescription("معرّف الخيار").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("عرض أنواع التكت"))
    .addSubcommand(s => s.setName("rename").setDescription("تغيير اسم التكت الحالي")
      .addStringOption(o => o.setName("name").setDescription("الاسم الجديد").setRequired(true)))
    .addSubcommand(s => s.setName("add-user").setDescription("إضافة عضو للتكت الحالي")
      .addUserOption(o => o.setName("user").setDescription("العضو").setRequired(true)))
    .addSubcommand(s => s.setName("remove-user").setDescription("إزالة عضو من التكت الحالي")
      .addUserOption(o => o.setName("user").setDescription("العضو").setRequired(true)))
    .addSubcommand(s => s.setName("close").setDescription("إغلاق التكت الحالي"))
    .addSubcommand(s => s.setName("reopen").setDescription("إعادة فتح التكت الحالي"))
];

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  partials: [Partials.Channel, Partials.Message]
});

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  const body = commands.map(c => c.toJSON());
  if (GUILD_ID) await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body });
  else await rest.put(Routes.applicationCommands(CLIENT_ID), { body });
  console.log(`Registered ${body.length} slash commands.`);
}

function buildPanelEmbed(panel) {
  const e = new EmbedBuilder().setTitle(panel.title).setDescription(panel.description)
    .setColor(panel.color || "#5865F2");
  if (panel.image) e.setImage(panel.image);
  if (panel.thumbnail) e.setThumbnail(panel.thumbnail);
  return e;
}
function buildTicketMenu(gd) {
  const options = Object.entries(gd.ticketOptions).slice(0, 25).map(([key, v]) => {
    const item = { label: v.label.slice(0, 100), description: v.description.slice(0, 100), value: key };
    if (v.emoji) item.emoji = v.emoji;
    return item;
  });
  if (!options.length) return null;
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId("vm_ticket_select").setPlaceholder("اختر نوع التكت").addOptions(options)
  );
}
function ticketButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("vm_ticket_close").setLabel("إغلاق التكت").setEmoji("🔒").setStyle(ButtonStyle.Danger)
  );
}
function getTicketRecord(gd, channelId) { return gd.tickets[channelId]; }

client.once("ready", () => console.log(`Logged in as ${client.user.tag}`));

client.on("messageCreate", async message => {
  if (!message.guild || message.author.bot) return;
  const gd = guildData(message.guild.id);
  const line = gd.lineChannels[message.channel.id];
  if (line?.enabled && line.image) {
    try { await message.channel.send({ files: [line.image] }); } catch (e) { console.error("Line send:", e.message); }
  }
  const react = gd.autoReacts[message.channel.id];
  if (react?.enabled && Array.isArray(react.emojis)) {
    for (const emoji of react.emojis) {
      try { await message.react(emoji); } catch (e) { console.error("React:", e.message); }
    }
  }
});

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      const gd = guildData(interaction.guildId);
      const group = interaction.commandName;
      const sub = interaction.options.getSubcommand(false);

      if (group === "line") {
        if (!adminOnly(interaction)) return;
        if (sub === "add") {
          const ch = interaction.options.getChannel("channel");
          const image = validUrl(interaction.options.getString("image"));
          if (!image) return interaction.reply({ content: "رابط الصورة غير صالح. استخدم رابط HTTP أو HTTPS.", ephemeral: true });
          gd.lineChannels[ch.id] = { image, enabled: true }; saveData();
          return interaction.reply({ content: `تم تفعيل الخط التلقائي في ${ch}.`, ephemeral: true });
        }
        if (sub === "remove") {
          const ch = interaction.options.getChannel("channel");
          delete gd.lineChannels[ch.id]; saveData();
          return interaction.reply({ content: `تم حذف إعداد الخط من ${ch}.`, ephemeral: true });
        }
        const lines = Object.entries(gd.lineChannels);
        return interaction.reply({ content: lines.length ? lines.map(([id, v]) => `<#${id}> — ${v.enabled ? "مفعّل" : "متوقف"}`).join("\n") : "لا توجد رومات مضافة للخط.", ephemeral: true });
      }

      if (group === "autoreact") {
        if (!adminOnly(interaction)) return;
        if (sub === "add") {
          const ch = interaction.options.getChannel("channel");
          const emoji = interaction.options.getString("emoji");
          gd.autoReacts[ch.id] ||= { enabled: true, emojis: [] };
          if (!gd.autoReacts[ch.id].emojis.includes(emoji)) gd.autoReacts[ch.id].emojis.push(emoji);
          saveData();
          return interaction.reply({ content: `تمت إضافة ${emoji} للتفاعل في ${ch}.`, ephemeral: true });
        }
        if (sub === "remove") {
          const ch = interaction.options.getChannel("channel");
          const emoji = interaction.options.getString("emoji");
          if (gd.autoReacts[ch.id]) gd.autoReacts[ch.id].emojis = gd.autoReacts[ch.id].emojis.filter(x => x !== emoji);
          saveData();
          return interaction.reply({ content: `تم حذف التفاعل من ${ch}.`, ephemeral: true });
        }
        if (sub === "toggle") {
          for (const item of Object.values(gd.autoReacts)) item.enabled = !item.enabled;
          saveData();
          return interaction.reply({ content: "تم تبديل حالة التفاعلات التلقائية في جميع الرومات.", ephemeral: true });
        }
        const entries = Object.entries(gd.autoReacts);
        return interaction.reply({ content: entries.length ? entries.map(([id, v]) => `<#${id}> — ${v.enabled ? "مفعّل" : "متوقف"} — ${v.emojis.join(" ") || "بدون إيموجي"}`).join("\n") : "لا توجد تفاعلات مضافة.", ephemeral: true });
      }

      if (group === "clear") {
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
          return interaction.reply({ content: "تحتاج صلاحية Manage Messages لاستخدام هذا الأمر.", ephemeral: true });
        }
        const amount = interaction.options.getInteger("amount");
        await interaction.deferReply({ ephemeral: true });
        // Discord bulk delete only removes messages newer than 14 days.
        const deleted = await interaction.channel.bulkDelete(amount, true);
        return interaction.editReply(`تم حذف ${deleted.size} رسالة. ملاحظة: رسائل أقدم من 14 يوماً لا يمكن حذفها بهذا الأمر.`);
      }

      if (group === "lock" || group === "unlock") {
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
          return interaction.reply({ content: "تحتاج صلاحية Manage Channels لاستخدام هذا الأمر.", ephemeral: true });
        }
        const channel = interaction.options.getChannel("channel") || interaction.channel;
        if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
          return interaction.reply({ content: "هذا الأمر مخصص للرومات النصية فقط.", ephemeral: true });
        }
        if (group === "lock") {
          await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: false });
          return interaction.reply({ content: `تم قفل ${channel}.`, ephemeral: true });
        }
        await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: true });
        return interaction.reply({ content: `تم فتح ${channel} والسماح للأعضاء بالكتابة.`, ephemeral: true });
      }

      if (group === "ticket") {
        if (["panel", "edit-panel", "add-option", "edit-option", "remove-option", "list"].includes(sub) && !adminOnly(interaction)) return;
        if (sub === "panel") {
          const channel = interaction.options.getChannel("channel");
          const panel = {
            channelId: channel.id,
            title: interaction.options.getString("title"),
            description: interaction.options.getString("description"),
            image: validUrl(interaction.options.getString("image")),
            thumbnail: validUrl(interaction.options.getString("thumbnail")),
            color: interaction.options.getString("color") || "#5865F2"
          };
          gd.ticketPanel = panel; saveData();
          const menu = buildTicketMenu(gd);
          if (!menu) return interaction.reply({ content: "تم حفظ إعدادات اللوحة، لكن أضف خيارات أولاً باستخدام `/ticket add-option` ثم أعد إنشاء اللوحة.", ephemeral: true });
          const sent = await channel.send({ embeds: [buildPanelEmbed(panel)], components: [menu] });
          gd.ticketPanel.messageId = sent.id; saveData();
          return interaction.reply({ content: `تم إرسال لوحة التكت في ${channel}.`, ephemeral: true });
        }
        if (sub === "edit-panel") {
          if (!gd.ticketPanel) return interaction.reply({ content: "لا توجد لوحة محفوظة. استخدم `/ticket panel` أولاً.", ephemeral: true });
          const p = gd.ticketPanel;
          const title = interaction.options.getString("title");
          const description = interaction.options.getString("description");
          const image = interaction.options.getString("image");
          const thumbnail = interaction.options.getString("thumbnail");
          const color = interaction.options.getString("color");
          if (title) p.title = title;
          if (description) p.description = description;
          if (image !== null) p.image = validUrl(image);
          if (thumbnail !== null) p.thumbnail = validUrl(thumbnail);
          if (color) p.color = color;
          saveData();
          const channel = await interaction.guild.channels.fetch(p.channelId).catch(() => null);
          if (!channel) return interaction.reply({ content: "تعذر العثور على روم اللوحة.", ephemeral: true });
          const msg = await channel.messages.fetch(p.messageId).catch(() => null);
          if (!msg) return interaction.reply({ content: "تعذر العثور على رسالة اللوحة. أعد إنشاءها باستخدام `/ticket panel`.", ephemeral: true });
          await msg.edit({ embeds: [buildPanelEmbed(p)], components: [buildTicketMenu(gd)].filter(Boolean) });
          return interaction.reply({ content: "تم تعديل لوحة التكت.", ephemeral: true });
        }
        if (sub === "add-option") {
          const key = interaction.options.getString("key").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
          if (!key) return interaction.reply({ content: "المعرّف غير صالح.", ephemeral: true });
          if (Object.keys(gd.ticketOptions).length >= 25) return interaction.reply({ content: "الحد الأقصى 25 خياراً.", ephemeral: true });
          gd.ticketOptions[key] = {
            label: interaction.options.getString("label"),
            description: interaction.options.getString("description"),
            emoji: interaction.options.getString("emoji"),
            categoryId: interaction.options.getChannel("category").id,
            supportRoleId: interaction.options.getRole("support-role").id
          };
          saveData();
          return interaction.reply({ content: `تمت إضافة خيار **${gd.ticketOptions[key].label}**. أعد نشر اللوحة بـ \`/ticket panel\` لتحديث القائمة.`, ephemeral: true });
        }
        if (sub === "edit-option") {
          const key = interaction.options.getString("key");
          const opt = gd.ticketOptions[key];
          if (!opt) return interaction.reply({ content: "هذا الخيار غير موجود.", ephemeral: true });
          for (const [field, option] of [["label","label"],["description","description"],["emoji","emoji"]]) {
            const value = interaction.options.getString(option); if (value !== null) opt[field] = value;
          }
          const cat = interaction.options.getChannel("category");
          const role = interaction.options.getRole("support-role");
          if (cat) opt.categoryId = cat.id;
          if (role) opt.supportRoleId = role.id;
          saveData();
          return interaction.reply({ content: "تم تعديل الخيار. أعد نشر اللوحة لتحديث القائمة.", ephemeral: true });
        }
        if (sub === "remove-option") {
          const key = interaction.options.getString("key");
          if (!gd.ticketOptions[key]) return interaction.reply({ content: "الخيار غير موجود.", ephemeral: true });
          delete gd.ticketOptions[key]; saveData();
          return interaction.reply({ content: "تم حذف الخيار. أعد نشر اللوحة لتحديث القائمة.", ephemeral: true });
        }
        if (sub === "list") {
          const items = Object.entries(gd.ticketOptions);
          return interaction.reply({ content: items.length ? items.map(([k,v]) => `\`${k}\` — **${v.label}** — <@&${v.supportRoleId}>`).join("\n") : "لا توجد أنواع تكت.", ephemeral: true });
        }

        const record = getTicketRecord(gd, interaction.channelId);
        if (!record) return interaction.reply({ content: "هذا الأمر يعمل داخل روم تكت أنشأه البوت فقط.", ephemeral: true });
        const channel = interaction.channel;
        const isStaff = interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels) || isAdmin(interaction);
        if (sub !== "close" && !isStaff) return interaction.reply({ content: "هذا الأمر مخصص لفريق الإدارة والدعم.", ephemeral: true });
        if (sub === "rename") {
          const name = cleanName(interaction.options.getString("name"));
          await channel.setName(name);
          return interaction.reply({ content: `تم تغيير اسم التكت إلى **${name}**.`, ephemeral: true });
        }
        if (sub === "add-user" || sub === "remove-user") {
          const user = interaction.options.getUser("user");
          if (sub === "add-user") await channel.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
          else await channel.permissionOverwrites.delete(user.id).catch(() => {});
          return interaction.reply({ content: sub === "add-user" ? `تمت إضافة ${user}.` : `تمت إزالة ${user}.`, ephemeral: true });
        }
        if (sub === "close" || sub === "reopen") {
          const closed = sub === "close";
          await channel.permissionOverwrites.edit(record.ownerId, { ViewChannel: true, SendMessages: !closed, ReadMessageHistory: true });
          record.closed = closed; saveData();
          return interaction.reply({ content: closed ? "تم إغلاق التكت." : "تم إعادة فتح التكت.", ephemeral: true });
        }
      }
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "vm_ticket_select") {
      const gd = guildData(interaction.guildId);
      const key = interaction.values[0];
      const option = gd.ticketOptions[key];
      if (!option) return interaction.reply({ content: "هذا الخيار لم يعد متاحاً.", ephemeral: true });
      const existing = Object.entries(gd.tickets).find(([, t]) => t.ownerId === interaction.user.id && !t.closed);
      if (existing) return interaction.reply({ content: `لديك تكت مفتوح بالفعل: <#${existing[0]}>`, ephemeral: true });
      const category = await interaction.guild.channels.fetch(option.categoryId).catch(() => null);
      if (!category || category.type !== ChannelType.GuildCategory) return interaction.reply({ content: "كاتيجوري هذا النوع غير موجودة.", ephemeral: true });
      const channel = await interaction.guild.channels.create({
        name: cleanName(`ticket-${interaction.user.username}`),
        type: ChannelType.GuildText,
        parent: category.id,
        permissionOverwrites: [
          { id: interaction.guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
          { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.AttachFiles, PermissionsBitField.Flags.EmbedLinks] },
          { id: option.supportRoleId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
          { id: client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.ReadMessageHistory] }
        ]
      });
      gd.tickets[channel.id] = { ownerId: interaction.user.id, optionKey: key, closed: false, createdAt: Date.now() };
      saveData();
      const embed = new EmbedBuilder().setColor("#5865F2").setTitle(`تكت ${option.label}`)
        .setDescription(`مرحباً ${interaction.user}، تم فتح تكتك.\nيرجى شرح طلبك وانتظار فريق الدعم.\n\n**القسم:** ${option.label}`)
        .addFields({ name: "صاحب التكت", value: `${interaction.user}`, inline: true })
        .setTimestamp();
      await channel.send({ content: `${interaction.user} <@&${option.supportRoleId}>`, embeds: [embed], components: [ticketButtons()] });
      return interaction.reply({ content: `تم إنشاء تكتك: ${channel}`, ephemeral: true });
    }

    if (interaction.isButton() && interaction.customId === "vm_ticket_close") {
      const gd = guildData(interaction.guildId);
      const record = gd.tickets[interaction.channelId];
      if (!record) return interaction.reply({ content: "هذا ليس تكت مسجلاً.", ephemeral: true });
      const staff = interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels);
      if (interaction.user.id !== record.ownerId && !staff) return interaction.reply({ content: "فقط صاحب التكت أو الإدارة يمكنه إغلاقه.", ephemeral: true });
      await interaction.channel.permissionOverwrites.edit(record.ownerId, { SendMessages: false, ViewChannel: true });
      record.closed = true; saveData();
      return interaction.reply({ content: "تم إغلاق التكت. يمكن للإدارة استخدام `/ticket reopen` لإعادة فتحه." });
    }
  } catch (error) {
    console.error(error);
    const payload = { content: "حدث خطأ أثناء تنفيذ الأمر. تأكد من صلاحيات البوت وإعداداته.", ephemeral: true };
    if (interaction.isRepliable()) {
      if (interaction.replied || interaction.deferred) await interaction.followUp(payload).catch(() => {});
      else await interaction.reply(payload).catch(() => {});
    }
  }
});

(async () => {
  await registerCommands();
  await client.login(TOKEN);
})();
