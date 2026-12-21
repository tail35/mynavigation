//! 密码哈希、JWT 签发/校验、鉴权中间件。

use argon2::password_hash::{rand_core::OsRng, SaltString};
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier};
use axum::{
    extract::{FromRequestParts, State},
    http::{header, request::Parts, Request, StatusCode},
    middleware::Next,
    response::Response,
};
use chrono::Utc;
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::state::AppState;

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: u64,
    pub exp: usize,
    pub iat: usize,
}

/// 中间件注入的请求扩展：当前登录用户 id。
#[derive(Clone, Copy, Debug)]
pub struct UserId(pub u64);

impl FromRequestParts<AppState> for UserId {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, _state: &AppState) -> Result<Self, Self::Rejection> {
        parts
            .extensions
            .get::<UserId>()
            .copied()
            .ok_or(AppError::Unauthorized)
    }
}

pub fn hash_password(password: &str) -> Result<String, AppError> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::Internal(format!("password hash failed: {:?}", e)))
}

pub fn verify_password(hash: &str, password: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok(),
        Err(_) => false,
    }
}

pub fn sign_token(user_id: u64, secret: &str, expire_days: i64) -> Result<String, AppError> {
    let now = Utc::now().timestamp() as usize;
    let claims = Claims {
        sub: user_id,
        iat: now,
        exp: now + (expire_days.max(1) as usize) * 86400,
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(format!("sign token failed: {:?}", e)))
}

pub fn decode_token(token: &str, secret: &str) -> Result<u64, AppError> {
    let data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::new(Algorithm::HS256),
    )
    .map_err(|_| AppError::Unauthorized)?;
    Ok(data.claims.sub)
}

/// 白名单：认证相关端点不需要 token。
pub fn is_public_path(path: &str) -> bool {
    let p = path.trim_start_matches("/api");
    p == "/auth/code/send" || p == "/auth/register" || p.starts_with("/auth/login/")
}

pub async fn auth_middleware(
    State(state): State<AppState>,
    req: Request<axum::body::Body>,
    next: Next,
) -> Result<Response, AppError> {
    let path = req.uri().path().to_string();
    if is_public_path(&path) {
        return Ok(next.run(req).await);
    }
    let header_value = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .ok_or(AppError::Unauthorized)?;
    let token = header_value
        .strip_prefix("Bearer ")
        .filter(|t| !t.is_empty())
        .ok_or(AppError::Unauthorized)?;
    let user_id = decode_token(token, &state.config.jwt_secret)?;
    let mut req = req;
    req.extensions_mut().insert(UserId(user_id));
    Ok(next.run(req).await)
}

/// 把 AppError 提升为便于单元测试的 (status, body) 描述。
pub fn auth_error_summary(err: AppError) -> (StatusCode, u32) {
    (err.http_status(), err.code())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_hash_and_verify() {
        let hash = hash_password("Password123!").unwrap();
        assert_ne!(hash, "Password123!");
        assert!(verify_password(&hash, "Password123!"));
        assert!(!verify_password(&hash, "wrong-password"));
        assert!(!verify_password("not-a-hash", "Password123!"));
    }

    #[test]
    fn jwt_roundtrip() {
        let secret = "unit-test-secret-32chars-minimum-length";
        let token = sign_token(12345, secret, 7).unwrap();
        assert_eq!(decode_token(&token, secret).unwrap(), 12345);
        assert!(token.split('.').count() == 3);
        assert_eq!(decode_token(&token, "wrong-secret").unwrap_err(), AppError::Unauthorized);
        assert_eq!(decode_token("garbage", secret).unwrap_err(), AppError::Unauthorized);
    }

    #[test]
    fn public_path_whitelist() {
        assert!(is_public_path("/auth/register"));
        assert!(is_public_path("/api/auth/login/password"));
        assert!(is_public_path("/api/auth/code/send"));
        assert!(!is_public_path("/api/boards"));
        assert!(!is_public_path("/api/auth/me"));
    }

    #[test]
    fn unauthorized_summary() {
        assert_eq!(auth_error_summary(AppError::Unauthorized), (StatusCode::UNAUTHORIZED, 40100));
    }
}
