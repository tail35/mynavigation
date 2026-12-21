# 敏感凭据收拢 · 执行报告

> 日期：2026-12-21 ｜ 状态：已完成并推送 ｜ 提交：`15b2264`

## 一、需求与结果

用户要求：把涉及敏感账号密码的信息提取到统一配置文件，程序从该文件读取，配置文件加入 `.gitignore`；改完提交推送；全面扫描确认无敏感信息被提交；给出执行报告。

**结果**：全部完成。新增 `secrets.env` 作为唯一真实凭据源，后端与测试脚本均从它读取；当前提交树与工作区敏感信息扫描零命中；全量测试通过并已推送远程。

## 二、密钥文件设计

| 文件 | 用途 | 入库 |
|---|---|---|
| `secrets.env` | 唯一真实凭据源：数据库 URL、JWT 密钥、SMTP 账号/授权码、测试账号 | ❌ 已 gitignore |
| `secrets.env.example` | 占位模板，说明格式 | ✅ |
| `backend/.env` | 仅非敏感配置：端口、验证码策略、SMTP 主机/端口 | ✅ |
| `ui/.env` | 前端免密手机号（从 secrets.env 的 TEST_PHONE 同步） | ❌ 已 gitignore |

加载顺序（`config.rs::from_env`）：`secrets.env` → `backend/.env` → 进程 `.env`。dotenvy 不覆盖已存在变量，先加载者优先，因此密钥文件优先级最高。

## 三、程序改造清单

| 位置 | 改造 |
|---|---|
| `backend/src/config.rs` | 启动时优先加载根目录 `secrets.env`；敏感项从其中读取 |
| `backend/src/validation.rs` | 测试账号编译期常量改为通用假值；真实账号改为运行时从 `TEST_*` 环境变量读取（OnceLock 缓存），未配置时不放行任何后门 |
| `backend/src/auth.rs` | 单测密码向量改为通用假值 |
| `backend/test/backend_integration.rs` | 单测手机号/邮箱改为通用假值 |
| `ui/src/pages/AuthPage.tsx` | 免密手机号改为 `VITE_PASSWORDLESS_PHONE` 注入；页面不再展示明文测试账号 |
| `ui/.env.example` | 新增 `VITE_PASSWORDLESS_PHONE` 占位说明 |
| `back-box-testing/blackbox_test.py` | 从 `secrets.env` 读取测试账号；报告写入前统一脱敏 |
| `back-box-testing/manual-simulation.mjs` | 同上；报告脱敏 |
| `back-box-testing/layout-check.mjs` | 同上 |
| 文档 / 报告 | README、需求文档、AI 计划/报告中的明文账号全部替换为配置项说明 |

**关键设计**：测试账号后门从编译期常量改为运行时读取，因此编译产物（二进制、前端 bundle）不再含真实手机号/邮箱/密码。

## 四、测试验证

| 测试 | 结果 |
|---|---|
| 后端编译 + 单测 | ✅ inline 19 + integration 12 + cors 10（另 1 项发信 smoke 为 ignored） |
| 前端构建 + 单测 | ✅ 构建通过；21/21 |
| 黑盒 HTTP | ✅ 56/56 |
| 人工模拟（真实 Chrome） | ✅ 17/17，0 控制台错误 |
| 端到端密钥链路 | ✅ 后端从 `secrets.env` 成功连库；测试账号后门、免密登录均正常 |

过程中遇到一次假失败：旧后端进程仍占用 18080，新服务因端口冲突启动失败，测试打到了旧二进制（旧 DTO 要求 `account` 字段）。停掉旧进程并重启后全部通过——非代码问题。

测试脚本已加脱敏：重新生成的 `blackbox-report.md`、`blackbox-results.json`、`manual-simulation-report.md` 均不再含真实账号。

## 五、敏感信息扫描结果

扫描范围：工作区全部文件 + 当前 HEAD 提交树 + 全部历史提交。

| 扫描对象 | 结果 |
|---|---|
| 工作区（排除已 gitignore 的 secrets.env） | ✅ 零命中 |
| 当前 HEAD 提交树 | ✅ 零命中 |
| 暂存新增行 | ✅ 零命中（46 行旧明文均为本次删除） |
| 历史提交 `2c327c0` / `bbd896f` | ⚠️ 各 46 处测试账号明文 |
| 历史提交中的数据库密码 / 邮箱授权码 | ✅ 零命中（从未入库） |

**结论**：真正的高敏凭据（数据库口令、JWT 密钥、邮箱授权码）从未进入 git 历史；历史提交中的是测试手机号、测试邮箱与测试密码。当前代码与最新提交完全干净。

## 六、遗留建议（未擅自执行）

历史两个提交中仍留有测试账号明文。清除它们需要重写 git 历史并 `push --force`——属于破坏性操作，且仓库已有远程引用，因此本次**未擅自执行**。

如确认要彻底清除历史，可执行（执行前先备份）：

```bash
# 1. 本地备份
git tag backup-before-scrub

# 2. 重写历史（把明文替换为占位符）
FILTER_BRANCH_SQUELCH_WARNING=1 git filter-branch --tree-filter '
  find . -type f \( -name "*.md" -o -name "*.py" -o -name "*.mjs" -o -name "*.ts" -o -name "*.tsx" -o -name "*.rs" -o -name "*.json" -o -name "*.txt" \) \
    -not -path "./.git/*" -exec sed -i \
      -e "s/<TEST_PHONE_VALUE>/<TEST_PHONE>/g" \
      -e "s/<TEST_EMAIL_VALUE>/<TEST_EMAIL>/g" \
      -e "s/<TEST_PASSWORD_VALUE>/<TEST_PASSWORD>/g" {} + 2>/dev/null || true
' -- main

# 3. 验证历史干净后强制推送
git push --force origin main
```

> 若仓库为公开仓库，或测试账号属于不可泄露的个人信息，建议执行上述步骤；否则仅保留当前干净 HEAD 亦可接受。

## 七、提交记录

| 提交 | 说明 |
|---|---|
| `15b2264` | refactor: 敏感凭据统一收拢到 secrets.env（31 文件，+241/-97） |

推送：`bbd896f..15b2264 main -> main`，本地与远程 HEAD 一致。
