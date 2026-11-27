import { AttachmentBuilder, ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { BOSSES } from '../../data/bosses.js';
import { backupDatabase } from '../../db/database.js';
import { runInTransaction } from '../../db/database.js';
import { activateGoldenHour } from '../../game/weather.js';
import { isAdminMember } from '../../interactions/guards.js';
import { buildBossComponents } from '../../ui/components.js';
import { buildBossEmbed, formatCoins } from '../../ui/embeds.js';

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

export async function spawnBossAndSend({ bossManager, bossId, channel }) {
  const spawn = bossManager.spawnBoss({ bossId, channelId: channel.id });
  if (!spawn.ok) {
    return { ok: false, reason: 'boss_active' };
  }
  try {
    const msg = await channel.send({
      embeds: [buildBossEmbed({ bossState: spawn.bossState })],
      components: buildBossComponents(false)
    });
    spawn.bossState.messageId = msg?.id || null;
    return { ok: true, bossState: spawn.bossState };
  } catch (err) {
    bossManager.clearBoss();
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
    sub
      .setName('thuong')
      .setDescription('Cộng hoặc trừ xu cho một người chơi')
      .addUserOption((opt) => opt.setName('nguoi_choi').setDescription('Người nhận').setRequired(true))
      .addIntegerOption((opt) => opt.setName('so_xu').setDescription('Số xu (âm để trừ)').setRequired(true))
      .addStringOption((opt) => opt.setName('ly_do').setDescription('Lý do ghi log'))
  )
  .addSubcommand((sub) =>
    sub.setName('backup').setDescription('Tạo và tải bản sao lưu dữ liệu SQLite ngay lập tức')
  );

export async function execute(ctx, interaction) {
  if (!isAdminMember(interaction.member)) {
    return interaction.reply({ content: '⛔ Bạn cần quyền **Quản lý Server** để dùng lệnh này.', ephemeral: true });
  }

  const sub = interaction.options.getSubcommand();
  const { db, repo, bossManager } = ctx;

  if (sub === 'kenh-cau') {
    const action = interaction.options.getString('hanh_dong', true);
    const channel = interaction.options.getChannel('kenh') || interaction.channel;
    const current = repo.getJsonState('allowed_channels', []);

    if (action === 'danhsach') {
      const text = current.length === 0
        ? '🌐 Hiện chưa giới hạn kênh — bot hoạt động ở mọi kênh.'
        : `📍 Các kênh được phép câu:\n${current.map((id) => `• <#${id}>`).join('\n')}`;
      return interaction.reply({ content: text, ephemeral: true });
    }
    if (action === 'xoa-het') {
      repo.setJsonState('allowed_channels', []);
      repo.logAdminAction({ adminId: interaction.user.id, action: 'clear_channels' });
      return interaction.reply({ content: '✅ Đã mở khóa tất cả kênh — bot dùng được ở mọi nơi.', ephemeral: true });
    }
    if (action === 'them') {
      const next = [...new Set([...current, channel.id])];
      repo.setJsonState('allowed_channels', next);
      repo.logAdminAction({ adminId: interaction.user.id, action: 'add_channel', targetId: channel.id });
      return interaction.reply({ content: `✅ Đã thêm <#${channel.id}> vào danh sách kênh câu cá.`, ephemeral: true });
    }
    const next = current.filter((id) => id !== channel.id);
    repo.setJsonState('allowed_channels', next);
    repo.logAdminAction({ adminId: interaction.user.id, action: 'remove_channel', targetId: channel.id });
    return interaction.reply({ content: `✅ Đã xóa <#${channel.id}> khỏi danh sách kênh câu.`, ephemeral: true });
  }

  if (sub === 'kenh-sukien') {
    const channel = interaction.options.getChannel('kenh', true);
    repo.setServerState('event_channel_id', channel.id);
    repo.logAdminAction({ adminId: interaction.user.id, action: 'set_event_channel', targetId: channel.id });
    return interaction.reply({ content: `✅ Đã đặt <#${channel.id}> làm kênh thông báo Boss & Giờ Vàng.`, ephemeral: true });
  }

  if (sub === 'goi-boss') {
    const bossId = interaction.options.getString('loai');
    const eventChannelId = repo.getServerState('event_channel_id', '') || interaction.channelId;
    const targetChannel = await interaction.client.channels.fetch(eventChannelId).catch(() => interaction.channel);
    const res = await spawnBossAndSend({ bossManager, bossId, channel: targetChannel });
    if (!res.ok) {
      const errMsg = res.reason === 'boss_active'
        ? '⚠️ Hiện đã có một Boss khác đang chiến đấu rồi!'
        : `❌ Không thể gửi thông báo Boss vào <#${targetChannel.id}>. Hãy kiểm tra quyền gửi tin nhắn/nhúng Embed của bot!`;
      return interaction.reply({ content: errMsg, ephemeral: true });
    }
    repo.logAdminAction({ adminId: interaction.user.id, action: 'spawn_boss', detail: res.bossState.boss.id });
    return interaction.reply({ content: `✅ Đã triệu hồi **${res.bossState.boss.name}** tại <#${targetChannel.id}>!`, ephemeral: true });
  }

  if (sub === 'gio-vang') {
    const minutes = interaction.options.getInteger('phut') ?? 20;
    activateGoldenHour(repo, minutes);
    repo.logAdminAction({ adminId: interaction.user.id, action: 'golden_hour', detail: `${minutes} phút` });
    const eventChannelId = repo.getServerState('event_channel_id', '') || interaction.channelId;
    const targetChannel = await interaction.client.channels.fetch(eventChannelId).catch(() => interaction.channel);
    await targetChannel.send(`✨ **GIỜ VÀNG BẮT ĐẦU!** Trong **${minutes} phút** tới: **x2 May Mắn** (tối thiểu +50) & **+25% giá bán cá**!`).catch(() => {});
    return interaction.reply({ content: `✅ Đã bật Giờ Vàng trong **${minutes} phút**.`, ephemeral: true });
  }

  if (sub === 'thuong') {
    const target = interaction.options.getUser('nguoi_choi', true);
    const amount = interaction.options.getInteger('so_xu', true);
    const reason = interaction.options.getString('ly_do') || 'Sự kiện server';
    const res = handleAdminReward({ db, repo, adminId: interaction.user.id, targetUserId: target.id, amount, reason });
    const verb = amount >= 0 ? 'thưởng' : 'trừ';
    return interaction.reply({
      content: `✅ Đã ${verb} **${formatCoins(Math.abs(amount))} xu** cho <@${target.id}> (${reason}). Số dư mới: **${formatCoins(res.newBalance)} xu**.`,
      ephemeral: true
    });
  }

  if (sub === 'backup') {
    await interaction.deferReply({ ephemeral: true });
    const filePath = await backupDatabase(db, ctx.backupDir || 'data/backups');
    repo.logAdminAction({ adminId: interaction.user.id, action: 'manual_backup', detail: filePath });
    const attachment = new AttachmentBuilder(filePath);
    return interaction.editReply({ content: '💾 Đây là bản sao lưu dữ liệu mới nhất:', files: [attachment] });
  }

  return interaction.reply({ content: 'Lệnh quản trị không hợp lệ.', ephemeral: true });
}
