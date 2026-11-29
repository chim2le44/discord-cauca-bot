import { SlashCommandBuilder } from 'discord.js';
import { buildPetHubView } from '../../interactions/petViews.js';

export const data = new SlashCommandBuilder()
  .setName('pet')
  .setDescription('Mở Trung tâm Pet & Đấu Trường 1v1 (Nuôi thú, Đi săn, Đấu PvE, Chế đồ)');

export async function execute(ctx, interaction) {
  const view = buildPetHubView(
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
