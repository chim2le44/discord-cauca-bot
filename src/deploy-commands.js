import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { loadEnv } from './config/env.js';
import { SLASH_COMMANDS } from './commands/slash/index.js';

async function main() {
  const env = loadEnv();
  const rest = new REST({ version: '10' }).setToken(env.discordToken);

  console.log(`Đang đăng ký ${SLASH_COMMANDS.length} lệnh "/" lên server (${env.guildId})...`);
  await rest.put(Routes.applicationGuildCommands(env.clientId, env.guildId), {
    body: SLASH_COMMANDS
  });
  console.log('✅ Đăng ký lệnh "/" thành công!');
}

main().catch((err) => {
  console.error('❌ Lỗi khi đăng ký lệnh:', err.message);
  process.exit(1);
});
