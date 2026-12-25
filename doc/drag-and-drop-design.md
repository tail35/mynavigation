# NavHub 拖拽需求理解与设计

## 一、需求复述

三层对象：**Tab（Board 面板）** → **分栏（Column 卡片）** → **chip（Link 链接）**。

编辑态下两类拖拽、三个方向：

| 拖什么 | 拖到哪 |
|---|---|
| chip | 同面板内：其他分栏 / 同分栏内换序 |
| chip | 跨 Tab：拖到目标 Tab 悬停自动切换，再落入该 Tab 的某个分栏 |
| 分栏 | 同面板内换序 / 跨 Tab 移动到另一个面板 |

## 二、关键设计约束（一句话版）

- **仅编辑态可拖**，浏览态 chip 保持点击跳转；
- **Tab 作为跨面板通道**：拖到 Tab 上悬停 ~500ms 自动切 Tab，再选落点；
- **落点全支持精确插入**：chip 显示插入线（前/后/末尾），分栏显示左/右插入线；
- **后端只需两个 move 接口**：`POST /api/links/:id/move`（可改 `column_id`）、`POST /api/columns/:id/move`（可改 `board_id`），事务内重排 position，无需改表；
- **乐观更新 + 失败回滚**，drop 完成后立刻重算 `layout.ts` 的列数与宽度（拖拽过程中不重算，防止目标跳动）。

## 三、现有能力与差距

- 后端 `POST /api/links/:id/reorder`、`/api/columns/:id/reorder`、`/api/boards/:id/reorder` 只支持 `up/down` 相邻交换；`reorder_link` 直接 `SELECT column_id` 把链接锁死在原分栏，没有「换父容器」能力。
- 前端 `LinkItem.tsx` / `ColumnCard.tsx` / `BoardTabs.tsx` 全是点击式 mini-btn，无任何 `draggable` / `onDrop` 逻辑。
- 表结构 `links.column_id`、`nav_columns.board_id`、`position` 已完整支持重挂父节点，**无需改数据库**。

## 四、交互细则

| 拖拽类型 | 拖动源 | 放置目标 | 落点判定 |
|---|---|---|---|
| chip 移动 | 编辑态 chip（拖拽手柄） | 任意分栏的 `.links` 区域（整卡可落，含空白）或目标 chip | 鼠标 Y/X 相对目标 chip 中线 → 插前/插后；空白区 → 追加末尾 |
| 分栏重排 | `.card-head` 的拖拽手柄 | 另一张 `.card` 或 `.grid` 空白 | 鼠标 X 相对卡片中线 → 插左/插右 |
| 跨 Tab 通道 | 拖动中悬停 `.tab` | 目标 Tab | 悬停 ~500ms 自动切换 Tab，随后落入该 Tab 分栏 |

视觉反馈：源元素半透明 + 跟随光标的 ghost；目标分栏描边高亮；chip 落点显示 2px 插入线，分栏落点显示竖向插入线。两种拖拽用不同 `dataTransfer` 类型（`application/x-navhub-link` / `application/x-navhub-column`）区分，互不误判。

## 五、边界与联动

- 搜索过滤态禁用拖拽（过滤后列表与真实 position 索引不一致）；
- 空分栏给 `.links` 最小落点高度（≥60px）与「拖到这里」提示；
- 多列 `.links` 网格插入线按 DOM 顺序计算；
- 拖回原位置：drop 时判定无变化，不发请求；
- 原生 HTML5 DnD 在移动端不可用，后续如需触屏再改 Pointer Events；
- drop 完成后按新 `n_i` 重算 `computeGridLayout`，拖拽过程中不重算。
