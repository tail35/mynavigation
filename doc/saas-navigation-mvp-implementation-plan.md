# SaaS 个人导航 · 实现 Plan（AI 落地版）

> **文档性质**：这是「照着就能写」的实现蓝图，不是概念设计。所有选型、路径、字段、接口、函数名、验收标准均已定死，执行者不需要再做设计决策。
>
> **依据**：`saas-navigation-mvp-design.md`（功能/交互/UI）、`saas-navigation-mvp-ui.html`（UI 原型四视图）、`webguide.html`（现有三级结构）。
>
> **范围**：仅 MVP，与设计文档保持一致。设计文档里列入「不做」的功能，本 plan 一律不实现。

---

## 0. 先纠偏（执行前必读）

| # | 原始表述 | 问题 | 本 Plan 的修正 |
|---|---|---|---|
| 1 | `csss` | 拼写错误 | 统一为 CSS，使用 CSS Variables 管理设计-token，不引入 Tailwind |
| 2 | 前端 React | 无类型约束，AI 生成代码易出隐性 bug | **React 19 + TypeScript 5**，所有 API 响应、数据模型均有 interface |
| 3 | 手机号 + 验证码注册 | 无短信服务商则验证码发不出去，功能等同不可用 | 抽象 `CodeSender` 通道：MVP 默认 `dev`（6 位码打到后端日志），配了 SMTP 则走邮件；短信接口预留但 MVP 不接 |
| 4 | 前端放 `ui`、后端放 `backend` | 缺统一根目录与部署边界 | 项目根 `my-navigation/` 下 `ui/`、`backend/`、`doc/` 平级；**开发期 Vite proxy，生产期 Axum 托管 `ui/dist`，单端口 8080** |
| 5 | MySQL（未指定版本） | 5.7 的 utf8mb4 索引长度限制会踩坑 | 锁定 **MySQL 8.0+**，字符集 `utf8mb4` / `utf8mb4_unicode_ci` |
| 6 | 未提表名规范 | `columns` 在 MySQL 中是保留字，建表/查询易冲突 | 分栏表名定为 **`nav_columns`**，对象名仍叫 Column |
| 7 | 未提状态管理 | 若引入 Redux 会违背最简原则 | 不引 Redux/Zustand，用 React Context + hooks 即可 |
| 8 | 未提路由 | 只有登录页和导航页 | 不引 react-router，用 `auth` 状态条件渲染两个页面 |

---

## 1. 技术栈锁定

| 层 | 选型 | 版本 | 理由 |
|---|---|---|---|
| 后端语言/框架 | Rust + **Axum** | axum 0.8 | Tokio 官方维护、类型安全、Tower 中间件生态成熟、AI 训练语料充足 |
| 异步运行时 | tokio | 1.x（features = full） | Axum 依赖 |
| 数据库驱动 | **sqlx** | 0.8（mysql, runtime-tokio, tls-rustls, macros） | 编译期校验 SQL，写错 SQL 编译期即报错，最适合 AI 落地 |
| 密码哈希 | argon2 | 0.5 | 纯 Rust，无 C 依赖 |
| JWT | jsonwebtoken | 9.x | 无状态会话，最简 |
| 配置 | dotenvy | 0.15 | 读 `.env` |
| 中间件 | tower-http | 0.6（cors, fs, trace） | CORS / 静态托管 / 日志 |
| 序列化 | serde + serde_json | 1.x | — |
| 时间 | chrono | 0.4 | 与 MySQL DATETIME 映射 |
| 前端 | React + TypeScript + Vite | React 19 / TS 5 / Vite 6+ | 用户指定框架 + 类型安全 |
| HTTP | 原生 `fetch` 封装 | — | 不引 axios |
| 样式 | 原生 CSS + CSS Variables | — | 按设计文档 token |
| 图标 | 内联 SVG symbol | — | 复用 UI 原型中的图标库 |
| 数据库 | MySQL | 8.0+ | 用户指定 |

---

## 2. 目录结构（固定，不得随意改名）

```
my-navigation/
├── doc/                                   # 已存在：设计文档、UI 原型、本 Plan
│   ├── webguide.html
│   ├── saas-navigation-mvp-design.md
│   ├── saas-navigation-mvp-ui.html
│   ├── saas-navigation-mvp-implementation-plan.md
│   └── sql/
│       └── 001_init.sql                   # 建库建表脚本（见 §4）
├── backend/
│   ├── Cargo.toml
│   ├── .env.example                       # 配置模板（见 §3）
│   ├── .env                               # 本地真实配置（不提交 git）
│   └── src/
│       ├── main.rs                        # 启动、路由装配、静态托管
│       ├── config.rs                      # 从 .env 读取 Config
│       ├── db.rs                          # sqlx MySqlPool 初始化
│       ├── error.rs                       # AppError + IntoResponse（统一响应）
│       ├── response.rs                    # ApiResponse<T> 信封
│       ├── state.rs                       # AppState { pool, config }
│       ├── auth.rs                        # JWT 签发/校验、密码哈希、鉴权中间件
│       ├── code.rs                        # 验证码生成/校验/CodeSender 通道
│       ├── models.rs                      # User / Board / NavColumn / Link 结构体
│       ├── dto.rs                         # 请求/响应 DTO（serde）
│       └── routes/
│           ├── mod.rs                     # 路由汇总
│           ├── auth.rs                    # /api/auth/*
│           ├── boards.rs                  # /api/boards*
│           ├── columns.rs                 # /api/columns/*
│           └── links.rs                   # /api/links/*
├── ui/
│   ├── package.json
│   ├── vite.config.ts                     # proxy /api → http://localhost:8080
│   ├── tsconfig.json
│   ├── index.html
│   ├── .env.example                       # VITE_API_BASE_URL=/api
│   └── src/
│       ├── main.tsx                       # 挂载 React
│       ├── App.tsx                        # 登录页/导航页条件渲染
│       ├── types.ts                       # 所有数据模型 interface
│       ├── api/
│       │   ├── client.ts                  # fetch 封装 + token 注入 + 错误抛出
│       │   └── endpoints.ts               # 所有接口调用函数
│       ├── store/
│       │   ├── AuthContext.tsx            # token / user / login / logout
│       │   └── NavContext.tsx             # boards / activeBoard / editMode / search
│       ├── components/
│       │   ├── Icons.tsx                  # SVG symbol 定义 + Icon 组件
│       │   ├── Header.tsx                 # Logo / 搜索 / 用户 / 编辑切换
│       │   ├── BoardTabs.tsx              # 面板 Tab 栏 + 新建入口
│       │   ├── ColumnCard.tsx             # 分栏卡片
│       │   ├── LinkItem.tsx               # 链接条目 + 编辑态操作按钮
│       │   ├── Modal.tsx                  # 通用弹窗壳
│       │   ├── BoardModal.tsx             # 新增/编辑面板
│       │   ├── ColumnModal.tsx            # 新增/编辑分栏
│       │   ├── LinkModal.tsx              # 新增/编辑链接
│       │   ├── ConfirmModal.tsx           # 删除二次确认
│       │   ├── EmptyState.tsx             # 四种空状态
│       │   └── Toast.tsx                  # 轻提示
│       ├── pages/
│       │   ├── AuthPage.tsx               # 登录/注册页
│       │   └── NavPage.tsx                # 导航主页（浏览态+编辑态）
│       └── styles/
│           ├── tokens.css                 # 设计变量（从 UI 原型提取）
│           ├── auth.css
│           └── nav.css
└── README.md                              # 本地启动步骤（见 §8）
```

---

## 3. 环境配置（`.env`）

### 3.1 `backend/.env.example`

```dotenv
# 服务
PORT=8080
RUST_LOG=info

# 数据库（MySQL 8.0+）
DATABASE_URL=mysql://navuser:navpass@localhost:3306/navigation?charset=utf8mb4

# JWT（必须替换为 32 位以上随机字符串，禁止提交真实值）
JWT_SECRET=please-change-this-to-a-long-random-secret-32chars-min
JWT_EXPIRE_DAYS=7

# 验证码通道：dev | smtp   （MVP 默认 dev，验证码打印到后端日志）
CODE_SENDER=dev
CODE_TTL_SECONDS=300
CODE_RETRY_SECONDS=60

# SMTP（CODE_SENDER=smtp 时必填）
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
```

### 3.2 `ui/.env.example`

```dotenv
VITE_API_BASE_URL=/api
```

### 3.3 配置读取规则

- `Config::from_env()` 用 `dotenvy::dotenv()` 加载，必填项缺失时 **panic 并打印明确字段名**，不允许静默默认值。
- `JWT_SECRET`、`DATABASE_URL` 无默认值。
- 密码、密钥类字段一律不进 git（`.gitignore` 写入 `.env`、`target/`、`node_modules/`、`dist/`）。

---

## 4. 数据库设计

### 4.1 `doc/sql/001_init.sql`（完整执行脚本）

```sql
CREATE DATABASE IF NOT EXISTS navigation
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;
USE navigation;

-- 用户
CREATE TABLE IF NOT EXISTS users (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email         VARCHAR(120) NULL,
  phone         VARCHAR(20)  NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_users_email (email),
  UNIQUE KEY uk_users_phone (phone),
  CONSTRAINT chk_user_target CHECK (email IS NOT NULL OR phone IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 面板
CREATE TABLE IF NOT EXISTS boards (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    BIGINT UNSIGNED NOT NULL,
  name       VARCHAR(64) NOT NULL,
  position   INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_boards_user (user_id, position),
  CONSTRAINT fk_boards_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 分栏（表名不用 columns，避开 MySQL 保留字）
CREATE TABLE IF NOT EXISTS nav_columns (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  board_id   BIGINT UNSIGNED NOT NULL,
  name       VARCHAR(64) NOT NULL,
  position   INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_cols_board (board_id, position),
  CONSTRAINT fk_cols_board FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 链接
CREATE TABLE IF NOT EXISTS links (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  column_id   BIGINT UNSIGNED NOT NULL,
  name        VARCHAR(64) NOT NULL,
  url         VARCHAR(2048) NOT NULL,
  position    INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_links_col (column_id, position),
  CONSTRAINT fk_links_col FOREIGN KEY (column_id) REFERENCES nav_columns(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 验证码
CREATE TABLE IF NOT EXISTS verification_codes (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  target     VARCHAR(120) NOT NULL COMMENT '邮箱或手机号',
  purpose    VARCHAR(16)  NOT NULL COMMENT 'register|login|reset',
  code_hash  CHAR(64) NOT NULL COMMENT 'SHA256(code + JWT_SECRET)',
  expires_at DATETIME NOT NULL,
  used_at    DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_code_lookup (target, purpose, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 4.2 设计约定（必须遵守）

- **不加 `(parent_id, position)` 唯一索引**：排序用相邻交换，交换瞬间会短暂重复，加唯一索引会报错。
- **级联删除全部交给外键 `ON DELETE CASCADE`**，后端删除面板时只删 `boards` 一行，不手写三条 DELETE。
- **归属校验**：所有分栏/链接的改删接口，必须先 JOIN 回 `users.id = 当前用户`，否则会越权。SQL 形如：
  `SELECT c.id FROM nav_columns c JOIN boards b ON c.board_id=b.id WHERE c.id=? AND b.user_id=?`
- **position 生成**：新增时取 `MAX(position)+1`（同层内），不要求连续。
- **时间统一存 UTC**，前端展示用本地时区格式化。

---

## 5. API 契约

### 5.1 统一响应信封

成功：
```json
{ "code": 0, "message": "ok", "data": { } }
```
失败：
```json
{ "code": 40002, "message": "验证码错误或已过期", "data": null }
```

HTTP 状态码与业务码并存：`2xx` 成功，`4xx/5xx` 失败。前端只按 `code !== 0` 判断错误并展示 `message`。

### 5.2 错误码表（固定）

| code | HTTP | 含义 |
|---|---|---|
| 0 | 200 | 成功 |
| 40000 | 400 | 通用参数错误 |
| 40001 | 400 | 账号格式错误（非邮箱/手机号） |
| 40002 | 400 | 验证码错误或已过期 |
| 40003 | 400 | 密码错误 |
| 40004 | 409 | 账号已注册 |
| 40005 | 400 | URL 格式错误（非 http/https） |
| 40006 | 429 | 验证码发送过于频繁 |
| 40100 | 401 | 未登录或 token 无效/过期 |
| 40300 | 403 | 无权访问该资源 |
| 40400 | 404 | 资源不存在 |
| 50000 | 500 | 服务器内部错误 |

### 5.3 端点总表

| 方法 | 路径 | 鉴权 | 请求体 | 成功 data |
|---|---|---|---|---|
| POST | `/api/auth/code/send` | 否 | `{account, purpose}` | `null` |
| POST | `/api/auth/register` | 否 | `{account, password, code}` | `{token, user}` |
| POST | `/api/auth/login/password` | 否 | `{account, password}` | `{token, user}` |
| POST | `/api/auth/login/code` | 否 | `{account, code}` | `{token, user}` |
| GET | `/api/auth/me` | 是 | — | `{user}` |
| GET | `/api/boards` | 是 | — | `{boards: Board[]}`（含分栏和链接，一次拉全） |
| POST | `/api/boards` | 是 | `{name}` | `{board}` |
| PATCH | `/api/boards/:id` | 是 | `{name}` | `{board}` |
| DELETE | `/api/boards/:id` | 是 | — | `null` |
| POST | `/api/boards/:id/reorder` | 是 | `{direction:"up"\|"down"}` | `null` |
| POST | `/api/boards/:id/columns` | 是 | `{name}` | `{column}` |
| PATCH | `/api/columns/:id` | 是 | `{name}` | `{column}` |
| DELETE | `/api/columns/:id` | 是 | — | `null` |
| POST | `/api/columns/:id/reorder` | 是 | `{direction}` | `null` |
| POST | `/api/columns/:id/links` | 是 | `{name, url}` | `{link}` |
| PATCH | `/api/links/:id` | 是 | `{name, url}` | `{link}` |
| DELETE | `/api/links/:id` | 是 | — | `null` |
| POST | `/api/links/:id/reorder` | 是 | `{direction}` | `null` |

### 5.4 关键 JSON 示例

`GET /api/boards` 响应（前端一次拿全，搜索在前端做）：
```json
{
  "code": 0, "message": "ok",
  "data": { "boards": [
    { "id": 1, "name": "AI 工具箱", "position": 0,
      "columns": [
        { "id": 11, "name": "大模型对话", "position": 0,
          "links": [
            { "id": 111, "name": "deepseek", "url": "https://chat.deepseek.com", "position": 0 }
          ]
        }
      ]
    }
  ]}
}
```

`POST /api/auth/register`：
```json
请求 { "account": "user@example.com", "password": "AtLeast8Chars", "code": "483912" }
响应 { "code": 0, "message": "ok", "data": { "token": "eyJ...", "user": { "id": 1, "email": "user@example.com", "phone": null } } }
```

---

## 6. 后端实现任务拆解（Axum）

### 6.1 文件职责表

| 文件 | 必须实现的内容 |
|---|---|
| `Cargo.toml` | 按 §1 锁定依赖版本 |
| `config.rs` | `struct Config { port, database_url, jwt_secret, jwt_expire_days, code_sender, code_ttl_seconds, code_retry_seconds, smtp_* }` + `Config::from_env()` |
| `db.rs` | `pub async fn init(url:&str) -> MySqlPool`，`pool.acquire().await` 验证连通性 |
| `state.rs` | `#[derive(Clone)] struct AppState { pool: MySqlPool, config: Arc<Config> }` |
| `response.rs` | `ApiResponse<T> { code, message, data }` + `ok(data)` / `fail(code,msg)` |
| `error.rs` | `enum AppError`（变体对应 §5.2 每个错误码）+ `impl IntoResponse` 返回统一信封 |
| `auth.rs` | `hash_password` / `verify_password`（argon2）；`sign_token(user_id)` / `decode_token`（jsonwebtoken）；`auth_middleware`（从 `Authorization: Bearer` 取 token，注入 `UserId(pub u64)` 到 Extension） |
| `code.rs` | `generate_code()` 6 位数字；`hash_code(code, secret)` SHA256；`send_code(target, purpose)`：校验 60s 频率 → 生成 → 写 `verification_codes` → dev 模式 `tracing::info!("验证码: {}", code)`，smtp 模式发邮件；`verify_code(target, purpose, code)`：查未使用且未过期且 hash 匹配，置 `used_at` |
| `models.rs` | `User` / `Board` / `NavColumn` / `Link` / `BoardWithColumns`，字段与 §4 一一对应，`FromRow` derive |
| `dto.rs` | `SendCodeReq` / `RegisterReq` / `LoginPasswordReq` / `LoginCodeReq` / `NameReq` / `LinkReq` / `ReorderReq`，serde `Deserialize`，必填校验 |
| `routes/auth.rs` | 5 个认证端点实现 |
| `routes/boards.rs` | 面板 4 端点 + 创建分栏端点 |
| `routes/columns.rs` | 分栏改删排序 + 创建链接端点 |
| `routes/links.rs` | 链接改删排序 |
| `main.rs` | 装配路由、`CorsLayer`、`TraceLayer`、`ServeDir::new("../ui/dist")` fallback、`axum::serve` |

### 6.2 关键流程（照此实现）

**A. 注册**
1. `account` 用正则判邮箱/手机号，否则 40001；校验密码长度 ≥ 8。
2. `verify_code(account, "register", code)`，失败 40002。
3. 查 `users` 是否已存在该 email/phone，存在 40004。
4. `argon2::hash_password`，插入 `users`。
5. 签发 JWT（payload = `{sub: user_id, exp, iat}`），返回 `{token, user}`。

**B. 登录**
- 密码方式：查用户 → `verify_password` → 签 token。
- 验证码方式：`verify_code(account, "login", code)` → 查用户 → 签 token。
- 账号不存在时统一返回 40003（不区分"账号不存在"和"密码错误"）。

**C. 一次性 `GET /api/boards`**
```sql
SELECT * FROM boards WHERE user_id = ? ORDER BY position, id;
SELECT * FROM nav_columns WHERE board_id IN (...) ORDER BY position, id;
SELECT * FROM links WHERE column_id IN (...) ORDER BY position, id;
```
在 Rust 里按 id 组装成嵌套结构返回。**不要写 N+1 查询**。

**D. 创建（三处同理，以分栏为例）**
1. 鉴权拿 `user_id` → 校验 `board_id` 归属（`JOIN boards WHERE id=? AND user_id=?`），不属于返回 40300。
2. `SELECT COALESCE(MAX(position),-1)+1 FROM nav_columns WHERE board_id=?`。
3. INSERT，返回新对象。

**E. 排序（三处同理，必须在事务里）**
```
direction=up:   找同层 position 小于当前值中最大的那一条，交换两者 position
direction=down: 找同层 position 大于当前值中最小的那一条，交换两者 position
```
用 `sqlx::Transaction`，两条 UPDATE 在同一事务；边界（没有相邻项）时直接返回成功不做操作（前端按钮已置灰，后端仍要兜底）。

**F. 删除（三处同理）**
- 只 DELETE 目标行，级联交给外键。
- 必须带归属校验，否则 40300。

**G. 鉴权中间件**
- 白名单：`/api/auth/code/send`、`/api/auth/register`、`/api/auth/login/*`；其余 `/api/*` 全部过中间件。
- 静态文件与 `index.html` 不走鉴权。

### 6.3 生产静态托管（单端口部署）

`main.rs` 中：
```rust
Router::new()
    .nest("/api", api_router)
    .fallback_service(ServeDir::new("../ui/dist").append_index_html_on_directories(true))
```
开发期由 Vite 提供页面（5173），proxy `/api` 到 8080；生产期 `npm run build` 后只跑后端 8080 一个进程。

### 6.4 后端验收清单

- [ ] `cargo build` 零错误，无 `unwrap()` 出现在路由处理函数中（统一用 `?` + `AppError`）
- [ ] `mysql < doc/sql/001_init.sql` 可重复执行不报错
- [ ] 未带 token 调 `/api/boards` 返回 40100
- [ ] 用户 A 的 token 操作用户 B 的 board id 返回 40300
- [ ] dev 模式下发验证码，日志能打印出 6 位码，5 分钟内有效、用过即失效
- [ ] 60 秒内重复发同一 target 返回 40006
- [ ] 删除面板后其分栏和链接全部消失（外键级联生效）
- [ ] up/down 排序在首/尾不报错

---

## 7. 前端实现任务拆解（React + TS + Vite）

### 7.1 文件职责表

| 文件 | 必须实现的内容 |
|---|---|
| `types.ts` | `interface ApiResponse<T>`、`User`、`Board`、`NavColumn`、`Link`、`ModalState`、`AuthState` |
| `api/client.ts` | `request<T>(path, options)`：拼 `VITE_API_BASE_URL`，从 localStorage 取 token 注入 `Authorization`，解析 JSON，`code!==0` 时 `throw new Error(message)`，40100 时清 token 并跳登录态 |
| `api/endpoints.ts` | 每个后端端点一个具名函数，参数与返回类型全部标注 |
| `store/AuthContext.tsx` | `token/user/login(token,user)/logout()`，初始化从 localStorage 恢复 |
| `store/NavContext.tsx` | `boards`、`activeBoardId`、`editMode`、`searchQuery`、`modal`；提供 `loadBoards()`、各 CRUD 方法（**乐观更新**：先改本地 state，再调 API，失败回滚 + toast） |
| `components/Icons.tsx` | 把 UI 原型里的 10 个 SVG symbol 搬过来，`<Icon name="edit"/>` 调用 |
| `components/Header.tsx` | 对应原型 Header；搜索框受控绑定 `searchQuery`；「编辑/完成编辑」切换 `editMode` |
| `components/BoardTabs.tsx` | 对应原型 Tab 栏；渲染各面板 + 「新建面板」；编辑态下每个 Tab 显示 重命名/上移/下移/删除 四个 mini 按钮 |
| `components/ColumnCard.tsx` | 分栏卡片；编辑态显示卡片操作按钮和底部「+ 添加链接」；按 `searchQuery` 过滤链接后渲染 |
| `components/LinkItem.tsx` | 链接条目；首字色块（取 `name[0]`）；编辑态显示四个 mini 按钮；点击新窗口打开 URL |
| `components/Modal.tsx` | 通用弹窗壳：遮罩 + 居中卡片（max-width 440px）+ 关闭按钮 |
| `components/BoardModal/ColumnModal/LinkModal` | 各字段表单；链接弹窗含 URL 校验：`/^https?:\/\/.+/`，失败红字提示且禁止提交 |
| `components/ConfirmModal.tsx` | 删除确认；删面板时额外展示「其下 N 个分栏、M 个链接会被一并删除」红字 |
| `components/EmptyState.tsx` | 四种情况：无面板 / 无分栏 / 无链接 / 搜索无结果，各一句文案 + 一个主按钮 |
| `components/Toast.tsx` | 底部居中浮层，2 秒消失 |
| `pages/AuthPage.tsx` | 严格照 UI 原型视图①：左品牌渐变区 + 右表单卡片；登录/注册 Tab；登录内「密码/验证码」切换；注册内「邮箱/手机号」切换；验证码按钮 60s 倒计时 |
| `pages/NavPage.tsx` | 严格照 UI 原型视图②③：Header + BoardTabs + 卡片网格；编辑态多一个蓝底提示条 |
| `styles/tokens.css` | 从 UI 原型提取全部 CSS 变量（颜色/圆角/阴影/字体） |
| `App.tsx` | `token ? <NavPage/> : <AuthPage/>` |

### 7.2 状态结构（固定）

```ts
type ModalState =
  | { kind: 'board'; id?: number }
  | { kind: 'column'; boardId: number; id?: number }
  | { kind: 'link'; columnId: number; id?: number }
  | { kind: 'delete'; target: 'board'|'column'|'link'; id: number; name: string }
  | null;

// Search 只在前端做：对当前面板下所有 link.name 做 lowercase includes 过滤，
// 整张卡片无命中则隐藏卡片。不请求后端。
```

### 7.3 UI 原型 → 组件映射

| 原型视图 | 对应实现 |
|---|---|
| ① 登录/注册 | `AuthPage.tsx` + `auth.css` |
| ② 浏览态 | `NavPage.tsx`（`editMode=false`，隐藏所有 mini 按钮与「+」） |
| ③ 编辑态 | `NavPage.tsx`（`editMode=true`，显示 mini 按钮、虚线「+ 添加分栏」、蓝底提示条） |
| ④ 弹窗 | `Modal.tsx` + 三个表单弹窗 + `ConfirmModal.tsx` |

**视觉必须逐像素对齐 UI 原型**：配色 `#2563EB` / `#F5F7FA`、卡片 14px 圆角、4px 顶部主题色条、首字色块、hover 浅蓝底、Tab 激活态 2px 下划线。

### 7.4 前端验收清单

- [ ] `npm run build` 零错误、零 TS 报错
- [ ] 未登录只看到 AuthPage；登录后刷新页面仍保持登录
- [ ] 注册 / 密码登录 / 验证码登录三条链路都能进 NavPage
- [ ] 浏览态页面上看不到任何编辑图标
- [ ] 点「编辑」后所有操作入口出现，点「完成编辑」全部消失
- [ ] 新增链接：一个弹窗填名称+URL，保存后即时出现；非法 URL 无法保存
- [ ] 删除面板：确认弹窗显示级联数量，取消不删，确认后整块消失
- [ ] 搜索框输入即过滤，无结果时显示空状态卡片
- [ ] 手机宽度下网格变单列、Tab 可横向滑动

---

## 8. 开发阶段与交付顺序（严格串行）

| Step | 内容 | 产出 | 验收 |
|---|---|---|---|
| 1 | 建库建表、Cargo 骨架、.env 模板 | `001_init.sql`、`backend/` 可 `cargo build` | 数据库脚本可执行、后端能连库启动 |
| 2 | 认证后端：验证码 + 注册 + 两种登录 + JWT 中间件 | `auth.rs`、`code.rs`、`routes/auth.rs` | §6.4 认证相关验收项全过 |
| 3 | 导航后端： boards/columns/links CRUD + 排序 + 一次性加载 | `routes/boards.rs` 等 | curl 可跑通 §5.3 全部端点，越权返回 40300 |
| 4 | 前端骨架 + 认证页 | `ui/` 可 `npm run dev`，AuthPage 可见 | 原型视图①视觉一致，三条认证链路通 |
| 5 | 前端导航主页（浏览态） | NavPage + 卡片网格 + 搜索 | 原型视图②视觉一致，搜索生效 |
| 6 | 前端编辑态 + 弹窗 | 四类弹窗 + mini 按钮 + 乐观更新 | 原型视图③④视觉一致，全部 CRUD 在页面上可用 |
| 7 | 生产打包与静态托管 | `npm run build` + Axum ServeDir | 只启后端 8080 一个端口即可访问完整应用 |
| 8 | 端到端回归 | README 启动步骤 | §6.4 + §7.4 全部 checklist 通过 |

### 本地启动命令（写进 README）

```bash
# 1. 初始化数据库
mysql -u root -p < doc/sql/001_init.sql
cp backend/.env.example backend/.env      # 然后填写真实值
cp ui/.env.example ui/.env

# 2. 启动后端（终端 A）
cd backend && cargo run                    # http://localhost:8080

# 3. 启动前端（终端 B）
cd ui && npm install && npm run dev        # http://localhost:5173，/api 自动代理到 8080

# 4. 生产模式（只启一个端口）
cd ui && npm run build
cd ../backend && cargo run --release       # http://localhost:8080 直接是完整应用
```

---

## 9. 风险与注意（执行时逐条确认）

1. **验证码通道**：MVP 默认 `dev`，验证码只打日志、不真发短信。上线前必须接 SMTP 或短信服务商，否则用户收不到码——这是本 MVP 与「真实可用」之间唯一的实质差距。
2. **JWT_SECRET**：必须从 `.env` 读，禁止硬编码；更换后所有 token 失效。
3. **SQL 注入**：全部用 sqlx 参数化绑定（`?`），禁止字符串拼接 SQL。
4. **越权**：任何按 id 改删的分栏/链接接口都必须 JOIN 回 `user_id` 校验，不能只按主键删。
5. **排序唯一索引**：见 §4.2，不要给 `(parent_id, position)` 加 UNIQUE。
6. **CORS**：开发期靠 Vite proxy 同源，生产期前后端同端口，不需要放开 CORS；`CorsLayer` 仅作兜底，不要配 `allow_origin(any)` 上生产。
7. **URL 校验**：只校验 `http(s)://` 前缀，不做可达性探测（最简原则）。
8. **验证码暴力破解**：MVP 用 5 分钟 TTL + 60 秒重发 + 单次使用；生产再加 IP 限流。
9. **前端乐观更新失败**：必须回滚并 toast 提示，不能让界面和数据库不一致。
10. **不做的事**：设计文档 §7「明确不做」清单里的功能，一律不实现；现有 `webguide.html` 的几百条链接本次不导入。

---

## 10. 完成定义（DoD）

- [ ] §8 的 8 个 Step 全部完成
- [ ] §6.4 后端验收清单 8 项全过
- [ ] §7.4 前端验收清单 8 项全过
- [ ] 生产模式下单端口 8080 可用，且刷新任意页面不 404
- [ ] `.env` 未进 git，`.env.example` 已提交
- [ ] README 启动步骤经另一台机器验证可复现
