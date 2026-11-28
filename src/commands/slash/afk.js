import { SlashCommandBuilder } from 'discord.js';
import { buildAfkView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('afk')
  .setDescription('Mở bảng Treo câu AFK với Kafka nhàn rỗi và các chỉ số');

export async function execute(ctx, interaction) {
  await interaction.deferReply();
  const view = buildAfkView(
    ctx,
    interaction.user.id,
    interaction.member?.displayName || interaction.user.username,
    interaction.guildId || ''
  );
  await interaction.editReply(view);
}
