//! 配置加载：真实凭据统一在项目根目录 secrets.env，非敏感配置在 backend/.env。
//! secrets.env 优先加载（dotenvy 不覆盖已存在的环境变量），必填项缺失时 panic 并打印字段名。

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
        // 加载顺序（dotenvy 不覆盖已存在的环境变量，先加载者优先）：
        // 1) 项目根目录 secrets.env —— 数据库/JWT/SMTP/测试账号等真实凭据；
        // 2) backend/.env —— 端口、验证码策略等非敏感配置；
        // 3) 进程当前目录 .env —— 兼容从 backend/ 直接启动。
        // 均用编译期确定的路径，避免依赖进程工作目录。
        let manifest_dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
        let secrets = manifest_dir.parent().unwrap_or(manifest_dir).join("secrets.env");
        dotenvy::from_path(&secrets).ok();
        let manifest_env = manifest_dir.join(".env");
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
