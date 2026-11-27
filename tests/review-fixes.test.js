import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase, backupDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { createBossManager } from '../src/game/boss.js';
import { spawnBossAndSend } from '../src/commands/slash/admin.js';
import { buildAquariumView } from '../src/interactions/views.js';
import { rotateWeatherIfDue, getWeatherState } from '../src/game/weather.js';

test('listAquariumCandidates and buildAquariumView prioritize highest-price fish over newer low-price fish', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  const mythicId = repo.addFish('u1', { fishId: 'hai_long_than_thoai', rarity: 'mythic', weight: 200, price: 12000, isGiant: false, locked: true });
  for (let i = 0; i < 30; i += 1) {
    repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.3, price: 20, isGiant: false, locked: false });
  }

  const candidates = repo.listAquariumCandidates('u1', 25);
  assert.equal(candidates[0].id, mythicId);
  const view = buildAquariumView({ db, repo }, 'u1', 'Minh');
  const addMenu = view.components.find((row) => row.components[0].data.custom_id.startsWith('aq:add:'));
  assert.equal(addMenu.components[0].options[0].data.value, String(mythicId));
  db.close();
});

test('spawnBossAndSend clears activeBoss if channel send fails', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const bossManager = createBossManager({ db, repo });

  const res = await spawnBossAndSend({
    bossManager,
    bossId: 'boss_megalodon',
    channel: { id: 'ch_broken', send: async () => { throw new Error('Missing Permissions'); } }
  });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'send_failed');
  assert.equal(bossManager.getActiveBoss(), null);
  db.close();
});

test('backupDatabase falls back to VACUUM INTO when backupFn is unavailable and startup weather rotates when expired', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cauca-vac-'));
  const db = initDatabase(path.join(tmpDir, 'cauca.db'));
  const repo = createRepositories(db);

  // Fresh DB rotates immediately on startup call
  const rFresh = rotateWeatherIfDue(repo, 1_700_000_000_000, () => 0.1);
  assert.equal(rFresh.changed, true);
  assert.ok(getWeatherState(repo, 1_700_000_000_000).nextChangeAt > 1_700_000_000_000);

  const dest = await backupDatabase(db, path.join(tmpDir, 'backups'), new Date('2026-11-27T04:00:00+07:00'), null);
  assert.ok(fs.existsSync(dest));
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
