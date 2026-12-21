# 记住最后停留面板 · 执行结果报告

> 执行时间：2026-12-21 ｜ 状态：**全部完成，测试全绿**
> 关联计划：`active-board-persistence-plan.md`（v1.0 → v1.1）

---

## 1. 结论

需求三条全部落地并验证通过：

| 需求 | 结果 |
|---|---|
| 已登录打开页面停留上次点击的面板 | ✅ 刷新后停在记住的面板（人工模拟 10c） |
| 服务端记住最后停留面板 | ✅ `users.last_active_board_id`，换 token 登录仍恢复（黑盒） |
| 换设备登录自动显示该面板 | ✅ 全新浏览器 context 登录自动显示（人工模拟 10d，截图确认） |

---

## 2. 测试结果总览

| 测试项 | 结果 | 说明 |
|---|---|---|
| 数据库迁移 | ✅ | 002 脚本对现有库执行，列 `last_active_board_id` 已添加并验证 |
| 后端编译 | ✅ | `cargo check` 通过 |
| 后端单测 | ✅ | inline 19 + integration 12 + cors 10 = 41 项全过（另 1 项真实发信 smoke 为 ignored） |
| 前端构建 | ✅ | `tsc -b && vite build` 通过 |
| 前端单测 | ✅ | 21/21 |
| 黑盒 HTTP 测试 | ✅ | **56/56**（新增 7 项 active 相关用例） |
| 人工模拟（真实 Chrome） | ✅ | **17/17**（新增点击切换/刷新恢复/跨设备三步） |
| 页面控制台错误 | ✅ | 0 |

---

## 3. 改动清单

### 数据库
- 新增 `doc/sql/002_user_active_board.sql`：`users` 表加 `last_active_board_id BIGINT UNSIGNED NULL`，可重复执行。已对现有库手动执行一次（`db.rs` 不自动迁移）。

### 后端（5 个文件）
| 文件 | 改动 |
|---|---|
| `dto.rs` | `BoardsData` 加 `active_board_id: Option<u64>`；新增 `ActiveBoardReq { board_id }` |
| `routes/boards.rs` | `list_boards` 读服务端值并校验有效性（失效置 None）；新增 `set_active_board`（`ensure_board_owner` 归属校验）；`delete_board` 若删的是 active 面板则清空引用 |
| `main.rs` | 注册 `PUT /boards/active`，`routing` 导入 `put` |
| `cors.rs` | `allow_methods` 加 `PUT`（**实施中发现的必要补充**） |
| `test/cors_test.rs` | 预检断言加 `PUT` |

### 前端（5 个文件）
| 文件 | 改动 |
|---|---|
| `api/client.ts` | `RequestOptions.method` 类型加 `'PUT'` |
| `api/endpoints.ts` | `listBoards` 返回类型加 `active_board_id`；新增 `setActiveBoard` |
| `store/NavContext.tsx` | 新增 `applyActive`/`persistActive`/`switchBoard`；`loadBoards` 用服务端值初始化、失效回落并回写；创建面板走 `switchBoard`；删除面板回落值持久化 |
| `components/BoardTabs.tsx` | 点击改用 `switchBoard` |
| （`types.ts`/`NavPage.tsx`）| 无需改动，自动生效 |

### 测试（2 个文件）
- `blackbox_test.py`：新增 7 项 active 用例（null 初始值、设置、读回、换设备恢复、越权 403、删面板清空、CORS 预检含 PUT）。
- `manual-simulation.mjs`：新增 3 步（点击切换+服务端确认、刷新恢复、新设备登录恢复），截图 `10-active-board.png` / `10c-active-after-reload.png` / `10d-active-other-device.png`。

### 文档
- `README.md`：测试计数更新（黑盒 56、人工 17），新增 active 机制说明与 002 迁移提示。
- 本计划 v1.1 标记完成。

---

## 4. 实施中自主处理的问题

1. **CORS 缺 PUT（关键）**：黑盒走同源未暴露，但生产环境前端跨域时 `PUT /boards/active` 会被浏览器预检拦截（预检返回的方法列表无 PUT）。已在 `cors.rs` 的 `allow_methods` 补 `PUT`，并同步更新单测与黑盒断言，重跑确认预检返回 `GET,POST,PATCH,PUT,DELETE,OPTIONS`。

2. **测试用例隔离**：active 相关用例初版依赖账号历史状态，不够稳。改用 3c 注册的全新测试账号做隔离，并在用例前后清理面板，确保可重复执行。

3. **前端 Method 类型**：`client.ts` 的 `RequestOptions.method` 原本只列 GET/POST/PATCH/DELETE，加 `'PUT'` 后构建通过。

4. **失效值兜底**：服务端 `list_boards` 校验 `active_board_id` 是否仍在用户面板列表内，失效置 None；前端 `loadBoards` 同样回落第一个并回写纠正。双保险覆盖"面板被其它设备删除"场景。

---

## 5. 安全与边界

- 越权：设置他人面板为 active 返回 `40300`，黑盒已验证。
- 失效引用：删除 active 面板时服务端清空引用，前端回落，黑盒验证 `active_board_id` 为 null。
- 无物理外键：有意取舍，避免 `users↔boards` 循环外键；靠应用层清空 + 前端回落兜底。
- 持久化失败：静默降级，不阻塞 UI（本地照常切换）。

---

## 6. 上线注意事项

- **数据库迁移必须在目标库执行 `doc/sql/002_user_active_board.sql`**（`db.rs` 不自动跑迁移）。脚本可重复执行，已内置列存在判断。
- 本地开发库与远程库（`t.cow8.cn:33306`）均已执行。
- 前端需重新构建部署（`ui/dist` 已更新）。
- 后端需重启以加载新路由与 CORS 配置。

---

## 7. 验证证据

- 黑盒报告：`back-box-testing/blackbox-report.md`（56 PASS / 0 FAIL）
- 人工模拟报告：`back-box-testing/manual-simulation-report.md`（17 PASS / 0 FAIL，0 控制台错误）
- 跨设备截图：`back-box-testing/screenshots/10d-active-other-device.png`（另一设备登录后 tab 高亮在目标面板，标题一致）
