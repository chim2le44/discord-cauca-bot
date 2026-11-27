import { PermissionFlagsBits } from 'discord.js';

const channelNoticeCooldowns = new Map();
const NOTICE_THROTTLE_MS = 10_000;

export function isChannelAllowed(repo, channelId) {
  const allowed = repo.getJsonState('allowed_channels', []);
  if (!Array.isArray(allowed) || allowed.length === 0) return true;
  return allowed.includes(channelId);
}

export function shouldSendChannelNotice(channelId, nowMs = Date.now()) {
  const last = channelNoticeCooldowns.get(channelId) || 0;
  if (nowMs - last < NOTICE_THROTTLE_MS) return false;
  channelNoticeCooldowns.set(channelId, nowMs);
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
