import { SlashCommandBuilder } from 'discord.js';
import { buildWeatherView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('thoitiet')
  .setDescription('Xem thời tiết hiện tại và lịch sự kiện Giờ Vàng');

export async function execute(ctx, interaction) {
  await interaction.reply(buildWeatherView(ctx));
}
