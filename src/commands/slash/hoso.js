import { SlashCommandBuilder } from 'discord.js';
import { buildProfileHubView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('hoso')
  .setDescription('Mở Hồ Sơ trung tâm (hoặc xem hồ sơ người chơi khác)')
  .addUserOption((opt) => opt.setName('nguoi_choi').setDescription('Thành viên muốn xem hồ sơ').setRequired(false));

export async function execute(ctx, interaction) {
  const target = interaction.options.getUser('nguoi_choi') || interaction.user;
  const isSelf = target.id === interaction.user.id;
  const displayName = isSelf
    ? (interaction.member?.displayName || interaction.user.username)
    : (target.globalName || target.username);

  const view = buildProfileHubView(ctx, target.id, displayName, { interactive: isSelf });
  await interaction.reply(view);
}
