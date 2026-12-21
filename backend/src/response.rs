//! 统一响应信封 ApiResponse<T>

use axum::Json;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ApiResponse<T> {
    pub code: u32,
    pub message: String,
    pub data: Option<T>,
}

impl<T> ApiResponse<T> {
    pub fn ok(data: T) -> Self {
        Self { code: 0, message: "ok".to_string(), data: Some(data) }
    }

    pub fn fail(code: u32, message: &str) -> Self {
        Self { code, message: message.to_string(), data: None }
    }
}

/// 简写：成功响应（Json 封装）。
pub fn ok_json<T>(data: T) -> Json<ApiResponse<T>> {
    Json(ApiResponse::ok(data))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn envelope_ok_and_fail() {
        let ok = ApiResponse::ok(42);
        assert_eq!(ok.code, 0);
        assert_eq!(ok.message, "ok");
        assert_eq!(ok.data, Some(42));

        let fail: ApiResponse<()> = ApiResponse::fail(40002, "验证码错误或已过期");
        assert_eq!(fail.code, 40002);
        assert_eq!(fail.message, "验证码错误或已过期");
        assert_eq!(fail.data, None);
    }

    #[test]
    fn envelope_serde_shape() {
        let json = serde_json::to_string(&ApiResponse::ok("hi")).unwrap();
        assert_eq!(json, r#"{"code":0,"message":"ok","data":"hi"}"#);
        let parsed: ApiResponse<String> = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed.data.unwrap(), "hi");
    }
}
