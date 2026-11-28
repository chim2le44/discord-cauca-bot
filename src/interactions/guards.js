import { PermissionFlagsBits } from 'discord.js';
import { guildStateKey } from '../db/repositories.js';

const channelNoticeCooldowns = new Map();
const NOTICE_THROTTLE_MS = 10_000;

export function getAllowedChannels(repo, guildId = '') {
  const allowed = repo.getJsonState(guildStateKey(guildId, 'allowed_channels'), []);
  return Array.isArray(allowed) ? allowed : [];
}

export function isChannelAllowed(repo, channelId, guildId = '') {
  const allowed = getAllowedChannels(repo, guildId);
  if (allowed.length === 0) return true;
  return allowed.includes(channelId);
}

export function shouldSendChannelNotice(channelId, nowMs = Date.now()) {
  const last = channelNoticeCooldowns.get(channelId) || 0;
  if (nowMs - last < NOTICE_THROTTLE_MS) return false;
  channelNoticeCooldowns.set(channelId, nowMs);
  if (channelNoticeCooldowns.size > 500) {
    for (const [k, ts] of channelNoticeCooldowns) {
      if (nowMs - ts >= NOTICE_THROTTLE_MS) channelNoticeCooldowns.delete(k);
    }
  }
  return true;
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
