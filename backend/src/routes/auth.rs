//! /api/auth/* ：验证码发送、注册、两种登录、当前用户。

use axum::{extract::State, Json};
use sqlx::MySqlPool;

use crate::auth::{hash_password, sign_token, verify_password, UserId};
use crate::code::{send_code, verify_code};
use crate::dto::{
    AuthData, LoginCodeReq, LoginPasswordReq, MeData, RegisterReq, SendCodeReq,
};
use crate::error::AppError;
use crate::models::User;
use crate::response::{ok_json, ApiResponse};
use crate::state::AppState;
use crate::validation::{
    detect_account_kind, is_passwordless_account, is_test_account, is_valid_email, is_valid_password,
    is_valid_phone, AccountKind,
};

async fn find_user(pool: &MySqlPool, account: &str, kind: AccountKind) -> Result<Option<User>, AppError> {
    let sql = match kind {
        AccountKind::Email => "SELECT id, email, phone FROM users WHERE email=?",
        AccountKind::Phone => "SELECT id, email, phone FROM users WHERE phone=?",
    };
    sqlx::query_as::<_, User>(sql)
        .bind(account)
        .fetch_optional(pool)
        .await
        .map_err(Into::into)
}

fn is_duplicate_key(err: &sqlx::Error) -> bool {
    matches!(err, sqlx::Error::Database(db) if db.code().as_deref() == Some("1062"))
}

/// POST /api/auth/code/send —— 验证码只发邮箱。
pub async fn send_code_handler(
    State(state): State<AppState>,
    Json(req): Json<SendCodeReq>,
) -> Result<Json<ApiResponse<()>>, AppError> {
    if !matches!(req.purpose.as_str(), "register" | "login" | "reset") {
        return Err(AppError::BadRequest);
    }
    let email = req.email.trim();
    if !is_valid_email(email) {
        return Err(AppError::EmailFormat);
    }
    send_code(&state.pool, &state.config, email, &req.purpose).await?;
    Ok(ok_json(()))
}

/// POST /api/auth/register
/// 邮箱必填并接收验证码；手机号选填，填了仅做合法性校验（不发验证码）。
pub async fn register(
    State(state): State<AppState>,
    Json(req): Json<RegisterReq>,
) -> Result<Json<ApiResponse<AuthData>>, AppError> {
    let email = req.email.trim();
    if !is_valid_email(email) {
        return Err(AppError::EmailFormat);
    }
    // 手机号选填：Some("") 视为未填；填了必须合法（号段级）。
    let phone = req.phone.as_deref().map(str::trim).filter(|p| !p.is_empty());
    if let Some(p) = phone {
        if !is_valid_phone(p) {
            return Err(AppError::PhoneFormat);
        }
    }
    if !is_valid_password(&req.password) {
        return Err(AppError::BadRequest);
    }

    // 验证码发往邮箱；测试邮箱（含手机号配套邮箱）绕过，只校验密码。
    if !is_test_account(email) {
        verify_code(&state.pool, &state.config, email, "register", &req.code).await?;
    }

    // 双字段查重：邮箱必查，手机号填了才查。
    if find_user(&state.pool, email, AccountKind::Email)
        .await?
        .is_some()
    {
        return Err(AppError::AccountExists);
    }
    if let Some(p) = phone {
        if find_user(&state.pool, p, AccountKind::Phone).await?.is_some() {
            return Err(AppError::AccountExists);
        }
    }

    let password_hash = hash_password(&req.password)?;
    let result = sqlx::query("INSERT INTO users (email, phone, password_hash) VALUES (?, ?, ?)")
        .bind(email)
        .bind(phone)
        .bind(password_hash)
        .execute(&state.pool)
        .await;
    if let Err(err) = result {
        if is_duplicate_key(&err) {
            return Err(AppError::AccountExists);
        }
        return Err(err.into());
    }

    let user = find_user(&state.pool, email, AccountKind::Email)
        .await?
        .ok_or(AppError::Internal("注册后用户未找到".into()))?;
    let token = sign_token(
        user.id,
        &state.config.jwt_secret,
        state.config.jwt_expire_days,
    )?;
    Ok(ok_json(AuthData { token, user }))
}

/// POST /api/auth/login/password
pub async fn login_password(
    State(state): State<AppState>,
    Json(req): Json<LoginPasswordReq>,
) -> Result<Json<ApiResponse<AuthData>>, AppError> {
    let kind = detect_account_kind(&req.account).ok_or(AppError::AccountFormat)?;
    let user = find_user(&state.pool, &req.account, kind)
        .await?
        .ok_or(AppError::PasswordWrong)?;
    // 指定测试手机号免密登录：仍需账号已存在，仅跳过密码校验。
    if !is_passwordless_account(&req.account) {
        let hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id=?")
            .bind(user.id)
            .fetch_one(&state.pool)
            .await?;
        if !verify_password(&hash, &req.password) {
            return Err(AppError::PasswordWrong);
        }
    }
    let token = sign_token(
        user.id,
        &state.config.jwt_secret,
        state.config.jwt_expire_days,
    )?;
    Ok(ok_json(AuthData { token, user }))
}

/// POST /api/auth/login/code
pub async fn login_code(
    State(state): State<AppState>,
    Json(req): Json<LoginCodeReq>,
) -> Result<Json<ApiResponse<AuthData>>, AppError> {
    let kind = detect_account_kind(&req.account).ok_or(AppError::AccountFormat)?;
    if !is_test_account(&req.account) {
        verify_code(&state.pool, &state.config, &req.account, "login", &req.code).await?;
    }
    let user = find_user(&state.pool, &req.account, kind)
        .await?
        .ok_or(AppError::PasswordWrong)?;
    let token = sign_token(
        user.id,
        &state.config.jwt_secret,
        state.config.jwt_expire_days,
    )?;
    Ok(ok_json(AuthData { token, user }))
}

/// GET /api/auth/me
pub async fn me(
    State(state): State<AppState>,
    UserId(user_id): UserId,
) -> Result<Json<ApiResponse<MeData>>, AppError> {
    let user: User = sqlx::query_as("SELECT id, email, phone FROM users WHERE id=?")
        .bind(user_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::Unauthorized)?;
    Ok(ok_json(MeData { user }))
}
