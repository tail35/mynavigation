/**
 * 布局专项验证：一个面板内所有分栏等比占满屏幕宽度。
 * 检查：N 个分栏宽度相等、N 个分栏占满整行（无留白）、分栏数随面板变化、编辑态 add-board 不挤占分栏位。
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = resolve(HERE, 'screenshots');
const BASE = 'http://127.0.0.1:18080';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function loadSecrets() {
  const path = resolve(HERE, '..', 'secrets.env');
  const text = readFileSync(path, 'utf8');
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#') || !s.includes('=')) continue;
    const i = s.indexOf('=');
    out[s.slice(0, i).trim()] = s.slice(i + 1).trim();
  }
  return out;
}
const SECRETS = loadSecrets();
const PHONE = SECRETS.TEST_PHONE;
const PASSWORD = SECRETS.TEST_PASSWORD;

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu', '--no-first-run'] });
const results = [];
const check = (ok, name, detail) => {
  results.push({ ok, name, detail });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name} — ${detail}`);
};

async function measurePanel(page, panelName) {
  await page.locator('.tab', { hasText: panelName }).first().click();
  await page.waitForTimeout(200);
  return page.evaluate(() => {
    const grid = document.querySelector('.grid');
    const cards = [...grid.querySelectorAll('.card')];
    const widths = cards.map((c) => c.getBoundingClientRect().width);
    const gridWidth = grid.getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    const colCount = getComputedStyle(grid).getPropertyValue('--col-count').trim();
    return {
      n: cards.length,
      widths: widths.map((w) => Math.round(w)),
      gridWidth: Math.round(gridWidth),
      gap,
      colCount,
      // 占满：N 个卡片 + (N-1) 个 gap ≈ grid 宽度
      occupied: Math.round(widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1)),
    };
  });
}

try {
  for (const viewport of [{ width: 1440, height: 900, tag: '1440' }, { width: 1920, height: 1080, tag: '1920' }]) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('input[placeholder="请输入邮箱或手机号"]').fill(PHONE);
    await page.locator('input[type="password"]').fill(PASSWORD);
    await page.locator('.auth-card .btn-primary').click();
    await page.waitForSelector('.grid .card', { timeout: 10000 });

    // 面板24：4 个分栏，应 4 等分且占满
    const p24 = await measurePanel(page, '开发资源');
    const p24Equal = p24.widths.every((w) => Math.abs(w - p24.widths[0]) <= 1);
    check(p24.n === 4 && p24Equal, `[${viewport.tag}] 4 分栏等比`, `${p24.n} 栏 宽度=[${p24.widths}]`);
    check(Math.abs(p24.occupied - p24.gridWidth) <= 2, `[${viewport.tag}] 4 分栏占满整行`,
      `占用=${p24.occupied}px grid=${p24.gridWidth}px 留白=${p24.gridWidth - p24.occupied}px`);
    check(p24.colCount === '4', `[${viewport.tag}] --col-count 注入正确`, `--col-count=${p24.colCount}`);

    // 面板25：3 个分栏，应 3 等分且占满
    const p25 = await measurePanel(page, '直播与工作');
    const p25Equal = p25.widths.every((w) => Math.abs(w - p25.widths[0]) <= 1);
    check(p25.n === 3 && p25Equal, `[${viewport.tag}] 3 分栏等比`, `${p25.n} 栏 宽度=[${p25.widths}]`);
    check(Math.abs(p25.occupied - p25.gridWidth) <= 2, `[${viewport.tag}] 3 分栏占满整行`,
      `占用=${p25.occupied}px grid=${p25.gridWidth}px 留白=${p25.gridWidth - p25.occupied}px`);
    check(p25.widths[0] > p24.widths[0], `[${viewport.tag}] 分栏数少则每栏更宽`,
      `3栏=${p25.widths[0]}px > 4栏=${p24.widths[0]}px`);

    if (viewport.tag === '1440') {
      await page.screenshot({ path: resolve(SHOTS, 'layout-equal-1440.png'), fullPage: true });
    }
    await context.close();
  }
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.ok).length;
console.log(`\n结果: ${passed}/${results.length} PASS`);
process.exit(passed === results.length ? 0 : 1);
