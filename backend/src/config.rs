//! 从 .env 读取配置；必填项缺失时 panic 并打印字段名。

use std::env;

#[derive(Clone, Debug)]
pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub jwt_secret: String,
    pub jwt_expire_days: i64,
    pub code_sender: String,
    pub code_ttl_seconds: i64,
    pub code_retry_seconds: i64,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub smtp_user: String,
    pub smtp_pass: String,
    pub smtp_from: String,
}

fn required(name: &str) -> String {
    env::var(name).unwrap_or_else(|_| panic!("缺少必填环境变量: {}", name))
}

fn optional(name: &str, default: &str) -> String {
    env::var(name).unwrap_or_else(|_| default.to_string())
}

impl Config {
    pub fn from_env() -> Self {
        // 优先从编译期确定的 backend/.env 加载，避免依赖进程启动时的当前工作目录；
        // 再兜底一次 dotenv()，兼容从 backend/ 目录直接启动的场景。
        // dotenvy 默认不覆盖已存在的环境变量，顺序不会互相污染。
        let manifest_env = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(".env");
        dotenvy::from_path(&manifest_env).ok();
        dotenvy::dotenv().ok();
        let port = required("PORT")
            .parse::<u16>()
            .unwrap_or_else(|_| panic!("PORT 必须是 1-65535 的整数"));
        let code_sender = required("CODE_SENDER");
        if code_sender != "dev" && code_sender != "smtp" {
            panic!("CODE_SENDER 只能是 dev 或 smtp, 实际为: {}", code_sender);
        }
        Self {
            port,
            database_url: required("DATABASE_URL"),
            jwt_secret: required("JWT_SECRET"),
            jwt_expire_days: optional("JWT_EXPIRE_DAYS", "7")
                .parse::<i64>()
                .expect("JWT_EXPIRE_DAYS 必须是整数"),
            code_sender,
            code_ttl_seconds: optional("CODE_TTL_SECONDS", "300")
                .parse::<i64>()
                .expect("CODE_TTL_SECONDS 必须是整数"),
            code_retry_seconds: optional("CODE_RETRY_SECONDS", "60")
                .parse::<i64>()
                .expect("CODE_RETRY_SECONDS 必须是整数"),
            smtp_host: optional("SMTP_HOST", ""),
            smtp_port: optional("SMTP_PORT", "587").parse::<u16>().unwrap_or(587),
            smtp_user: optional("SMTP_USER", ""),
            smtp_pass: optional("SMTP_PASS", ""),
            smtp_from: optional("SMTP_FROM", ""),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn optional_helper_uses_default() {
        assert_eq!(optional("__NAV_TEST_UNSET_VAR__", "fallback"), "fallback");
    }
}
