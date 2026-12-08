(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const data = globalThis.DingtouSyncData;
  const device = globalThis.DingtouDevice;
  const LINK = 'bymantou.dingtou.sync-link';
  let account = null;
  let codeEmail = '';
  let activeSync = null;
  let timer;

  const message = text => { $('sync-message').textContent = text; };
  const link = () => JSON.parse(localStorage.getItem(LINK) || 'null');

  async function api(path, body) {
    const options = { cache: 'no-store' };
    if (body !== undefined) Object.assign(options, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const response = await fetch('/api/' + path, options);
    if (!response.ok) throw Object.assign(new Error('sync request failed'), { status: response.status });
    return response.json();
  }

  function renderAccount(user) {
    account = user?.emailVerified ? user : null;
    $('sync-verify').hidden = Boolean(account || !codeEmail);
    $('sync-login').hidden = Boolean(account);
    $('sync-account').hidden = !account;
    $('sync-account-email').textContent = account?.email ?? '';
    $('sync-open').textContent = account ? '同步设置' : '跨设备同步';
  }

  function schedule() {
    if (!account || !navigator.onLine) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void sync(false); }, 1200);
  }

  function sync(interactive) {
    if (activeSync) return activeSync;
    activeSync = runSync(interactive).finally(() => { activeSync = null; });
    return activeSync;
  }

  async function runSync(interactive) {
    if (!account) return;
    if (!navigator.onLine) {
      message('离线打卡仍会保存在本机，联网后再同步。');
      return;
    }
    const owner = account.id;
    $('sync-now').disabled = $('sync-logout').disabled = true;
    try {
      const paired = link();
      if (paired && paired.id !== owner) {
        message('这份本机记录已绑定另一个邮箱。请用原邮箱登录，或在另一个浏览器使用新邮箱。');
        return;
      }
      if (!paired && !interactive) return;
      const remote = await api('sync');
      const cloud = remote.snapshot ? data.project(globalThis.Dingtou.readBackup(JSON.stringify(remote.snapshot))) : null;
      const local = device.snapshot();
      if (!paired && !confirm(
        `合并本机 ${Object.keys(local.days).length} 天与云端 ${Object.keys(cloud?.days ?? {}).length} 天的记录？启发也会同步，头像留在本机。`
      )) return;

      // Persist the account binding before uploading any existing local records.
      if (!paired) localStorage.setItem(LINK, JSON.stringify({ id: owner, base: null }));
      const conflict = description => {
        if (!interactive) throw new Error('merge-conflict');
        return confirm(`${description}在本机和云端都有改动。确定保留本机版本，取消保留云端版本。`);
      };
      const merged = data.merge(local, cloud, paired?.base ?? null, conflict);
      if (account?.id !== owner) return;
      if (!data.same(cloud, merged)) {
        await api('sync', { snapshot: merged, revision: remote.revision });
      }
      if (account?.id !== owner) return;
      await device.apply(merged, local);
      localStorage.setItem(LINK, JSON.stringify({ id: owner, base: merged }));
      message('已同步');
    } catch (error) {
      if (error.status === 401) {
        renderAccount(null);
        message('登录已过期，本机记录仍在。请重新登录。');
      } else if (error.message === 'merge-conflict') {
        message('两台设备都有修改，请打开「同步设置」手动处理。');
        $('sync-open').textContent = '同步有冲突';
      } else if (error.status === 409) {
        message('另一台设备刚刚更新，请再同步一次。');
      } else {
        message('暂时无法同步，本机记录不会受影响。');
      }
    } finally {
      $('sync-now').disabled = $('sync-logout').disabled = false;
    }
  }

  $('sync-open').addEventListener('click', async () => {
    $('sync-dialog').showModal();
    if (location.protocol === 'file:') {
      $('sync-login').hidden = true;
      message('请在已配置同步服务的线上站点开启同步。');
      return;
    }
    try {
      const session = await api('auth/get-session');
      renderAccount(session?.user);
    } catch {
      message('同步服务暂不可用，此设备仍可记录和备份。');
    }
  });

  $('sync-login').addEventListener('submit', async event => {
    event.preventDefault();
    const email = $('sync-email').value.trim().toLowerCase();
    $('sync-send').disabled = true;
    try {
      await api('auth/email-otp/send-verification-otp', { email, type: 'sign-in' });
      codeEmail = email;
      $('sync-verify').hidden = false;
      $('sync-code').value = '';
      $('sync-code').focus();
      message(`验证码已发送到 ${email}`);
    } catch {
      message('验证码暂时发不出，请稍后再试。');
    } finally {
      $('sync-send').disabled = false;
    }
  });

  $('sync-verify').addEventListener('submit', async event => {
    event.preventDefault();
    $('sync-sign-in').disabled = true;
    try {
      await api('auth/sign-in/email-otp', { email: codeEmail, otp: $('sync-code').value.trim() });
      const session = await api('auth/get-session');
      if (!session?.user?.emailVerified) throw new Error('session unavailable');
      codeEmail = '';
      renderAccount(session.user);
      message('已登录。点「同步此设备」开始合并记录。');
    } catch {
      message('登录失败，请核对邮箱验证码或重新发送。');
    } finally {
      $('sync-sign-in').disabled = false;
    }
  });

  $('sync-now').addEventListener('click', () => { void sync(true); });
  $('sync-logout').addEventListener('click', async () => {
    try {
      await api('auth/sign-out', {});
      renderAccount(null);
      message('已退出，本机记录仍在。');
    } catch {
      message('退出未完成，请重试。');
    }
  });
  window.addEventListener('dingtou-change', schedule);
  window.addEventListener('online', schedule);
  window.addEventListener('focus', schedule);
  if (location.protocol !== 'file:' && navigator.onLine) {
    api('auth/get-session').then(session => { renderAccount(session?.user); schedule(); }).catch(() => {});
  }
})();
