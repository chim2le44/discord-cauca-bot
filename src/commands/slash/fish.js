import { SlashCommandBuilder } from 'discord.js';
import { buildDashboardView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('fish')
  .setDescription('Mở bến câu cá gọn nhẹ với hoạt ảnh Kafka');

export async function execute(ctx, interaction) {
  const view = buildDashboardView(
    ctx,
    interaction.user.id,
    interaction.member?.displayName || interaction.user.username,
    interaction.guildId || ''
  );
  if (view.files?.length > 0) {
    await interaction.deferReply();
    return interaction.editReply(view);
  }
  return interaction.reply(view);
}
