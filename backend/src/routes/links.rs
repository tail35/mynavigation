//! /api/links/* ：链接改删排序。

use axum::{
    extract::{Path, State},
    Json,
};

use crate::auth::UserId;
use crate::dto::{LinkData, LinkReq, MoveLinkReq, ReorderReq};
use crate::error::AppError;
use crate::models::Link;
use crate::response::{ok_json, ApiResponse};
use crate::routes::{ensure_column_owner, ensure_link_owner, move_id_to_index, reorder_item};
use crate::state::AppState;
use crate::validation::{is_valid_name, is_valid_url};

/// PATCH /api/links/:id
pub async fn update_link(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
    Json(req): Json<LinkReq>,
) -> Result<Json<ApiResponse<LinkData>>, AppError> {
    ensure_link_owner(&state.pool, user_id, id).await?;
    if !is_valid_name(&req.name) || !is_valid_url(&req.url) {
        return Err(AppError::UrlInvalid);
    }
    sqlx::query("UPDATE links SET name=?, url=? WHERE id=?")
        .bind(req.name.trim())
        .bind(req.url.trim())
        .bind(id)
        .execute(&state.pool)
        .await?;
    let link: Link = sqlx::query_as("SELECT id, name, url, position FROM links WHERE id=?")
        .bind(id)
        .fetch_one(&state.pool)
        .await?;
    Ok(ok_json(LinkData { link }))
}

/// DELETE /api/links/:id
pub async fn delete_link(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    ensure_link_owner(&state.pool, user_id, id).await?;
    sqlx::query("DELETE FROM links WHERE id=?")
        .bind(id)
        .execute(&state.pool)
        .await?;
    Ok(ok_json(()))
}

/// POST /api/links/:id/reorder
pub async fn reorder_link(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
    Json(req): Json<ReorderReq>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    ensure_link_owner(&state.pool, user_id, id).await?;
    let column_id: u64 = sqlx::query_scalar("SELECT column_id FROM links WHERE id=?")
        .bind(id)
        .fetch_one(&state.pool)
        .await?;
    reorder_item(&state.pool, "links", "column_id", column_id, id, &req.direction).await?;
    Ok(ok_json(()))
}

/// POST /api/links/:id/move —— 拖拽移动到指定分栏与索引（支持跨分栏 / 跨面板）。
pub async fn move_link(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
    Json(req): Json<MoveLinkReq>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    ensure_link_owner(&state.pool, user_id, id).await?;
    ensure_column_owner(&state.pool, user_id, req.target_column_id).await?;

    let mut tx = state.pool.begin().await?;
    let (source_column_id, _): (u64, i32) =
        sqlx::query_as("SELECT column_id, position FROM links WHERE id=?")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;

    // 目标分栏顺序（不含被拖项），再按 target_index 插入。
    let target_ids: Vec<u64> = sqlx::query_scalar(
        "SELECT id FROM links WHERE column_id=? AND id<>? ORDER BY position ASC, id ASC",
    )
    .bind(req.target_column_id)
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let ordered = move_id_to_index(&target_ids, id, req.target_index as usize);

    if source_column_id != req.target_column_id {
        // 源分栏剩余链接 position 连续化
        let remain: Vec<u64> = sqlx::query_scalar(
            "SELECT id FROM links WHERE column_id=? AND id<>? ORDER BY position ASC, id ASC",
        )
        .bind(source_column_id)
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;
        for (pos, lid) in remain.iter().enumerate() {
            sqlx::query("UPDATE links SET position=? WHERE id=?")
                .bind(pos as i32)
                .bind(*lid)
                .execute(&mut *tx)
                .await?;
        }
        sqlx::query("UPDATE links SET column_id=? WHERE id=?")
            .bind(req.target_column_id)
            .bind(id)
            .execute(&mut *tx)
            .await?;
    }

    for (pos, lid) in ordered.iter().enumerate() {
        sqlx::query("UPDATE links SET position=? WHERE id=?")
            .bind(pos as i32)
            .bind(*lid)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(ok_json(()))
}
