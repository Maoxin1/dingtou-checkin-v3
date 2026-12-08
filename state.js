((root) => {
  'use strict';

  const TARGET = 28;
  const BUFFER_LIMIT = 2;
  const FORMAT = 'bymantou.dingtou';
  const VERSION = 3;
  const THEMES = ['paper', 'mono', 'dark'];
  const blankDay = () => ({ core: false, bonus: [false, false], note: '' });
  const pad = (number) => String(number).padStart(2, '0');
  const monthOf = (date) => date.slice(0, 7);

  function localDate(now = new Date()) {
    return `${String(now.getFullYear()).padStart(4, '0')}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  // Calendar arithmetic on date labels. The label for today always comes from local time.
  function shiftDay(date, days) {
    const calendar = new Date(date + 'T12:00:00Z');
    calendar.setUTCDate(calendar.getUTCDate() + days);
    return calendar.toISOString().slice(0, 10);
  }

  function isDate(date) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(date + 'T12:00:00Z');
    return Number.isFinite(parsed.valueOf()) && shiftDay(date, 0) === date;
  }

  function createState() {
    return {
      format: FORMAT, version: VERSION, theme: 'paper',
      names: ['健脑阅读 · 读一页', '身体定投', '资产定投'],
      days: {}, buffers: {}, through: null
    };
  }

  function putDay(state, date, changes, today) {
    if (!isDate(date) || date > today) return false;
    const entry = { ...(state.days[date] ?? blankDay()), ...changes };
    state.days[date] = entry;
    if (entry.core) delete state.buffers[date];
    return true;
  }

  function status(state, date) {
    const day = state.days[date];
    if (day?.core) return day.bonus.some(Boolean) ? 'bonus' : 'core';
    return state.buffers[date] ? 'buffer' : 'empty';
  }

  function bufferCount(state, month) {
    return Object.keys(state.buffers).filter(date => monthOf(date) === month).length;
  }

  function settle(state, today) {
    const yesterday = shiftDay(today, -1);
    if (state.through && state.through >= yesterday) return false;
    const completed = Object.keys(state.days)
      .filter(date => state.days[date].core && date <= yesterday)
      .sort();
    if (!completed.length) return false;

    // After a break, only a real check-in can restart a streak.
    let date = state.through ? shiftDay(state.through, 1) : completed[0];
    for (; date <= yesterday; date = shiftDay(date, 1)) {
      if (status(state, date) !== 'empty') continue;
      if (status(state, shiftDay(date, -1)) === 'empty') {
        const next = completed.find(done => done > date);
        if (!next) break;
        date = next;
        continue;
      }
      if (bufferCount(state, monthOf(date)) < BUFFER_LIMIT) state.buffers[date] = true;
    }
    // Refunded buffers are available to subsequent days, without rewriting settled gaps.
    state.through = yesterday;
    return true;
  }

  function stats(state, today) {
    const month = monthOf(today);
    const done = Object.entries(state.days)
      .filter(([date, day]) => monthOf(date) === month && date <= today && day.core).length;
    let streak = 0;
    let date = status(state, today) === 'empty' || status(state, today) === 'buffer'
      ? shiftDay(today, -1) : today;
    while (status(state, date) !== 'empty') {
      streak++;
      date = shiftDay(date, -1);
    }
    return { done, streak, used: bufferCount(state, month) };
  }

  function windowDates(end) {
    return Array.from({ length: TARGET }, (_, index) => shiftDay(end, index - TARGET + 1));
  }

  function readBackup(raw) {
    const state = JSON.parse(raw);
    const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
    const validString = (value, length) => typeof value === 'string' && value.length <= length;
    const valid = object(state) && state.format === FORMAT && state.version === VERSION &&
      THEMES.includes(state.theme) && Array.isArray(state.names) && state.names.length === 3 &&
      state.names.every(name => validString(name, 40) && name.trim()) &&
      (state.avatar === undefined || (validString(state.avatar, 150_000) &&
        /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(state.avatar))) &&
      object(state.days) && object(state.buffers) && (state.through === null || isDate(state.through)) &&
      Object.entries(state.days).every(([date, day]) => isDate(date) && object(day) &&
        typeof day.core === 'boolean' && Array.isArray(day.bonus) && day.bonus.length === 2 &&
        day.bonus.every(value => typeof value === 'boolean') && validString(day.note, 140));
    if (!valid) throw new Error('备份格式无效');
    const months = {};
    for (const [date, buffer] of Object.entries(state.buffers)) {
      const month = monthOf(date);
      months[month] = (months[month] ?? 0) + 1;
      if (!isDate(date) || !state.through || date > state.through || buffer !== true ||
          state.days[date]?.core || months[month] > BUFFER_LIMIT) throw new Error('缓冲记录无效');
    }
    return state;
  }

  const api = { TARGET, BUFFER_LIMIT, blankDay, localDate, shiftDay, createState, putDay, status,
    settle, stats, windowDates, readBackup };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Dingtou = api;
})(globalThis);
