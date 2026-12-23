/**
 * 布局专项验证：高度驱动的分栏宽度与列数自适应。
 * 检查：按可视高度算出列数、链接多的分栏拿更宽空间、高度铺满即停、
 *       chip 最小可读宽度、占满整行、视口高度变化时重算、编辑态 add-board 换行。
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
  const text = readFileSync(resolve(HERE, '..', 'secrets.env'), 'utf8');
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

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu', '--no-first-run'] });
const results = [];
const check = (ok, name, detail) => {
  results.push({ ok, name, detail });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name} — ${detail}`);
};

async function measurePanel(page, panelName) {
  await page.locator('.tab', { hasText: panelName }).first().click({ position: { x: 16, y: 20 } });
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const grid = document.querySelector('.grid');
    const cards = [...grid.querySelectorAll('.card')];
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    const gridWidth = grid.getBoundingClientRect().width;
    return {
      n: cards.length,
      gridWidth: Math.round(gridWidth),
      gap,
      occupied: Math.round(cards.reduce((a, c) => a + c.getBoundingClientRect().width, 0) + gap * (cards.length - 1)),
      gridCols: grid.style.getPropertyValue('--grid-cols').trim(),
      cards: cards.map((c) => {
        const links = c.querySelector('.links');
        const chips = [...links.querySelectorAll('.chip')];
        const tracks = getComputedStyle(links).gridTemplateColumns.split(' ').filter(Boolean);
        const chipWidth = chips.length ? chips[0].getBoundingClientRect().width : 0;
        return {
          title: c.querySelector('.card-title')?.textContent?.trim(),
          count: chips.length,
          width: Math.round(c.getBoundingClientRect().width),
          height: Math.round(c.getBoundingClientRect().height),
          innerCols: tracks.length,
          chipWidth: Math.round(chipWidth),
        };
      }),
    };
  });
}

const fmt = (p) => p.cards.map((c) => `${c.title}:${c.count}条/${c.innerCols}列/${c.width}px×${c.height}px(chip ${c.chipWidth}px)`).join(' | ');

try {
  for (const vp of [
    { width: 1440, height: 900, tag: '1440x900', expectCols: [1, 1, 3] },
    { width: 1440, height: 700, tag: '1440x700', expectCols: [2, 1, 4] },
    { width: 1920, height: 1080, tag: '1920x1080', expectCols: [1, 1, 2] },
  ]) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('input[placeholder="请输入邮箱或手机号"]').fill(SECRETS.TEST_PHONE);
    await page.locator('input[type="password"]').fill(SECRETS.TEST_PASSWORD);
    await page.locator('.auth-card .btn-primary').click();
    await page.waitForSelector('.grid .card', { timeout: 10000 });

    const p = await measurePanel(page, '直播与工作');
    const H = vp.height - 222;
    console.log(`\n--- ${vp.tag} (H=${H}px) ---\n${fmt(p)}`);

    check(p.n === 3, `[${vp.tag}] 3 个分栏`, `n=${p.n}`);
    check(Math.abs(p.occupied - p.gridWidth) <= 2, `[${vp.tag}] 占满整行`,
      `占用=${p.occupied}px grid=${p.gridWidth}px 留白=${p.gridWidth - p.occupied}px`);
    check(JSON.stringify(p.cards.map((c) => c.innerCols)) === JSON.stringify(vp.expectCols),
      `[${vp.tag}] 列数按可视高度计算`, `实际=[${p.cards.map((c) => c.innerCols)}] 期望=[${vp.expectCols}]`);
    check(p.cards[2].width > p.cards[0].width * 1.5, `[${vp.tag}] 宽栏把宽度留给链接多的分栏`,
      `39条=${p.cards[2].width}px > 16条=${p.cards[0].width}px * 1.5`);
    check(p.cards[2].height <= H + 34 && p.cards[2].height >= H * 0.6, `[${vp.tag}] 高度铺满即停不超长`,
      `39条高度=${p.cards[2].height}px, H=${H}px, 容差=1行`);
    check(p.cards[2].chipWidth >= 138, `[${vp.tag}] 多列 chip 保持可读宽度`,
      `chip=${p.cards[2].chipWidth}px >= 140px`);
    check(p.cards[1].height < p.cards[2].height, `[${vp.tag}] 链接少的分栏自然留白`,
      `8条高度=${p.cards[1].height}px < 39条高度=${p.cards[2].height}px`);

    await page.screenshot({ path: resolve(SHOTS, `layout-height-driven-${vp.tag}.png`), fullPage: true });

    if (vp.tag === '1440x900') {
      const dev = await measurePanel(page, '开发资源');
      check(dev.n === 4 && Math.abs(dev.occupied - dev.gridWidth) <= 2, '[1440x900] 切换 4 分栏面板仍占满整行',
        `4栏 占用=${dev.occupied}px grid=${dev.gridWidth}px`);
      await page.locator('.btn-ghost').click();
      await page.waitForSelector('.app.edit-mode');
      const edit = await measurePanel(page, '直播与工作');
      const addBoardRow = await page.evaluate(() => {
        const add = document.querySelector('.add-board');
        const cards = [...document.querySelectorAll('.grid .card')];
        const lastBottom = Math.max(...cards.map((c) => c.getBoundingClientRect().bottom));
        return add ? add.getBoundingClientRect().top >= lastBottom - 2 : false;
      });
      check(addBoardRow && edit.n === 3, '[1440x900] 编辑态 add-board 独占新行不挤占分栏',
        `add-board 另起一行=${addBoardRow}, 分栏数=${edit.n}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.ok).length;
console.log(`\n结果: ${passed}/${results.length} PASS`);
process.exit(passed === results.length ? 0 : 1);
