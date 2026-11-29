import { CHESTS, ITEM_MAP, RODS } from '../data/items.js';
import { ZONES } from '../data/zones.js';
import { formatCoins } from '../ui/theme.js';
import { getVnDateString } from './weather.js';

function parseUnlockedZones(user) {
  try {
    const arr = JSON.parse(user?.unlocked_zones || '["ao_lang"]');
    return Array.isArray(arr) ? arr : ['ao_lang'];
  } catch {
    return ['ao_lang'];
  }
}

function getNextUnlockableZone(user) {
  const unlocked = new Set(parseUnlockedZones(user));
  return ZONES.find((z) => !unlocked.has(z.id) && user.level >= z.minLevel && user.coins >= z.unlockCost) || null;
}

function getNextAffordableRod(user, ownedSet) {
  const currentRod = ITEM_MAP[user.equipped_rod] || RODS[0];
  return RODS.find(
    (r) => r.tier > currentRod.tier && r.price > 0 && !ownedSet.has(r.id) && user.coins >= r.price
  ) || null;
}

function countClaimableQuests(db, userId, todayVn) {
  const row = db.prepare(`
    SELECT COUNT(*) AS cnt FROM user_quests
    WHERE user_id = ? AND quest_date = ? AND claimed = 0 AND progress >= target
  `).get(userId, todayVn);
  return row ? row.cnt : 0;
}

/**
 * Trả về tối đa 1 dòng gợi ý ưu tiên cao nhất cho màn hình /fish (chỉ đọc).
 */
export function getDashboardHint({ db, repo, userId, user, bagCount, nowMs = Date.now() }) {
  if (!user || user.total_caught === 0) {
    return '👋 Tân thủ: tặng sẵn 200 xu & 5 🐛 Giun Đất — bấm Quăng cần để bắt đầu!';
  }

  if (bagCount >= user.bag_capacity || (user.bag_capacity - bagCount <= 5)) {
    return `🎒 Giỏ cá sắp đầy (${bagCount}/${user.bag_capacity}) — bấm Bán cá hoặc nâng giỏ trong Cửa hàng!`;
  }

  const todayVn = getVnDateString(new Date(nowMs));
  const claimableQuests = countClaimableQuests(db, userId, todayVn);
  const needsNewbieDaily = user.level <= 3 && user.last_daily_date !== todayVn;
  if (claimableQuests > 0 || needsNewbieDaily) {
    return '🎁 Bạn có quà Điểm danh / Nhiệm vụ sẵn sàng — mở Hồ sơ → Nhiệm vụ để nhận!';
  }

  const nextZone = getNextUnlockableZone(user);
  if (nextZone) {
    return `🗺️ Đủ điều kiện mở khu mới ${nextZone.emoji} ${nextZone.name} — vào Hồ sơ → Khu vực!`;
  }

  if (user.level <= 10 || user.equipped_rod === 'rod_bamboo') {
    const ownedSet = new Set(repo.listUserItems(userId).map((i) => i.item_id));
    const nextRod = getNextAffordableRod(user, ownedSet);
    if (nextRod) {
      return `🎣 Đủ xu nâng cấp ${nextRod.emoji} ${nextRod.name} — vào Hồ sơ → Cửa hàng!`;
    }
  }

  const unlocked = parseUnlockedZones(user);
  if (user.level < 4 && !unlocked.includes('song_lon')) {
    return '🧭 Mục tiêu tiếp: Đạt Cấp 4 & 1,500 xu để mở khóa 🏞️ Sông Lớn';
  }

  return null;
}

/**
 * Tổng hợp các mục nhắc việc gọn trên /hoso (chỉ đọc, không tự tạo dòng DB).
 */
export function getProfileReminders({ db, repo, userId, user, aquariumSummary, nowMs = Date.now() }) {
  const items = [];
  let pendingQuestOrDailyCount = 0;
  const todayVn = getVnDateString(new Date(nowMs));

  if (user.last_daily_date !== todayVn) {
    items.push('📅 Chưa điểm danh hôm nay');
    pendingQuestOrDailyCount += 1;
  }

  const claimableQuests = countClaimableQuests(db, userId, todayVn);
  if (claimableQuests > 0) {
    items.push(`🎁 ${claimableQuests} nhiệm vụ chờ nhận`);
    pendingQuestOrDailyCount += claimableQuests;
  }

  const totalChests = CHESTS.reduce((sum, c) => sum + repo.getItemQty(userId, c.id), 0);
  if (totalChests > 0) {
    items.push(`📦 ${totalChests} rương chờ mở`);
  }

  if ((aquariumSummary?.totalClaimable || 0) >= 50) {
    items.push(`🐠 +${formatCoins(aquariumSummary.totalClaimable)} xu Bể cá chờ thu`);
  }

  const nextZone = getNextUnlockableZone(user);
  if (nextZone) {
    items.push(`🗺️ Mở được ${nextZone.name}`);
  }

  return { items, pendingQuestOrDailyCount };
}
