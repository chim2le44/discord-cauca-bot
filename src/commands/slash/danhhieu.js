import { SlashCommandBuilder } from 'discord.js';
import { buildTitleView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('danhhieu')
  .setDescription('Xem và chọn danh hiệu gắn lên hồ sơ cần thủ');

export async function execute(ctx, interaction) {
  const view = buildTitleView(ctx, interaction.user.id);
  await interaction.reply({ ...view, ephemeral: true });
}
