require('dotenv').config();
const {
  Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const store = require('./store');
const { parseMintTime, full, relative, humanOffset } = require('./time');

const REMINDERS = (process.env.REMINDERS || '1440,60,15,0')
  .split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x) && x >= 0)
  .sort((a, b) => b - a);
const CHECK_EVERY_MS = 30 * 1000;
const LATE_LIMIT_MS = 10 * 60 * 1000; // bot bị tắt quá 10 phút thì bỏ qua lời nhắc đã lỡ
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const client = new Client({
  // GuildMembers (privileged) cần để lấy danh sách người có role winner và gửi DM
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
});

// ---------- Nội dung thông báo ----------
function buildMessage(mint, title) {
  const embed = new EmbedBuilder()
    .setColor(0x7c3aed)
    .setTitle(`${title} — ${mint.name}`)
    .setDescription(`🗓️ **Giờ mint:** ${full(mint.time)}\n⏳ **Bắt đầu:** ${relative(mint.time)}`)
    .setFooter({ text: `ID lịch: ${mint.id} • Giờ hiển thị theo múi giờ máy của bạn` })
    .setTimestamp(mint.time);
  const fields = [];
  if (mint.chain) fields.push({ name: '⛓️ Mạng', value: mint.chain, inline: true });
  if (mint.price) fields.push({ name: '💰 Giá', value: mint.price, inline: true });
  if (mint.perWallet) fields.push({ name: '🎟️ Mỗi ví', value: mint.perWallet, inline: true });
  if (mint.note) fields.push({ name: '📝 Ghi chú', value: mint.note });
  if (fields.length) embed.addFields(fields);

  const components = [];
  if (mint.link && /^https?:\/\//i.test(mint.link)) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Đi tới trang mint').setURL(mint.link),
    ));
  }
  return { embeds: [embed], components };
}

async function announce(mint, title, { dm = mint.dm } = {}) {
  const guild = await client.guilds.fetch(mint.guildId);
  const channel = await guild.channels.fetch(mint.channelId);
  const msg = buildMessage(mint, title);
  await channel.send({
    content: `<@&${mint.roleId}> 📢 Winner chú ý!`,
    allowedMentions: { roles: [mint.roleId] },
    ...msg,
  });

  if (!dm) return;
  await guild.members.fetch(); // tải đủ thành viên để biết ai có role
  const role = await guild.roles.fetch(mint.roleId);
  if (!role) return;
  let ok = 0; let fail = 0;
  for (const member of role.members.values()) {
    if (member.user.bot) continue;
    try {
      await member.send({ content: `Bạn là **winner** của **${mint.name}** trên server **${guild.name}** 🎉`, ...msg });
      ok++;
    } catch {
      fail++; // người dùng tắt DM từ server
    }
    await sleep(1200); // tránh bị Discord giới hạn tốc độ
  }
  console.log(`[DM] ${mint.name} (${title}): gửi ${ok}, lỗi ${fail}`);
}

// Đánh dấu các mốc nhắc đã qua (khi tạo lịch sát giờ) để không gửi dồn một lúc
function pastReminders(time) {
  return REMINDERS.filter((min) => min > 0 && Date.now() >= time - min * 60000);
}

// ---------- Bộ hẹn giờ ----------
let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const now = Date.now();
    for (const mint of [...store.all()]) {
      for (const min of REMINDERS) {
        if (mint.sent.includes(min)) continue;
        const due = mint.time - min * 60000;
        if (now < due) continue;
        mint.sent.push(min);
        store.save();
        if (now - due > LATE_LIMIT_MS) continue; // đã lỡ quá lâu
        const title = min === 0 ? '🚀 MINT ĐÃ MỞ' : `⏰ Nhắc mint: ${humanOffset(min)}`;
        try { await announce(mint, title); } catch (e) { console.error('Lỗi gửi thông báo:', e.message); }
      }
      // tự xoá lịch đã mint xong 1 ngày
      if (now > mint.time + 24 * 3600 * 1000) store.remove(mint.id);
    }
  } finally {
    ticking = false;
  }
}

// ---------- Xử lý lệnh ----------
const reply = (i, content) => i.reply({ content, flags: MessageFlags.Ephemeral });

async function handleMint(i) {
  const sub = i.options.getSubcommand();

  if (sub === 'tao') {
    const time = parseMintTime(i.options.getString('thoi_gian'));
    if (!time) return reply(i, '❌ Sai định dạng giờ. Ví dụ: `2026-12-20 20:00` hoặc `20/12/2026 20:00 +07:00`');
    if (time <= Date.now()) return reply(i, '❌ Giờ mint phải ở tương lai.');
    const mint = store.add({
      guildId: i.guildId,
      name: i.options.getString('ten'),
      time,
      roleId: i.options.getRole('role_winner').id,
      channelId: i.options.getChannel('kenh').id,
      link: i.options.getString('link'),
      price: i.options.getString('gia'),
      perWallet: i.options.getString('so_luong'),
      chain: i.options.getString('chain'),
      note: i.options.getString('ghi_chu'),
      dm: i.options.getBoolean('gui_dm') ?? true,
      sent: pastReminders(time),
    });
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      await announce(mint, '🎉 Lịch mint cho Winner');
      await i.editReply(`✅ Đã tạo lịch **#${mint.id}** và gửi thông báo. Mint lúc ${full(time)} (${relative(time)}).`);
    } catch (e) {
      await i.editReply(`⚠️ Đã lưu lịch #${mint.id} nhưng gửi thông báo lỗi: ${e.message}\nKiểm tra quyền của bot trong kênh.`);
    }
    return;
  }

  if (sub === 'danhsach') {
    const list = store.all().filter((m) => m.guildId === i.guildId).sort((a, b) => a.time - b.time);
    if (!list.length) return reply(i, 'Chưa có lịch mint nào.');
    return reply(i, list.map((m) =>
      `**#${m.id} ${m.name}** — ${full(m.time)} (${relative(m.time)}) • <@&${m.roleId}> • <#${m.channelId}>`).join('\n'));
  }

  const id = i.options.getInteger('id');
  const mint = store.get(id);
  if (!mint || mint.guildId !== i.guildId) return reply(i, `❌ Không tìm thấy lịch #${id}.`);

  if (sub === 'xoa') {
    store.remove(id);
    return reply(i, `🗑️ Đã xoá lịch #${id} (${mint.name}).`);
  }

  if (sub === 'doigio') {
    const time = parseMintTime(i.options.getString('thoi_gian'));
    if (!time) return reply(i, '❌ Sai định dạng giờ.');
    if (time <= Date.now()) return reply(i, '❌ Giờ mint phải ở tương lai.');
    store.update(id, { time, sent: pastReminders(time) });
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    try { await announce(mint, '⚠️ ĐỔI GIỜ MINT'); } catch (e) { console.error(e.message); }
    return i.editReply(`✅ Đã đổi giờ lịch #${id} sang ${full(time)} và báo lại cho winner.`);
  }

  if (sub === 'thongbao') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      await announce(mint, '📢 Thông báo mint');
      return i.editReply('✅ Đã gửi.');
    } catch (e) {
      return i.editReply(`❌ Lỗi: ${e.message}`);
    }
  }
}

async function handleLichMint(i) {
  const roles = i.member.roles.cache;
  const now = Date.now();
  const mine = store.all()
    .filter((m) => m.guildId === i.guildId && m.time > now - 3600 * 1000 && roles.has(m.roleId))
    .sort((a, b) => a.time - b.time);
  if (!mine.length) return reply(i, 'Bạn chưa có trong danh sách winner của đợt mint nào sắp tới.');
  return i.reply({
    content: '🎉 Bạn là winner của các đợt mint sau:',
    embeds: mine.slice(0, 10).map((m) => buildMessage(m, '🗓️ Lịch mint').embeds[0]),
    flags: MessageFlags.Ephemeral,
  });
}

client.on('interactionCreate', async (i) => {
  if (!i.isChatInputCommand()) return;
  try {
    if (i.commandName === 'mint') await handleMint(i);
    else if (i.commandName === 'lichmint') await handleLichMint(i);
  } catch (e) {
    console.error(e);
    const msg = { content: '❌ Có lỗi xảy ra.', flags: MessageFlags.Ephemeral };
    if (i.deferred || i.replied) i.editReply(msg).catch(() => {}); else i.reply(msg).catch(() => {});
  }
});

client.once('clientReady', (c) => {
  console.log(`Bot đã online: ${c.user.tag}. Nhắc trước (phút): ${REMINDERS.join(', ')}`);
  tick();
  setInterval(tick, CHECK_EVERY_MS);
});

client.login(process.env.DISCORD_TOKEN);
