const assert = require('node:assert/strict');
const test = require('node:test');
const D = require('./state.js');

test('local dates follow the device calendar across year and leap-day boundaries', () => {
  assert.equal(D.localDate(new Date(2026, 11, 31, 23, 55)), '2026-12-31');
  assert.equal(D.shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(D.shiftDay('2028-03-01', -1), '2028-02-29');
  const dates = D.windowDates('2027-01-04');
  assert.equal(dates.length, 28);
  assert.equal(dates[0], '2026-12-08');
  assert.equal(dates.at(-1), '2027-01-04');
});

test('same-day edits upsert once and preserve the other fields', () => {
  const state = D.createState();
  const today = '2026-12-31';
  D.putDay(state, today, { bonus: [true, false], note: '启发' }, today);
  assert.equal(D.stats(state, today).done, 0);
  D.putDay(state, today, { core: true }, today);
  D.putDay(state, today, { core: true }, today);
  assert.equal(D.stats(state, today).done, 1);
  assert.equal(D.status(state, today), 'bonus');
  assert.equal(state.days[today].note, '启发');
  assert.equal(D.putDay(state, '2027-01-01', { core: true }, today), false);
  assert.equal(D.putDay(state, '2026-02-30', { core: true }, today), false);
});

test('elapsed misses consume at most two monthly buffers and a backfill refunds one', () => {
  const state = D.createState();
  D.putDay(state, '2026-12-01', { core: true }, '2026-12-01');
  D.settle(state, '2026-12-05');
  assert.deepEqual(Object.keys(state.buffers), ['2026-12-02', '2026-12-03']);
  assert.deepEqual(D.stats(state, '2026-12-05'), { done: 1, streak: 0, used: 2 });
  D.putDay(state, '2026-12-02', { core: true }, '2026-12-05');
  D.putDay(state, '2026-12-04', { core: true }, '2026-12-05');
  assert.equal(D.settle(state, '2026-12-05'), false);
  assert.deepEqual(D.stats(state, '2026-12-05'), { done: 3, streak: 4, used: 1 });
  D.settle(state, '2026-12-06');
  assert.deepEqual(Object.keys(state.buffers), ['2026-12-03', '2026-12-05']);
});

test('the natural month resets the buffer allowance without resetting the streak', () => {
  const state = D.createState();
  const today = '2027-01-03';
  D.putDay(state, '2026-12-29', { core: true }, today);
  D.settle(state, today);
  assert.deepEqual(Object.keys(state.buffers), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(D.stats(state, today), { done: 0, streak: 5, used: 2 });
  D.putDay(state, today, { core: true }, today);
  assert.deepEqual(D.stats(state, today), { done: 1, streak: 6, used: 2 });
  D.putDay(state, '2026-12-31', { core: true }, today);
  assert.equal(D.stats(state, '2026-12-31').used, 1);
  assert.equal(D.stats(state, today).used, 2);
});

test('JSON round trips and rejects invalid dates and over-budget buffers', () => {
  const state = D.createState();
  const today = '2027-01-05';
  D.putDay(state, '2027-01-01', { core: true }, today);
  D.settle(state, today);
  assert.deepEqual(D.readBackup(JSON.stringify(state)), state);
  state.buffers['2027-01-04'] = true;
  assert.throws(() => D.readBackup(JSON.stringify(state)));
  state.days['2027-02-29'] = D.blankDay();
  assert.throws(() => D.readBackup(JSON.stringify(state)));
});
