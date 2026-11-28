import { SlashCommandBuilder } from 'discord.js';
import { ARENA_MAX_BET } from '../../game/arena.js';
import { executePvpChallengeFlow } from '../../interactions/petViews.js';

export const data = new SlashCommandBuilder()
  .setName('dau')
  .setDescription('Thách đấu Pet 1v1 PvP với người chơi khác trong kênh')
  .addUserOption((opt) => opt.setName('nguoi_choi').setDescription('Đối thủ muốn thách đấu').setRequired(true))
  .addIntegerOption((opt) =>
    opt
      .setName('cuoc')
      .setDescription(`Số xu cược (0 - ${ARENA_MAX_BET.toLocaleString('en-US')}, mặc định 0)`)
      .setMinValue(0)
      .setMaxValue(ARENA_MAX_BET)
      .setRequired(false)
  );

export async function execute(ctx, interaction) {
  const opponentUser = interaction.options.getUser('nguoi_choi', true);
  const bet = interaction.options.getInteger('cuoc') ?? 0;
  return executePvpChallengeFlow(ctx, {
    challengerId: interaction.user.id,
    challengerName: interaction.member?.displayName || interaction.user.username,
    opponentUser,
    bet,
    channelId: interaction.channelId || '',
    guildId: interaction.guildId || '',
    sendFn: async (payload) => {
      if (payload.files?.length > 0 && typeof interaction.deferReply === 'function') {
        await interaction.deferReply();
        return interaction.editReply(payload);
      }
      return interaction.reply(payload);
    }
  });
}
