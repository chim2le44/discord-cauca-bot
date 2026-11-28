import { MessageFlags } from 'discord.js';
import * as fish from './fish.js';
import * as hoso from './hoso.js';
import * as afk from './afk.js';
import * as pet from './pet.js';
import * as dau from './dau.js';
import * as admin from './admin.js';
import { getAllowedChannels, isChannelAllowed } from '../../interactions/guards.js';

const MODULES = [fish, hoso, afk, pet, dau, admin];

export const SLASH_COMMANDS = MODULES.map((m) => m.data.toJSON());
const HANDLERS = new Map(MODULES.map((m) => [m.data.name, m.execute]));

export async function handleSlashCommand(ctx, interaction) {
  const handler = HANDLERS.get(interaction.commandName);
  if (!handler) return;

  const guildId = interaction.guildId || '';
  if (interaction.commandName !== 'admin' && !isChannelAllowed(ctx.repo, interaction.channelId, guildId)) {
    const allowed = getAllowedChannels(ctx.repo, guildId);
    const list = allowed.map((id) => `<#${id}>`).join(', ');
    return interaction.reply({
      content: `🚫 Kênh này không phải kênh câu cá. Vui lòng dùng lệnh tại: ${list}`,
      flags: MessageFlags.Ephemeral
    });
  }

  return handler(ctx, interaction);
}
