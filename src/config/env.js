/**
 * Đọc và kiểm tra các biến môi trường cần thiết cho bot.
 * Chỉ bắt buộc DISCORD_TOKEN; CLIENT_ID và GUILD_ID có thể để trống.
 */
export function loadEnv(envObj = process.env) {
  const discordToken = String(envObj.DISCORD_TOKEN || '').trim();
  if (!discordToken) {
    throw new Error(
      'Thiếu DISCORD_TOKEN trong file .env.\n' +
      'Hãy sao chép file .env.example thành .env rồi dán Token bot Discord vào dòng DISCORD_TOKEN= trước khi chạy.'
    );
  }

  return {
    discordToken,
    clientId: String(envObj.CLIENT_ID || '').trim(),
    guildId: String(envObj.GUILD_ID || '').trim(),
    dbPath: String(envObj.DB_PATH || 'data/cauca.db').trim() || 'data/cauca.db',
    ownerIds: String(envObj.OWNER_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  };
}
