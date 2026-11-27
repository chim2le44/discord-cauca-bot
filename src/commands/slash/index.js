import * as fish from './fish.js';
import * as trangbi from './trangbi.js';
import * as danhhieu from './danhhieu.js';
import * as thoitiet from './thoitiet.js';
import * as hoso from './hoso.js';
import * as bachkhoa from './bachkhoa.js';
import * as admin from './admin.js';
import { isChannelAllowed } from '../../interactions/guards.js';

const MODULES = [fish, trangbi, danhhieu, thoitiet, hoso, bachkhoa, admin];

export const SLASH_COMMANDS = MODULES.map((m) => m.data.toJSON());
const HANDLERS = new Map(MODULES.map((m) => [m.data.name, m.execute]));

export async function handleSlashCommand(ctx, interaction) {
  const handler = HANDLERS.get(interaction.commandName);
  if (!handler) return;

  if (interaction.commandName !== 'admin' && !isChannelAllowed(ctx.repo, interaction.channelId)) {
    const allowed = ctx.repo.getJsonState('allowed_channels', []);
    const list = allowed.map((id) => `<#${id}>`).join(', ');
    return interaction.reply({
      content: `🚫 Kênh này không phải kênh câu cá. Vui lòng dùng lệnh tại: ${list}`,
      ephemeral: true
    });
  }

  return handler(ctx, interaction);
}
