# SaaS 个人导航 · 人工模拟测试报告

- 执行时间：2026/12/24 00:38:57
- 方式：真实 Chrome（headless）+ Playwright 驱动，按人的操作顺序点击表单与按钮
- 测试账号与密码从 secrets.env 读取；报告中已脱敏（免验证码，仅验证密码）
- 结果：**17 通过 / 0 失败 / 共 17 步**
- 页面控制台错误数：0

| # | 操作步骤 | 结果 | 说明 |
|---|----------|------|------|
| 1 | 01 打开应用并进入登录页 | PASS | 登录页渲染正常（左品牌渐变 + 右表单） |
| 2 | 01b 注册页新表单：邮箱必填 + 手机号选填 + 邮箱验证码 | PASS | 邮箱必填、手机号选填、验证码发邮箱，旧 tab 切换已移除 |
| 3 | 01c 切回登录页 | PASS | 回到登录表单 |
| 4 | 02 手机号 + 密码登录（免验证码） | PASS | 进入导航主页，浏览态无编辑图标 |
| 5 | 03 切到编辑态 | PASS | 编辑提示条、mini 按钮、添加入口全部出现 |
| 6 | 04 新建面板 | PASS | 面板「人工模拟面板-920359」已出现在 Tab 栏 |
| 7 | 05 新建分栏 | PASS | 分栏「模拟分栏-920359」已出现 |
| 8 | 06 新建链接（名称 + URL） | PASS | 链接「模拟链接deepseek-920359」已出现 |
| 9 | 07 搜索框实时过滤 | PASS | 命中过滤生效；无结果显示空状态 |
| 10 | 08 完成编辑，编辑入口全部消失 | PASS | 回到干净浏览态 |
| 11 | 09 删除面板确认弹窗显示级联数量，取消不删 | PASS | 确认文案正确（其下 1 个分栏、1 个链接会被一并删除，此操作不可撤销。），取消后面板保留 |
| 12 | 10 刷新页面仍保持登录 | PASS | token 从 localStorage 恢复，数据仍在 |
| 13 | 10b 点击切到目标面板后服务端记住 | PASS | 点击「人工模拟面板-920359」后 active=92，服务端已记住 |
| 14 | 10c 刷新页面仍停留在记住的面板 | PASS | 刷新后仍停在「人工模拟面板-920359」 |
| 15 | 10d 换设备登录自动显示记住的面板 | PASS | 另一设备登录自动显示「人工模拟面板-920359」 |
| 16 | 11 退出登录 | PASS | 回到登录页 |
| 17 | 12 清理测试数据 | PASS | 清理 1 个测试面板 |

## 截图产物

- `screenshots/01-login.png`
- `screenshots/01b-register-form.png`
- `screenshots/02-browse.png`
- `screenshots/03-edit.png`
- `screenshots/04-board-created.png`
- `screenshots/05-content-created.miora`
- `screenshots/05-content-created.png`
- `screenshots/06-search.png`
- `screenshots/07-browse-after-edit.png`
- `screenshots/08-delete-confirm.png`
- `screenshots/09-logout.png`
- `screenshots/10-active-board.png`
- `screenshots/10-real-data-chip.png`
- `screenshots/10c-active-after-reload.png`
- `screenshots/10d-active-other-device.png`
- `screenshots/11-layout-single-first.png`
- `screenshots/12-layout-single-mode.png`
- `screenshots/13-three-col-larger-font.png`
- `screenshots/14-final-clean.png`
- `screenshots/15-adaptive-1440.png`
- `screenshots/16-adaptive-1920.png`
- `screenshots/17-adaptive-1280.png`
- `screenshots/18-adaptive-1600.png`
- `screenshots/19-adaptive-2200.png`
- `screenshots/20-single-column-not-full.png`
- `screenshots/drag-01-chip-cross-tab.png`
- `screenshots/drag-02-column-cross-tab.png`
- `screenshots/layout-equal-1440.png`
- `screenshots/layout-final-1440.png`
- `screenshots/layout-final-1920.png`
- `screenshots/layout-height-driven-1440x700.png`
- `screenshots/layout-height-driven-1440x900.miora`
- `screenshots/layout-height-driven-1440x900.png`
- `screenshots/layout-height-driven-1920x1080.png`

## 控制台错误

- 无
