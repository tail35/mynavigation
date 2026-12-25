//! /api/columns/* ：分栏改删排序 + 创建链接。

use axum::{
    extract::{Path, State},
    Json,
};

use crate::auth::UserId;
use crate::dto::{ColumnData, LinkData, LinkReq, MoveColumnReq, NameReq, ReorderReq};
use crate::error::AppError;
use crate::models::{Link, NavColumn};
use crate::response::{ok_json, ApiResponse};
use crate::routes::{
    ensure_board_owner, ensure_column_owner, move_id_to_index, next_position, reorder_item,
};
use crate::state::AppState;
use crate::validation::{is_valid_name, is_valid_url};

/// PATCH /api/columns/:id
pub async fn update_column(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
    Json(req): Json<NameReq>,
) -> Result<Json<ApiResponse<ColumnData>>, AppError> {
    ensure_column_owner(&state.pool, user_id, id).await?;
    if !is_valid_name(&req.name) {
        return Err(AppError::BadRequest);
    }
    sqlx::query("UPDATE nav_columns SET name=? WHERE id=?")
        .bind(req.name.trim())
        .bind(id)
        .execute(&state.pool)
        .await?;
    let column: NavColumn = sqlx::query_as(
        "SELECT id, board_id, name, position FROM nav_columns WHERE id=?",
    )
    .bind(id)
    .fetch_one(&state.pool)
    .await?;
    Ok(ok_json(ColumnData { column }))
}

/// DELETE /api/columns/:id
pub async fn delete_column(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    ensure_column_owner(&state.pool, user_id, id).await?;
    sqlx::query("DELETE FROM nav_columns WHERE id=?")
        .bind(id)
        .execute(&state.pool)
        .await?;
    Ok(ok_json(()))
}

/// POST /api/columns/:id/reorder
pub async fn reorder_column(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
    Json(req): Json<ReorderReq>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    ensure_column_owner(&state.pool, user_id, id).await?;
    let board_id: u64 = sqlx::query_scalar("SELECT board_id FROM nav_columns WHERE id=?")
        .bind(id)
        .fetch_one(&state.pool)
        .await?;
    reorder_item(&state.pool, "nav_columns", "board_id", board_id, id, &req.direction).await?;
    Ok(ok_json(()))
}

/// POST /api/columns/:id/move —— 拖拽移动到指定面板与索引（支持跨面板）。
pub async fn move_column(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
    Json(req): Json<MoveColumnReq>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    ensure_column_owner(&state.pool, user_id, id).await?;
    ensure_board_owner(&state.pool, user_id, req.target_board_id).await?;

    let mut tx = state.pool.begin().await?;
    let (source_board_id, _): (u64, i32) =
        sqlx::query_as("SELECT board_id, position FROM nav_columns WHERE id=?")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;

    let target_ids: Vec<u64> = sqlx::query_scalar(
        "SELECT id FROM nav_columns WHERE board_id=? AND id<>? ORDER BY position ASC, id ASC",
    )
    .bind(req.target_board_id)
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let ordered = move_id_to_index(&target_ids, id, req.target_index as usize);

    if source_board_id != req.target_board_id {
        let remain: Vec<u64> = sqlx::query_scalar(
            "SELECT id FROM nav_columns WHERE board_id=? AND id<>? ORDER BY position ASC, id ASC",
        )
        .bind(source_board_id)
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;
        for (pos, cid) in remain.iter().enumerate() {
            sqlx::query("UPDATE nav_columns SET position=? WHERE id=?")
                .bind(pos as i32)
                .bind(*cid)
                .execute(&mut *tx)
                .await?;
        }
        sqlx::query("UPDATE nav_columns SET board_id=? WHERE id=?")
            .bind(req.target_board_id)
            .bind(id)
            .execute(&mut *tx)
            .await?;
    }

    for (pos, cid) in ordered.iter().enumerate() {
        sqlx::query("UPDATE nav_columns SET position=? WHERE id=?")
            .bind(pos as i32)
            .bind(*cid)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(ok_json(()))
}

/// POST /api/columns/:id/links
pub async fn create_link(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(column_id): Path<u64>,
    Json(req): Json<LinkReq>,
) -> Result<Json<ApiResponse<LinkData>>, AppError> {
    ensure_column_owner(&state.pool, user_id, column_id).await?;
    if !is_valid_name(&req.name) || !is_valid_url(&req.url) {
        return Err(AppError::UrlInvalid);
    }
    let position = next_position(&state.pool, "links", "column_id", column_id).await?;
    let result = sqlx::query("INSERT INTO links (column_id, name, url, position) VALUES (?, ?, ?, ?)")
        .bind(column_id)
        .bind(req.name.trim())
        .bind(req.url.trim())
        .bind(position)
        .execute(&state.pool)
        .await?;
    let id = result.last_insert_id() as u64;
    let link: Link = sqlx::query_as("SELECT id, name, url, position FROM links WHERE id=?")
        .bind(id)
        .fetch_one(&state.pool)
        .await?;
    Ok(ok_json(LinkData { link }))
}
