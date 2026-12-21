# .gitignore 检测报告

> 执行时间：2026-12-21 ｜ 项目：`D:\work\weimiao\my-navigation`
> 性质：**只读扫描分析**，未删除、未移动、未修改任何文件（`.gitignore` 也未改动）。
> 说明：该项目当前**不是 Git 仓库**（根目录无 `.git`），因此无法用 `git status` 判断跟踪状态，本次基于文件系统扫描 + 目录结构分析。

---

## 1. 结论先行

现有 `.gitignore`（17 行）已覆盖核心项：`.env`、`backend/target/`、`ui/node_modules/`、`ui/dist/`、`back-box-testing/node_modules/`、`__pycache__/`、`*.pyc`、`tmp/*.tmp`。

**扫描发现 3 类明确漏网产物 + 2 类可选产物**：

| 类别 | 项 | 数量/体积 | 建议 |
|---|---|---|---|
| 🔴 明确应加 | `*.log` 日志文件 | 15 个 | ✅ 加 `*.log` |
| 🔴 明确应加 | `.lnk` Windows 快捷方式 | 2 个 | ✅ 加 `*.lnk` |
| 🟡 可选 | `tmp/` 整个目录 | 4 文件 / 17K | 视需要（见 §3） |
| 🟡 可选 | 测试产物（报告 JSON + 截图） | 截图 28 张 / 2.8M | 视需要（见 §3） |
| 🟢 不建议加 | 源码 / 配置 / 锁文件 / 启动脚本 | — | 保持跟踪 |

---

## 2. 明确应加入的项（🔴）

### 2.1 `*.log` — 日志文件（15 个）

当前 `.gitignore` 无任何 `*.log` 规则，这些运行日志全部会被提交：

| 位置 | 文件 |
|---|---|
| `back-box-testing/`（13 个） | `bb.log`、`bb2.log`、`cors-blackbox-run.log`、`manual-simulation-run.log`、`ms-adaptive.log`、`ms-chip.log`、`ms-chip2.log`、`ms-final.log`、`ms-final2.log`、`ms-layout.log`、`ms-layout2.log`、`ms.log`、`ms2.log` |
| `tmp/`（2 个） | `db-init.log`、`verify-server.log` |

**建议**：加 `*.log`。日志是运行产物，无版本价值，且可能含本地路径/环境信息。

### 2.2 `*.lnk` — Windows 快捷方式（2 个）

| 文件 | 说明 |
|---|---|
| `backend/nav-backend.exe.lnk` | 指向编译出的 exe，本地快捷方式 |
| `backend/target/release/.env.lnk` | target 内（已被 `backend/target/` 覆盖），但规则不通用 |

**建议**：加 `*.lnk`。这类快捷方式含绝对路径，换机器即失效，不应入库。

---

## 3. 可选加入的项（🟡，需你判断）

### 3.1 `tmp/` 整个目录

现状：`tmp/` 内有 4 个文件，当前只忽略了 `tmp/*.tmp`（实际无 `.tmp` 文件），其余 3 个会被提交：

| 文件 | 大小 | 性质 |
|---|---|---|
| `implementation-notes.md` | 1.2K | AI 实现备忘 |
| `import_webguide.py` | 7.7K | 一次性导入脚本 |
| `db-init.log` / `verify-server.log` | 1.7K | 日志（加 `*.log` 后自动忽略） |

- **若 `tmp/` 定位就是临时产物**：直接加 `tmp/`，比 `tmp/*.tmp` 更彻底。
- **若 `import_webguide.py` 需保留**：先把它移到正式目录（如 `tools/`），再忽略 `tmp/`。

### 3.2 测试产物

| 文件 | 体积 | 说明 |
|---|---|---|
| `back-box-testing/screenshots/` | 2.8M / 28 张 | 人工模拟截图 |
| `back-box-testing/blackbox-results.json` | 10K | 黑盒结果数据 |
| `back-box-testing/blackbox-report.md` / `manual-simulation-report.md` | 10K | 测试报告 |

- 这些是**测试报告产物**，但报告文档里会引用截图作为证据。
- **建议**：若团队需要留档评审 → 保留跟踪；若只要脚本、报告每次重跑生成 → 加 `back-box-testing/screenshots/` 和 `back-box-testing/*-report.md`、`*-results.json`。

---

## 4. 不建议加入的项（🟢，应保持跟踪）

| 文件 | 理由 |
|---|---|
| `backend/Cargo.lock` | 后端是二进制项目，锁文件应提交以保证构建可复现 |
| `back-box-testing/package-lock.json`、`ui/package-lock.json` | 前端依赖锁文件，应提交 |
| `.env.example`（backend/ui） | 配置模板，需入库供他人参考（不含真实密钥） |
| `backend-start.bat` / `ui-start.bat` | 启动脚本，开发辅助，有长期价值 |
| `doc/**` | 设计与实现文档，应入库 |
| `README.md`、`.gitignore` | 项目根文件 |

---

## 5. 建议的 .gitignore 增补内容

在现有文件末尾追加以下段落（**本次未实际写入**）：

```gitignore
# 运行日志（测试/迁移/验证过程产生）
*.log

# Windows 快捷方式（含本地绝对路径，换机失效）
*.lnk

# 测试产物（可选：若需留档评审则删除本段）
back-box-testing/screenshots/
back-box-testing/*-report.md
back-box-testing/*-results.json

# AI 临时产物（可选：若 import_webguide.py 需保留，先移出 tmp/ 再启用）
# tmp/
```

> 注：`tmp/*.tmp` 现有规则可保留（无害），但当前无 `.tmp` 文件；若启用 `tmp/` 则这条冗余。

---

## 6. 执行动作与影响评估

| 动作 | 状态 |
|---|---|
| 文件系统扫描 | ✅ 完成，覆盖全部顶层目录 |
| 日志 / 快捷方式 / 缓存 / 编辑器文件识别 | ✅ 完成 |
| 删除或移动任何文件 | ❌ 未执行（只读分析） |
| 修改 `.gitignore` | ❌ 未执行（等你确认） |
| 新增 git 仓库（`git init`） | ❌ 未执行（你未要求） |

**下一步建议**：确认要应用哪些规则后，我再改 `.gitignore`；如果还想让我 `git init` 把这个项目纳入版本管理，也可以一并说明。
