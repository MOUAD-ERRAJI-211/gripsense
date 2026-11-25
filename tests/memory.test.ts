import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal in-memory localStorage for node.
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Pick<Storage, 'getItem' | 'setItem'> }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};
const m = await import('../src/ai/memory.ts');
beforeEach(() => store.clear());

test('usage log: add, update, format', () => {
  const e = m.addUsage({ source: 'camera', object: 'pen', description: 'thin plastic pen', localGrip: 'PINCH', localConfidence: 0.7 });
  m.updateUsage(e.id, { brainGrip: 'TRIPOD', finalGrip: 'TRIPOD', how: 'brain' });
  assert.match(m.formatUsageLine(m.loadUsage()[0]), /camera \| object: pen \(thin plastic pen\) \| local: PINCH \| brain: TRIPOD \| final: TRIPOD \(brain\)/);
});
test('manual grip soon after an AI choice = correction (once)', () => {
  const e = m.addUsage({ source: 'camera', object: 'pen', localGrip: 'PINCH' });
  m.updateUsage(e.id, { finalGrip: 'PINCH', how: 'auto' });
  assert.equal(m.noteManualGrip('PINCH'), null, 'same grip is not a correction');
  assert.equal(m.noteManualGrip('TRIPOD')?.how, 'correction');
  assert.equal(m.noteManualGrip('POWER'), null, 'only the first manual change counts');
  assert.equal(m.loadUsage()[0].finalGrip, 'TRIPOD');
});
test('manual grip long after = no correction', () => {
  m.addUsage({ source: 'camera', object: 'pen', localGrip: 'PINCH' });
  assert.equal(m.noteManualGrip('TRIPOD', Date.now() + m.CORRECTION_WINDOW_MS + 1), null);
});
test('stats + last week', () => {
  const a = m.addUsage({ source: 'camera', object: 'Pen', localGrip: 'PINCH' });
  m.updateUsage(a.id, { finalGrip: 'TRIPOD', how: 'correction' });
  const b = m.addUsage({ source: 'camera', object: 'pen', localGrip: 'TRIPOD' });
  m.updateUsage(b.id, { how: 'rejected' });
  m.addUsage({ source: 'voice', phrase: 'fist', localGrip: 'POWER' });
  const s = m.usageStats(m.lastWeek(m.loadUsage()));
  assert.equal(s.total, 3);
  assert.equal(s.corrections, 1);
  assert.equal(s.rejected, 1);
  assert.equal(s.byFinalGrip.TRIPOD, 1);
  assert.equal(s.byFinalGrip.POWER, 1);
  assert.deepEqual(s.topObjects[0], ['pen', 2]);
  assert.equal(m.lastWeek(m.loadUsage(), Date.now() + 8 * 24 * 3600e3).length, 0);
});
test('rules: delete remembers the rejection', () => {
  m.saveRules(['Prefer TRIPOD for pens', 'Use KEY for keys']);
  m.deleteRule('Use KEY for keys');
  assert.deepEqual(m.loadRules(), ['Prefer TRIPOD for pens']);
  assert.deepEqual(m.loadRejectedRules(), ['Use KEY for keys']);
});
test('auto-learn at most daily and only with >= 5 new entries', () => {
  const day = 24 * 3600e3;
  assert.equal(m.shouldAutoLearn(10 * day, 4, { t: 0, count: 0 }), false);
  assert.equal(m.shouldAutoLearn(10 * day, 5, { t: 0, count: 0 }), true);
  assert.equal(m.shouldAutoLearn(10 * day, 50, { t: 10 * day - 1000, count: 0 }), false);
  assert.equal(m.shouldAutoLearn(10 * day, 12, { t: 0, count: 10 }), false);
});
