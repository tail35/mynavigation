//! 数据模型（字段与 001_init.sql 一一对应）。

use chrono::NaiveDateTime;
use serde::Serialize;
use sqlx::FromRow;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct User {
    pub id: u64,
    pub email: Option<String>,
    pub phone: Option<String>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Board {
    pub id: u64,
    pub name: String,
    pub position: i32,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Link {
    pub id: u64,
    pub name: String,
    pub url: String,
    pub position: i32,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct NavColumn {
    pub id: u64,
    pub name: String,
    pub position: i32,
    #[serde(skip)]
    pub board_id: u64,
}

/// GET /api/boards 的嵌套返回结构（一次拉全，前端本地搜索）。
#[derive(Debug, Clone, Serialize)]
pub struct BoardWithColumns {
    pub id: u64,
    pub name: String,
    pub position: i32,
    pub columns: Vec<ColumnWithLinks>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ColumnWithLinks {
    pub id: u64,
    pub name: String,
    pub position: i32,
    pub links: Vec<Link>,
}

/// 验证码记录（内部使用，不序列化到前端）。
#[derive(Debug, Clone, FromRow)]
pub struct VerificationCodeRow {
    pub id: u64,
    pub code_hash: String,
    pub created_at: NaiveDateTime,
}
