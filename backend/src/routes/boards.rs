//! /api/boards* ：面板 CRUD + 排序 + 一次性加载 + 创建分栏。

use std::collections::HashMap;

use axum::{
    extract::{Path, State},
    Json,
};

use crate::auth::UserId;
use crate::dto::{ActiveBoardReq, BoardData, BoardsData, ColumnData, NameReq, ReorderReq};
use crate::error::AppError;
use crate::models::{Board, BoardWithColumns, ColumnWithLinks, Link, NavColumn};
use crate::response::{ok_json, ApiResponse};
use crate::routes::{ensure_board_owner, next_position, reorder_item};
use crate::state::AppState;
use crate::validation::is_valid_name;

/// GET /api/boards —— 三次查询组装嵌套结构，避免 N+1。
pub async fn list_boards(
    State(state): State<AppState>,
    UserId(user_id): UserId,
) -> Result<Json<ApiResponse<BoardsData>>, AppError> {
    let boards: Vec<Board> = sqlx::query_as(
        "SELECT id, name, position FROM boards WHERE user_id=? ORDER BY position, id",
    )
    .bind(user_id)
    .fetch_all(&state.pool)
    .await?;

    if boards.is_empty() {
        return Ok(ok_json(BoardsData { boards: vec![], active_board_id: None }));
    }

    let board_ids: Vec<u64> = boards.iter().map(|b| b.id).collect();

    // 服务端记住的最后停留面板；仅当仍属于当前用户的面板时返回，失效值一律置 None。
    let stored_active: Option<u64> =
        sqlx::query_scalar("SELECT last_active_board_id FROM users WHERE id=?")
            .bind(user_id)
            .fetch_optional(&state.pool)
            .await?
            .flatten();
    let active_board_id = stored_active.filter(|id| board_ids.contains(id));
    let mut col_qb = sqlx::QueryBuilder::new(
        "SELECT id, board_id, name, position FROM nav_columns WHERE board_id IN (",
    );
    let mut sep = col_qb.separated(", ");
    for id in &board_ids {
        sep.push_bind(*id);
    }
    sep.push_unseparated(") ORDER BY position, id");
    let columns: Vec<NavColumn> = col_qb
        .build_query_as::<NavColumn>()
        .fetch_all(&state.pool)
        .await?;

    let mut cols_by_board: HashMap<u64, Vec<ColumnWithLinks>> = HashMap::new();
    for c in columns {
        cols_by_board.entry(c.board_id).or_default().push(ColumnWithLinks {
            id: c.id,
            name: c.name,
            position: c.position,
            links: vec![],
        });
    }

    let column_ids: Vec<u64> = cols_by_board
        .values()
        .flat_map(|cols| cols.iter().map(|c| c.id))
        .collect();
    // 一次查询重建 column_id -> links 映射（不是 N+1）。
    let mut links_by_col: HashMap<u64, Vec<Link>> = HashMap::new();
    if !column_ids.is_empty() {
        let mut map_qb = sqlx::QueryBuilder::new(
            "SELECT column_id, id, name, url, position FROM links WHERE column_id IN (",
        );
        let mut sep = map_qb.separated(", ");
        for id in &column_ids {
            sep.push_bind(*id);
        }
        sep.push_unseparated(") ORDER BY position, id");
        let rows: Vec<(u64, u64, String, String, i32)> = map_qb
            .build_query_as()
            .fetch_all(&state.pool)
            .await?;
        for (column_id, id, name, url, position) in rows {
            links_by_col
                .entry(column_id)
                .or_default()
                .push(Link { id, name, url, position });
        }
    }

    let mut result = Vec::with_capacity(boards.len());
    for b in boards {
        let columns = cols_by_board.remove(&b.id).unwrap_or_default();
        let columns = columns
            .into_iter()
            .map(|mut c| {
                c.links = links_by_col.remove(&c.id).unwrap_or_default();
                c
            })
            .collect();
        result.push(BoardWithColumns {
            id: b.id,
            name: b.name,
            position: b.position,
            columns,
        });
    }
    Ok(ok_json(BoardsData { boards: result, active_board_id }))
}

/// PUT /api/boards/active —— 记住用户最后停留的面板。
pub async fn set_active_board(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Json(req): Json<ActiveBoardReq>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    // 归属校验：board_id 必须属于当前用户，防越权写。
    ensure_board_owner(&state.pool, user_id, req.board_id).await?;
    sqlx::query("UPDATE users SET last_active_board_id=? WHERE id=?")
        .bind(req.board_id)
        .bind(user_id)
        .execute(&state.pool)
        .await?;
    Ok(ok_json(()))
}

/// POST /api/boards
pub async fn create_board(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Json(req): Json<NameReq>,
) -> Result<Json<ApiResponse<BoardData>>, AppError> {
    if !is_valid_name(&req.name) {
        return Err(AppError::BadRequest);
    }
    let position = next_position(&state.pool, "boards", "user_id", user_id).await?;
    let result = sqlx::query("INSERT INTO boards (user_id, name, position) VALUES (?, ?, ?)")
        .bind(user_id)
        .bind(req.name.trim())
        .bind(position)
        .execute(&state.pool)
        .await?;
    let id = result.last_insert_id() as u64;
    let board: Board = sqlx::query_as("SELECT id, name, position FROM boards WHERE id=?")
        .bind(id)
        .fetch_one(&state.pool)
        .await?;
    Ok(ok_json(BoardData { board }))
}

/// PATCH /api/boards/:id
pub async fn update_board(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
    Json(req): Json<NameReq>,
) -> Result<Json<ApiResponse<BoardData>>, AppError> {
    ensure_board_owner(&state.pool, user_id, id).await?;
    if !is_valid_name(&req.name) {
        return Err(AppError::BadRequest);
    }
    sqlx::query("UPDATE boards SET name=? WHERE id=?")
        .bind(req.name.trim())
        .bind(id)
        .execute(&state.pool)
        .await?;
    let board: Board = sqlx::query_as("SELECT id, name, position FROM boards WHERE id=?")
        .bind(id)
        .fetch_one(&state.pool)
        .await?;
    Ok(ok_json(BoardData { board }))
}

/// DELETE /api/boards/:id —— 级联删除交给外键。
pub async fn delete_board(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    ensure_board_owner(&state.pool, user_id, id).await?;
    // 若删的是最后停留面板，一并清空，避免服务端留下失效引用（前端另有回落兜底）。
    sqlx::query(
        "UPDATE users SET last_active_board_id=NULL WHERE id=? AND last_active_board_id=?",
    )
    .bind(user_id)
    .bind(id)
    .execute(&state.pool)
    .await?;
    sqlx::query("DELETE FROM boards WHERE id=?")
        .bind(id)
        .execute(&state.pool)
        .await?;
    Ok(ok_json(()))
}

/// POST /api/boards/:id/reorder
pub async fn reorder_board(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(id): Path<u64>,
    Json(req): Json<ReorderReq>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    ensure_board_owner(&state.pool, user_id, id).await?;
    reorder_item(&state.pool, "boards", "user_id", user_id, id, &req.direction).await?;
    Ok(ok_json(()))
}

/// POST /api/boards/:id/columns
pub async fn create_column(
    State(state): State<AppState>,
    UserId(user_id): UserId,
    Path(board_id): Path<u64>,
    Json(req): Json<NameReq>,
) -> Result<Json<ApiResponse<ColumnData>>, AppError> {
    ensure_board_owner(&state.pool, user_id, board_id).await?;
    if !is_valid_name(&req.name) {
        return Err(AppError::BadRequest);
    }
    let position = next_position(&state.pool, "nav_columns", "board_id", board_id).await?;
    let result = sqlx::query("INSERT INTO nav_columns (board_id, name, position) VALUES (?, ?, ?)")
        .bind(board_id)
        .bind(req.name.trim())
        .bind(position)
        .execute(&state.pool)
        .await?;
    let id = result.last_insert_id() as u64;
    let column: NavColumn = sqlx::query_as(
        "SELECT id, board_id, name, position FROM nav_columns WHERE id=?",
    )
    .bind(id)
    .fetch_one(&state.pool)
    .await?;
    Ok(ok_json(ColumnData { column }))
}
