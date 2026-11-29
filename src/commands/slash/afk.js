import { SlashCommandBuilder } from 'discord.js';
import { buildAfkView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('afk')
  .setDescription('Mở bảng Treo câu AFK với Kafka nhàn rỗi và các chỉ số');

export async function execute(ctx, interaction) {
  const userId = interaction.user.id;
  const displayName = interaction.member?.displayName || interaction.user.username;
  const view = buildAfkView(
    ctx,
    userId,
    displayName,
    interaction.guildId || ''
  );
  let sent;
  if (view.files?.length > 0) {
    await interaction.deferReply();
    sent = await interaction.editReply(view);
  } else {
    sent = await interaction.reply(view);
  }

  if (ctx.repo.getAfkSession?.(userId)) {
    let msgId = sent?.id && sent.id !== interaction.id ? sent.id : null;
    if (!msgId && typeof interaction.fetchReply === 'function') {
      msgId = (await interaction.fetchReply().catch(() => null))?.id || null;
    }
    if (msgId) {
      ctx.repo.setAfkMessage?.(userId, {
        channelId: interaction.channelId || '',
        messageId: msgId,
        displayName,
        lastUpdateAt: Date.now()
      });
    }
  }
  return sent;
}
