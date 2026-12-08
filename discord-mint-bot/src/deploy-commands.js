// Chạy 1 lần (hoặc mỗi khi sửa lệnh): npm run deploy
require('dotenv').config();
const { REST, Routes } = require('discord.js');
const commands = require('./commands');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error('Thiếu DISCORD_TOKEN / CLIENT_ID / GUILD_ID trong file .env');
  process.exit(1);
}

new REST().setToken(DISCORD_TOKEN)
  .put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands })
  .then(() => console.log(`Đã đăng ký ${commands.length} lệnh cho server ${GUILD_ID}`))
  .catch((e) => { console.error(e); process.exit(1); });
