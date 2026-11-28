import { RARITIES } from '../../data/fish.js';
import { ITEM_MAP } from '../../data/items.js';
import { sellFish } from '../../game/economy.js';
import { advanceQuests, claimDaily } from '../../game/quests.js';
import { evaluateAndUnlockTitles } from '../../game/titles.js';
import { getAllowedChannels, isChannelAllowed, shouldSendChannelNotice } from '../../interactions/guards.js';
import {
  buildAfkView,
  buildAquariumView,
  buildBagView,
  buildChestView,
  buildCraftView,
  buildDexView,
  buildHelpView,
  buildLeaderboardView,
  buildProfileHubView,
  buildQuestView,
  buildSellPromptView,
  buildShopView,
  buildZoneView,
  executeCastFlow
} from '../../interactions/views.js';
import { formatCoins } from '../../ui/embeds.js';

const ALIAS_MAP = {
  f: 'f',
  cau: 'f',
  afk: 'afk',
  ban: 'ban',
  sell: 'ban',
  tui: 'tui',
  inv: 'tui',
  shop: 'shop',
  cuahang: 'shop',
  daily: 'daily',
  diemdanh: 'daily',
  nv: 'nv',
  nhiemvu: 'nv',
  beca: 'beca',
  aq: 'beca',
  ruong: 'ruong',
  chest: 'ruong',
  chetao: 'chetao',
  craft: 'chetao',
  khu: 'khu',
  zone: 'khu',
  hoso: 'hoso',
  profile: 'hoso',
  top: 'top',
  bxh: 'top',
  tu: 'tu',
  dex: 'tu',
  bachkhoa: 'tu',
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
  const parsed = parsePrefixCommand(message.content);
  if (!parsed) return false;

  const guildId = message.guildId || message.guild.id || '';
  if (!isChannelAllowed(ctx.repo, message.channelId, guildId)) {
    if (shouldSendChannelNotice(message.channelId)) {
      const allowed = getAllowedChannels(ctx.repo, guildId);
      const list = allowed.map((id) => `<#${id}>`).join(', ');
      const warn = await message.reply(`🚫 Hãy vào kênh câu cá để dùng lệnh nhé: ${list}`).catch(() => null);
      if (warn?.delete) {
        setTimeout(() => warn.delete().catch(() => {}), 5000).unref?.();
      }
    }
    return true;
  }

  const userId = message.author.id;
  const username = message.member?.displayName || message.author.username;
  const sendFn = (payload) => message.reply({ ...payload, ephemeral: undefined, flags: undefined });

  switch (parsed.cmd) {
    case 'f':
      await executeCastFlow(ctx, { userId, username, guildId, sendFn, channel: message.channel });
      return true;
    case 'afk':
      await sendFn(buildAfkView(ctx, userId, username, guildId));
      return true;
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
    case 'tui':
      await sendFn(buildBagView(ctx, userId, username, Number(parsed.args[0]) || 1));
      return true;
    case 'shop':
      await sendFn(buildShopView(ctx, userId, username, 'rod'));
      return true;
    case 'daily': {
      const res = claimDaily({ db: ctx.db, repo: ctx.repo, userId });
      if (!res.ok) {
        const leftMin = Math.max(1, Math.ceil((res.nextResetAt - Date.now()) / 60_000));
        const h = Math.floor(leftMin / 60);
        const m = leftMin % 60;
        await sendFn({ content: `📅 Bạn đã điểm danh hôm nay rồi (chuỗi **${res.streak} ngày**). Quay lại sau **${h} giờ ${m} phút** nữa!` });
        return true;
      }
      evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
      const itemsText = res.reward.items.map((it) => `${ITEM_MAP[it.itemId].emoji} ${ITEM_MAP[it.itemId].name} x${it.quantity}`).join(', ');
      await sendFn({
        content: `📅 **Điểm danh Ngày ${res.dayIndex} thành công!** (Chuỗi **${res.streak} ngày**)\n🎁 Nhận: **+${formatCoins(res.reward.coins)} xu** và ${itemsText}!`
      });
      return true;
    }
    case 'nv':
      await sendFn(buildQuestView(ctx, userId, username));
      return true;
    case 'beca':
      await sendFn(buildAquariumView(ctx, userId, username));
      return true;
    case 'ruong':
      await sendFn(buildChestView(ctx, userId, username));
      return true;
    case 'chetao':
      await sendFn(buildCraftView(ctx, userId, username));
      return true;
    case 'khu':
      await sendFn(buildZoneView(ctx, userId, guildId));
      return true;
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
    case 'top':
      await sendFn(buildLeaderboardView(ctx, userId, 'coins'));
      return true;
    case 'tu':
      await sendFn(buildDexView(ctx, userId, username));
      return true;
    case 'help':
      await sendFn(buildHelpView());
      return true;
    default:
      return false;
  }
}
