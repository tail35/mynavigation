# NavHub 注册改造 · 落地分析计划（邮箱验证码 + 手机号格式校验）

> 版本：v1.1 ｜ 日期：2026-12-21 ｜ 状态：**已实施并通过全部测试**（见 `implementation-report.md`）
> 目标：手机号注册不再对接短信验证码（省钱），手机号只做**合法性校验**；**邮箱必填**，验证码统一走邮箱。
>
> Q1–Q6 全部按推荐默认值执行。唯一实现调整：lettre 0.11 的 connector 用 `Tokio1Executor`（非 UI 里写的 `TokioTlsConnector`，该类型在 0.11 已移除）；测试域白名单扩展为 `@test.navhub.local` 后缀邮箱，便于自动化批量造账号。

---

## 0. 一句话结论

把注册模型从「`account` 单字段（邮箱 **或** 手机号）+ 验证码发给 account」改成「**邮箱必填 + 手机号选填**、验证码**只发邮箱**、手机号只做格式/号段校验」。改动集中在后端 `dto.rs / validation.rs / routes/auth.rs / code.rs`、前端 `AuthPage.tsx / endpoints.ts`，以及 SMTP 通道重写。**最大的技术障碍是现有 SMTP 实现是明文 TCP、无 TLS、无认证，QQ 邮箱发不出去——必须重写。**

---

## 1. 需求重述与规则矩阵

| 注册方式 | 邮箱 | 手机号 | 验证码发往 | 验证码校验 | 登录凭据 |
|---|---|---|---|---|---|
| 手机号注册 | **必填** + 合法性校验 | **必填** + 合法性校验（不做验证码） | **邮箱** | 邮箱验证码 | 邮箱 或 手机号 |
| 邮箱注册 | **必填** + 合法性校验 | **选填**；填了才校验合法性 | **邮箱** | 邮箱验证码 | 邮箱 或（填了则）手机号 |

**核心省钱逻辑**：手机号不需要短信验证码，只需要本地正则校验（零成本）；邮箱验证码走自有 QQ 邮箱 SMTP（零接口费）。这正是上一轮结论里的"第一层：格式/号段校验"——只证明号码格式合法，**不证明在网、不证明本人持有**。按你的需求这是可接受的取舍。

---

## 2. 现状诊断（代码级，已逐文件核对）

### 2.1 注册链路 `backend/src/routes/auth.rs`
- `register()` 用 `detect_account_kind(&req.account)` 判断邮箱/手机号，二选一写入 `users.email` 或 `users.phone`，**验证码发给 `account` 本身**。
- 手机号注册时 `account` 是手机号 → 验证码会尝试发到"手机号"这个非邮箱地址 → 必然失败（除非测试账号绕过）。
- 查重只用 `find_user(account, kind)` 单字段，没有 email+phone 双字段查重。

### 2.2 验证码链路 `backend/src/code.rs`
- `send_code(pool, config, target, purpose)`：`target` 目前是 account（可能是手机号）。
- `verify_code(...)`：按 `(target, purpose)` 查未使用、未过期的记录，SHA256 比对。
- 频率限制 60s、TTL 300s、一次性使用——**这套逻辑可完全复用，不用改**。
- `send_email_smtp()`：**致命问题，见 §4**。

### 2.3 数据模型 `doc/sql/001_init.sql`
- `users`：`email VARCHAR(120) NULL` 唯一、`phone VARCHAR(20) NULL` 唯一、`CHECK(email IS NOT NULL OR phone IS NOT NULL)`。
- 新规则邮箱必填。建议**改应用层强校验，不动表结构**（兼容存量 `email=NULL` 的手机号账号），见 §7 开放问题 Q3。
- 手机号唯一约束 `uk_users_phone` 要保留；注册时 phone 也要查重。

### 2.4 校验规则 `backend/src/validation.rs`
- `phone_re = ^1[3-9]\d{9}$`：只校验 11 位、1 开头，**无号段校验**。
- `email_re = ^[^\s@]+@[^\s@]+\.[^\s@]+$`：宽松够用。
- 测试账号：`TEST_PHONE` / `TEST_EMAIL` / `TEST_PASSWORD` 等真实值统一从 `secrets.env` 读取（已 gitignore）；`is_passwordless_account()` 仅 TEST_PHONE 免密登录。

### 2.5 前端 `ui/src/pages/AuthPage.tsx`
- 注册区是两个 tab（邮箱注册 / 手机号注册）+ 单一 `account` 输入框 + 密码 + 验证码。
- `api.register(account, password, code)`、`api.sendCode(account, purpose)`（`ui/src/api/endpoints.ts`）。
- "获取验证码"按钮对 `account` 发送——手机号注册时会发到手机号，需改。

### 2.6 配置 `backend/.env`（当前）
```
PORT=18080
CODE_SENDER=dev          # 验证码只打日志，未真实发邮件
SMTP_HOST=               # 空
SMTP_PORT=587
SMTP_USER=               # 空
SMTP_PASS=               # 空（你提供的授权码需填这里，不提交）
SMTP_FROM=               # 空
```
`.gitignore` 已忽略 `.env` / `backend/.env` / `ui/.env`——**授权码只写 `backend/.env`，绝不写进本文档或任何提交文件**。

---

## 3. 目标设计

### 3.1 注册判定流程（服务端，按此顺序）

```
POST /api/auth/register { email, phone?, password, code }
  │
  ├─ 1. email 非空且格式合法？ 否 → 40001（邮箱格式错误）
  ├─ 2. phone 若提供：格式/号段合法？ 否 → 40007（手机号格式错误）
  ├─ 3. password 长度 ≥ 8？ 否 → 40000
  ├─ 4. email 已注册？ 否才继续 → 40004
  ├─ 5. phone 若提供且已注册？ 否才继续 → 40004
  ├─ 6. 验证码：非测试邮箱 → verify_code(email, "register", code)；测试邮箱 → 跳过
  └─ 7. INSERT users(email, phone, password_hash) → 签 JWT → 返回
```

### 3.2 DTO 契约变更 `backend/src/dto.rs`

```rust
// 新：注册拆成 email + 可选 phone
pub struct RegisterReq {
    pub email: String,
    pub phone: Option<String>,   // 选填
    pub password: String,
    pub code: String,
}
// 变更：验证码发送目标固定为邮箱
pub struct SendCodeReq {
    pub email: String,
    pub purpose: String,         // register | login | reset
}
```
> 兼容策略见 §7 Q2：是否保留旧 `account` 字段做兼容，建议直接切换（当前无外部调用方）。

### 3.3 登录兼容性（保持现有能力）
- **密码登录**：`account` 仍可为邮箱或手机号，`find_user()` 双分支已支持，无需改。
- **验证码登录**：`target` 收紧为邮箱（手机号不发验证码，省钱）。手机号用户走密码登录。
- 测试账号绕过逻辑改为**基于邮箱判断**：`is_test_account(&email)`；手机号测试账号单独处理，见 §7 Q1。

### 3.4 手机号合法性校验强度
- 默认沿用 `^1[3-9]\d{9}$`；建议增强为号段正则（免费、挡住更多假号）：
  ```
  ^1(3[3-9]|4[5-9]|5[0-35-9]|6[2567]|7[0-8]|8[0-9]|9[0-35-9])\d{8}$
  ```
- 说明：号段随工信部调整，正则需定期维护；如要更准可换开源号段库（如 `iscorrect` / `ChinaMobilePhoneNumberRegex`，但引入依赖，与"最简原则"取舍见 §7 Q4）。

---

## 4. 关键技术决策：SMTP 通道必须重写

### 4.1 现有实现为什么发不出去
`code.rs::send_email_smtp()` 是手写极简协议：
1. `TcpStream::connect` **明文 TCP** —— QQ 邮箱 465 是 implicit TLS、587 是 STARTTLS，明文连接会被直接断开/拒绝。
2. 只做 `EHLO → MAIL FROM → RCPT TO → DATA` ——**完全没有 `AUTH LOGIN`**，QQ 邮箱强制认证，未认证发信被拒。
3. 无 TLS 握手、无 Base64 编码、无多行响应严格解析。

**结论：当前 `CODE_SENDER=smtp` 即使填对配置也发不出邮件。这块必须重写，不是改配置能解决的。**

### 4.2 方案对比

| 方案 | 做法 | 优点 | 缺点 | 推荐 |
|---|---|---|---|---|
| A. `lettre` crate | 引入成熟 SMTP 库，支持 TLS/STARTTLS/AUTH | 稳定、代码少、维护强 | 新增依赖（约 10+ 传递依赖） | **推荐** |
| B. 手写 `tokio-rustls` | 自己实现 implicit TLS + AUTH LOGIN | 依赖少、可控 | 代码量大、易踩坑、要处理 Base64/响应码 | 不推荐 |
| C. 第三方邮件 API | 换 Resend / 腾讯邮件推送等 | 免运维 | **要钱**，违背初衷 | 排除 |

### 4.3 推荐方案（lettre 0.11）

依赖：
```toml
lettre = { version = "0.11", features = ["tokio1-rustls-tls"] }
```

接入要点（保留 `send_email_smtp(config, to, code)` 函数签名，内部替换）：
- 465（implicit TLS，推荐）：`AsyncSmtpTransport::<TokioTlsConnector>::from_url("smtps://smtp.qq.com:465")`
- 587（STARTTLS）：`AsyncSmtpTransport::<TokioTlsConnector>::relay("smtp.qq.com")?.port(587)`
- 认证：`Credentials::new(config.smtp_user.clone(), config.smtp_pass.clone())`
- 邮件体：`Message::builder().from(...).to(...).subject("NavHub 验证码").body(...)`
- 发送：`transport.send(message).await`

配置目标值（非敏感项写 `backend/.env`，凭据写 `secrets.env`）：
```
# backend/.env
CODE_SENDER=smtp
SMTP_HOST=smtp.qq.com
SMTP_PORT=465

# secrets.env（已 gitignore）
SMTP_USER=<发信邮箱>
SMTP_PASS=<QQ 邮箱授权码，仅写 secrets.env>
SMTP_FROM=<发信邮箱>
```

> ⚠️ **网络前置检查**：这台机器（t.cow8.cn / 本地）出站 465/587 可能被云厂商或网络策略屏蔽。实施第一步先验证：
> `nc -zv smtp.qq.com 465`（或 PowerShell `Test-NetConnection smtp.qq.com -Port 465`）。不通则换 587 或联系网络管理员。
>
> ⚠️ **授权码安全**：你提供的授权码已出现在对话中。它必须是 QQ 邮箱后台生成的**专用授权码**（不是登录密码）；`.env` 已被 gitignore 保护。若担心泄露，可在 QQ 邮箱后台重新生成并只填新值。

---

## 5. 改动清单（按文件）

### 5.1 后端

| 文件 | 改动 | 说明 |
|---|---|---|
| `Cargo.toml` | 加 `lettre` 依赖 | 见 §4.3 |
| `src/dto.rs` | `RegisterReq` 改 email+phone?；`SendCodeReq` 改 email | 见 §3.2 |
| `src/validation.rs` | 新增 `is_valid_email`、`is_valid_phone`（号段正则）；新增 `is_test_email`；保留 `is_test_account` 兼容 | 手机号校验函数独立，便于单测 |
| `src/error.rs` | 新增 `40007 PhoneFormat`（手机号格式错误）、`40008 EmailFormat`（邮箱格式错误） | + message/http_status/错误码表/测试断言 |
| `src/routes/auth.rs` | 重写 `register()`：email 必填校验、phone 选填校验、双字段查重、验证码目标=email；改 `send_code_handler()` 目标校验为邮箱 | 核心改造 |
| `src/code.rs` | `send_email_smtp()` 用 lettre 重写（TLS+AUTH），函数签名不变 | 见 §4.3 |
| `src/config.rs` | 无需改（smtp_* 字段齐全） | 确认 `CODE_SENDER` 校验仍只 dev/smtp |
| `src/auth.rs` | 无需改（JWT/中间件与注册模型无关） | — |
| `backend/.env` | 填 SMTP 配置 + `CODE_SENDER=smtp` | 授权码仅此处 |

### 5.2 前端

| 文件 | 改动 | 说明 |
|---|---|---|
| `src/pages/AuthPage.tsx` | 注册区改为「邮箱（必填）+ 手机号（选填）+ 密码 + 邮箱验证码」；去掉"邮箱注册/手机号注册" tab；"获取验证码"对 email 发送；测试账号提示更新 | 主改造 |
| `src/api/endpoints.ts` | `register(email, phone, password, code)`、`sendCode(email, purpose)` | 同步后端契约 |
| `src/types.ts` | `RegisterTarget` 可废弃（或保留兼容，不影响） | 视实现方式 |
| `src/styles/auth.css` | 注册表单多一个输入框，微调间距 | 小改 |

### 5.3 数据库 / 配置 / 文档
- `doc/sql/001_init.sql`：**不改表结构**（应用层强校验 email 必填，兼容存量）。如决定强约束，另出增量脚本 `002_email_required.sql`，见 §7 Q3。
- `README.md`：更新测试账号说明（手机号注册需带邮箱）、SMTP 配置说明。
- `backend/.env.example`：补 `SMTP_*` 示例值（**授权码用占位符**）。

---

## 6. 测试改造

- **后端单测** `backend/test/backend_integration.rs` + `src` 内联：
  - `is_valid_phone` 号段用例（合法 138/199、非法 123/128/纯字母）。
  - `is_valid_email` 用例。
  - 注册规则：email 必填、phone 选填、双字段查重、测试邮箱绕过。
  - 错误码表新增 40007/40008 断言。
- **前端单测** `ui/test/`：注册表单字段与 API 参数断言更新。
- **黑盒测试** `back-box-testing/blackbox_test.py`：注册请求体改 email+phone；手机号注册带邮箱；邮箱注册带/不带手机号；验证码按邮箱发送逻辑。
- **人工模拟** `back-box-testing/manual-simulation.mjs`：注册页新表单点击流程 + 截图。
- **SMTP 真实发送验证**（你要求"只实现不用测"验证码，但通道要真通）：
  - 实施后手动把 `CODE_SENDER=smtp` 跑一次注册，确认 QQ 邮箱收到验证码；
  - 或写一次性脚本调 `send_email_smtp` 发测试邮件，**不纳入常规测试套件**。
- 保持既有约定：测试账号绕过验证码，只校验密码；手机号测试账号仍可免密登录。

---

## 7. 风险与开放问题（需你拍板，我给了推荐默认值）

| # | 问题 | 推荐默认值 |
|---|---|---|
| Q1 | 手机号测试账号（真实值见 secrets.env 的 TEST_PHONE）注册时必须带邮箱，用哪个？ | 新增专用测试邮箱 `TEST_PHONE_EMAIL`（合法格式、绕过不真发），与 `TEST_EMAIL` 分开，避免唯一键冲突；保留该手机号免密登录 |
| Q2 | DTO 是否兼容旧 `account` 字段？ | 直接切换为 email+phone（当前无外部调用方，最简） |
| Q3 | 是否把 `users.email` 改为 NOT NULL？ | 不改表结构，应用层强校验；兼容存量 `email=NULL` 账号。若要强约束另出增量脚本+数据迁移 |
| Q4 | 手机号校验用正则还是号段库？ | 号段正则（零依赖、最简）；要更准再换库 |
| Q5 | 验证码登录是否只允许邮箱？ | 是（手机号不发验证码，省钱）；手机号用户走密码登录 |
| Q6 | 存量手机号账号（email=NULL）怎么办？ | 保持可登录（按手机号查）；如需补邮箱，做一次数据清理 |

> 若你认可以上默认值，回复"按默认方案执行"即可；要改哪项直接指出。

---

## 8. 分阶段实施步骤

1. **阶段 0 · 前置验证**：`nc -zv smtp.qq.com 465` 验证出站连通；确认 QQ 授权码可用。
2. **阶段 1 · 后端契约与校验**：改 `dto.rs`、`validation.rs`、`error.rs`、`routes/auth.rs`（注册 + 发码）。
3. **阶段 2 · SMTP 重写**：加 `lettre` 依赖，重写 `send_email_smtp`，填 `.env`，真发一封验证。
4. **阶段 3 · 前端**：改 `AuthPage.tsx`、`endpoints.ts`、`auth.css`，`npm run build`。
5. **阶段 4 · 测试**：更新单测/黑盒/人工模拟，跑 `cargo test`、`npm test`、`blackbox_test.py`、`manual-simulation.mjs`。
6. **阶段 5 · 文档收尾**：更新 README、.env.example，写测试报告。

---

## 9. 验收标准

- [ ] 手机号注册：手机号+邮箱都填，手机号格式非法被拒、合法通过；验证码发到邮箱并校验通过；不产生任何短信费用。
- [ ] 邮箱注册：邮箱必填；手机号留空可注册；填了非法手机号被拒、合法通过。
- [ ] 验证码：`CODE_SENDER=smtp` 时 QQ 邮箱真实收到 6 位验证码；60s 重发、5 分钟有效、一次性使用均正常。
- [ ] 登录：邮箱/手机号密码登录正常；验证码登录仅邮箱可用；测试账号绕过与免密登录保持。
- [ ] 查重：email 或 phone 重复均返回 40004，不会插入重复行。
- [ ] 测试：后端单测、前端单测、黑盒、人工模拟全部通过；授权码未出现在任何提交文件。
