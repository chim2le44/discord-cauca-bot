import { FISH_LIST, FISH_MAP } from '../data/fish.js';
import { TITLES, TITLE_MAP } from '../data/titles.js';

function meetsTitleRule(rule, { user, dexSet, caughtRarities, itemMap }) {
  if (rule.type === 'user_gte') {
    return (user[rule.field] || 0) >= rule.value;
  }
  if (rule.type === 'caught_rarity') {
    return caughtRarities.has(rule.rarity);
  }
  if (rule.type === 'owns_item') {
    return (itemMap.get(rule.itemId) || 0) > 0;
  }
  if (rule.type === 'zone_dex_complete') {
    const zoneFish = FISH_LIST.filter((f) => f.zoneId === rule.zoneId);
    return zoneFish.length > 0 && zoneFish.every((f) => dexSet.has(f.id));
  }
  return false;
}

export function evaluateAndUnlockTitles(db, repo, userId, nowMs = Date.now()) {
  const user = repo.getOrCreateUser(userId, nowMs);
  const ownedSet = new Set(repo.listUserTitles(userId).map((t) => t.title_id));
  const dexRows = repo.listUserDex(userId);
  const dexSet = new Set(dexRows.map((d) => d.fish_id));
  const caughtRarities = new Set(dexRows.map((d) => FISH_MAP[d.fish_id]?.rarity).filter(Boolean));
  const itemMap = new Map(repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));

  const newlyUnlocked = [];
  for (const title of TITLES) {
    if (ownedSet.has(title.id)) continue;
    if (meetsTitleRule(title.rule, { user, dexSet, caughtRarities, itemMap })) {
      if (repo.unlockTitle(userId, title.id, nowMs)) {
        newlyUnlocked.push(title);
      }
    }
  }
  return newlyUnlocked;
}

export function equipTitle(repo, userId, titleId) {
  repo.getOrCreateUser(userId);
  if (!titleId) {
    repo.updateUser(userId, { active_title: '' });
    return { ok: true, title: null };
  }

  const title = TITLE_MAP[titleId];
  if (!title) return { ok: false, reason: 'invalid_title' };

  const unlocked = repo.listUserTitles(userId).some((t) => t.title_id === titleId);
  if (!unlocked) return { ok: false, reason: 'not_unlocked' };

  repo.updateUser(userId, { active_title: titleId });
  return { ok: true, title };
}
