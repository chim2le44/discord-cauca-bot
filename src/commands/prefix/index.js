import { RARITIES } from '../../data/fish.js';
import { sellFish } from '../../game/economy.js';
import { advanceQuests } from '../../game/quests.js';
import { evaluateAndUnlockTitles } from '../../game/titles.js';
import { canUsePrefixInChannel, isAdminMember, isBotOwner, isChannelAllowed } from '../../interactions/guards.js';
import {
  buildAfkView,
  buildHelpView,
  buildProfileHubView,
  buildSellPromptView,
  executeCastFlow
} from '../../interactions/views.js';
import {
  buildHuntPrepView,
  buildPetHubView,
  executePvpChallengeFlow
} from '../../interactions/petViews.js';
import { formatCoins } from '../../ui/embeds.js';
import { stripEphemeralFlag } from '../../ui/v2.js';

const ALIAS_MAP = {
  f: 'f',
  cau: 'f',
  afk: 'afk',
  ban: 'ban',
  sell: 'ban',
  hoso: 'hoso',
  profile: 'hoso',
  pet: 'pet',
  san: 'san',
  dau: 'dau',
  help: 'help',
  hd: 'help'
};

const RARITY_ALIASES = {
  all: 'all',
  tatca: 'all',
  thuong: 'common',
  common: 'common',
  kha: 'uncommon',
  uncommon: 'uncommon',
  hiem: 'rare',
  rare: 'rare',
  suthi: 'epic',
  epic: 'epic',
  huyenthoai: 'legendary',
  legendary: 'legendary',
  thanthoai: 'mythic',
  mythic: 'mythic'
};

export function parsePrefixCommand(content) {
  if (typeof content !== 'string') return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith('.') || trimmed.length < 2) return null;

  const parts = trimmed.slice(1).trim().split(/\s+/);
  const raw = (parts[0] || '').toLowerCase();
  const cmd = ALIAS_MAP[raw];
  if (!cmd) return null;

  return { cmd, args: parts.slice(1) };
}

export async function handlePrefixMessage(ctx, message) {
  if (!message || message.author?.bot || !message.guild) return false;
  if (await ctx.casinoController?.handlePrefixMessage(message)) return true;
  const parsed = parsePrefixCommand(message.content);
  if (!parsed) return false;

  const guildId = message.guildId || message.guild.id || '';
  if (!isChannelAllowed(ctx.repo, message.channelId, guildId) || !canUsePrefixInChannel(message)) {
    return true;
  }

  const userId = message.author.id;
  const username = message.member?.displayName || message.author.username;
  const sendFn = (payload) => message.reply({
    ...payload,
    ephemeral: undefined,
    flags: stripEphemeralFlag(payload?.flags)
  });

  switch (parsed.cmd) {
    case 'f':
      await executeCastFlow(ctx, { userId, username, guildId, sendFn, channel: message.channel });
      return true;
    case 'afk': {
      const sent = await sendFn(buildAfkView(ctx, userId, username, guildId));
      if (sent?.id && ctx.repo.getAfkSession?.(userId)) {
        ctx.repo.setAfkMessage?.(userId, {
          channelId: message.channelId || '',
          messageId: sent.id,
          displayName: username,
          lastUpdateAt: Date.now()
        });
      }
      return true;
    }
    case 'ban': {
      const arg = (parsed.args[0] || '').toLowerCase();
      if (!arg) {
        await sendFn(buildSellPromptView(ctx, userId, guildId));
        return true;
      }
      const scope = RARITY_ALIASES[arg];
      if (!scope) {
        await sendFn({ content: '⚠️ Cú pháp: `.ban`, `.ban all`, hoặc `.ban <thuong|kha|hiem|suthi|huyenthoai|thanthoai>`.' });
        return true;
      }
      const res = sellFish({ db: ctx.db, repo: ctx.repo, userId, scope, guildId });
      if (res.soldCount === 0) {
        await sendFn({ content: '📦 Không có con cá nào hợp lệ để bán (cá khóa 🔒 và cá trong bể 🐠 được giữ lại).' });
        return true;
      }
      advanceQuests(ctx.db, userId, { type: 'sell', amount: res.totalCoins }, new Date(), ctx.repo);
      evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
      const scopeLabel = scope === 'all' ? 'tất cả cá chưa khóa' : `cá bậc **${RARITIES[scope].name}**`;
      await sendFn({
        content: `💰 Đã bán **${res.soldCount}** ${scopeLabel} thu về **${formatCoins(res.totalCoins)} xu** (hệ số x${res.multiplier}). Số dư: **${formatCoins(res.newBalance)} xu**.`
      });
      return true;
    }
    case 'hoso': {
      const mention = message.mentions?.users?.first();
      if (mention && mention.bot) {
        await sendFn({ content: '🤖 Bot không tham gia câu cá đâu!' });
        return true;
      }
      const target = mention || message.author;
      await sendFn(buildProfileHubView(ctx, target.id, target.globalName || target.username, { interactive: target.id === userId, guildId }));
      return true;
    }
    case 'pet':
      await sendFn(buildPetHubView(ctx, userId, username, guildId));
      return true;
    case 'san':
      await sendFn(buildHuntPrepView(ctx, userId, username, { guildId }));
      return true;
    case 'dau': {
      const mention = message.mentions?.users?.first();
      if (!mention) {
        await sendFn({ content: '⚔️ Cú pháp: `.dau @người_chơi [số_xu]` (tối đa 50,000 xu).' });
        return true;
      }
      const extraArgs = parsed.args.filter((a) => !/^<@!?\d+>$/.test(a));
      if (extraArgs.length > 1 || (extraArgs.length === 1 && !/^\d+$/.test(extraArgs[0]))) {
        await sendFn({ content: '⚠️ Số xu cược không hợp lệ. Cú pháp: `.dau @người_chơi [số_xu]` (số nguyên không âm, tối đa 50,000 xu).' });
        return true;
      }
      const bet = extraArgs.length === 1 ? Number(extraArgs[0]) : 0;
      await executePvpChallengeFlow(ctx, {
        challengerId: userId,
        challengerName: username,
        opponentUser: mention,
        bet,
        channelId: message.channelId || '',
        guildId,
        sendFn
      });
      return true;
    }
    case 'help': {
      if (!isBotOwner(userId, ctx.ownerIds) && ctx.ownerIds?.size === 0 && typeof ctx.resolveOwners === 'function') {
        await ctx.resolveOwners().catch(() => {});
      }
      const isAdmin = isAdminMember(message.member) || isBotOwner(userId, ctx.ownerIds);
      await sendFn(buildHelpView({ isAdmin }));
      return true;
    }
    default:
      return false;
  }
}
