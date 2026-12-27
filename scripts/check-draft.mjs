// Optional, isolated Chromium regression. Run node build.mjs first.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { chromium } from 'playwright';
import worker from '../dist/server/index.js';

const server = createServer(async (req, res) => {
  const response = req.url.startsWith('/api/')
    ? Response.json({}, { status: 401 })
    : await worker.fetch(new Request('http://127.0.0.1' + req.url), {});
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  const url = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    permissions: ['clipboard-read', 'clipboard-write']
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Keep the fixture inside a single month, even on the first day of a month.
  await page.clock.setFixedTime(new Date(2026, 5, 16, 12));
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.evaluate(() => {
    const state = Dingtou.createState();
    const today = Dingtou.localDate();
    Dingtou.putDay(state, Dingtou.shiftDay(today, -1), { core: true, note: 'prior' }, today);
    localStorage.setItem('bymantou.dingtou.v3', JSON.stringify(state));
  });
  await page.goto(url + '/#draft');
  await page.reload();
  await page.waitForSelector('#draft-dialog[open]');
  const text = '晨读 1/7\n\n保留空行';
  await page.fill('#draft-text', text);
  await page.click('#draft-copy');
  await page.waitForFunction(() => document.querySelector('#draft-status').textContent.includes('已复制文案'));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), text);
  assert.equal(await page.innerText('#done'), '1');
  await page.fill('#draft-text', '');
  await page.click('#draft-reuse');
  assert.equal(await page.inputValue('#draft-text'), text);
  for (let n = 0; n < 2; n++) {
    await page.click('#draft-checkin');
    await page.waitForFunction(() => !document.querySelector('#draft-text').readOnly &&
      document.querySelector('#draft-status').textContent.includes('今日已打卡'));
  }
  await page.click('#draft-progress');
  assert.equal(await page.innerText('#done'), '2');
  await page.fill('#note', text);
  await page.locator('#note').blur();
  await page.click('#make-poster');
  await page.waitForFunction(() => document.querySelector('#poster-image').naturalWidth > 0);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#draft-dialog[open]');
  await page.click('#draft-reuse');
  assert.equal(await page.inputValue('#draft-text'), text);
  await page.click('#draft-progress');
  assert.equal(await page.inputValue('#note'), text);
  assert.ok(await page.evaluate(() => Object.values(
    JSON.parse(localStorage.getItem('bymantou.dingtou.v3')).days
  ).some(day => day.note === 'prior')));
  assert.deepEqual(errors, []);
  console.log('PASS draft entry, reuse, same-day deduplication, poster, old records and offline reload');
} finally {
  await browser?.close();
  server.close();
}
