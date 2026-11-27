import { SlashCommandBuilder } from 'discord.js';
import { buildProfileView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('hoso')
  .setDescription('Xem hồ sơ cần thủ của bạn hoặc người khác')
  .addUserOption((opt) => opt.setName('nguoi_choi').setDescription('Thành viên muốn xem hồ sơ').setRequired(false));

export async function execute(ctx, interaction) {
  const target = interaction.options.getUser('nguoi_choi') || interaction.user;
  const view = buildProfileView(ctx, target.id, target.globalName || target.username);
  await interaction.reply(view);
}
