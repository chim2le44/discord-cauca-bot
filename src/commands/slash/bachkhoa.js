import { SlashCommandBuilder } from 'discord.js';
import { ZONES } from '../../data/zones.js';
import { buildDexView } from '../../interactions/views.js';

export const data = new SlashCommandBuilder()
  .setName('bachkhoa')
  .setDescription('Xem Bách khoa các loài cá và kỷ lục cân nặng')
  .addStringOption((opt) =>
    opt
      .setName('khu_vuc')
      .setDescription('Chọn khu vực muốn tra cứu')
      .setRequired(false)
      .addChoices(...ZONES.map((z) => ({ name: `${z.emoji} ${z.name}`, value: z.id })))
  );

export async function execute(ctx, interaction) {
  const zoneId = interaction.options.getString('khu_vuc');
  const view = buildDexView(ctx, interaction.user.id, interaction.member?.displayName || interaction.user.username, zoneId);
  await interaction.reply(view);
}
