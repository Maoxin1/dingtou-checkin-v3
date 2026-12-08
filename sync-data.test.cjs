const assert = require('node:assert/strict');
const test = require('node:test');
const D = require('./state.js');
const { project, merge } = require('./sync-data.js');

test('merges first-time records and keeps avatar data off the server', () => {
  const local = D.createState();
  const other = D.createState();
  local.avatar = 'device-only';
  local.days['2026-12-07'] = { core: true, bonus: [false, false], note: '手机' };
  other.days['2026-12-08'] = { core: true, bonus: [false, false], note: '电脑' };
  const result = merge(project(local), project(other), null, assert.fail);
  assert.deepEqual(Object.keys(result.days), ['2026-12-07', '2026-12-08']);
  assert.equal(Object.hasOwn(result, 'avatar'), false);
});

test('independent edits on the same date survive in both devices', () => {
  const base = D.createState();
  const date = '2026-12-08';
  base.days[date] = D.blankDay();
  const local = structuredClone(base);
  const other = structuredClone(base);
  local.days[date].core = true;
  other.days[date].note = '启发';
  const result = merge(project(local), project(other), project(base), assert.fail);
  assert.deepEqual(result.days[date], { core: true, bonus: [false, false], note: '启发' });
});

test('different notes for the same day require a choice', () => {
  const local = D.createState();
  const other = D.createState();
  const date = '2026-12-08';
  local.days[date] = { ...D.blankDay(), note: '手机' };
  other.days[date] = { ...D.blankDay(), note: '电脑' };
  const result = merge(project(local), project(other), null, label => {
    assert.equal(label, '2026-12-08 启发');
    return false;
  });
  assert.equal(result.days[date].note, '电脑');
});
