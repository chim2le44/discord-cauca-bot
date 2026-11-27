import { SlashCommandBuilder } from 'discord.js';
import { buildDashboardView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('fish')
  .setDescription('Mở bảng điều khiển câu cá tương tác');

export async function execute(ctx, interaction) {
  const view = buildDashboardView(ctx, interaction.user.id, interaction.member?.displayName || interaction.user.username);
  await interaction.reply(view);
}
