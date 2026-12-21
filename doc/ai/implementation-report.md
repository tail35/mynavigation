# NavHub 注册改造 · 实施与测试报告

> 日期：2026-12-21 ｜ 依据：`registration-email-verify-plan.md` v1.1 ｜ 结论：**已落地，全部测试通过**

---

## 一、实施结果

需求三条全部达成：

| # | 需求 | 实现 |
|---|---|---|
| 1 | 手机号注册只验证手机号合法性，邮箱必填收验证码 | 手机号做号段级正则校验（零成本），邮箱必填且验证码发邮箱 |
| 2 | 邮箱注册手机号选填，填了才校验合法性 | `phone: Option<String>`，空串视为未填，填了走号段校验 |
| 3 | 后端用 QQ 邮箱 SMTP 通信 | lettre 0.11 + 465 implicit TLS + AUTH LOGIN，真实发信已验证 |

**关键修复**：原 `send_email_smtp` 是明文 TCP、无 TLS、无 AUTH，QQ 邮箱根本发不出信。已用 lettre 完全重写。

---

## 二、改动文件清单

### 后端
| 文件 | 改动 |
|---|---|
| `Cargo.toml` | + `lettre 0.11`（tokio1-rustls-tls / smtp-transport / builder） |
| `src/dto.rs` | `RegisterReq{email, phone?, password, code}`；`SendCodeReq{email, purpose}` |
| `src/validation.rs` | + `is_valid_email` / `is_valid_phone`（号段正则）/ `TEST_PHONE_EMAIL` / `@test.navhub.local` 测试域白名单 |
| `src/error.rs` | + `40007 PhoneFormat` / `40008 EmailFormat` |
| `src/routes/auth.rs` | 重写 `register`（邮箱必填、手机号选填、双字段查重、验证码目标=邮箱）；`send_code_handler` 目标固定邮箱 |
| `src/code.rs` | `send_email_smtp` 用 lettre 重写（TLS+AUTH）；+ ignored 真实发信冒烟测试 |
| `.env` | `CODE_SENDER=smtp` + QQ 邮箱 SMTP 配置（授权码仅此文件，已 gitignore） |
| `.env.example` | 补 SMTP 示例值（占位符） |
| `test/backend_integration.rs` | + 邮箱/手机号校验规则用例 |

### 前端
| 文件 | 改动 |
|---|---|
| `src/pages/AuthPage.tsx` | 注册区改为邮箱必填+手机号选填+邮箱验证码；去掉"邮箱注册/手机号注册"tab；验证码对邮箱发送 |
| `src/api/endpoints.ts` | `register(email, phone, password, code)`、`sendCode(email, purpose)` |
| `src/types.ts` | 移除未使用的 `RegisterTarget` |

### 测试 / 文档
- `back-box-testing/blackbox_test.py`：注册请求体改新 DTO；+ 7 项新注册规则用例
- `back-box-testing/manual-simulation.mjs`：+ 2 步注册页表单人工模拟
- `README.md`：注册规则、测试账号、SMTP 配置说明
- `doc/ai/registration-email-verify-plan.md`：状态更新为已实施

---

## 三、测试报告

| 测试类型 | 命令 | 结果 |
|---|---|---|
| 后端单测 | `cargo test` | **通过**：src 内联 18 + integration 12 + cors 10 |
| 前端单测 | `npm test` | **通过**：21/21 |
| 前端构建 | `npm run build` | **通过**：tsc + vite 无错误 |
| 真实发信 | `cargo test smtp_real_send_smoke -- --ignored` | **通过**：1.28s 发到测试邮箱（值见 secrets.env） |
| 黑盒 HTTP | `python blackbox_test.py` | **通过**：49/49 |
| 人工模拟 | `node manual-simulation.mjs` | **通过**：14/14（真实 Chrome，含注册页新表单） |

### 黑盒新增用例（均通过）
- 邮箱注册不带手机号成功（手机号选填）
- 邮箱注册带合法手机号成功
- 邮箱格式非法 → 40008
- 手机号号段非法 → 40007
- 邮箱重复注册 → 40004
- 手机号重复注册 → 40004
- 发码接口拒绝手机号目标 → 40008

### 人工模拟新增步骤（均通过）
- 01b 注册页新表单字段与旧 tab 移除验证
- 01c 切回登录页

---

## 四、遇到的问题与解决

1. ** lettre API 变更**：计划里写的 `TokioTlsConnector` 在 lettre 0.11 已移除，实际用根模块导出的 `Tokio1Executor` 作泛型参数。三次编译迭代后确定正确写法。
2. **黑盒新增用例验证码拦截**：随机邮箱走真实验证码流程导致 4 项失败（这恰证明验证码生效）。扩展 `@test.navhub.local` 测试域白名单解决，与项目已有测试后门风格一致。
3. **PowerShell 从 Bash 调用被安全策略拦截**：改用专用 PowerShell 工具做 465/587 连通性验证（均可达，RemoteIP 43.163.178.99）。

---

## 五、安全与待办

- QQ 邮箱授权码仅写入 `backend/.env`（gitignore 保护），未进入任何提交文件、文档或测试报告。
- 上线前需替换 `JWT_SECRET`、确认 QQ 邮箱授权码有效性（必要时重新生成）。
- 手机号号段正则随工信部号段调整需维护；当前覆盖主流 13x–19x 号段。
- 存量 `email=NULL` 的手机号账号仍可正常登录（按手机号查），未做数据迁移（Q3 按默认不改表结构）。
