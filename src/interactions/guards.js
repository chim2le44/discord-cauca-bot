import { PermissionFlagsBits } from 'discord.js';
import { guildStateKey } from '../db/repositories.js';

export function getAllowedChannels(repo, guildId = '') {
  const allowed = repo.getJsonState(guildStateKey(guildId, 'allowed_channels'), []);
  return Array.isArray(allowed) ? allowed : [];
}

export function isChannelAllowed(repo, channelId, guildId = '') {
  const allowed = getAllowedChannels(repo, guildId);
  if (allowed.length === 0) return true;
  return allowed.includes(channelId);
}

export function canUsePrefixInChannel(message) {
  if (!message?.channel?.permissionsFor || !message?.member) return true;
  const perms = message.channel.permissionsFor(message.member);
  if (!perms || typeof perms.has !== 'function') return true;
  return Boolean(perms.has(PermissionFlagsBits.UseApplicationCommands));
}

export async function migrateLegacyAllowedChannels(repo, client) {
  const legacy = repo.getJsonState('allowed_channels', []);
  if (!Array.isArray(legacy) || legacy.length === 0) return 0;

  const byGuild = new Map();
  for (const channelId of legacy) {
    const ch = client?.channels?.cache?.get(channelId)
      || (typeof client?.channels?.fetch === 'function' ? await client.channels.fetch(channelId).catch(() => null) : null);
    if (!ch?.guildId) continue;
    if (!byGuild.has(ch.guildId)) byGuild.set(ch.guildId, []);
    byGuild.get(ch.guildId).push(channelId);
  }

  let migrated = 0;
  for (const [guildId, ids] of byGuild) {
    const current = getAllowedChannels(repo, guildId);
    const merged = [...new Set([...current, ...ids])];
    repo.setJsonState(guildStateKey(guildId, 'allowed_channels'), merged);
    migrated += ids.length;
  }

  repo.setJsonState('allowed_channels', []);
  return migrated;
}

export function extractOwnerId(customId) {
  if (!customId || typeof customId !== 'string') return null;
  const parts = customId.split(':');
  const last = parts[parts.length - 1];
  if (!last || last === 'global') return null;
  return last;
}

export function isAdminMember(member) {
  if (!member?.permissions?.has) return false;
  return Boolean(
    member.permissions.has(PermissionFlagsBits.ManageGuild) ||
    member.permissions.has(PermissionFlagsBits.Administrator)
  );
}

export function isBotOwner(userId, ownerIds) {
  return Boolean(userId && ownerIds && typeof ownerIds.has === 'function' && ownerIds.has(userId));
}
