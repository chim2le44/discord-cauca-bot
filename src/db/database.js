import fs from 'node:fs';
import path from 'node:path';
import * as sqlite from 'node:sqlite';
import { initCasinoSchema } from '../game/casino.js';

const { DatabaseSync } = sqlite;
const sqliteBackup = typeof sqlite.backup === 'function' ? sqlite.backup : null;

const activeTxDbs = new WeakSet();
let savepointSeq = 0;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  coins INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  current_zone TEXT NOT NULL DEFAULT 'ao_lang',
  unlocked_zones TEXT NOT NULL DEFAULT '["ao_lang"]',
  equipped_rod TEXT NOT NULL DEFAULT 'rod_bamboo',
  equipped_line TEXT NOT NULL DEFAULT 'line_basic',
  equipped_hook TEXT NOT NULL DEFAULT 'hook_iron',
  equipped_bait TEXT NOT NULL DEFAULT 'bait_basic',
  bag_capacity INTEGER NOT NULL DEFAULT 150,
  aquarium_capacity INTEGER NOT NULL DEFAULT 3,
  aquarium_last_claim_at INTEGER NOT NULL DEFAULT 0,
  aquarium_banked_coins INTEGER NOT NULL DEFAULT 0,
  daily_streak INTEGER NOT NULL DEFAULT 0,
  last_daily_date TEXT NOT NULL DEFAULT '',
  active_title TEXT NOT NULL DEFAULT '',
  total_caught INTEGER NOT NULL DEFAULT 0,
  total_earned INTEGER NOT NULL DEFAULT 0,
  heaviest_catch_kg REAL NOT NULL DEFAULT 0,
  heaviest_catch_fish_id TEXT NOT NULL DEFAULT '',
  boss_kills INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_fish (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  fish_id TEXT NOT NULL,
  rarity TEXT NOT NULL,
  weight REAL NOT NULL,
  price INTEGER NOT NULL,
  is_giant INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  in_aquarium INTEGER NOT NULL DEFAULT 0,
  caught_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inventory_user_sell
  ON inventory_fish(user_id, in_aquarium, locked);

CREATE TABLE IF NOT EXISTS user_items (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE IF NOT EXISTS user_buffs (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  buff_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, buff_id)
);

CREATE TABLE IF NOT EXISTS user_dex (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  fish_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  max_weight REAL NOT NULL DEFAULT 0,
  first_caught_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, fish_id)
);

CREATE INDEX IF NOT EXISTS idx_user_dex_fish_weight
  ON user_dex(fish_id, max_weight DESC);

CREATE TABLE IF NOT EXISTS user_titles (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  title_id TEXT NOT NULL,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, title_id)
);

CREATE TABLE IF NOT EXISTS user_quests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  quest_date TEXT NOT NULL,
  quest_type TEXT NOT NULL,
  target_meta TEXT NOT NULL DEFAULT '{}',
  progress INTEGER NOT NULL DEFAULT 0,
  target INTEGER NOT NULL,
  reward_coins INTEGER NOT NULL,
  reward_xp INTEGER NOT NULL,
  claimed INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_quests_user_date
  ON user_quests(user_id, quest_date);

CREATE TABLE IF NOT EXISTS server_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_afk (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  started_at INTEGER NOT NULL,
  zone_id TEXT NOT NULL,
  guild_id TEXT NOT NULL DEFAULT '',
  interval_ms INTEGER NOT NULL DEFAULT 0,
  total_luck INTEGER NOT NULL DEFAULT -1,
  channel_id TEXT NOT NULL DEFAULT '',
  message_id TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  last_update_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_pets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  species_id TEXT NOT NULL,
  nickname TEXT NOT NULL DEFAULT '',
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  stars INTEGER NOT NULL DEFAULT 1,
  iv_hp INTEGER NOT NULL DEFAULT 0,
  iv_atk INTEGER NOT NULL DEFAULT 0,
  iv_def INTEGER NOT NULL DEFAULT 0,
  iv_spd INTEGER NOT NULL DEFAULT 0,
  stamina INTEGER NOT NULL DEFAULT 100,
  stamina_updated_at INTEGER NOT NULL,
  locked INTEGER NOT NULL DEFAULT 0,
  equip_collar TEXT NOT NULL DEFAULT '',
  equip_armor TEXT NOT NULL DEFAULT '',
  equip_crest TEXT NOT NULL DEFAULT '',
  caught_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_pets_user ON user_pets(user_id);

CREATE TABLE IF NOT EXISTS arena_stats (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  elo INTEGER NOT NULL DEFAULT 1000,
  pvp_wins INTEGER NOT NULL DEFAULT 0,
  pvp_losses INTEGER NOT NULL DEFAULT 0,
  pve_wins INTEGER NOT NULL DEFAULT 0,
  win_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  daily_date TEXT NOT NULL DEFAULT '',
  daily_pvp_rewards INTEGER NOT NULL DEFAULT 0,
  daily_pve_rewards INTEGER NOT NULL DEFAULT 0,
  daily_hunts INTEGER NOT NULL DEFAULT 0
);
`;

/**
 * Khởi tạo kết nối SQLite (node:sqlite), bật WAL, khóa ngoại và tạo bảng.
 */
export function initDatabase(dbPath = 'data/cauca.db') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
    db.exec('PRAGMA journal_size_limit = 8388608;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_SQL);
  const afkCols = new Set(db.prepare('PRAGMA table_info(user_afk)').all().map((c) => c.name));
  const afkMigrations = [
    ['interval_ms', 'INTEGER NOT NULL DEFAULT 0'],
    ['total_luck', 'INTEGER NOT NULL DEFAULT -1'],
    ['channel_id', "TEXT NOT NULL DEFAULT ''"],
    ['message_id', "TEXT NOT NULL DEFAULT ''"],
    ['display_name', "TEXT NOT NULL DEFAULT ''"],
    ['last_update_at', 'INTEGER NOT NULL DEFAULT 0']
  ];
  for (const [col, def] of afkMigrations) {
    if (!afkCols.has(col)) {
      db.exec(`ALTER TABLE user_afk ADD COLUMN ${col} ${def}`);
    }
  }
  const userCols = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  const userMigrations = [
    ['active_pet_id', 'INTEGER NOT NULL DEFAULT 0'],
    ['pet_capacity', 'INTEGER NOT NULL DEFAULT 6']
  ];
  for (const [col, def] of userMigrations) {
    if (!userCols.has(col)) {
      db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
    }
  }
  initCasinoSchema(db);
  return db;
}

/**
 * Chạy callback trong giao dịch nguyên tử; hỗ trợ gọi lồng nhau bằng SAVEPOINT.
 */
export function runInTransaction(db, fn) {
  if (activeTxDbs.has(db)) {
    const sp = `sp_${++savepointSeq}`;
    db.exec(`SAVEPOINT ${sp}`);
    try {
      const result = fn();
      db.exec(`RELEASE SAVEPOINT ${sp}`);
      return result;
    } catch (err) {
      db.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
      db.exec(`RELEASE SAVEPOINT ${sp}`);
      throw err;
    }
  }

  db.exec('BEGIN IMMEDIATE');
  activeTxDbs.add(db);
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors when connection is already aborted
    }
    throw err;
  } finally {
    activeTxDbs.delete(db);
  }
}

export function getVnDateString(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

/**
 * Tạo bản sao lưu SQLite an toàn bằng node:sqlite backup() (hoặc VACUUM INTO trên Node 22.13–22.15).
 */
export async function backupDatabase(db, backupDir = 'data/backups', now = new Date(), backupFn = sqliteBackup) {
  fs.mkdirSync(backupDir, { recursive: true });
  const fileName = `cauca-${getVnDateString(now)}.db`;
  const destPath = path.join(backupDir, fileName);
  const tmpPath = path.join(backupDir, `${fileName}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`);

  try {
    if (typeof backupFn === 'function') {
      await backupFn(db, tmpPath);
    } else {
      db.prepare('VACUUM INTO ?').run(tmpPath);
    }
    fs.renameSync(tmpPath, destPath);
    return destPath;
  } catch (err) {
    fs.rmSync(tmpPath, { force: true });
    throw err;
  }
}

/**
 * Khóa tiến trình theo file PID cạnh DB để tránh bật trùng 2 bot dùng cùng dữ liệu.
 */
export function acquireProcessLock(dbPath = 'data/cauca.db') {
  if (!dbPath || dbPath === ':memory:') {
    return { lockPath: null, release: () => {} };
  }

  const dir = path.dirname(dbPath);
  fs.mkdirSync(dir, { recursive: true });
  const lockPath = path.join(dir, '.cauca.lock');

  if (fs.existsSync(lockPath)) {
    const raw = fs.readFileSync(lockPath, 'utf8').trim();
    const existingPid = Number(raw);
    if (Number.isInteger(existingPid) && existingPid > 0 && existingPid !== process.pid && existingPid !== process.ppid) {
      let alive = false;
      try {
        process.kill(existingPid, 0);
        alive = true;
      } catch (err) {
        if (err?.code === 'EPERM') alive = true;
      }
      if (alive && process.platform === 'linux') {
        try {
          const cmdline = fs.readFileSync(`/proc/${existingPid}/cmdline`, 'utf8').replace(/\0/g, ' ').toLowerCase();
          if (!cmdline.includes('node') || !cmdline.includes('index.js')) alive = false;
        } catch {
          // keep alive=true if /proc cmdline cannot be read
        }
      }
      if (alive) {
        throw new Error(
          `Bot đang chạy ở một cửa sổ/tiến trình khác (PID ${existingPid}, khóa: ${lockPath}).\n` +
          'Hãy tắt tiến trình cũ trước khi bật lại để tránh lỗi trả lời trùng trên Discord!'
        );
      }
    }
  }

  fs.writeFileSync(lockPath, String(process.pid), 'utf8');
  return {
    lockPath,
    release: () => {
      try {
        if (fs.existsSync(lockPath) && fs.readFileSync(lockPath, 'utf8').trim() === String(process.pid)) {
          fs.rmSync(lockPath, { force: true });
        }
      } catch {
        // ignore cleanup errors on shutdown
      }
    }
  };
}

/**
 * Xóa các bản ghi nhiệm vụ ngày cũ hơn keepDays ngày để giữ DB gọn nhẹ.
 */
export function pruneOldQuests(db, keepDays = 30, now = new Date()) {
  const cutoffDate = getVnDateString(new Date(now.getTime() - keepDays * 86_400_000));
  const res = db.prepare('DELETE FROM user_quests WHERE quest_date < ?').run(cutoffDate);
  return res.changes;
}

/**
 * Xóa các file sao lưu cũ hơn keepDays ngày dựa trên tên file cauca-YYYY-MM-DD.db.
 */
export function pruneOldBackups(backupDir = 'data/backups', keepDays = 7, now = new Date()) {
  if (!fs.existsSync(backupDir)) return 0;
  const cutoffMs = now.getTime() - keepDays * 24 * 60 * 60 * 1000;
  let removed = 0;

  for (const name of fs.readdirSync(backupDir)) {
    const match = /^cauca-(\d{4}-\d{2}-\d{2})\.db$/.exec(name);
    if (!match) continue;
    const fileTime = Date.parse(`${match[1]}T00:00:00+07:00`);
    if (Number.isFinite(fileTime) && fileTime < cutoffMs) {
      fs.rmSync(path.join(backupDir, name), { force: true });
      removed += 1;
    }
  }
  return removed;
}
