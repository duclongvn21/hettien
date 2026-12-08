const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');

const mint = new SlashCommandBuilder()
  .setName('mint')
  .setDescription('Quản lý lịch mint NFT (chỉ admin)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setDMPermission(false)
  .addSubcommand((s) =>
    s.setName('tao').setDescription('Tạo lịch mint mới và thông báo cho winner')
      .addStringOption((o) => o.setName('ten').setDescription('Tên dự án / đợt mint').setRequired(true))
      .addStringOption((o) => o.setName('thoi_gian').setDescription('VD: 2026-12-20 20:00 hoặc 20/12/2026 20:00 (+07:00 mặc định)').setRequired(true))
      .addStringOption((o) => o.setName('gia').setDescription('Giá mint, VD: 0.05 ETH / Free').setRequired(true))
      .addStringOption((o) => o.setName('link').setDescription('Link trang mint (https://...)').setRequired(true))
      .addChannelOption((o) => o.setName('kenh').setDescription('Kênh đăng thông báo').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
      .addStringOption((o) => o.setName('winner').setDescription('Danh sách winner: @tag, username hoặc ID, cách nhau bởi dấu cách/phẩy'))
      .addRoleOption((o) => o.setName('role_winner').setDescription('Hoặc: mọi người có role này đều là winner'))
      .addStringOption((o) => o.setName('so_luong').setDescription('Số lượng mỗi ví, VD: 2'))
      .addStringOption((o) => o.setName('chain').setDescription('Mạng, VD: Ethereum, Solana, Base'))
      .addStringOption((o) => o.setName('ghi_chu').setDescription('Ghi chú thêm'))
      .addBooleanOption((o) => o.setName('gui_dm').setDescription('Nhắn riêng (DM) cho từng winner? Mặc định: có')))
  .addSubcommand((s) =>
    s.setName('themwinner').setDescription('Thêm winner vào một lịch mint')
      .addIntegerOption((o) => o.setName('id').setDescription('ID lịch mint').setRequired(true))
      .addStringOption((o) => o.setName('winner').setDescription('@tag, username hoặc ID').setRequired(true)))
  .addSubcommand((s) =>
    s.setName('xoawinner').setDescription('Bỏ winner khỏi một lịch mint')
      .addIntegerOption((o) => o.setName('id').setDescription('ID lịch mint').setRequired(true))
      .addStringOption((o) => o.setName('winner').setDescription('@tag, username hoặc ID').setRequired(true)))
  .addSubcommand((s) =>
    s.setName('xemwinner').setDescription('Xem danh sách winner của một lịch mint')
      .addIntegerOption((o) => o.setName('id').setDescription('ID lịch mint').setRequired(true)))
  .addSubcommand((s) => s.setName('danhsach').setDescription('Xem tất cả lịch mint'))
  .addSubcommand((s) =>
    s.setName('doigio').setDescription('Đổi giờ mint (bot sẽ báo lại cho winner)')
      .addIntegerOption((o) => o.setName('id').setDescription('ID lịch mint').setRequired(true))
      .addStringOption((o) => o.setName('thoi_gian').setDescription('Giờ mới').setRequired(true)))
  .addSubcommand((s) =>
    s.setName('thongbao').setDescription('Gửi lại thông báo ngay bây giờ')
      .addIntegerOption((o) => o.setName('id').setDescription('ID lịch mint').setRequired(true)))
  .addSubcommand((s) =>
    s.setName('xoa').setDescription('Xoá lịch mint')
      .addIntegerOption((o) => o.setName('id').setDescription('ID lịch mint').setRequired(true)));

const lichmint = new SlashCommandBuilder()
  .setName('lichmint')
  .setDescription('Xem lịch mint bạn được tham gia (bạn là winner)')
  .setDMPermission(false);

module.exports = [mint, lichmint].map((c) => c.toJSON());
