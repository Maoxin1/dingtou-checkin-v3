(() => {
  'use strict';

  const D = globalThis.Dingtou;
  const KEY = 'bymantou.dingtou.v3';
  const $ = id => document.getElementById(id);
  const themes = document.querySelectorAll('.themes button');
  const habits = document.querySelectorAll('[data-habit]');
  const avatarImage = $('avatar-image');
  const statusNames = { empty: '未打卡', core: '达标', bonus: '超额复利', buffer: '自动缓冲' };
  const shortDate = date => `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`;
  const stage = streak => streak >= 100 ? '长期主义者' :
    streak >= 28 ? '月度践行者' : streak >= 7 ? '破惯性' : '起步中';
  let state = D.createState();
  let today = D.localDate();
  let page = 0;
  let renderedGrid = '';
  let dirty = false;
  let lastRaw;
  let unreadableRaw;
  let noteDate;
  let warning = '';
  const nameInputs = Array.from($('rename-form').querySelectorAll('input'));
  let retroDate;
  let toastTimer;
  let posterTimer;
  let midnightTimer;
  let avatarSelection = 0;

  function toast(message) {
    $('toast').textContent = message;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2400);
  }

  function loadLatest() {
    let raw;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      warning = '浏览器暂时无法读取本地存储，请及时导出备份。';
      return { writable: false };
    }
    if (dirty && lastRaw !== undefined && raw !== lastRaw) {
      warning = '另一标签页更新了记录。当前填写保留在本页，请先导出备份。';
      return { raw, writable: false };
    }
    if (dirty && lastRaw === undefined && raw !== null) {
      warning = '检测到已有记录。当前填写保留在本页，请先导出备份。';
      return { raw, writable: false };
    }
    try {
      if (!dirty && (raw !== lastRaw || warning)) state = raw ? D.readBackup(raw) : D.createState();
      lastRaw = raw;
      warning = '';
      return { raw, writable: true };
    } catch {
      unreadableRaw = raw;
      warning = '本地记录无法读取，原始数据已保留。可在备份窗口导出或恢复。';
      return { raw, writable: false };
    }
  }

  function persist() {
    const raw = JSON.stringify(state);
    localStorage.setItem(KEY, raw);
    lastRaw = raw;
    dirty = false;
    warning = '';
  }

  function transact(change, replacement = null) {
    const run = () => {
      const access = loadLatest();
      today = D.localDate();
      if (replacement) {
        try {
          if (access.raw === undefined) throw new Error();
          if (access.raw !== null) localStorage.setItem(KEY + '.previous', access.raw);
          const raw = JSON.stringify(replacement);
          localStorage.setItem(KEY, raw);
          lastRaw = raw;
          state = replacement;
          warning = '';
          dirty = false;
        } catch {
          render();
          return false;
        }
      }
      const settled = D.settle(state, today);
      const changed = change?.();
      dirty = dirty || settled || Boolean(changed);
      if (dirty && (access.writable || replacement)) {
        try {
          persist();
        } catch {
          warning = '本地保存失败。当前填写保留在本页，请及时导出备份。';
        }
      }
      render();
      if (settled || changed || replacement) window.dispatchEvent(new Event('dingtou-change'));
      return Boolean(replacement || changed);
    };
    // Apply field edits to the latest snapshot under a same-origin lock when available.
    return navigator.locks ? navigator.locks.request(KEY, run) : Promise.resolve(run());
  }

  function render() {
    const entry = state.days[today] ?? D.blankDay();
    const current = D.status(state, today);
    const { done, streak, used } = D.stats(state, today);
    document.documentElement.dataset.theme = state.theme;
    document.querySelector('meta[name="theme-color"]').content = palette('--bg');
    const avatarSource = state.avatar ?? './icon-192.png';
    if (avatarImage.getAttribute('src') !== avatarSource) avatarImage.setAttribute('src', avatarSource);
    $('remove-avatar').hidden = !state.avatar;
    themes.forEach(button => button.setAttribute('aria-pressed', button.dataset.theme === state.theme));
    $('today').dateTime = today;
    $('today').textContent = shortDate(today) + ' · 慢慢变富';
    $('today-status').hidden = !entry.core;
    $('today-status').textContent = current === 'core' ? '已达标' : statusNames[current];
    $('core-prompt').textContent = entry.core ? '核心必做' : '核心必做 · 点击打卡';
    $('today-status').classList.toggle('super', current === 'bonus');
    habits.forEach((button, index) => {
      const checked = index === 0 ? entry.core : entry.bonus[index - 1];
      button.setAttribute('aria-pressed', checked);
      if (index) button.firstElementChild.textContent = checked ? '★' : '+';
      $('habit-' + index).textContent = state.names[index];
    });
    if (noteDate !== today || document.activeElement !== $('note')) $('note').value = entry.note;
    noteDate = today;
    $('copy').disabled = $('make-poster').disabled = !entry.core;
    $('month-label').textContent = `${Number(today.slice(5, 7))} 月已打卡`;
    $('done').textContent = done;
    $('streak').textContent = streak;
    $('stage').textContent = stage(streak);
    $('buffer').textContent = `本月自动缓冲 ${used} 次 · 余 ${D.BUFFER_LIMIT - used} 次`;
    $('progress').value = done;
    $('storage-warning').textContent = warning;
    $('storage-warning').hidden = !warning;
    renderHeatmap();
    if (!entry.core) $('poster').hidden = true;
    clearTimeout(posterTimer);
    if (!$('poster').hidden) posterTimer = setTimeout(drawPoster, 100);
  }

  function renderHeatmap() {
    const dates = D.windowDates(D.shiftDay(today, -28 * page));
    const key = today + dates[0] + dates.map(date => D.status(state, date)).join(',');
    if (key === renderedGrid) return;
    renderedGrid = key;
    const focusedDate = document.activeElement?.dataset.date;
    $('heat-title').textContent = page ? '往期 28 天' : '最近 28 天';
    $('range').textContent = `${shortDate(dates[0])} – ${shortDate(dates.at(-1))} · 点过去格子补卡`;
    $('newer').disabled = page === 0;
    const buttons = dates.map(date => {
      const status = D.status(state, date);
      const button = document.createElement('button');
      button.className = status + '-cell';
      button.dataset.date = date;
      const day = Number(date.slice(8));
      button.textContent = date === today ? '今' : day === 1 ? Number(date.slice(5, 7)) + '/1' : day;
      button.setAttribute('aria-label', `${date} ${statusNames[status]}`);
      if (date === today) button.setAttribute('aria-current', 'date');
      return button;
    });
    $('heatmap').replaceChildren(...buttons);
    buttons.find(button => button.dataset.date === focusedDate)?.focus();
  }

  const palette = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function drawPoster() {
    const entry = state.days[today];
    if (!entry?.core) return;
    const { done, streak } = D.stats(state, today);
    const bonus = state.names.slice(1).filter((_, index) => entry.bonus[index]);
    const superDay = bonus.length > 0;
    const colors = Object.fromEntries(['bg', 'card', 'edge', 'muted', 'ink', 'accent', 'soft',
      'gold', 'gold-line', 'gold-soft', 'mid', 'empty'].map(name => [name, palette('--' + name)]));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = palette('--font');
    const size = (pixels, weight = 500) => { ctx.font = `${weight} ${pixels}px ${font}`; };
    const lines = (value, pixels, width) => {
      size(pixels);
      const result = [];
      let line = '';
      for (const char of value) {
        if (line && ctx.measureText(line + char).width > width) {
          result.push(line);
          line = '';
        }
        line += char;
      }
      if (line) result.push(line);
      return result;
    };
    const coreLines = lines('✓  ' + state.names[0], 23, 474);
    const bonusLines = superDay ? lines('★  ' + bonus.join(' · '), 20, 474) : [];
    const note = entry.note.trim();
    const noteLines = note
      ? ('「' + note + '」').split(/\r\n?|\n/).flatMap(paragraph => paragraph ? lines(paragraph, 22, 512) : [''])
      : [];
    const coreHeight = coreLines.length * 31 + 21;
    const bonusHeight = superDay ? bonusLines.length * 28 + 18 : 0;
    const height = 431 + coreHeight + (superDay ? bonusHeight + 10 : 0) +
      (noteLines.length ? 38 + noteLines.length * 31 : 0);
    canvas.width = 1280;
    canvas.height = height * 2;
    ctx.scale(2, 2);
    const box = (x, y, width, h, radius, fill, border, lineWidth = 1) => {
      ctx.beginPath();
      ctx.roundRect(x, y, width, h, radius);
      ctx.fillStyle = fill;
      ctx.fill();
      if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    };
    const write = (value, x, y, pixels, color, weight) => {
      size(pixels, weight);
      ctx.fillStyle = color;
      ctx.fillText(value, x, y);
    };
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, 640, height);
    box(30, 30, 580, height - 60, 24, colors.card, superDay ? colors['gold-line'] : colors.edge, superDay ? 3 : 1);
    const hasAvatar = state.avatar && avatarImage.complete && avatarImage.naturalWidth;
    if (hasAvatar) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(64, 54, 54, 54, 12);
      ctx.clip();
      ctx.drawImage(avatarImage, 64, 54, 54, 54);
      ctx.restore();
    }
    write('日有所积', hasAvatar ? 130 : 64, 88, 22, colors.accent, 700);
    const stamp = stage(streak) + ' · 连续 ' + streak + ' 天';
    size(16, 650);
    const stampWidth = ctx.measureText(stamp).width + 28;
    box(576 - stampWidth, 61, stampWidth, 39, 6, superDay ? colors['gold-soft'] : colors.soft,
      superDay ? colors['gold-line'] : colors.mid);
    write(stamp, 590 - stampWidth, 86, 16, superDay ? colors.gold : colors.accent, 650);
    write(`本月 ${done} / 28 天`, 64, 157, 43, colors.ink, 750);
    write(superDay ? '★ 超额复利' : '今日达标', 65, 193, 20, superDay ? colors.gold : colors.accent, 650);
    let y = 217;
    box(64, y, 512, coreHeight, 12, colors.soft);
    coreLines.forEach((line, index) => write(line, 81, y + 33 + index * 31, 23, colors.accent));
    y += coreHeight;
    if (superDay) {
      y += 10;
      box(64, y, 512, bonusHeight, 10, colors['gold-soft']);
      bonusLines.forEach((line, index) => write(line, 81, y + 29 + index * 28, 20, colors.gold));
      y += bonusHeight;
    }
    if (noteLines.length) {
      write('今日启发', 64, y + 30, 15, colors.muted);
      noteLines.forEach((line, index) => write(line, 64, y + 62 + index * 31, 22, colors.ink));
      y += 38 + noteLines.length * 31;
    }
    const dates = D.windowDates(today);
    write(`28 天轨迹 · ${shortDate(dates[0])} – ${shortDate(today)}`, 64, y + 32, 15, colors.muted);
    const fills = { core: colors.mid, bonus: colors.accent, buffer: colors['gold-line'], empty: colors.empty };
    dates.forEach((date, index) => box(64 + (index % 14) * 37, y + 48 + Math.floor(index / 14) * 37,
      31, 31, 6, fills[D.status(state, date)]));
    box(64, y + 139, 512, 1, 0, colors.edge);
    write(today, 64, y + 169, 16, colors.muted);
    ctx.textAlign = 'right';
    write('bymantou.com', 576, y + 169, 17, colors.accent, 650);
    const url = canvas.toDataURL('image/png');
    $('poster-image').src = url;
    $('download').href = url;
    $('download').download = `dingtou-${today}.png`;
  }

  async function copy(text, fallback) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      if (!fallback) {
        fallback = document.createElement('textarea');
        fallback.value = text;
        fallback.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
        document.body.append(fallback);
        fallback.dataset.temporary = 'true';
      }
      fallback.select();
      try {
        return document.execCommand('copy');
      } catch {
        return false;
      } finally {
        if (fallback.dataset.temporary) fallback.remove();
      }
    }
  }

  function backupJSON() {
    return warning.startsWith('本地记录无法读取') && !dirty
      ? unreadableRaw : JSON.stringify(state, null, 2);
  }

  function fileDownload(text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `dingtou-${today}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function refresh() {
    void transact();
    const next = new Date();
    next.setHours(24, 0, 0, 150);
    clearTimeout(midnightTimer);
    midnightTimer = setTimeout(refresh, next.getTime() - Date.now());
  }

  themes.forEach(button => button.addEventListener('click', () => transact(() => {
    state.theme = button.dataset.theme;
    return true;
  })));
  habits.forEach((button, index) => button.addEventListener('click', () => {
    const date = D.localDate();
    void transact(() => {
      const entry = state.days[date] ?? D.blankDay();
      const bonus = entry.bonus.map((done, i) => i === index - 1 ? !done : done);
      return D.putDay(state, date, index ? { bonus } : { core: !entry.core }, today);
    });
  }));
  function refreshIfDateChanged() {
    if (today === D.localDate()) return false;
    refresh();
    toast('已切换到今天，请确认当前记录。');
    return true;
  }
  $('note').addEventListener('beforeinput', event => {
    if (refreshIfDateChanged()) event.preventDefault();
  });
  $('note').addEventListener('input', event => {
    if (refreshIfDateChanged()) return;
    const date = noteDate;
    const note = event.target.value;
    void transact(() => D.putDay(state, date, { note }, today));
  });
  $('note').addEventListener('blur', render);
  document.querySelectorAll('[data-close]').forEach(button =>
    button.addEventListener('click', () => button.closest('dialog').close()));

  const draftDialog = $('draft-dialog');
  const draftText = $('draft-text');
  const draftReuse = $('draft-reuse');
  const draftCopy = $('draft-copy');
  const draftCheckin = $('draft-checkin');
  const draftStatus = $('draft-status');
  const draftKey = KEY + '.last-wechat-text';
  let draftDate;
  let lastDraft = '';

  function draftMessage(message) {
    draftStatus.textContent = message;
    draftStatus.hidden = !message;
  }

  function updateDraftButtons() {
    const hasText = Boolean(draftText.value.trim());
    draftReuse.disabled = hasText || !lastDraft;
    draftCopy.disabled = draftCheckin.disabled = !hasText || draftText.readOnly;
  }

  function openDraft() {
    if (draftDialog.open) return;
    const date = D.localDate();
    if (date !== draftDate) draftText.value = '';
    draftDate = date;
    draftMessage('');
    try {
      lastDraft = localStorage.getItem(draftKey) ?? '';
    } catch {
      lastDraft = '';
      draftMessage('无法读取浏览器保存的文案，可以先手动粘贴。');
    }
    updateDraftButtons();
    draftDialog.showModal();
  }

  $('draft-open').addEventListener('click', openDraft);

  draftText.addEventListener('input', () => {
    draftMessage('');
    updateDraftButtons();
  });

  draftReuse.addEventListener('click', () => {
    if (draftText.value.trim()) return;
    draftText.value = lastDraft;
    updateDraftButtons();
    draftText.focus();
  });

  async function copyDraft(withCheckin) {
    const text = draftText.value;
    if (!text.trim()) return;
    const date = D.localDate();
    let saved = false;
    try {
      localStorage.setItem(draftKey, text);
      lastDraft = text;
      saved = true;
    } catch {
      // Copy remains available when the browser disallows local storage.
    }
    draftText.readOnly = true;
    updateDraftButtons();
    try {
      const copying = copy(text, draftText);
      const recording = withCheckin ? transact(() => {
        if (date !== today || state.days[date]?.core) return false;
        return D.putDay(state, date, { core: true }, today);
      }).then(() => !warning && Boolean(state.days[date]?.core), () => false) : null;
      const copied = await copying;
      const recorded = await recording;
      if (!copied) {
        draftText.focus();
        draftText.select();
      }
      draftMessage([
        withCheckin && (recorded ? '今日已打卡' : '今日打卡未保存'),
        copied ? '已复制文案' : '请手动复制选中的文案',
        saved ? '' : '浏览器未保存本次文案'
      ].filter(Boolean).join('。'));
    } finally {
      draftText.readOnly = false;
      updateDraftButtons();
    }
  }

  draftCopy.addEventListener('click', () => void copyDraft(false));
  draftCheckin.addEventListener('click', () => void copyDraft(true));
  $('draft-progress').addEventListener('click', () => {
    draftDialog.close();
    $('make-poster').scrollIntoView({ block: 'center' });
  });

  avatarImage.addEventListener('load', () => {
    if (!$('poster').hidden) drawPoster();
  });
  const avatarFile = $('avatar-file');
  const chooseAvatar = $('choose-avatar');
  const avatarDialog = $('avatar-dialog');
  function openAvatarPicker() {
    avatarFile.value = '';
    $('avatar-message').textContent = '';
    avatarFile.click();
  }
  $('avatar-settings').addEventListener('click', () => {
    avatarDialog.showModal();
    openAvatarPicker();
  });
  chooseAvatar.addEventListener('click', openAvatarPicker);
  avatarDialog.addEventListener('close', () => { avatarSelection++; });
  avatarFile.addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    const selection = ++avatarSelection;
    const url = URL.createObjectURL(file);
    const message = $('avatar-message');
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 256, 256);
      ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
        side, side, 0, 0, 256, 256);
      if (selection !== avatarSelection) return;
      const avatar = canvas.toDataURL('image/jpeg', 0.86);
      const saved = await transact(() => {
        if (selection !== avatarSelection) return false;
        state.avatar = avatar;
        return true;
      });
      if (saved && selection === avatarSelection) message.textContent = warning ? '头像已应用，请及时导出备份。' : '头像已保存';
    } catch {
      if (selection === avatarSelection) message.textContent = '无法读取这张图片，请试试 JPG 或 PNG。';
    } finally {
      URL.revokeObjectURL(url);
      if (selection === avatarSelection) event.target.value = '';
    }
  });
  $('remove-avatar').addEventListener('click', async () => {
    avatarSelection++;
    avatarFile.value = '';
    await transact(() => {
      delete state.avatar;
      return true;
    });
    $('avatar-message').textContent = warning ? '头像已移除，请及时导出备份。' : '头像已移除';
    chooseAvatar.focus();
  });
  $('edit-habits').addEventListener('click', () => {
    nameInputs.forEach((input, index) => {
      input.defaultValue = state.names[index];
      input.value = state.names[index];
    });
    $('rename-dialog').showModal();
    nameInputs[0].select();
  });
  $('rename-form').addEventListener('submit', event => {
    event.preventDefault();
    const edits = nameInputs.map(input => input.value.trim() === input.defaultValue ? null : input.value.trim());
    void transact(() => {
      edits.forEach((name, index) => { if (name) state.names[index] = name; });
      return edits.some(Boolean);
    });
    $('rename-dialog').close();
  });
  $('older').addEventListener('click', () => { page++; renderHeatmap(); });
  $('newer').addEventListener('click', () => { page = Math.max(0, page - 1); renderHeatmap(); });
  $('heatmap').addEventListener('click', event => {
    const date = event.target.closest('[data-date]')?.dataset.date;
    if (!date || date >= today) return;
    const status = D.status(state, date);
    const done = state.days[date]?.core;
    retroDate = date;
    $('retro-title').textContent = date;
    $('retro-detail').textContent = status === 'buffer' ? '补记后会返还这一天的缓冲额度。' : statusNames[status];
    $('retro-save').hidden = Boolean(done);
    $('retro-dialog').showModal();
  });
  $('retro-save').addEventListener('click', async () => {
    const date = retroDate;
    await transact(() => date < today && D.putDay(state, date, { core: true }, today));
    $('retro-dialog').close();
    toast('已补记达标');
  });
  $('copy').addEventListener('click', async () => {
    if (refreshIfDateChanged()) return;
    const entry = state.days[today];
    if (!entry?.core) return;
    const { done, streak } = D.stats(state, today);
    const bonus = state.names.slice(1).filter((_, index) => entry.bonus[index]);
    const text = [`日有所积 · ${done}/28 · ${statusNames[D.status(state, today)]}`, state.names[0],
      bonus.length && bonus.join(' + '), entry.note.trim() && `「${entry.note.trim()}」`,
      `连续 ${streak} 天 · ${stage(streak)} · bymantou.com`].filter(Boolean).join('\n');
    if (await copy(text)) {
      toast('已复制极简文案');
    } else {
      const field = document.createElement('textarea');
      field.value = text;
      field.readOnly = true;
      field.setAttribute('aria-label', '群文案');
      $('copy').closest('.actions').before(field);
      field.focus();
      field.select();
      field.addEventListener('blur', () => field.remove(), { once: true });
      toast('请手动复制选中的文案');
    }
  });
  $('make-poster').addEventListener('click', async () => {
    await document.fonts?.ready;
    if (state.avatar) await avatarImage.decode().catch(() => {});
    if (refreshIfDateChanged()) return;
    if (!state.days[today]?.core) return;
    drawPoster();
    $('poster').hidden = false;
    $('poster').scrollIntoView({ block: 'nearest' });
  });
  $('close-poster').addEventListener('click', () => { $('poster').hidden = true; $('make-poster').focus(); });
  $('download').addEventListener('click', drawPoster);
  $('backup').addEventListener('click', () => {
    $('backup-text').value = backupJSON();
    $('import-text').value = '';
    $('import-file').value = '';
    $('import-message').textContent = '';
    $('backup-dialog').showModal();
  });
  $('copy-backup').addEventListener('click', async () => {
    $('import-message').textContent = await copy($('backup-text').value, $('backup-text'))
      ? '已复制备份' : '请手动复制选中的备份';
  });
  $('download-backup').addEventListener('click', () => fileDownload($('backup-text').value));
  $('import-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      $('import-text').value = await file.text();
    } catch {
      $('import-message').textContent = '无法读取文件，请粘贴 JSON。';
    }
  });
  $('restore').addEventListener('click', async () => {
    let restored;
    try {
      restored = D.readBackup($('import-text').value.trim());
    } catch {
      $('import-message').textContent = '备份无效，请选择已导出的 JSON 备份。';
      return;
    }
    if (!confirm('用备份替换此浏览器的打卡记录和设置？')) return;
    if (await transact(null, restored)) {
      $('note').value = state.days[today]?.note ?? '';
      $('backup-dialog').close();
      toast('备份已恢复');
    } else {
      $('import-message').textContent = '无法写入浏览器，本次恢复未生效。';
    }
  });
  window.addEventListener('storage', event => { if (event.key === KEY || event.key === null) void transact(); });
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.DingtouDevice = {
    snapshot: () => globalThis.DingtouSyncData.project(state),
    apply(snapshot, captured) {
      const sync = globalThis.DingtouSyncData;
      return transact(() => {
        const current = sync.project(state);
        const merged = sync.merge(current, snapshot, captured, () => true);
        if (sync.same(current, merged)) return false;
        const { names, days, buffers, through } = merged;
        Object.assign(state, { names, days, buffers, through });
        return true;
      });
    }
  };
  function openLinkedDraft() {
    if (location.hash === '#draft') openDraft();
  }

  window.addEventListener('hashchange', openLinkedDraft);
  refresh();
  openLinkedDraft();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(error => console.warn('离线缓存注册失败', error));
  }
})();
