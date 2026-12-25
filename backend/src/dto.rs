//! 请求 DTO（全部字段 serde Deserialize，必填校验在路由层完成）。

use serde::{Deserialize, Serialize};

use crate::models::{Board, Link, NavColumn, User};

/// 验证码发送：目标固定为邮箱（手机号不发验证码，零短信成本）。
#[derive(Debug, Deserialize)]
pub struct SendCodeReq {
    pub email: String,
    pub purpose: String,
}

/// 注册：邮箱必填并接收验证码；手机号选填，填了仅做合法性校验。
#[derive(Debug, Deserialize)]
pub struct RegisterReq {
    pub email: String,
    pub phone: Option<String>,
    pub password: String,
    pub code: String,
}

#[derive(Debug, Deserialize)]
pub struct LoginPasswordReq {
    pub account: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct LoginCodeReq {
    pub account: String,
    pub code: String,
}

#[derive(Debug, Deserialize)]
pub struct NameReq {
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct LinkReq {
    pub name: String,
    pub url: String,
}

#[derive(Debug, Deserialize)]
pub struct ReorderReq {
    pub direction: String,
}

/// 拖拽移动链接：可跨分栏、跨面板（由 target_column_id 决定）。
#[derive(Debug, Deserialize)]
pub struct MoveLinkReq {
    pub target_column_id: u64,
    pub target_index: u32,
}

/// 拖拽移动分栏：可跨面板（由 target_board_id 决定）。
#[derive(Debug, Deserialize)]
pub struct MoveColumnReq {
    pub target_board_id: u64,
    pub target_index: u32,
}

/// 认证成功返回。
#[derive(Debug, Serialize)]
pub struct AuthData {
    pub token: String,
    pub user: User,
}

/// GET /api/auth/me 返回。
#[derive(Debug, Serialize)]
pub struct MeData {
    pub user: User,
}

/// GET /api/boards 返回。
#[derive(Debug, Serialize)]
pub struct BoardsData {
    pub boards: Vec<crate::models::BoardWithColumns>,
    /// 服务端记住的最后停留面板；null 表示未设置或已失效。
    pub active_board_id: Option<u64>,
}

/// PUT /api/boards/active 请求体。
#[derive(Debug, Deserialize)]
pub struct ActiveBoardReq {
    pub board_id: u64,
}

#[derive(Debug, Serialize)]
pub struct BoardData {
    pub board: Board,
}

#[derive(Debug, Serialize)]
pub struct ColumnData {
    pub column: NavColumn,
}

#[derive(Debug, Serialize)]
pub struct LinkData {
    pub link: Link,
}
