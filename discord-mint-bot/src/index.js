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
    .setDescription([
      `🗓️ **Giờ mint:** ${full(mint.time)}`,
      `⏳ **Bắt đầu:** ${relative(mint.time)}`,
      mint.price ? `💰 **Giá:** ${mint.price}` : null,
      mint.link ? `🔗 **Link mint:** ${mint.link}` : null,
    ].filter(Boolean).join('\n'))
    .setFooter({ text: `ID lịch: ${mint.id} • Giờ hiển thị theo múi giờ máy của bạn` })
    .setTimestamp(mint.time);
  const fields = [];
  if (mint.chain) fields.push({ name: '⛓️ Mạng', value: mint.chain, inline: true });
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

// Đọc danh sách winner admin nhập: "@tag", "<@123>", "123456789012345678", "username"
async function resolveUsers(guild, text) {
  const tokens = (text || '').split(/[\s,;]+/).filter(Boolean);
  const ids = new Set(); const notFound = [];
  let members = null;
  for (const t of tokens) {
    const m = /^<@!?(\d+)>$/.exec(t) || /^(\d{17,20})$/.exec(t);
    if (m) { ids.add(m[1]); continue; }
    if (!members) members = await guild.members.fetch();
    const name = t.replace(/^@/, '').toLowerCase();
    const found = members.find((mb) => mb.user.username.toLowerCase() === name
      || mb.displayName.toLowerCase() === name || (mb.user.globalName || '').toLowerCase() === name);
    if (found) ids.add(found.id); else notFound.push(t);
  }
  return { ids: [...ids], notFound };
}

// Gộp winner từ danh sách nhập tay + những người có role winner
async function getWinnerIds(guild, mint) {
  const ids = new Set(mint.winners || []);
  if (mint.roleId) {
    await guild.members.fetch();
    const role = await guild.roles.fetch(mint.roleId);
    role?.members.forEach((mb) => { if (!mb.user.bot) ids.add(mb.id); });
  }
  return [...ids];
}

// Chia danh sách tag thành nhiều tin nhắn (Discord giới hạn 2000 ký tự/tin)
function mentionChunks(ids, max = 1800) {
  const chunks = []; let cur = '';
  for (const id of ids) {
    const tag = `<@${id}>`;
    if (cur.length + tag.length + 1 > max) { chunks.push(cur); cur = ''; }
    cur += (cur ? ' ' : '') + tag;
  }
  if (cur) chunks.push(cur);
  return chunks;
}

const idsIn = (text = '') => [...text.matchAll(/<@(\d+)>/g)].map((x) => x[1]);

async function announce(mint, title, { dm = mint.dm } = {}) {
  const guild = await client.guilds.fetch(mint.guildId);
  const channel = await guild.channels.fetch(mint.channelId);
  const msg = buildMessage(mint, title);
  const ids = await getWinnerIds(guild, mint);
  const chunks = mentionChunks(ids);

  // Tin đầu: tag winner + thông tin mint; nếu nhiều người thì tag tiếp ở các tin sau
  await channel.send({
    content: `📢 **Winner chú ý!** ${chunks[0] || ''}`.trim(),
    allowedMentions: { users: idsIn(chunks[0]) },
    ...msg,
  });
  for (const c of chunks.slice(1)) {
    await channel.send({ content: c, allowedMentions: { users: idsIn(c) } });
  }

  if (!dm) return ids.length;
  let ok = 0; let fail = 0;
  for (const id of ids) {
    try {
      const member = await guild.members.fetch(id);
      await member.send({
        content: `Chào **${member.displayName}** (@${member.user.username}) 👋\nBạn là **winner** của **${mint.name}** trên server **${guild.name}** 🎉`,
        ...msg,
      });
      ok++;
    } catch {
      fail++; // rời server hoặc tắt DM
    }
    await sleep(1200); // tránh bị Discord giới hạn tốc độ
  }
  console.log(`[DM] ${mint.name} (${title}): gửi ${ok}, lỗi ${fail}`);
  return ids.length;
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
    const role = i.options.getRole('role_winner');
    const winnerText = i.options.getString('winner');
    if (!role && !winnerText) return reply(i, '❌ Cần nhập `winner` (danh sách người) hoặc `role_winner`.');
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const { ids, notFound } = await resolveUsers(i.guild, winnerText);
    const mint = store.add({
      guildId: i.guildId,
      name: i.options.getString('ten'),
      time,
      roleId: role?.id || null,
      winners: ids,
      channelId: i.options.getChannel('kenh').id,
      link: i.options.getString('link'),
      price: i.options.getString('gia'),
      perWallet: i.options.getString('so_luong'),
      chain: i.options.getString('chain'),
      note: i.options.getString('ghi_chu'),
      dm: i.options.getBoolean('gui_dm') ?? true,
      sent: pastReminders(time),
    });
    const warn = notFound.length ? `\n⚠️ Không tìm thấy: ${notFound.join(', ')}` : '';
    try {
      const n = await announce(mint, '🎉 Lịch mint cho Winner');
      await i.editReply(`✅ Đã tạo lịch **#${mint.id}**, đã tag ${n} winner. Mint lúc ${full(time)} (${relative(time)}).${warn}`);
    } catch (e) {
      await i.editReply(`⚠️ Đã lưu lịch #${mint.id} nhưng gửi thông báo lỗi: ${e.message}\nKiểm tra quyền của bot trong kênh.${warn}`);
    }
    return;
  }

  if (sub === 'danhsach') {
    const list = store.all().filter((m) => m.guildId === i.guildId).sort((a, b) => a.time - b.time);
    if (!list.length) return reply(i, 'Chưa có lịch mint nào.');
    return reply(i, list.map((m) =>
      `**#${m.id} ${m.name}** — ${full(m.time)} (${relative(m.time)}) • ${(m.winners || []).length} winner${m.roleId ? ` + <@&${m.roleId}>` : ''} • <#${m.channelId}>`).join('\n'));
  }

  const id = i.options.getInteger('id');
  const mint = store.get(id);
  if (!mint || mint.guildId !== i.guildId) return reply(i, `❌ Không tìm thấy lịch #${id}.`);

  if (sub === 'themwinner' || sub === 'xoawinner') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const { ids, notFound } = await resolveUsers(i.guild, i.options.getString('winner'));
    const cur = new Set(mint.winners || []);
    ids.forEach((x) => (sub === 'themwinner' ? cur.add(x) : cur.delete(x)));
    store.update(id, { winners: [...cur] });
    const warn = notFound.length ? `\n⚠️ Không tìm thấy: ${notFound.join(', ')}` : '';
    return i.editReply(`✅ ${sub === 'themwinner' ? 'Đã thêm' : 'Đã bỏ'} ${ids.length} người. Lịch #${id} hiện có ${cur.size} winner (chưa tính role).${warn}`);
  }

  if (sub === 'xemwinner') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const ids = await getWinnerIds(i.guild, mint);
    if (!ids.length) return i.editReply('Lịch này chưa có winner.');
    const list = ids.map((x) => `<@${x}>`).join(' ');
    return i.editReply({ content: `**${mint.name}** — ${ids.length} winner:\n${list.slice(0, 1900)}`, allowedMentions: { parse: [] } });
  }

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
    .filter((m) => m.guildId === i.guildId && m.time > now - 3600 * 1000
      && ((m.winners || []).includes(i.user.id) || (m.roleId && roles.has(m.roleId))))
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
