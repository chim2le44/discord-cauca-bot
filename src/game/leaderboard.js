const ORDER_BY_METRIC = {
  coins: 'coins DESC, level DESC',
  level: 'level DESC, xp DESC, coins DESC',
  total_caught: 'total_caught DESC, level DESC',
  heaviest_catch: 'heaviest_catch_kg DESC, total_caught DESC'
};

export function getLeaderboard(db, metric = 'coins', limit = 10) {
  if (metric === 'arena_elo') {
    return db.prepare(`
      SELECT a.user_id, a.elo, a.pvp_wins, a.pvp_losses, a.best_streak, u.active_title
      FROM arena_stats a
      JOIN users u ON u.user_id = a.user_id
      WHERE (a.pvp_wins + a.pvp_losses) > 0
      ORDER BY a.elo DESC, a.pvp_wins DESC
      LIMIT ?
    `).all(limit);
  }
  const orderSql = ORDER_BY_METRIC[metric] || ORDER_BY_METRIC.coins;
  return db.prepare(`
    SELECT user_id, coins, level, xp, total_caught, heaviest_catch_kg, heaviest_catch_fish_id, active_title
    FROM users
    ORDER BY ${orderSql}
    LIMIT ?
  `).all(limit);
}
