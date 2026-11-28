import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnv } from '../src/config/env.js';
import { initDatabase, runInTransaction, backupDatabase, pruneOldBackups } from '../src/db/database.js';

test('loadEnv throws friendly Vietnamese error when token missing and allows omitting GUILD_ID', () => {
  assert.throws(
    () => loadEnv({}),
    (err) => err.message.includes('DISCORD_TOKEN') && err.message.includes('.env')
  );
  const cfg = loadEnv({ DISCORD_TOKEN: 'test_tok', OWNER_IDS: '111, 222' });
  assert.equal(cfg.discordToken, 'test_tok');
  assert.equal(cfg.guildId, '');
  assert.equal(cfg.dbPath, 'data/cauca.db');
  assert.deepEqual(cfg.ownerIds, ['111', '222']);
  assert.deepEqual(loadEnv({ DISCORD_TOKEN: 't' }).ownerIds, []);
});

test('initDatabase creates all 10 tables with WAL and foreign keys enabled', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cauca-db-'));
  const dbPath = path.join(tmpDir, 'cauca.db');
  const db = initDatabase(dbPath);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  for (const name of [
    'users', 'inventory_fish', 'user_items', 'user_buffs',
    'user_dex', 'user_titles', 'user_quests', 'server_state', 'admin_logs', 'user_afk'
  ]) {
    assert.ok(tables.includes(name), `missing table ${name}`);
  }
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  assert.equal(db.prepare('PRAGMA synchronous').get().synchronous, 1);
  assert.equal(db.prepare('PRAGMA journal_size_limit').get().journal_size_limit, 8388608);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(fs.existsSync(path.resolve('index.js')), true);
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('runInTransaction rolls back on error and backupDatabase creates & prunes backups', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cauca-bk-'));
  const db = initDatabase(path.join(tmpDir, 'cauca.db'));
  assert.throws(() => {
    runInTransaction(db, () => {
      db.prepare("INSERT INTO server_state(key, value) VALUES ('k1', 'v1')").run();
      throw new Error('boom');
    });
  });
  assert.equal(db.prepare("SELECT value FROM server_state WHERE key='k1'").get(), undefined);

  const backupDir = path.join(tmpDir, 'backups');
  const oldFile = path.join(backupDir, 'cauca-2020-01-01.db');
  fs.mkdirSync(backupDir, { recursive: true });
  fs.writeFileSync(oldFile, 'old');
  const created = await backupDatabase(db, backupDir, new Date('2026-11-27T04:00:00+07:00'));
  assert.ok(fs.existsSync(created));
  const deleted = pruneOldBackups(backupDir, 7, new Date('2026-11-27T04:00:00+07:00'));
  assert.equal(deleted, 1);
  assert.equal(fs.existsSync(oldFile), false);
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
