/**
 * 高度驱动的分栏布局算法。
 *
 * 以浏览器可视区域高度为锚点：
 *   1. H = 视口高度 − 固定 chrome 高度；R = ⌊H / 行距⌋（一屏能放的行数）
 *   2. 每栏列数 k_i = clamp(1, ⌈n_i / (R + 容差)⌉, 上限)
 *      → 每栏实际行数 ≈ R，高度 ≈ H，铺满即停
 *   3. 每栏所需宽度 W_i ∝ k_i × 最小 chip 宽 + 内边距
 *      → 按 W_i 比例分配整行宽度，窄栏收缩、宽栏给多列
 */

export const ROW_HEIGHT = 34;          // chip 30px + row-gap 4px
export const CHROME_HEIGHT = 222;      // header 64 + tabs 50 + main padding 64 + page-head 44
export const CARD_CHROME_HEIGHT = 76;  // 卡片顶边 4 + head 48 + links padding 24
export const EDIT_NOTE_HEIGHT = 62;    // 编辑态蓝条 + margin
export const ROW_TOLERANCE = 1;        // 允许约一行弹性，贴近铺满不超长
export const MAX_INNER_COLS = 4;

export const MIN_CHIP_WIDTH = 140;     // chip 最小可读宽度
export const CARD_PADDING_X = 12;      // 卡片单侧内边距
export const INNER_COL_GAP = 6;        // 卡片内列间距
export const MIN_CARD_WIDTH = 180;     // 分栏保底宽度
export const GRID_GAP = 20;            // 分栏之间间距
export const MAIN_PADDING_X = 32;      // .main 单侧内边距
export const MAIN_MAX_WIDTH = 1680;

export interface ColumnCount {
  id: number;
  count: number;
}

export interface ColumnLayout {
  id: number;
  count: number;
  innerCols: number;
  weight: number;
  width: number;
}

export interface GridLayout {
  gridTemplateColumns: string;
  columns: ColumnLayout[];
  visibleRows: number;
  overflow: boolean;
}

/** 一屏可容纳的行数（需扣除页面 chrome 与卡片自身头部/内边距）。 */
export function computeVisibleRows(viewportHeight: number, chromeHeight = CHROME_HEIGHT): number {
  return Math.max(1, Math.floor((viewportHeight - chromeHeight - CARD_CHROME_HEIGHT) / ROW_HEIGHT));
}

/** 让 n 条链接的高度尽量贴近可视高度所需的列数。 */
export function computeInnerCols(count: number, visibleRows: number): number {
  if (count <= 0) return 1;
  return Math.min(MAX_INNER_COLS, Math.max(1, Math.ceil(count / (visibleRows + ROW_TOLERANCE))));
}

/** 一列按最小可读宽度算，k 列所需的基础宽度（作为分配权重）。 */
export function computeColumnWeight(innerCols: number): number {
  const k = Math.max(1, innerCols);
  return k * (MIN_CHIP_WIDTH + INNER_COL_GAP) + 2 * CARD_PADDING_X + (k - 1) * INNER_COL_GAP;
}

/**
 * 计算所有分栏的列数与宽度。
 * gridWidth 为 .grid 容器总宽（含 gap），先扣除 (n-1)*GRID_GAP 再按权重分配，
 * 并对低于 MIN_CARD_WIDTH 的分栏做保底后重新分配剩余宽度。
 */
export function computeGridLayout(
  inputs: ColumnCount[],
  gridWidth: number,
  viewportHeight: number,
  chromeHeight = CHROME_HEIGHT,
): GridLayout {
  const visibleRows = computeVisibleRows(viewportHeight, chromeHeight);
  const base = inputs.map((item) => {
    const innerCols = computeInnerCols(item.count, visibleRows);
    return { id: item.id, count: item.count, innerCols, weight: computeColumnWeight(innerCols) };
  });

  const n = base.length;
  if (n === 0) {
    return { gridTemplateColumns: '1fr', columns: [], visibleRows, overflow: false };
  }

  const width = Math.max(0, gridWidth - Math.max(0, n - 1) * GRID_GAP);
  const overflow = n * MIN_CARD_WIDTH > width;
  const widths = new Array<number>(n).fill(0);
  let active = base.map((_, i) => i);
  let remaining = width;

  while (active.length > 0) {
    const sumWeight = active.reduce((acc, i) => acc + base[i].weight, 0);
    let constrained = false;
    for (const i of active) {
      const share = (remaining * base[i].weight) / sumWeight;
      if (share < MIN_CARD_WIDTH) {
        widths[i] = MIN_CARD_WIDTH;
        constrained = true;
      }
    }
    if (!constrained) {
      for (const i of active) widths[i] = (remaining * base[i].weight) / sumWeight;
      break;
    }
    remaining -= active.reduce((acc, i) => acc + widths[i], 0);
    active = active.filter((i) => widths[i] === 0);
  }

  return {
    gridTemplateColumns: widths.map((w) => `${Math.round(w)}px`).join(' '),
    columns: base.map((item, i) => ({ ...item, width: Math.round(widths[i]) })),
    visibleRows,
    overflow,
  };
}

/** 供 NavPage 在首次测量前从视口推算 .grid 容器宽度（含 gap）。 */
export function estimateGridWidth(viewportWidth: number): number {
  return Math.max(0, Math.min(viewportWidth, MAIN_MAX_WIDTH) - 2 * MAIN_PADDING_X);
}
