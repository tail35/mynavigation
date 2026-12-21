# NavHub · SaaS 个人导航

一个支持多用户的**个人导航 / 书签管理 SaaS**：把常用网站按「面板 → 列 → 链接」三级组织，登录后在任意设备继续上次的工作，不用再翻浏览器书签栏。

## 项目用途

浏览器自带书签在跨设备同步、结构化分组、快速检索上都不够用。NavHub 提供一个自托管的服务端导航站：

- **结构化整理**：一个账号下可建多个面板，每个面板多列，每列多个链接，适合按工作 / 生活 / 项目分类。
- **跨设备续接**：服务端记住你最后停留的面板，换设备登录后自动回到该面板，不用重新找。
- **低门槛注册**：邮箱必填收验证码，手机号选填只做格式校验——不接短信服务，零短信成本。
- **开箱即用**：前后端同仓，开发期 Vite 代理，生产期 Rust 单端口托管前端静态资源。

## 核心功能

| 能力 | 说明 |
|---|---|
| 面板 / 列 / 链接 CRUD | 三级嵌套结构，删除面板级联清理下层数据 |
| 拖拽排序 | 面板与列支持相邻位置交换，首尾边界安全处理 |
| 最后停留面板 | `PUT /api/boards/active` 写入，`GET /api/boards` 读回，全局单值跨设备恢复 |
| 搜索 | 前端本地过滤，无额外请求 |
| 账号体系 | 邮箱验证码注册、密码登录、验证码登录、手机号合法性校验 |
| 安全 | argon2 密码哈希、JWT 会话、所有资源归属校验（越权 `40300`）、CORS Origin 白名单 |

## 技术栈

- **后端**：Rust + Axum 0.8 + sqlx 0.8 + MySQL 8，argon2 密码哈希，JWT 会话，lettre（SMTP TLS 发信）
- **前端**：React 19 + TypeScript 5 + Vite 6，原生 CSS Variables，无 Redux / react-router / axios
- **部署**：开发期 Vite proxy，生产期 Axum 单端口托管 `ui/dist`
- **CORS**：按 Origin 白名单动态回显，放行 `cow8.cn` 父域及子域、`localhost`、本机 / 内网 IP（任意端口）

## 目录结构

```
my-navigation/
├── doc/                 设计文档、UI 原型、SQL 迁移脚本
│   └── sql/             001_init.sql / 002_user_active_board.sql
├── backend/             Axum 后端；src/cors.rs 为跨域规则，测试在 backend/test/
├── ui/                  React 前端；单元测试在 ui/test/
├── back-box-testing/    黑盒 HTTP 测试、真实 Chrome 人工模拟脚本、报告与截图
├── secrets.env.example  密钥配置模板（真实值写入 secrets.env，已被 gitignore）
└── tmp/                 本地中间产物（已被 gitignore，不入库）
```

## 环境准备

- Rust（含 cargo）、Node.js 22+、MySQL 8.0+
- 本项目服务端口使用 **18080**（本机 8080 被 SRS 占用；如 8080 空闲，改 `backend/.env` 的 `PORT` 与 `vite.config.ts` 的 `API_TARGET`）

## 本地启动

```bash
# 1. 初始化数据库（可重复执行；按自己的数据库地址/账号调整）
mysql -h <DB_HOST> -P <DB_PORT> -u <DB_USER> -p < doc/sql/001_init.sql

# 2. 增量迁移：记住最后停留面板（db.rs 不自动迁移，需手动执行一次）
mysql -h <DB_HOST> -P <DB_PORT> -u <DB_USER> -p < doc/sql/002_user_active_board.sql

# 3. 配置密钥与环境变量（真实凭据只在 secrets.env，已 gitignore）
cp secrets.env.example secrets.env        # 填写 DATABASE_URL / JWT_SECRET / SMTP / 测试账号
cp backend/.env.example backend/.env      # 非敏感配置：端口、验证码策略
cp ui/.env.example ui/.env                # 把 VITE_PASSWORDLESS_PHONE 同步为 secrets.env 的 TEST_PHONE

# 4. 后端（终端 A）：http://localhost:18080
cd backend && cargo run

# 5. 前端（终端 B）：http://localhost:5173，/api 自动代理到 18080
cd ui && npm install && npm run dev

# 6. 生产模式（只启后端一个端口）
cd ui && npm run build
cd ../backend && cargo run --release      # http://localhost:18080 直接是完整应用
```

## 注册规则

- **邮箱必填**，验证码只发邮箱（QQ 邮箱 SMTP，零短信成本）。
- **手机号选填**：填了只做号段合法性校验（不发验证码）；留空亦可注册。
- 手机号注册需配套一个邮箱，验证码一律走该邮箱。
- 自动化测试可用 `@test.navhub.local` 测试域邮箱绕过验证码（仅测试用途）。

### 测试账号

真实测试账号与密码统一存放在项目根目录 `secrets.env`（已 gitignore，格式见 `secrets.env.example`），**不写入代码、测试脚本或文档**。

| 配置项 | 用途 |
|---|---|
| `TEST_PHONE` | 手机号测试账号，可免密码登录（账号需已存在） |
| `TEST_EMAIL` | 邮箱测试账号 |
| `TEST_PHONE_EMAIL` | 手机号注册强制配套的测试邮箱，避免与 `TEST_EMAIL` 唯一键冲突 |
| `TEST_PASSWORD` | 测试账号密码 |

这些账号在注册 / 登录时**只校验密码，不校验验证码**。前端免密提示由 `ui/.env` 的 `VITE_PASSWORDLESS_PHONE` 注入（本地从 `secrets.env` 的 `TEST_PHONE` 同步）。

其他账号走完整邮箱验证码流程：6 位码发到注册邮箱，5 分钟有效、60 秒重发、单次使用。

### 邮箱（SMTP）配置

`backend/.env` 中 `CODE_SENDER=smtp`，QQ 邮箱走 465 implicit TLS。服务器与端口是非敏感配置，凭据在 `secrets.env`：

```
# backend/.env（非敏感）
SMTP_HOST=smtp.qq.com
SMTP_PORT=465

# secrets.env（真实凭据，已 gitignore）
SMTP_USER=<发信邮箱>
SMTP_PASS=<QQ邮箱授权码，非登录密码>
SMTP_FROM=<发信邮箱>
```

授权码只写 `secrets.env`（已被 gitignore），**切勿提交真实值**。真实发信冒烟测试：
`cd backend && cargo test smtp_real_send_smoke -- --ignored --nocapture`

## CORS 跨域规则

后端对 API 与静态资源统一启用 CORS，通过 `Origin` 头白名单判断并回显（不返回 `*`），支持 `Authorization` / `Content-Type` 头与凭据，预检缓存 86400 秒。

| 放行 | 示例 |
|---|---|
| `cow8.cn` 父域及任意层级子域 | `http://cow8.cn`、`https://www.cow8.cn`、`https://a.b.cow8.cn:8443` |
| `localhost` 及 `*.localhost` | `http://localhost:5173`、`http://app.localhost:8080` |
| 回环 IP | `http://127.0.0.1:18080`、`http://[::1]:5173` |
| 本机 / 内网 IP | `http://192.168.1.3:8080`、`http://10.0.0.5`、`http://[fe80::1]` |

其他域名（含公网 IP、形似 `cow8.cn.evil.com` 的仿冒域）不返回 `Access-Control-Allow-Origin`，浏览器会拦截跨域请求。实现在 `backend/src/cors.rs`，测试在 `backend/test/cors_test.rs`。

## 测试

```bash
# 后端单元测试（src 内联 + backend_integration 12 + cors_test 10）
cd backend && cargo test

# 前端单元测试（21 项：ui/test）
cd ui && npm test

# 黑盒 HTTP 测试（56 项，含注册规则/双字段查重/CORS/免密登录/最后停留面板跨设备恢复，需后端已启动）
cd back-box-testing && python blackbox_test.py

# 人工模拟测试（真实 Chrome 17 步，含跨设备登录恢复，需后端已启动）
cd back-box-testing && node manual-simulation.mjs
```

测试报告与截图：`back-box-testing/blackbox-report.md`、`blackbox-results.json`、`manual-simulation-report.md`、`screenshots/`。

## 实现要点

- 所有归属校验均 JOIN 回 `users.id`，越权返回 `40300`；删除依赖外键 `ON DELETE CASCADE`。
- `GET /api/boards` 三次查询组装嵌套结构，无 N+1；搜索在前端本地完成。
- 排序在事务中交换相邻 position，首尾边界不报错；`(parent_id, position)` 不加唯一索引。
- `CODE_SENDER=dev` 时验证码只打日志；`smtp` 时走 QQ 邮箱发码（lettre + 465 TLS）。
- 注册 DTO 为 `{ email, phone?, password, code }`；验证码目标固定邮箱，手机号仅格式校验。
- **最后停留面板**：服务端按用户记住（全局单值），`PUT /api/boards/active { board_id }` 写入，`GET /api/boards` 响应带 `active_board_id`；换设备登录自动恢复，失效（面板被删）回落第一个并回写。SQL 增量脚本 `doc/sql/002_user_active_board.sql`。
- CORS 层位于 fallback 之后统一包裹，静态资源与 API 行为一致；`OPTIONS` 预检由 CorsLayer 直接响应，不经过鉴权中间件；允许方法含 `PUT`（供 active 接口跨域使用）。
- 与 plan 的两处环境差异：端口 18080（8080 被占用）；Axum 0.8 路径参数使用 `{id}` 语法。

## 安全提示

- 真实凭据统一在 `secrets.env`（已 gitignore），由后端启动时加载；`.env` 只放非敏感配置。**上线前务必替换 `JWT_SECRET` 为长随机值**。
- 测试账号后门从 `secrets.env` 读取，未配置时不放行；生产环境应清空 `TEST_*` 项。
- `@test.navhub.local` 测试域绕过验证码，`CODE_SENDER=dev` 仅打印验证码——生产环境必须关闭这两项。
- 号段正则随工信部号段调整需定期维护。
