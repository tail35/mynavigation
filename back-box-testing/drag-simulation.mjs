/**
 * 拖拽专项模拟手工测试：真实 Chrome + Playwright 鼠标拖拽。
 * 覆盖：同分栏 chip 换序 / 同面板跨分栏 / chip 跨 Tab（悬停自动切换）/
 *       分栏同面板换序 / 分栏跨 Tab / 刷新持久化 / 浏览态禁拖。
 * 报告输出 back-box-testing/drag-simulation-report.md，截图 screenshots/drag-*.png
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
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
const PHONE = SECRETS.TEST_PHONE;
const PASSWORD = SECRETS.TEST_PASSWORD;
const STAMP = String(Date.now()).slice(-6);
const BOARD_A = `拖拽测试A-${STAMP}`;
const BOARD_B = `拖拽测试B-${STAMP}`;

mkdirSync(SHOTS, { recursive: true });
const results = [];
const consoleErrors = [];

async function step(name, fn) {
  try {
    const detail = (await fn()) || '';
    results.push({ name, status: 'PASS', detail });
    console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: String(err?.message || err).slice(0, 400) });
    console.log(`[FAIL] ${name} — ${err?.message || err}`);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--disable-gpu', '--no-first-run'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

let token = '';
let originalActive = null;
let boardA, boardB;

/** 用真实鼠标按住 source 拖到 target，可在中途停顿（用于 Tab 悬停自动切换）。 */
async function mouseDrag(source, target, options = {}) {
  const s = await source.boundingBox();
  if (!s) throw new Error('源元素不可见');
  const sx = s.x + (options.sourceX ?? s.width / 2);
  const sy = s.y + (options.sourceY ?? s.height / 2);
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 4, sy + 4, { steps: 3 });
  await page.mouse.move(sx, sy, { steps: 2 });

  if (options.via) {
    const v = await options.via.boundingBox();
    if (!v) throw new Error('中转元素不可见');
    await page.mouse.move(v.x + v.width / 2, v.y + v.height / 2, { steps: 12 });
    await page.waitForTimeout(options.viaHoldMs ?? 700);
    if (options.expectActive) {
      const active = await page.locator('.tab.active').textContent();
      if (!active?.includes(options.expectActive)) {
        throw new Error(`悬停后未自动切 Tab，当前 active="${active}"，via rect=${JSON.stringify(v)}`);
      }
    }
  }
  const t = await target.boundingBox();
  if (!t) throw new Error('目标元素不可见');
  const tx = t.x + (options.targetX ?? t.width / 2);
  const ty = t.y + (options.targetY ?? t.height / 2);
  await page.mouse.move(tx, ty, { steps: 12 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(500);
}

const chip = (name) => page.locator('.chip-edit', { hasText: name }).first();
const cardByName = (name) => page.locator('.card', { has: page.locator('.card-title', { hasText: name }) }).first();
const tab = (name) => page.locator('.tab', { hasText: name }).first();

async function apiBoards() {
  const res = await fetch(`${BASE}/api/boards`, { headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json();
  return json.data;
}

try {
  await step('01 登录并准备两个测试面板与分栏链接', async () => {
    const res = await fetch(`${BASE}/api/auth/login/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: PHONE, password: PASSWORD }),
    });
    token = (await res.json()).data.token;
    const init = await apiBoards();
    originalActive = init.active_board_id;

    const createBoard = async (name) => (await (await fetch(`${BASE}/api/boards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name }),
    })).json()).data.board;
    const createColumn = async (boardId, name) => (await (await fetch(`${BASE}/api/boards/${boardId}/columns`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name }),
    })).json()).data.column;
    const createLink = async (columnId, name) => (await (await fetch(`${BASE}/api/columns/${columnId}/links`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, url: `https://example.com/${name}` }),
    })).json()).data.link;

    boardA = await createBoard(BOARD_A);
    boardB = await createBoard(BOARD_B);
    const a1 = await createColumn(boardA.id, 'A1');
    const a2 = await createColumn(boardA.id, 'A2');
    const b1 = await createColumn(boardB.id, 'B1');
    const b2 = await createColumn(boardB.id, 'B2');
    for (const n of ['a1', 'a2', 'a3']) await createLink(a1.id, n);
    await createLink(a2.id, 'a4');
    await createLink(b1.id, 'b1');
    await createLink(b1.id, 'b2');
    await createLink(b2.id, 'b3');

    await fetch(`${BASE}/api/boards/active`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ board_id: boardA.id }),
    });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('input[placeholder="请输入邮箱或手机号"]').fill(PHONE);
    await page.locator('input[type="password"]').fill(PASSWORD);
    await page.locator('.auth-card .btn-primary').click();
    await page.waitForSelector('.app .header', { timeout: 10000 });
    await page.waitForSelector('.tabs', { timeout: 10000 });
    await page.locator('.btn-ghost').click();
    await page.waitForSelector('.app.edit-mode');
    await page.waitForSelector('.chip-draggable');
    return `面板 ${boardA.id}/${boardB.id}，4 分栏 7 链接`;
  });

  await step('02 同分栏内 chip 换序：a1 拖到 a3 之后', async () => {
    await mouseDrag(chip('a1'), chip('a3'), { targetY: 26 });
    const d = (await apiBoards()).boards.find((b) => b.id === boardA.id);
    const names = d.columns.find((c) => c.name === 'A1').links.map((l) => l.name);
    assert(JSON.stringify(names) === JSON.stringify(['a2', 'a3', 'a1']), `实际顺序 ${names.join(',')}`);
    return `A1 = ${names.join(' → ')}`;
  });

  await step('03 同面板内 chip 跨分栏：a1 从 A1 拖到 A2', async () => {
    await mouseDrag(chip('a1'), cardByName('A2').locator('.links'), { targetY: 40 });
    const d = (await apiBoards()).boards.find((b) => b.id === boardA.id);
    const a1Names = d.columns.find((c) => c.name === 'A1').links.map((l) => l.name);
    const a2Names = d.columns.find((c) => c.name === 'A2').links.map((l) => l.name);
    assert(JSON.stringify(a1Names) === JSON.stringify(['a2', 'a3']), `A1 实际 ${a1Names.join(',')}`);
    assert(JSON.stringify(a2Names) === JSON.stringify(['a4', 'a1']), `A2 实际 ${a2Names.join(',')}`);
    return `A1=${a1Names.join(',')} | A2=${a2Names.join(',')}`;
  });

  await step('04 chip 跨 Tab：悬停 B 自动切换后落入 B1', async () => {
    await tab(BOARD_B).scrollIntoViewIfNeeded();
    await mouseDrag(chip('a1'), cardByName('B1').locator('.links'), {
      via: tab(BOARD_B), viaHoldMs: 750, expectActive: BOARD_B, targetY: 60,
    });
    const d = await apiBoards();
    assert(d.active_board_id === boardB.id, `active_board_id=${d.active_board_id}, 期望 ${boardB.id}`);
    const b1Names = d.boards.find((b) => b.id === boardB.id).columns.find((c) => c.name === 'B1').links.map((l) => l.name);
    assert(b1Names.includes('a1'), `B1 实际 ${b1Names.join(',')}`);
    await page.screenshot({ path: resolve(SHOTS, 'drag-01-chip-cross-tab.png') });
    return `B1 = ${b1Names.join(' → ')}，Tab 已自动切换`;
  });

  await step('05 同面板内分栏换序：B1 拖到 B2 右侧', async () => {
    await mouseDrag(cardByName('B1').locator('.card-head'), cardByName('B2'), { targetX: 390 });
    const d = (await apiBoards()).boards.find((b) => b.id === boardB.id);
    const cols = [...d.columns].sort((a, b) => a.position - b.position).map((c) => c.name);
    assert(JSON.stringify(cols) === JSON.stringify(['B2', 'B1']), `实际 ${cols.join(',')}`);
    return `B 分栏 = ${cols.join(' → ')}`;
  });

  await step('06 分栏跨 Tab：B1 拖到 A Tab 悬停切换并插入 A 分栏首位', async () => {
    await tab(BOARD_A).scrollIntoViewIfNeeded();
    await mouseDrag(cardByName('B1').locator('.card-head'), cardByName('A1'), {
      via: tab(BOARD_A), viaHoldMs: 750, expectActive: BOARD_A, targetX: 30,
    });
    const d = await apiBoards();
    assert(d.active_board_id === boardA.id, `active_board_id=${d.active_board_id}, 期望 ${boardA.id}`);
    const cols = d.boards.find((b) => b.id === boardA.id).columns
      .sort((a, b) => a.position - b.position).map((c) => c.name);
    assert(cols.includes('B1') && cols[0] === 'B1', `A 分栏实际 ${cols.join(',')}`);
    assert(!d.boards.find((b) => b.id === boardB.id).columns.some((c) => c.name === 'B1'), 'B1 仍留在 B 面板');
    await page.screenshot({ path: resolve(SHOTS, 'drag-02-column-cross-tab.png') });
    return `A 分栏 = ${cols.join(' → ')}`;
  });

  await step('07 刷新页面验证持久化与高度驱动布局重算', async () => {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.card');
    const d = await apiBoards();
    const a = d.boards.find((b) => b.id === boardA.id);
    const cols = a.columns.sort((x, y) => x.position - y.position).map((c) => c.name);
    assert(cols.includes('B1'), `刷新后 A 分栏 ${cols.join(',')}`);
    const layout = await page.evaluate(() => ({
      gridCols: document.querySelector('.grid')?.style.getPropertyValue('--grid-cols'),
      cards: Array.from(document.querySelectorAll('.grid > .card')).map((c) => ({
        name: c.querySelector('.card-title')?.textContent,
        width: Math.round(c.getBoundingClientRect().width),
        innerCols: c.querySelector('.links')?.style.getPropertyValue('--inner-cols'),
      })),
    }));
    assert(layout.gridCols && layout.cards.length === cols.length, '布局未重算');
    return `刷新后列宽 ${layout.gridCols} | ${layout.cards.map((c) => `${c.name}:${c.width}px/${c.innerCols}列`).join(', ')}`;
  });

  await step('08 浏览态禁止拖拽', async () => {
    if (await page.locator('.app.edit-mode').count()) {
      await page.locator('.btn-ghost').click();
    }
    await page.waitForTimeout(200);
    const info = await page.evaluate(() => ({
      draggables: document.querySelectorAll('[draggable="true"]').length,
      grips: document.querySelectorAll('.chip-grip, .card-grip').length,
    }));
    assert(info.draggables === 0 && info.grips === 0, `发现 ${info.draggables} 个可拖元素`);
    return '编辑控件与拖拽手柄全部隐藏';
  });

  await step('09 清理测试面板并恢复原 active 面板', async () => {
    for (const id of [boardA.id, boardB.id]) {
      await fetch(`${BASE}/api/boards/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    }
    if (originalActive) {
      await fetch(`${BASE}/api/boards/active`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ board_id: originalActive }),
      });
    }
    return `已删除 ${boardA.id}/${boardB.id}，恢复 active=${originalActive}`;
  });
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.length - passed;
const lines = [
  '# NavHub 拖拽专项 · 模拟手工测试报告',
  '',
  `- 执行时间：${new Date().toLocaleString('zh-CN')}`,
  '- 方式：真实 Chrome（headless）+ Playwright 原生鼠标拖拽',
  `- 结果：**${passed} 通过 / ${failed} 失败 / 共 ${results.length} 步**`,
  `- 页面控制台错误数：${consoleErrors.length}`,
  '',
  '| # | 操作步骤 | 结果 | 说明 |',
  '|---|----------|------|------|',
  ...results.map((r, i) => `| ${i + 1} | ${r.name} | ${r.status} | ${r.detail.replace(/\|/g, '\\|')} |`),
  '',
  '## 拖拽截图',
  '',
  ...readdirSync(SHOTS).filter((f) => f.startsWith('drag-')).sort().map((f) => `- \`screenshots/${f}\``),
  '',
  '## 控制台错误',
  '',
  ...(consoleErrors.length ? consoleErrors.map((e) => `- ${e}`) : ['- 无']),
  '',
];
writeFileSync(resolve(HERE, 'drag-simulation-report.md'), lines.join('\n'), 'utf8');
console.log(`\n结果: ${passed} PASS / ${failed} FAIL，报告已写入 back-box-testing/drag-simulation-report.md`);
process.exit(failed === 0 ? 0 : 1);
