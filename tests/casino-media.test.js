import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  createAsyncCasinoMediaRenderer,
  createCasinoMediaRenderer,
  defaultCasinoMediaRenderer,
  REVEAL_DURATION_MS
} from '../src/ui/casinoMedia.js';

test('defaultCasinoMediaRenderer loads bundled sprites and renders valid GIF89a & PNG across all TX/BC outcomes', () => {
  assert.equal(defaultCasinoMediaRenderer.isAvailable(), true);

  const cases = [
    { gameType: 'tx', result: { dice: [5, 6, 4], sum: 15, side: 'tai', isTriple: false, jackpotBurst: 0 }, expectCelebration: false },
    { gameType: 'tx', result: { dice: [2, 1, 4], sum: 7, side: 'xiu', isTriple: false, jackpotBurst: 0 }, expectCelebration: false },
    { gameType: 'tx', result: { dice: [3, 3, 3], sum: 9, side: 'xiu', isTriple: true, jackpotBurst: 0 }, expectCelebration: true },
    { gameType: 'tx', result: { dice: [6, 6, 6], sum: 18, side: 'tai', isTriple: true, jackpotBurst: 180_000 }, expectCelebration: true },
    { gameType: 'bc', result: { faces: ['bau', 'cua', 'tom'] }, expectCelebration: false },
    { gameType: 'bc', result: { faces: ['ca', 'ca', 'nai'] }, expectCelebration: false },
    { gameType: 'bc', result: { faces: ['ga', 'ga', 'ga'] }, expectCelebration: true }
  ];

  for (const c of cases) {
    const rev = defaultCasinoMediaRenderer.renderReveal({ gameType: c.gameType, result: c.result });
    assert.ok(rev && Buffer.isBuffer(rev.buffer));
    assert.equal(rev.name, 'reveal.gif');
    assert.equal(rev.buffer.subarray(0, 6).toString('ascii'), 'GIF89a');
    assert.equal(rev.buffer.includes('NETSCAPE2.0'), false, 'reveal.gif must omit NETSCAPE2.0 so it plays once');
    assert.equal(rev.buffer.readUInt16LE(6), 400, 'reveal.gif width should be 400');
    assert.equal(rev.buffer.readUInt16LE(8), 250, 'reveal.gif height should be 250');
    assert.ok(rev.buffer.length < 2000 * 1024, `reveal.gif too large: ${rev.buffer.length} bytes`);

    const settled = defaultCasinoMediaRenderer.renderSettled({ gameType: c.gameType, result: c.result });
    assert.ok(settled && Buffer.isBuffer(settled.buffer));
    if (c.expectCelebration) {
      assert.equal(settled.name, 'celebration.gif');
      assert.equal(settled.buffer.subarray(0, 6).toString('ascii'), 'GIF89a');
      assert.equal(settled.buffer.includes('NETSCAPE2.0'), true, 'celebration.gif must loop infinitely');
    } else {
      assert.equal(settled.name, 'result.png');
      assert.deepEqual([...settled.buffer.subarray(0, 4)], [137, 80, 78, 71]);
    }
  }
});

test('createCasinoMediaRenderer degrades safely to null when assets directory is missing', () => {
  const missing = createCasinoMediaRenderer({ assetsDir: path.resolve('assets/nonexistent-dir') });
  assert.equal(missing.isAvailable(), false);
  assert.equal(missing.renderReveal({ gameType: 'tx', result: { dice: [1, 2, 3] } }), null);
  assert.equal(missing.renderSettled({ gameType: 'bc', result: { faces: ['bau', 'cua', 'tom'] } }), null);
});

test('async worker renderer renders reveal & settled off-thread and handles errors/missing assets cleanly', async () => {
  assert.ok(REVEAL_DURATION_MS >= 6000 && REVEAL_DURATION_MS <= 7200);

  const asyncRenderer = createAsyncCasinoMediaRenderer();
  try {
    const rev = await asyncRenderer.renderRevealAsync({
      gameType: 'tx',
      result: { dice: [6, 6, 6], sum: 18, side: 'tai', isTriple: true, jackpotBurst: 100_000 }
    });
    assert.ok(rev && Buffer.isBuffer(rev.buffer));
    assert.equal(rev.name, 'reveal.gif');
    assert.equal(rev.buffer.readUInt16LE(6), 400);
    assert.equal(rev.buffer.readUInt16LE(8), 250);
    assert.ok(rev.buffer.length < 2000 * 1024);

    const set = await asyncRenderer.renderSettledAsync({
      gameType: 'bc',
      result: { faces: ['bau', 'cua', 'tom'] }
    });
    assert.ok(set && Buffer.isBuffer(set.buffer));
    assert.equal(set.name, 'result.png');
  } finally {
    await asyncRenderer.terminate();
  }

  const missingAsync = createAsyncCasinoMediaRenderer({ assetsDir: path.resolve('assets/nonexistent-dir') });
  try {
    assert.equal(await missingAsync.renderRevealAsync({ gameType: 'tx', result: { dice: [1, 2, 3] } }), null);
  } finally {
    await missingAsync.terminate();
  }

  const cappedAsync = createAsyncCasinoMediaRenderer({ maxQueue: 1 });
  try {
    const p1 = cappedAsync.renderRevealAsync({ gameType: 'tx', result: { dice: [1, 2, 3], sum: 6, side: 'xiu', isTriple: false } });
    const p2 = cappedAsync.renderRevealAsync({ gameType: 'tx', result: { dice: [4, 5, 6], sum: 15, side: 'tai', isTriple: false } });
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.ok(r1 && Buffer.isBuffer(r1.buffer));
    assert.equal(r2, null, 'excess queued task beyond maxQueue should return null immediately');
  } finally {
    await cappedAsync.terminate();
  }
});
