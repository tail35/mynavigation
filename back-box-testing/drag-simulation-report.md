# NavHub 拖拽专项 · 模拟手工测试报告

- 执行时间：2026/12/24 00:38:16
- 方式：真实 Chrome（headless）+ Playwright 原生鼠标拖拽
- 结果：**9 通过 / 0 失败 / 共 9 步**
- 页面控制台错误数：0

| # | 操作步骤 | 结果 | 说明 |
|---|----------|------|------|
| 1 | 01 登录并准备两个测试面板与分栏链接 | PASS | 面板 90/91，4 分栏 7 链接 |
| 2 | 02 同分栏内 chip 换序：a1 拖到 a3 之后 | PASS | A1 = a2 → a3 → a1 |
| 3 | 03 同面板内 chip 跨分栏：a1 从 A1 拖到 A2 | PASS | A1=a2,a3 \| A2=a4,a1 |
| 4 | 04 chip 跨 Tab：悬停 B 自动切换后落入 B1 | PASS | B1 = b1 → b2 → a1，Tab 已自动切换 |
| 5 | 05 同面板内分栏换序：B1 拖到 B2 右侧 | PASS | B 分栏 = B2 → B1 |
| 6 | 06 分栏跨 Tab：B1 拖到 A Tab 悬停切换并插入 A 分栏首位 | PASS | A 分栏 = B1 → A1 → A2 |
| 7 | 07 刷新页面验证持久化与高度驱动布局重算 | PASS | 刷新后列宽 445px 445px 445px \| B1:445px/1列, A1:445px/1列, A2:445px/1列 |
| 8 | 08 浏览态禁止拖拽 | PASS | 编辑控件与拖拽手柄全部隐藏 |
| 9 | 09 清理测试面板并恢复原 active 面板 | PASS | 已删除 90/91，恢复 active=25 |

## 拖拽截图

- `screenshots/drag-01-chip-cross-tab.png`
- `screenshots/drag-02-column-cross-tab.png`

## 控制台错误

- 无
