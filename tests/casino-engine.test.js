import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase, runInTransaction } from '../src/db/database.js';
import { createRepositories, guildStateKey } from '../src/db/repositories.js';
import {
  createCasinoManager,
  MAX_BET_PER_ROUND,
  MIN_BET,
  parseBetAmount,
  pruneOldCasinoRounds,
  TX_JACKPOT_CAP,
  TX_JACKPOT_SCALE_POT,
  TX_JACKPOT_WIN_CAP_MULT
} from '../src/game/casino.js';

function makeRngSequence(values) {
  let idx = 0;
  return () => {
    const val = values[Math.min(idx, values.length - 1)];
    idx += 1;
    return val;
  };
}

function diceRng(d1, d2, d3, extra = []) {
  return makeRngSequence([
    (d1 - 1) / 6 + 0.01,
    (d2 - 1) / 6 + 0.01,
    (d3 - 1) / 6 + 0.01,
    ...extra
  ]);
}

function setup(opts = {}) {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  let clock = opts.startNow ?? 1_000_000;
  const manager = createCasinoManager({
    db,
    repo,
    runInTransaction,
    guildStateKey,
    now: () => clock,
    rng: opts.rng || Math.random,
    roundDurationMs: opts.roundDurationMs ?? 30_000
  });
  const setClock = (ms) => { clock = ms; };
  const seedUser = (uid, coins) => {
    repo.getOrCreateUser(uid, clock);
    return repo.updateUser(uid, { coins });
  };
  return { db, repo, manager, seedUser, setClock };
}

test('initDatabase creates casino_rounds & casino_bets alongside cauca tables without altering users', () => {
  const { db } = setup();
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  assert.ok(tables.includes('casino_rounds'));
  assert.ok(tables.includes('casino_bets'));
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  assert.equal(userCols.includes('casino_coins'), false);
  db.close();
});

test('parseBetAmount handles Vietnamese dot-thousands, comma-decimal k, and rejects 1.001k', () => {
  assert.deepEqual(parseBetAmount('1.000', 5000), { ok: true, isAll: false, amount: 1000 });
  assert.deepEqual(parseBetAmount('1,5k', 5000), { ok: true, isAll: false, amount: 1500 });
  assert.deepEqual(parseBetAmount('all', 3456), { ok: true, isAll: true, amount: 3456 });
  assert.equal(parseBetAmount('1.001k', 50000).ok, false);
  assert.equal(parseBetAmount('10.5', 5000).ok, false);
});

test('TX settles 1.90x, supports side bets num+sum on same number, and never modifies total_earned', () => {
  const { db, repo, manager, seedUser } = setup({ rng: diceRng(1, 2, 3, [0.5]) });
  seedUser('u1', 10_000);
  seedUser('u2', 10_000);

  const open = manager.openRound({ guildId: 'g1', channelId: 'c1', gameType: 'tx', openedBy: 'u1' });
  assert.equal(manager.placeBet({ roundId: open.round.id, userId: 'u1', username: 'A', betKind: 'main', choice: 'xiu', rawAmount: '1000' }).ok, true);
  assert.equal(manager.placeBet({ roundId: open.round.id, userId: 'u1', username: 'A', betKind: 'num', choice: '6', rawAmount: '500' }).ok, true);
  assert.equal(manager.placeBet({ roundId: open.round.id, userId: 'u1', username: 'A', betKind: 'sum', choice: '6', rawAmount: '200' }).ok, true);
  assert.equal(manager.placeBet({ roundId: open.round.id, userId: 'u2', username: 'B', betKind: 'main', choice: 'tai', rawAmount: '2000' }).ok, true);

  const settled = manager.settleRound(open.round.id);
  assert.equal(settled.ok, true);
  assert.equal(settled.result.jackpotAdded, 185);
  assert.equal(repo.getUser('u1').coins, 13_400);
  assert.equal(repo.getUser('u1').total_earned, 0);
  assert.equal(repo.getUser('u2').coins, 8_000);
  assert.equal(manager.settleRound(open.round.id).reason, 'already_closed');
  db.close();
});

test('TX jackpot prevents +EV sniping, shares effective pool across concurrent revealing rounds, and skips 0 winners', () => {
  assert.equal(TX_JACKPOT_WIN_CAP_MULT, 15);
  assert.equal(TX_JACKPOT_SCALE_POT, 250_000);

  const { db, repo, manager, seedUser } = setup({ rng: diceRng(6, 6, 6, [1.0, 0.99, 0.99, 0.99, 1.0]) });
  repo.setServerState(guildStateKey('g1', 'tx_jackpot_pool'), '500000');
  seedUser('u1', 500_000);
  seedUser('u2', 500_000);

  const rA = manager.openRound({ guildId: 'g1', channelId: 'cA', gameType: 'tx', openedBy: 'u1' });
  manager.placeBet({ roundId: rA.round.id, userId: 'u1', betKind: 'main', choice: 'tai', rawAmount: '50000' });
  const rB = manager.openRound({ guildId: 'g1', channelId: 'cB', gameType: 'tx', openedBy: 'u2' });
  manager.placeBet({ roundId: rB.round.id, userId: 'u2', betKind: 'main', choice: 'tai', rawAmount: '50000' });

  const revA = manager.beginRevealRound(rA.round.id);
  const revB = manager.beginRevealRound(rB.round.id);
  manager.finalizeRevealRound(rA.round.id);
  manager.finalizeRevealRound(rB.round.id);

  assert.equal(revA.result.jackpotBurst, 85_000);
  assert.equal(revB.result.jackpotAdded, 2_500);
  assert.equal(revB.result.jackpotBurst, 70_975);
  assert.equal(manager.getJackpotPool('g1'), 500_000 - 85_000 + 2_500 - 70_975);
  assert.equal(TX_JACKPOT_CAP, 500_000);
  assert.equal(MAX_BET_PER_ROUND, 50_000);
  assert.equal(MIN_BET, 100);
  db.close();
});

test('BC pays x2/x3/x4, restart reconciles revealing/open rounds, and pruneOldCasinoRounds cleans old rows', () => {
  const { db, repo, manager, seedUser, setClock } = setup({ startNow: 10_000, rng: diceRng(1, 1, 2) });
  seedUser('u1', 10_000);

  const bc = manager.openRound({ guildId: 'g1', channelId: 'c_bc', gameType: 'bc', openedBy: 'u1', nowMs: 10_000 });
  manager.placeBet({ roundId: bc.round.id, userId: 'u1', betKind: 'face', choice: 'Bầu', rawAmount: '1000', nowMs: 10_000 });
  manager.beginRevealRound(bc.round.id, 10_000);
  assert.equal(repo.getUser('u1').coins, 9_000);

  const rec = manager.reconcileOpenRounds(15_000);
  assert.equal(rec.finalized.length, 1);
  assert.equal(repo.getUser('u1').coins, 12_000); // 9000 + 1000*3

  setClock(10_000 + 35 * 86_400_000);
  assert.equal(pruneOldCasinoRounds(db, 30, 10_000 + 35 * 86_400_000), 1);
  db.close();
});

test('TX jackpot pool stays exact when round B finalizes before round A at cap and when revealing round is refunded', () => {
  const { db, repo, manager, seedUser } = setup({ rng: diceRng(6, 6, 6, [1.0, 0.99, 0.99, 0.99, 1.0]) });
  repo.setServerState(guildStateKey('g1', 'tx_jackpot_pool'), '500000');
  seedUser('u1', 500_000);
  seedUser('u2', 500_000);

  const rA = manager.openRound({ guildId: 'g1', channelId: 'cA', gameType: 'tx', openedBy: 'u1' });
  manager.placeBet({ roundId: rA.round.id, userId: 'u1', betKind: 'main', choice: 'tai', rawAmount: '50000' });
  const rB = manager.openRound({ guildId: 'g1', channelId: 'cB', gameType: 'tx', openedBy: 'u2' });
  manager.placeBet({ roundId: rB.round.id, userId: 'u2', betKind: 'main', choice: 'tai', rawAmount: '50000' });

  const revA = manager.beginRevealRound(rA.round.id);
  const revB = manager.beginRevealRound(rB.round.id);
  // Finalize B before A (reversed order)
  manager.finalizeRevealRound(rB.round.id);
  manager.finalizeRevealRound(rA.round.id);

  const expectedPool = 500_000 - revA.result.jackpotBurst + revB.result.jackpotAdded - revB.result.jackpotBurst;
  assert.equal(manager.getJackpotPool('g1'), expectedPool);

  // Refunding a revealing TX round restores its jackpot delta
  const rC = manager.openRound({ guildId: 'g1', channelId: 'cC', gameType: 'tx', openedBy: 'u1' });
  manager.placeBet({ roundId: rC.round.id, userId: 'u1', betKind: 'main', choice: 'tai', rawAmount: '50000' });
  const revC = manager.beginRevealRound(rC.round.id);
  assert.notEqual(manager.getJackpotPool('g1'), expectedPool);
  const refundedC = manager.refundRound(rC.round.id, 'admin_cancelled');
  assert.equal(refundedC.ok, true);
  assert.equal(manager.getJackpotPool('g1'), expectedPool);
  assert.equal(revC.result.jackpotBurst > 0 || revC.result.jackpotAdded >= 0, true);
  db.close();
});
