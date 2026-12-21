//! /api/links/* ：链接改删排序。

use axum::{
    extract::{Path, State},
    Json,
};

use crate::auth::UserId;
use crate::dto::{LinkData, LinkReq, ReorderReq};
use crate::error::AppError;
use crate::models::Link;
use crate::response::{ok_json, ApiResponse};
use crate::routes::{ensure_link_owner, reorder_item};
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
