/**
 * Đọc và kiểm tra các biến môi trường cần thiết cho bot.
 * Báo lỗi Tiếng Việt rõ ràng nếu người dùng quên cấu hình file .env.
 */
export function loadEnv(envObj = process.env) {
  const required = [
    ['DISCORD_TOKEN', 'Token của bot Discord'],
    ['CLIENT_ID', 'Application ID của bot'],
    ['GUILD_ID', 'ID server Discord chính']
  ];

  const missing = required.filter(([key]) => !String(envObj[key] || '').trim());
  if (missing.length > 0) {
    const details = missing.map(([k, desc]) => `- ${k} (${desc})`).join('\n');
    throw new Error(
      `Thiếu cấu hình trong file .env:\n${details}\n` +
      `Hãy sao chép file .env.example thành .env rồi điền đầy đủ thông tin trước khi chạy bot.`
    );
  }

  return {
    discordToken: String(envObj.DISCORD_TOKEN).trim(),
    clientId: String(envObj.CLIENT_ID).trim(),
    guildId: String(envObj.GUILD_ID).trim(),
    dbPath: String(envObj.DB_PATH || 'data/cauca.db').trim() || 'data/cauca.db'
  };
}
