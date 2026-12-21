# 记住最后停留面板 · 落地分析计划

> 版本：v1.1 ｜ 日期：2026-12-21 ｜ 状态：**已实施完成，全部测试通过**（详见 `active-board-implementation-report.md`）
> 目标：服务端按用户记住"最后一次停留的面板"，打开页面/换设备登录后自动回到该面板。
> Q1–Q6 全部按推荐默认值执行；实施中额外补了一处：CORS 允许方法加 `PUT`（否则跨域预检会拦截 active 接口）。

---

## 1. 需求理解与验收标准

| 编号 | 需求 | 验收标准 |
|---|---|---|
| R1 | 已登录打开页面，停留在上次点击的面板 | 点击面板 B → 刷新页面 → 仍显示面板 B |
| R2 | 服务端记住最后停留面板 | 面板 ID 存数据库 `users` 表，不在浏览器 localStorage |
| R3 | 换设备登录自动显示该面板 | 设备 A 停在面板 B → 设备 B 登录 → 自动显示面板 B |
| R4 | 不破坏现有行为 | 首次登录/无记录/面板被删 → 回落第一个面板，与现状一致 |

**关键语义澄清**：R3 表明这是**全局单值**（任何设备最后一次点击都会覆盖，其他设备登录读这个值），不是"每台设备各记各的"。这决定了存储方案选 users 单列即可，无需设备维度。

---

## 2. 现状诊断（为什么现在做不到）

逐文件核对后的结论：

| 位置 | 现状 | 问题 |
|---|---|---|
| `ui/src/store/NavContext.tsx:43` | `activeBoardId` 是 `useState`（纯内存） | 刷新即丢失，归零 |
| `NavContext.tsx:77-81` | `normalizeActive()` 只做"当前值若不在列表则回落第一个" | 每次加载必然回落到第一个面板 |
| `NavContext.tsx:83-94` | `loadBoards()` 拉全量面板后调 `normalizeActive` | 服务端没返回"上次面板"，前端无从恢复 |
| `BoardTabs.tsx:14` | `onClick={() => setActiveBoardId(board.id)}` | 点击只改内存，不通知服务端 |
| `backend/src/dto.rs:66` | `BoardsData { boards }` | 响应里没有 active 字段 |
| `backend/src/routes/boards.rs:20` | `list_boards` 只查面板 | 无用户偏好读写 |
| 数据库 | `users` / `boards` 表 | 无"最后面板"字段 |

**一句话**：整条链路没有任何持久化，落后面板是"前端内存态 + 固定回落第一个"的组合。

---

## 3. 核心设计决策

### 3.1 存储方案对比

| 方案 | 做法 | 优点 | 缺点 | 结论 |
|---|---|---|---|---|
| **A. users 加一列** | `users.last_active_board_id` | 单值语义完全吻合；查询零 JOIN；天然按用户隔离；改动最小 | 每用户只能记一个（正是需求） | ✅ **推荐** |
| B. 新建 preferences 表 | `user_prefs(user_id,key,value)` | 可扩展到其它偏好 | 为单值建表过度设计；多一次查询 | ❌ 不采用 |
| C. boards 加 is_active | `boards.is_last_active` | —— | 需更新多行、并发竞态、语义是"多选中一个" | ❌ 不采用 |

**选 A**。需求是"全局最后一次点击"，一个用户一个值，users 单列是最直接、最省的实现。

### 3.2 读写策略

- **写入时机**：用户点击 tab、创建面板后自动切换、删除当前面板后回落——这三类"active 变化"都持久化。
- **读取时机**：并入 `GET /api/boards` 响应（新增 `active_board_id` 字段），一次请求拿全，不增加往返。
- **失效兜底**：服务端返回的值若不在面板列表（被其它设备删了），前端回落第一个并回写纠正。
- **失败降级**：持久化 API 失败不阻塞 UI（本地照常切换，静默或轻提示）。

### 3.3 数据流

```
写入：点击 tab B
  BoardTabs → switchBoard(B)
    ├─ setActiveBoardId(B)        本地立即切换（乐观）
    └─ PUT /api/boards/active     服务端记住（{board_id: B}）
         └─ UPDATE users SET last_active_board_id=B WHERE id=当前用户

读取：打开页面 / 换设备登录
  loadBoards() → GET /api/boards
    ├─ boards: [...]                面板列表
    └─ active_board_id: B           服务端记住的值
  → 前端把 activeBoardId 设为 B（若 B 有效）
    └─ 若 B 失效（面板已删）→ 回落第一个 + 回写纠正
```

---

## 4. 改动清单（逐文件）

### 4.1 数据库（新增增量脚本，不改动 001）

新增 `doc/sql/002_user_active_board.sql`：

```sql
-- 记住用户最后停留的面板（全局单值；失效由前端回落兜底）
ALTER TABLE users
  ADD COLUMN last_active_board_id BIGINT UNSIGNED NULL
  COMMENT '最后停留的面板ID';
-- 不建物理外键：避免 users↔boards 循环外键；面板删除由应用层清空（见 4.2 delete_board）。
```

> ⚠️ `db.rs` 只建连接池、不自动跑迁移。需**手动**对现有库执行一次该脚本（上线步骤里列明）。001 初始化脚本是否同步补列：建议**不改 001**，保持"001 建基础结构 + 002 增量"的清晰历史；新库按顺序执行 001→002。

### 4.2 后端（4 个文件）

| 文件 | 改动 |
|---|---|
| `dto.rs` | `BoardsData` 增加 `active_board_id: Option<u64>`；新增 `ActiveBoardReq { board_id: u64 }` |
| `routes/boards.rs` | ① `list_boards`：额外查 `SELECT last_active_board_id FROM users WHERE id=?` 填入响应（若值为空或对应面板不在列表 → 置 None）；② 新增 `set_active_board` handler：`ensure_board_owner` 校验归属 → `UPDATE users SET last_active_board_id=? WHERE id=?`；③ `delete_board`：若被删 id == 当前 last_active_board_id，一并清空（保持服务端自洽） |
| `main.rs` | 路由表加 `.route("/boards/active", put(boards::set_active_board))`；`routing` 导入加 `put` |
| `models.rs` | 不改（`last_active_board_id` 用 `query_scalar` 单独读，保持 `User` 结构干净，避免污染 `/auth/me`） |

**API 契约**：

| 方法 | 路径 | Body | 成功 | 失败 |
|---|---|---|---|---|
| PUT | `/api/boards/active` | `{"board_id": 123}` | `200 {"code":0,...}` | 非本人面板 → `403/40300`；board_id 非法 → `400/40000` |
| GET | `/api/boards` | — | 响应 `data` 增 `active_board_id`（`number \| null`） | 不变 |

> 错误码表（40000/40300/40400）已够用，**无需新增错误码**。归属校验复用现成的 `ensure_board_owner()`。

### 4.3 前端（4 个文件）

| 文件 | 改动 |
|---|---|
| `api/endpoints.ts` | `listBoards` 返回类型加 `active_board_id: number \| null`；新增 `setActiveBoard: (boardId: number) => request<null>('/boards/active', { method: 'PUT', body: { board_id: boardId } })` |
| `store/NavContext.tsx` | ① 新增 `switchBoard(id)`：本地 `setActiveBoardId(id)` + 调 `api.setActiveBoard(id)`（失败静默/轻提示，不回滚）；② `loadBoards`：用响应 `active_board_id` 初始化 active（有效值直接用，失效回落第一个并回写）；③ 创建面板成功后调 `switchBoard(newId)`；④ 删除面板后的 `normalizeActive` 回落也要持久化（回写服务端） |
| `components/BoardTabs.tsx` | `onClick` 从 `setActiveBoardId` 改为 `switchBoard` |
| `pages/NavPage.tsx` | 不改（读的是 `activeBoardId`，自动生效） |

> 关键：`switchBoard` 与 `setActiveBoardId` 并存——前者用于"用户主动切换/需要持久化"，后者保留给"系统回落"等内部场景，避免误触发写。

### 4.4 测试

| 测试 | 改动 |
|---|---|
| `back-box-testing/blackbox_test.py` | 新增用例：① 设置 active board → 重新登录拿新 token → `GET /boards` 返回该 `active_board_id`；② 设置他人 board → 403；③ 删除当前 active board → 响应 `active_board_id` 为 null/回落；④ 未设置时 `active_board_id` 为 null |
| `back-box-testing/manual-simulation.mjs` | 新增步骤：登录后点击第 2 个面板 → reload → 断言仍在第 2 个；再用新 context（模拟另一设备）登录 → 断言停在第 2 个。截图归档到 `screenshots/` |
| 后端单测 | 无需新增（纯 SQL 逻辑，靠黑盒覆盖） |
| 前端单测 | 无需新增（无新纯函数） |

---

## 5. 边界情况与失效处理

| 场景 | 处理 | 理由 |
|---|---|---|
| 首次登录 / 无记录 | `active_board_id=null` → 回落第一个 | 与现状一致（R4） |
| 面板被其它设备删除 | 服务端返回值不在列表 → 前端回落第一个并回写纠正 | 跨设备删除必然产生失效引用 |
| 删除"当前 active"面板 | `delete_board` 应用层清空该用户的 `last_active_board_id` | 服务端自洽，减少失效窗口 |
| 持久化请求失败 | 本地照常切换，不回滚，静默或轻 toast | 记住面板是增强体验，不能阻塞主流程 |
| 多设备快速交替点击 | 后写覆盖先写（last-write-wins） | 符合"全局最后一次"语义，无需锁 |
| 用户无任何面板 | `active_board_id=null`，显示空状态 | 现有 `EmptyState` 已覆盖 |
| 他人面板 ID | `ensure_board_owner` 拦截 → 403 | 防越权写 |

---

## 6. 待确认问题（均已给推荐默认值，认可即回"按默认方案执行"）

| 编号 | 问题 | 推荐默认值 |
|---|---|---|
| Q1 | 存储粒度：全局单值 vs 每设备独立 | **全局单值**（users 一列），符合"换设备显示该面板"原话 |
| Q2 | 读取方式：并入 `GET /boards` vs 独立接口 | **并入 `GET /boards`**，一次请求拿全 |
| Q3 | 是否把 `last_active_board_id` 塞进 `User`/JWT | **不塞**，单独字段读取，保持 `/auth/me` 干净 |
| Q4 | 数据库迁移：改 001 vs 新增 002 | **新增 002 增量脚本**，手动执行一次，001 不动 |
| Q5 | 失效值处理 | **前端回落第一个 + 回写**；服务端删面板时清空 |
| Q6 | 持久化失败 | **不阻塞 UI，静默降级** |

---

## 7. 实施步骤（确认后执行）

1. **DB**：执行 `002_user_active_board.sql`（对现有库）；本地开发库同步执行。
2. **后端**：dto → boards.rs（读/写/删清空）→ main.rs 路由 → `cargo check` + `cargo test`。
3. **前端**：endpoints → NavContext（switchBoard + loadBoards 恢复 + 创建/删除回写）→ BoardTabs → `npm run build` + `npm test`。
4. **测试**：启动后端 → 黑盒全量（新增用例）→ 人工模拟全量（跨设备场景）→ 截图核对。
5. **文档收尾**：更新 README（新 API/行为）、写实施报告、更新本计划状态为 v1.1 已完成。

**风险点**：数据库迁移需手动执行，务必在测试库先验证；`users↔boards` 不加物理外键是有意取舍，靠应用层+前端兜底。

---

## 8. 附：为什么不用 localStorage

需求明确要求"服务器记住"，且要跨设备。localStorage 是**设备本地**存储，无法跨设备同步；若只用 localStorage，设备 B 登录时读不到设备 A 的点击。因此必须服务端持久化。localStorage 仅可作为"服务端不可用时的临时兜底"——本方案不需要，服务端已足够可靠。
