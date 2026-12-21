/**
 * 人工模拟测试：用真实 Chrome 按"人"的操作路径走完整个 MVP。
 * 每个关键步骤截图，输出 back-box-testing/manual-simulation-report.md。
 * 测试账号从项目根目录 secrets.env 读取（格式见 secrets.env.example）。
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
  const path = resolve(HERE, '..', 'secrets.env');
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`缺少密钥文件 ${path}，请参考 secrets.env.example 创建`);
  }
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

function sanitize(text) {
  return String(text)
    .replaceAll(PHONE, '<TEST_PHONE>')
    .replaceAll(PASSWORD, '<TEST_PASSWORD>');
}
const STAMP = String(Date.now()).slice(-6);
const BOARD = `人工模拟面板-${STAMP}`;
const COLUMN = `模拟分栏-${STAMP}`;
const LINK = `模拟链接deepseek-${STAMP}`;

mkdirSync(SHOTS, { recursive: true });
const results = [];
const consoleErrors = [];

async function step(name, fn) {
  try {
    const detail = (await fn()) || '';
    results.push({ name, status: 'PASS', detail });
    console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: String(err?.message || err).slice(0, 300) });
    console.log(`[FAIL] ${name} — ${err?.message || err}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--disable-gpu', '--no-first-run'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

try {
  await step('01 打开应用并进入登录页', async () => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.auth-card', { timeout: 10000 });
    await page.screenshot({ path: resolve(SHOTS, '01-login.png'), fullPage: true });
    assert(await page.locator('.auth-brand h1').isVisible(), '品牌区未显示');
    return '登录页渲染正常（左品牌渐变 + 右表单）';
  });

  await step('01b 注册页新表单：邮箱必填 + 手机号选填 + 邮箱验证码', async () => {
    await page.getByText('注册', { exact: true }).first().click();
    await page.waitForSelector('.auth-card', { timeout: 5000 });
    const emailInput = page.locator('input[type="email"]');
    const phoneInput = page.locator('input[placeholder="选填，填写需为合法手机号"]');
    assert(await emailInput.count() === 1, '注册页缺少邮箱输入框');
    assert(await phoneInput.count() === 1, '注册页缺少选填手机号输入框');
    assert(!(await page.locator('.seg-small').count()), '注册页不应再有「邮箱注册/手机号注册」切换');
    assert(await page.getByText('邮箱验证码', { exact: true }).isVisible(), '未显示邮箱验证码标签');
    await page.screenshot({ path: resolve(SHOTS, '01b-register-form.png'), fullPage: true });
    return '邮箱必填、手机号选填、验证码发邮箱，旧 tab 切换已移除';
  });

  await step('01c 切回登录页', async () => {
    await page.getByText('登录', { exact: true }).first().click();
    await page.waitForSelector('input[placeholder="请输入邮箱或手机号"]', { timeout: 5000 });
    return '回到登录表单';
  });

  await step('02 手机号 + 密码登录（免验证码）', async () => {
    await page.locator('input[placeholder="请输入邮箱或手机号"]').fill(PHONE);
    await page.locator('input[type="password"]').fill(PASSWORD);
    await page.locator('.auth-card .btn-primary').click();
    await page.waitForSelector('.app .header', { timeout: 10000 });
    await page.waitForSelector('.tabs', { timeout: 10000 });
    await page.screenshot({ path: resolve(SHOTS, '02-browse.png'), fullPage: true });
    assert(!(await page.locator('.edit-mode').count()), '登录后不应处于编辑态');
    return '进入导航主页，浏览态无编辑图标';
  });

  await step('03 切到编辑态', async () => {
    await page.locator('.btn-ghost').click();
    await page.waitForSelector('.app.edit-mode', { timeout: 5000 });
    assert(await page.locator('.edit-note').isVisible(), '蓝底提示条未显示');
    assert(await page.locator('.tab-add').isVisible(), '新建面板入口未显示');
    await page.screenshot({ path: resolve(SHOTS, '03-edit.png'), fullPage: true });
    return '编辑提示条、mini 按钮、添加入口全部出现';
  });

  await step('04 新建面板', async () => {
    await page.locator('.tab-add').click();
    await page.locator('.modal .input').fill(BOARD);
    await page.locator('.modal .btn-solid').click();
    await page.getByText(BOARD, { exact: true }).first().waitFor({ timeout: 10000 });
    await page.screenshot({ path: resolve(SHOTS, '04-board-created.png'), fullPage: true });
    return `面板「${BOARD}」已出现在 Tab 栏`;
  });

  await step('05 新建分栏', async () => {
    await page.locator('.add-board').click();
    await page.locator('.modal .input').fill(COLUMN);
    await page.locator('.modal .btn-solid').click();
    await page.getByText(COLUMN, { exact: true }).first().waitFor({ timeout: 10000 });
    return `分栏「${COLUMN}」已出现`;
  });

  await step('06 新建链接（名称 + URL）', async () => {
    await page.locator('.add-link').first().click();
    const inputs = page.locator('.modal .input');
    await inputs.nth(0).fill(LINK);
    await inputs.nth(1).fill('https://chat.deepseek.com');
    await page.locator('.modal .btn-solid').click();
    await page.locator('.chip', { hasText: LINK }).first().waitFor({ timeout: 10000 });
    await page.screenshot({ path: resolve(SHOTS, '05-content-created.png'), fullPage: true });
    return `链接「${LINK}」已出现`;
  });

  await step('07 搜索框实时过滤', async () => {
    await page.locator('.search input').fill('deepseek');
    await page.waitForTimeout(300);
    const visibleCards = await page.locator('.card:visible').count();
    assert(visibleCards >= 1, '搜索后没有可见卡片');
    await page.screenshot({ path: resolve(SHOTS, '06-search.png'), fullPage: true });
    await page.locator('.search input').fill('zzzz-not-exist');
    await page.waitForTimeout(300);
    assert(await page.getByText('没有匹配的链接').isVisible(), '搜索无结果空状态未显示');
    await page.locator('.search input').fill('');
    return '命中过滤生效；无结果显示空状态';
  });

  await step('08 完成编辑，编辑入口全部消失', async () => {
    await page.locator('.btn-ghost').click();
    await page.waitForSelector('.app:not(.edit-mode)', { timeout: 5000 });
    assert((await page.locator('.chip-actions:visible').count()) === 0, '仍可见链接编辑按钮');
    assert((await page.locator('.add-link:visible').count()) === 0, '仍可见添加链接入口');
    await page.screenshot({ path: resolve(SHOTS, '07-browse-after-edit.png'), fullPage: true });
    return '回到干净浏览态';
  });

  await step('09 删除面板确认弹窗显示级联数量，取消不删', async () => {
    await page.locator('.btn-ghost').click();
    await page.waitForSelector('.app.edit-mode', { timeout: 5000 });
    const tab = page.locator('.tab', { hasText: BOARD }).first();
    await tab.locator('button[title="删除"]').click();
    await page.locator('.warn-box').waitFor({ timeout: 5000 });
    const warn = await page.locator('.warn-box').textContent();
    assert(warn.includes('1 个分栏') && warn.includes('1 个链接'), `级联数量不正确: ${warn}`);
    await page.screenshot({ path: resolve(SHOTS, '08-delete-confirm.png'), fullPage: true });
    await page.locator('.btn-secondary').click();
    assert(await page.getByText(BOARD, { exact: true }).first().isVisible(), '取消后面板消失');
    return `确认文案正确（${warn.trim()}），取消后面板保留`;
  });

  await step('10 刷新页面仍保持登录', async () => {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.app .header', { timeout: 10000 });
    assert(await page.getByText(BOARD, { exact: true }).first().isVisible(), '刷新后面板丢失');
    return 'token 从 localStorage 恢复，数据仍在';
  });

  await step('10b 点击切到目标面板后服务端记住', async () => {
    // 先点一个非目标面板，再点目标面板，确保"点击切换"确实触发了写
    const otherTab = page.locator('.tab').filter({ hasNotText: BOARD }).first();
    if (await otherTab.count()) {
      await otherTab.click();
      await page.waitForTimeout(200);
    }
    const targetTab = page.locator('.tab', { hasText: BOARD }).first();
    assert(await targetTab.count(), `未找到目标面板 ${BOARD}`);
    await targetTab.click();
    await page.waitForTimeout(500);
    const activeName = (await page.locator('.tab.active').textContent()).trim();
    assert(activeName === BOARD, `点击后 active 面板不正确: ${activeName}`);
    // 直接读服务端确认已写入
    const loginRes = await fetch(`${BASE}/api/auth/login/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: PHONE, password: PASSWORD }),
    });
    const token = (await loginRes.json()).data.token;
    const listRes = await fetch(`${BASE}/api/boards`, { headers: { Authorization: `Bearer ${token}` } });
    const listData = (await listRes.json()).data;
    const activeId = listData.active_board_id;
    const targetBoard = listData.boards.find((b) => b.name === BOARD);
    assert(activeId === targetBoard?.id, `服务端 active_board_id 不匹配: ${activeId} vs ${targetBoard?.id}`);
    await page.screenshot({ path: resolve(SHOTS, '10-active-board.png'), fullPage: true });
    return `点击「${BOARD}」后 active=${activeId}，服务端已记住`;
  });

  await step('10c 刷新页面仍停留在记住的面板', async () => {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.app .header', { timeout: 10000 });
    await page.waitForSelector('.tabs', { timeout: 10000 });
    const activeName = (await page.locator('.tab.active').textContent()).trim();
    assert(activeName === BOARD, `刷新后未停留在记住的面板: ${activeName} vs ${BOARD}`);
    const heading = (await page.locator('.page-head h2').textContent()).trim();
    assert(heading === BOARD, `刷新后页面标题不正确: ${heading}`);
    await page.screenshot({ path: resolve(SHOTS, '10c-active-after-reload.png'), fullPage: true });
    return `刷新后仍停在「${BOARD}」`;
  });

  await step('10d 换设备登录自动显示记住的面板', async () => {
    // 全新 browser context = 全新 localStorage，模拟另一台设备首次登录
    const device2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page2 = await device2.newPage();
    try {
      await page2.goto(BASE, { waitUntil: 'networkidle' });
      await page2.waitForSelector('.auth-card', { timeout: 10000 });
      await page2.locator('input[placeholder="请输入邮箱或手机号"]').fill(PHONE);
      await page2.locator('input[type="password"]').fill(PASSWORD);
      await page2.locator('.auth-card .btn-primary').click();
      await page2.waitForSelector('.app .header', { timeout: 10000 });
      await page2.waitForSelector('.tabs', { timeout: 10000 });
      const activeName = (await page2.locator('.tab.active').textContent()).trim();
      assert(activeName === BOARD, `换设备登录未显示记住的面板: ${activeName} vs ${BOARD}`);
      await page2.screenshot({ path: resolve(SHOTS, '10d-active-other-device.png'), fullPage: true });
      return `另一设备登录自动显示「${BOARD}」`;
    } finally {
      await device2.close();
    }
  });

  await step('11 退出登录', async () => {
    await page.getByTitle('退出登录').click();
    await page.waitForSelector('.auth-card', { timeout: 5000 });
    await page.screenshot({ path: resolve(SHOTS, '09-logout.png'), fullPage: true });
    return '回到登录页';
  });

  await step('12 清理测试数据', async () => {
    const loginRes = await fetch(`${BASE}/api/auth/login/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: PHONE, password: PASSWORD }),
    });
    const loginJson = await loginRes.json();
    const token = loginJson.data.token;
    const listRes = await fetch(`${BASE}/api/boards`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const listJson = await listRes.json();
    const boards = listJson.data.boards.filter((b) => b.name.includes(STAMP));
    for (const b of boards) {
      await fetch(`${BASE}/api/boards/${b.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    return `清理 ${boards.length} 个测试面板`;
  });
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.length - passed;
const now = new Date().toLocaleString('zh-CN');
const lines = [
  '# SaaS 个人导航 · 人工模拟测试报告',
  '',
  `- 执行时间：${now}`,
  `- 方式：真实 Chrome（headless）+ Playwright 驱动，按人的操作顺序点击表单与按钮`,
  '- 测试账号与密码从 secrets.env 读取；报告中已脱敏（免验证码，仅验证密码）',
  `- 结果：**${passed} 通过 / ${failed} 失败 / 共 ${results.length} 步**`,
  `- 页面控制台错误数：${consoleErrors.length}`,
  '',
  '| # | 操作步骤 | 结果 | 说明 |',
  '|---|----------|------|------|',
  ...results.map((r, i) => `| ${i + 1} | ${r.name} | ${r.status} | ${sanitize(r.detail).replace(/\|/g, '\\|')} |`),
  '',
  '## 截图产物',
  '',
  ...readdirSync(SHOTS).sort().map((f) => `- \`screenshots/${f}\``),
  '',
  '## 控制台错误',
  '',
  ...(consoleErrors.length ? consoleErrors.map((e) => `- ${e}`) : ['- 无']),
  '',
];
writeFileSync(resolve(HERE, 'manual-simulation-report.md'), lines.join('\n'), 'utf8');
console.log(`\n结果: ${passed} PASS / ${failed} FAIL，报告已写入 back-box-testing/manual-simulation-report.md`);
process.exit(failed === 0 ? 0 : 1);
