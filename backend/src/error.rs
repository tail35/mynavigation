//! 统一错误类型：与 §5.2 错误码表一一对应。

use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

use crate::response::ApiResponse;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AppError {
    BadRequest,
    AccountFormat,
    CodeInvalid,
    PasswordWrong,
    AccountExists,
    UrlInvalid,
    CodeTooFrequent,
    PhoneFormat,
    EmailFormat,
    Unauthorized,
    Forbidden,
    NotFound,
    Internal(String),
}

impl AppError {
    pub fn code(&self) -> u32 {
        match self {
            AppError::BadRequest => 40000,
            AppError::AccountFormat => 40001,
            AppError::CodeInvalid => 40002,
            AppError::PasswordWrong => 40003,
            AppError::AccountExists => 40004,
            AppError::UrlInvalid => 40005,
            AppError::CodeTooFrequent => 40006,
            AppError::PhoneFormat => 40007,
            AppError::EmailFormat => 40008,
            AppError::Unauthorized => 40100,
            AppError::Forbidden => 40300,
            AppError::NotFound => 40400,
            AppError::Internal(_) => 50000,
        }
    }

    pub fn http_status(&self) -> StatusCode {
        match self {
            AppError::BadRequest
            | AppError::AccountFormat
            | AppError::CodeInvalid
            | AppError::PasswordWrong
            | AppError::UrlInvalid
            | AppError::CodeTooFrequent
            | AppError::PhoneFormat
            | AppError::EmailFormat => StatusCode::BAD_REQUEST,
            AppError::AccountExists => StatusCode::CONFLICT,
            AppError::Unauthorized => StatusCode::UNAUTHORIZED,
            AppError::Forbidden => StatusCode::FORBIDDEN,
            AppError::NotFound => StatusCode::NOT_FOUND,
            AppError::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    pub fn message(&self) -> &str {
        match self {
            AppError::BadRequest => "参数错误",
            AppError::AccountFormat => "账号格式错误（非邮箱/手机号）",
            AppError::CodeInvalid => "验证码错误或已过期",
            AppError::PasswordWrong => "密码错误",
            AppError::AccountExists => "账号已注册",
            AppError::UrlInvalid => "URL 格式错误（非 http/https）",
            AppError::CodeTooFrequent => "验证码发送过于频繁",
            AppError::PhoneFormat => "手机号格式错误",
            AppError::EmailFormat => "邮箱格式错误",
            AppError::Unauthorized => "未登录或 token 无效/过期",
            AppError::Forbidden => "无权访问该资源",
            AppError::NotFound => "资源不存在",
            AppError::Internal(_) => "服务器内部错误",
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let body = ApiResponse::<()>::fail(self.code(), self.message());
        (self.http_status(), Json(body)).into_response()
    }
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        match err {
            sqlx::Error::RowNotFound => AppError::NotFound,
            other => {
                tracing::error!("database error: {:?}", other);
                AppError::Internal(format!("{:?}", other))
            }
        }
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message())
    }
}

/// 用于测试断言响应的辅助：把错误转成可比较的 JSON 值。
pub fn error_json(err: &AppError) -> serde_json::Value {
    json!({ "code": err.code(), "message": err.message(), "data": null })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_code_table() {
        let cases = [
            (AppError::BadRequest, 40000, StatusCode::BAD_REQUEST),
            (AppError::AccountFormat, 40001, StatusCode::BAD_REQUEST),
            (AppError::CodeInvalid, 40002, StatusCode::BAD_REQUEST),
            (AppError::PasswordWrong, 40003, StatusCode::BAD_REQUEST),
            (AppError::AccountExists, 40004, StatusCode::CONFLICT),
            (AppError::UrlInvalid, 40005, StatusCode::BAD_REQUEST),
            (AppError::CodeTooFrequent, 40006, StatusCode::BAD_REQUEST),
            (AppError::PhoneFormat, 40007, StatusCode::BAD_REQUEST),
            (AppError::EmailFormat, 40008, StatusCode::BAD_REQUEST),
            (AppError::Unauthorized, 40100, StatusCode::UNAUTHORIZED),
            (AppError::Forbidden, 40300, StatusCode::FORBIDDEN),
            (AppError::NotFound, 40400, StatusCode::NOT_FOUND),
            (AppError::Internal("x".into()), 50000, StatusCode::INTERNAL_SERVER_ERROR),
        ];
        for (err, code, status) in cases {
            assert_eq!(err.code(), code);
            assert_eq!(err.http_status(), status);
            assert_eq!(error_json(&err)["code"], code);
        }
    }
}
