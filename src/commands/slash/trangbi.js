import { SlashCommandBuilder } from 'discord.js';
import { buildEquipView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('trangbi')
  .setDescription('Đổi nhanh Cần câu, Dây câu, Lưỡi câu và Mồi câu');

export async function execute(ctx, interaction) {
  const view = buildEquipView(ctx, interaction.user.id);
  await interaction.reply({ ...view, ephemeral: true });
}
