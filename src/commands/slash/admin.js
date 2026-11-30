import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { AttachmentBuilder, ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { BOSSES } from '../../data/bosses.js';
import { backupDatabase, runInTransaction } from '../../db/database.js';
import { guildStateKey } from '../../db/repositories.js';
import { getWeatherState, activateGoldenHour } from '../../game/weather.js';
import { TX_JACKPOT_CAP } from '../../game/casino.js';
import { getGameChannels } from '../../interactions/casinoRouter.js';
import { getAllowedChannels, isAdminMember, isBotOwner } from '../../interactions/guards.js';
import { buildBossView, buildGoldenHourSpotlightView, buildStatusView, formatCoins } from '../../ui/embeds.js';
import { withEphemeral } from '../../ui/v2.js';

const MAX_DISCORD_UPLOAD_BYTES = Math.floor(9.5 * 1024 * 1024);
const gzipAsync = promisify(zlib.gzip);

export function handleAdminReward({ db, repo, adminId, targetUserId, amount, reason = 'Sự kiện server' }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(targetUserId);
    const newBalance = Math.max(0, user.coins + amount);
    const earnedDelta = amount > 0 ? amount : 0;
    repo.updateUser(targetUserId, {
      coins: newBalance,
      total_earned: user.total_earned + earnedDelta
    });
    repo.logAdminAction({
      adminId,
      action: 'reward_coins',
      targetId: targetUserId,
      detail: `${amount} xu | ${reason}`
    });
    return { ok: true, newBalance, delta: amount };
  });
}

export async function spawnBossAndSend({ bossManager, bossId, channel, guildId = '' }) {
  if (!channel?.send) {
    return { ok: false, reason: 'send_failed' };
  }
  const gId = guildId || channel?.guildId || '';
  const spawn = bossManager.spawnBoss({ bossId, channelId: channel.id, guildId: gId });
  if (!spawn.ok) {
    return { ok: false, reason: 'boss_active' };
  }
  try {
    const msg = await channel.send(buildBossView({ bossState: spawn.bossState }));
    spawn.bossState.messageId = msg?.id || null;
    return { ok: true, bossState: spawn.bossState };
  } catch (err) {
    bossManager.clearBoss(gId);
    return { ok: false, reason: 'send_failed', error: err };
  }
}

export const data = new SlashCommandBuilder()
  .setName('admin')
  .setDescription('Công cụ quản trị bot câu cá')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((sub) =>
    sub
      .setName('kenh-cau')
      .setDescription('Quản lý danh sách kênh được phép câu cá')
      .addStringOption((opt) =>
        opt
          .setName('hanh_dong')
          .setDescription('Thao tác')
          .setRequired(true)
          .addChoices(
            { name: 'Thêm kênh', value: 'them' },
            { name: 'Xóa kênh', value: 'xoa' },
            { name: 'Xem danh sách', value: 'danhsach' },
            { name: 'Mở tất cả kênh (xóa giới hạn)', value: 'xoa-het' }
          )
      )
      .addChannelOption((opt) =>
        opt.setName('kenh').setDescription('Kênh áp dụng').addChannelTypes(ChannelType.GuildText)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('kenh-sukien')
      .setDescription('Chọn kênh thông báo Boss và Giờ Vàng')
      .addChannelOption((opt) =>
        opt.setName('kenh').setDescription('Kênh nhận thông báo').setRequired(true).addChannelTypes(ChannelType.GuildText)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('goi-boss')
      .setDescription('Triệu hồi Boss Server ngay lập tức')
      .addStringOption((opt) =>
        opt
          .setName('loai')
          .setDescription('Chọn Boss (để trống để ngẫu nhiên)')
          .addChoices(...BOSSES.map((b) => ({ name: `${b.emoji} ${b.name}`, value: b.id })))
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('gio-vang')
      .setDescription('Bật Giờ Vàng x2 May Mắn thủ công')
      .addIntegerOption((opt) =>
        opt.setName('phut').setDescription('Số phút (5–120, mặc định 20)').setMinValue(5).setMaxValue(120)
      )
  )
  .addSubcommand((sub) =>
    sub.setName('trang-thai').setDescription('Xem tình trạng hoạt động, RAM và sao lưu của bot')
  )
  .addSubcommand((sub) =>
    sub
      .setName('thuong')
      .setDescription('[Chủ bot] Cộng hoặc trừ xu cho một người chơi')
      .addUserOption((opt) => opt.setName('nguoi_choi').setDescription('Người nhận').setRequired(true))
      .addIntegerOption((opt) => opt.setName('so_xu').setDescription('Số xu (âm để trừ)').setRequired(true))
      .addStringOption((opt) => opt.setName('ly_do').setDescription('Lý do ghi log'))
  )
  .addSubcommand((sub) =>
    sub.setName('backup').setDescription('[Chủ bot] Tạo và tải bản sao lưu dữ liệu SQLite ngay lập tức')
  )
  .addSubcommand((sub) =>
    sub
      .setName('kenh-game')
      .setDescription('Quản lý kênh riêng cho minigame Tài Xỉu (.tx) / Bầu Cua (.bc)')
      .addStringOption((opt) =>
        opt
          .setName('tro_choi')
          .setDescription('Minigame áp dụng')
          .setRequired(true)
          .addChoices(
            { name: 'Tài Xỉu (.tx)', value: 'tx' },
            { name: 'Bầu Cua (.bc)', value: 'bc' }
          )
      )
      .addStringOption((opt) =>
        opt
          .setName('hanh_dong')
          .setDescription('Thao tác')
          .setRequired(true)
          .addChoices(
            { name: 'Thêm kênh', value: 'them' },
            { name: 'Xóa kênh', value: 'xoa' },
            { name: 'Xem danh sách', value: 'danhsach' },
            { name: 'Dùng theo kênh chung server', value: 'xoa-het' }
          )
      )
      .addChannelOption((opt) =>
        opt.setName('kenh').setDescription('Kênh áp dụng').addChannelTypes(ChannelType.GuildText)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('huy-ban')
      .setDescription('Hủy bàn Tài Xỉu / Bầu Cua đang mở tại kênh và hoàn 100% xu cược')
      .addStringOption((opt) =>
        opt
          .setName('tro_choi')
          .setDescription('Minigame cần hủy bàn')
          .setRequired(true)
          .addChoices(
            { name: 'Tài Xỉu (.tx)', value: 'tx' },
            { name: 'Bầu Cua (.bc)', value: 'bc' }
          )
      )
      .addChannelOption((opt) =>
        opt.setName('kenh').setDescription('Kênh chứa bàn (mặc định kênh hiện tại)').addChannelTypes(ChannelType.GuildText)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('hu-tx')
      .setDescription('Xem hoặc [Chủ bot] bơm / đặt lại Quỹ Hũ Tài Xỉu của server')
      .addStringOption((opt) =>
        opt
          .setName('hanh_dong')
          .setDescription('Thao tác')
          .setRequired(true)
          .addChoices(
            { name: 'Xem Quỹ Hũ', value: 'xem' },
            { name: '[Chủ bot] Bơm thêm xu vào Hũ', value: 'bom' },
            { name: '[Chủ bot] Đặt lại mức xu Hũ', value: 'dat-lai' }
          )
      )
      .addIntegerOption((opt) =>
        opt.setName('so_xu').setDescription(`Số xu (0 - ${TX_JACKPOT_CAP})`).setMinValue(0).setMaxValue(TX_JACKPOT_CAP)
      )
  );

export async function execute(ctx, interaction) {
  if (!interaction.guildId) {
    return interaction.reply({ content: '⛔ Lệnh `/admin` chỉ dùng được bên trong một server Discord.', flags: MessageFlags.Ephemeral });
  }
  if (!isAdminMember(interaction.member)) {
    return interaction.reply({ content: '⛔ Bạn cần quyền **Quản lý Server** để dùng lệnh này.', flags: MessageFlags.Ephemeral });
  }

  const guildId = interaction.guildId;
  const sub = interaction.options.getSubcommand();
  const { db, repo, bossManager } = ctx;
  const ensureOwner = async () => {
    if (!isBotOwner(interaction.user.id, ctx.ownerIds) && ctx.ownerIds?.size === 0 && typeof ctx.resolveOwners === 'function') {
      await ctx.resolveOwners();
    }
    return isBotOwner(interaction.user.id, ctx.ownerIds);
  };

  if (sub === 'kenh-cau') {
    const action = interaction.options.getString('hanh_dong', true);
    const channel = interaction.options.getChannel('kenh') || interaction.channel;
    const allowedKey = guildStateKey(guildId, 'allowed_channels');
    const current = getAllowedChannels(repo, guildId);

    if (action === 'danhsach') {
      const text = current.length === 0
        ? '🌐 Server này chưa giới hạn kênh — bot hoạt động ở mọi kênh.'
        : `📍 Các kênh được phép câu tại server này:\n${current.map((id) => `• <#${id}>`).join('\n')}`;
      return interaction.reply({ content: text, flags: MessageFlags.Ephemeral });
    }
    if (action === 'xoa-het') {
      repo.setJsonState(allowedKey, []);
      repo.logAdminAction({ adminId: interaction.user.id, action: 'clear_channels', detail: `guild:${guildId}` });
      return interaction.reply({ content: '✅ Đã mở khóa tất cả kênh trong server này.', flags: MessageFlags.Ephemeral });
    }
    const targetId = channel?.id || interaction.channelId;
    if (action === 'them') {
      const next = [...new Set([...current, targetId])];
      repo.setJsonState(allowedKey, next);
      repo.logAdminAction({ adminId: interaction.user.id, action: 'add_channel', targetId, detail: `guild:${guildId}` });
      return interaction.reply({ content: `✅ Đã thêm <#${targetId}> vào danh sách kênh câu cá của server này.`, flags: MessageFlags.Ephemeral });
    }
    const next = current.filter((id) => id !== targetId);
    repo.setJsonState(allowedKey, next);
    repo.logAdminAction({ adminId: interaction.user.id, action: 'remove_channel', targetId, detail: `guild:${guildId}` });
    return interaction.reply({ content: `✅ Đã xóa <#${targetId}> khỏi danh sách kênh câu của server này.`, flags: MessageFlags.Ephemeral });
  }

  if (sub === 'kenh-sukien') {
    const channel = interaction.options.getChannel('kenh', true);
    repo.setServerState(guildStateKey(guildId, 'event_channel_id'), channel.id);
    repo.logAdminAction({ adminId: interaction.user.id, action: 'set_event_channel', targetId: channel.id, detail: `guild:${guildId}` });
    return interaction.reply({ content: `✅ Đã đặt <#${channel.id}> làm kênh thông báo Boss & Giờ Vàng riêng cho server này.`, flags: MessageFlags.Ephemeral });
  }

  if (sub === 'goi-boss') {
    const bossId = interaction.options.getString('loai');
    const eventChannelId = repo.getServerState(guildStateKey(guildId, 'event_channel_id'), '') || interaction.channelId;
    const targetChannel = await interaction.client.channels.fetch(eventChannelId).catch(() => interaction.channel);
    const targetId = targetChannel?.id || eventChannelId;
    const res = await spawnBossAndSend({ bossManager, bossId, channel: targetChannel, guildId });
    if (!res.ok) {
      const errMsg = res.reason === 'boss_active'
        ? '⚠️ Server này hiện đã có một Boss khác đang chiến đấu rồi!'
        : `❌ Không thể gửi thông báo Boss vào <#${targetId}>. Hãy kiểm tra quyền gửi tin nhắn/đính kèm của bot!`;
      return interaction.reply({ content: errMsg, flags: MessageFlags.Ephemeral });
    }
    repo.logAdminAction({ adminId: interaction.user.id, action: 'spawn_boss', detail: `${res.bossState.boss.id} | guild:${guildId}` });
    return interaction.reply({ content: `✅ Đã triệu hồi **${res.bossState.boss.name}** tại <#${targetId}>!`, flags: MessageFlags.Ephemeral });
  }

  if (sub === 'gio-vang') {
    const minutes = interaction.options.getInteger('phut') ?? 20;
    activateGoldenHour(repo, minutes, Date.now(), guildId);
    repo.logAdminAction({ adminId: interaction.user.id, action: 'golden_hour', detail: `${minutes} phút | guild:${guildId}` });
    const eventChannelId = repo.getServerState(guildStateKey(guildId, 'event_channel_id'), '') || interaction.channelId;
    const targetChannel = await interaction.client.channels.fetch(eventChannelId).catch(() => interaction.channel);
    if (targetChannel?.send) {
      await targetChannel.send(buildGoldenHourSpotlightView({ minutes, isAuto: false })).catch(() => {});
    }
    return interaction.reply({ content: `✅ Đã bật Giờ Vàng trong **${minutes} phút** cho server này.`, flags: MessageFlags.Ephemeral });
  }

  if (sub === 'trang-thai') {
    const stats = repo.getBotStats();
    const view = buildStatusView({
      uptimeMs: Date.now() - (ctx.startedAt || Date.now()),
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      guildCount: interaction.client.guilds.cache.size,
      userCount: stats.userCount,
      fishCount: stats.fishCount,
      weatherState: getWeatherState(repo, Date.now(), guildId),
      activeBoss: bossManager.getActiveBoss(guildId),
      lastBackupDate: repo.getServerState('last_backup_date', 'Chưa có')
    });
    return interaction.reply(withEphemeral(view));
  }

  if (sub === 'thuong') {
    if (!(await ensureOwner())) {
      return interaction.reply({ content: '🔒 Chỉ **Chủ bot** mới được phép dùng lệnh thưởng/trừ xu.', flags: MessageFlags.Ephemeral });
    }
    const target = interaction.options.getUser('nguoi_choi', true);
    const amount = interaction.options.getInteger('so_xu', true);
    const reason = interaction.options.getString('ly_do') || 'Sự kiện server';
    const res = handleAdminReward({ db, repo, adminId: interaction.user.id, targetUserId: target.id, amount, reason });
    const verb = amount >= 0 ? 'thưởng' : 'trừ';
    return interaction.reply({
      content: `✅ Đã ${verb} **${formatCoins(Math.abs(amount))} xu** cho <@${target.id}> (${reason}). Số dư mới: **${formatCoins(res.newBalance)} xu**.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === 'backup') {
    if (!(await ensureOwner())) {
      return interaction.reply({ content: '🔒 Chỉ **Chủ bot** mới được phép tải file sao lưu cơ sở dữ liệu.', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const filePath = await backupDatabase(db, ctx.backupDir || 'data/backups');
    repo.logAdminAction({ adminId: interaction.user.id, action: 'manual_backup', detail: filePath });
    const gzBuffer = await gzipAsync(await fs.promises.readFile(filePath));
    if (gzBuffer.length > MAX_DISCORD_UPLOAD_BYTES) {
      const sizeMb = (gzBuffer.length / (1024 * 1024)).toFixed(2);
      return interaction.editReply({
        content: `💾 Đã tạo bản sao lưu tại \`${filePath}\`, nhưng file nén (${sizeMb} MB) vượt giới hạn tải lên của Discord — hãy tải trực tiếp từ mục Files của host.`
      });
    }
    const attachment = new AttachmentBuilder(gzBuffer, { name: `${path.basename(filePath)}.gz` });
    return interaction.editReply({ content: '💾 Đây là bản sao lưu dữ liệu mới nhất (nén `.db.gz`):', files: [attachment] });
  }

  if (sub === 'kenh-game') {
    const game = interaction.options.getString('tro_choi', true);
    const action = interaction.options.getString('hanh_dong', true);
    const channel = interaction.options.getChannel('kenh') || interaction.channel;
    const key = guildStateKey(guildId, `game_channels:${game}`);
    const current = getGameChannels(repo, game, guildId);
    const gameLabel = game === 'tx' ? 'Tài Xỉu' : 'Bầu Cua';

    if (action === 'danhsach') {
      const text = current.length === 0
        ? `🌐 **${gameLabel}** đang dùng chung cấu hình kênh của server.`
        : `📍 Kênh riêng cho **${gameLabel}** tại server này:\n${current.map((id) => `• <#${id}>`).join('\n')}`;
      return interaction.reply({ content: text, flags: MessageFlags.Ephemeral });
    }
    if (action === 'xoa-het') {
      repo.setJsonState(key, []);
      repo.logAdminAction({ adminId: interaction.user.id, action: 'clear_game_channels', detail: `${game} | guild:${guildId}` });
      return interaction.reply({ content: `✅ Đã đưa **${gameLabel}** về dùng kênh chung của server.`, flags: MessageFlags.Ephemeral });
    }
    const targetId = channel?.id || interaction.channelId;
    const next = action === 'them'
      ? [...new Set([...current, targetId])]
      : current.filter((id) => id !== targetId);
    repo.setJsonState(key, next);
    repo.logAdminAction({
      adminId: interaction.user.id,
      action: action === 'them' ? 'add_game_channel' : 'remove_game_channel',
      targetId,
      detail: `${game} | guild:${guildId}`
    });
    return interaction.reply({
      content: `✅ Đã ${action === 'them' ? 'thêm' : 'xóa'} <#${targetId}> cho **${gameLabel}**.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (sub === 'huy-ban') {
    if (!ctx.casinoManager || !ctx.casinoController) {
      return interaction.reply({ content: '⚠️ Hệ thống minigame chưa được khởi tạo.', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const game = interaction.options.getString('tro_choi', true);
    const optChannel = interaction.options.getChannel('kenh');
    const targetChannelId = optChannel?.id || interaction.channelId;
    const targetChannel = optChannel
      || interaction.channel
      || (await interaction.client?.channels?.fetch?.(targetChannelId).catch(() => null));
    const gameLabel = game === 'tx' ? 'Tài Xỉu' : 'Bầu Cua';
    const res = ctx.casinoManager.refundChannelRound(targetChannelId, game, 'admin_cancelled');
    if (!res.ok) {
      return interaction.editReply({
        content: `⚠️ Không có bàn **${gameLabel}** nào đang mở hoặc khui bát tại <#${targetChannelId}>.`
      });
    }
    await ctx.casinoController.flushFinalTable(res.round.id, targetChannel, res);
    repo.logAdminAction({
      adminId: interaction.user.id,
      action: 'casino_cancel_round',
      targetId: String(res.round.id),
      detail: `${game} | ch:${targetChannelId} | pot:${res.round.total_pot} | guild:${guildId}`
    });
    return interaction.editReply({
      content: `✅ Đã hủy bàn **${gameLabel} #${res.round.id}** tại <#${targetChannelId}> và hoàn **100%** (${formatCoins(res.round.total_pot)} xu) cho người chơi.`
    });
  }

  if (sub === 'hu-tx') {
    if (!ctx.casinoManager) {
      return interaction.reply({ content: '⚠️ Hệ thống minigame chưa được khởi tạo.', flags: MessageFlags.Ephemeral });
    }
    const action = interaction.options.getString('hanh_dong', true);
    const currentPool = ctx.casinoManager.getJackpotPool(guildId);
    if (action === 'xem') {
      return interaction.reply({
        content: `💰 Quỹ Hũ Tài Xỉu hiện tại của server: **${formatCoins(currentPool)} / ${formatCoins(TX_JACKPOT_CAP)} xu**.`,
        flags: MessageFlags.Ephemeral
      });
    }
    if (!(await ensureOwner())) {
      return interaction.reply({ content: '🔒 Chỉ **Chủ bot** mới được phép bơm hoặc đặt lại Quỹ Hũ Tài Xỉu.', flags: MessageFlags.Ephemeral });
    }
    const amount = interaction.options.getInteger('so_xu');
    if (!Number.isInteger(amount)) {
      return interaction.reply({ content: '⚠️ Vui lòng nhập `so_xu` hợp lệ.', flags: MessageFlags.Ephemeral });
    }
    const nextPool = action === 'bom'
      ? ctx.casinoManager.setJackpotPool(guildId, currentPool + amount)
      : ctx.casinoManager.setJackpotPool(guildId, amount);
    repo.logAdminAction({
      adminId: interaction.user.id,
      action: action === 'bom' ? 'casino_jackpot_add' : 'casino_jackpot_set',
      targetId: guildId,
      detail: `${currentPool} -> ${nextPool}`
    });
    return interaction.reply({
      content: `✅ Đã cập nhật Quỹ Hũ Tài Xỉu: **${formatCoins(currentPool)}** → **${formatCoins(nextPool)} / ${formatCoins(TX_JACKPOT_CAP)} xu**.`,
      flags: MessageFlags.Ephemeral
    });
  }

  return interaction.reply({ content: 'Lệnh quản trị không hợp lệ.', flags: MessageFlags.Ephemeral });
}
