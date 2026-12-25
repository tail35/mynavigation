//! 路由汇总 + 归属校验 / 排序 / position 生成 公共逻辑。

pub mod auth;
pub mod boards;
pub mod columns;
pub mod links;

use sqlx::{MySql, MySqlPool, Transaction};

use crate::error::AppError;
use crate::validation::is_valid_direction;

/// 校验 board 归属当前用户，否则 40300。
pub async fn ensure_board_owner(pool: &MySqlPool, user_id: u64, board_id: u64) -> Result<(), AppError> {
    let found: Option<u64> = sqlx::query_scalar(
        "SELECT b.id FROM boards b WHERE b.id=? AND b.user_id=?",
    )
    .bind(board_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    found.map(|_| ()).ok_or(AppError::Forbidden)
}

/// 校验 column 归属当前用户（JOIN boards），否则 40300。
pub async fn ensure_column_owner(pool: &MySqlPool, user_id: u64, column_id: u64) -> Result<(), AppError> {
    let found: Option<u64> = sqlx::query_scalar(
        "SELECT c.id FROM nav_columns c JOIN boards b ON c.board_id=b.id WHERE c.id=? AND b.user_id=?",
    )
    .bind(column_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    found.map(|_| ()).ok_or(AppError::Forbidden)
}

/// 校验 link 归属当前用户（两级 JOIN），否则 40300。
pub async fn ensure_link_owner(pool: &MySqlPool, user_id: u64, link_id: u64) -> Result<(), AppError> {
    let found: Option<u64> = sqlx::query_scalar(
        "SELECT l.id FROM links l \
         JOIN nav_columns c ON l.column_id=c.id \
         JOIN boards b ON c.board_id=b.id \
         WHERE l.id=? AND b.user_id=?",
    )
    .bind(link_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    found.map(|_| ()).ok_or(AppError::Forbidden)
}

/// 同层新增时的 position = MAX(position)+1（不要求连续）。
pub async fn next_position(
    pool: &MySqlPool,
    table: &str,
    parent_col: &str,
    parent_id: u64,
) -> Result<i32, AppError> {
    let sql = format!("SELECT MAX(position) FROM {} WHERE {}=?", table, parent_col);
    let max: Option<i32> = sqlx::query_scalar(&sql).bind(parent_id).fetch_one(pool).await?;
    Ok(max.unwrap_or(-1) + 1)
}

/// 把 id 从列表中移除后，按 target_index 插入，返回连续排列的新顺序。
/// target_index 以「移除 id 后」的列表为基准，超界时自动夹取到末尾。
pub fn move_id_to_index(ids: &[u64], id: u64, target_index: usize) -> Vec<u64> {
    let mut rest: Vec<u64> = ids.iter().copied().filter(|&x| x != id).collect();
    let index = target_index.min(rest.len());
    rest.insert(index, id);
    rest
}

/// 相邻交换排序；table/parent_col 仅由代码内常量传入，值全部绑定参数。
pub async fn reorder_item(
    pool: &MySqlPool,
    table: &str,
    parent_col: &str,
    parent_id: u64,
    id: u64,
    direction: &str,
) -> Result<(), AppError> {
    if !is_valid_direction(direction) {
        return Err(AppError::BadRequest);
    }
    let pos_sql = format!("SELECT position FROM {} WHERE id=? AND {}=?", table, parent_col);
    let pos: Option<i32> = sqlx::query_scalar(&pos_sql)
        .bind(id)
        .bind(parent_id)
        .fetch_optional(pool)
        .await?;
    let pos = pos.ok_or(AppError::NotFound)?;

    let neighbor_sql = if direction == "up" {
        format!(
            "SELECT id, position FROM {} WHERE {}=? AND position < ? ORDER BY position DESC, id DESC LIMIT 1",
            table, parent_col
        )
    } else {
        format!(
            "SELECT id, position FROM {} WHERE {}=? AND position > ? ORDER BY position ASC, id ASC LIMIT 1",
            table, parent_col
        )
    };
    let neighbor: Option<(u64, i32)> = sqlx::query_as(&neighbor_sql)
        .bind(parent_id)
        .bind(pos)
        .fetch_optional(pool)
        .await?;

    if let Some((neighbor_id, neighbor_pos)) = neighbor {
        let mut tx: Transaction<'_, MySql> = pool.begin().await?;
        let update_sql = format!("UPDATE {} SET position=? WHERE id=?", table);
        sqlx::query(&update_sql)
            .bind(neighbor_pos)
            .bind(id)
            .execute(&mut *tx)
            .await?;
        sqlx::query(&update_sql)
            .bind(pos)
            .bind(neighbor_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
    }
    Ok(())
}
