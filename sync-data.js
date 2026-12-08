((root) => {
  'use strict';

  const D = typeof module === 'object' && module.exports ? require('./state.js') : root.Dingtou;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function project(state) {
    return {
      format: state.format, version: state.version, theme: 'paper',
      names: state.names,
      days: Object.fromEntries(Object.entries(state.days).sort(([a], [b]) => a.localeCompare(b))
        .map(([date, day]) => [date, { core: day.core, bonus: day.bonus, note: day.note }])),
      buffers: Object.fromEntries(Object.entries(state.buffers).sort(([a], [b]) => a.localeCompare(b))),
      through: state.through
    };
  }

  function merge(device, cloud, base, conflict) {
    if (!cloud) return device;
    const pick = (local, remote, original, description) => {
      if (same(local, remote) || same(remote, original)) return local;
      if (same(local, original)) return remote;
      if (base === null && original === undefined) {
        if (local === undefined) return remote;
        if (remote === undefined) return local;
      }
      return conflict(description) ? local : remote;
    };
    const days = {};
    for (const date of new Set([...Object.keys(device.days), ...Object.keys(cloud.days)])) {
      const local = device.days[date];
      const remote = cloud.days[date];
      const original = base?.days[date];
      if (local && remote) {
        const previous = original ?? D.blankDay();
        days[date] = {
          core: pick(local.core, remote.core, previous.core, date + ' 核心打卡'),
          bonus: local.bonus.map((value, i) => pick(value, remote.bonus[i], previous.bonus[i], date + ' 选做项 ' + (i + 1))),
          note: pick(local.note, remote.note, previous.note, date + ' 启发')
        };
      } else {
        const day = pick(local, remote, original, date + ' 打卡');
        if (day) days[date] = day;
      }
    }

    const buffers = {};
    const count = new Map();
    const dates = new Set([...Object.keys(device.buffers), ...Object.keys(cloud.buffers)]);
    for (const date of [...dates].sort()) {
      const month = date.slice(0, 7);
      const used = count.get(month) ?? 0;
      if (days[date]?.core || used >= D.BUFFER_LIMIT) continue;
      if (pick(device.buffers[date], cloud.buffers[date], base?.buffers[date], date + ' 缓冲')) {
        buffers[date] = true;
        count.set(month, used + 1);
      }
    }

    return project({
      ...device,
      names: device.names.map((name, i) => pick(name, cloud.names[i], (base ?? D.createState()).names[i], '项目 ' + (i + 1))),
      days, buffers,
      through: [device.through, cloud.through].filter(Boolean).sort().at(-1) ?? null
    });
  }

  const api = { project, merge, same };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DingtouSyncData = api;
})(globalThis);
