//! 验证码生成 / 校验 / CodeSender 通道（dev 打印日志，smtp 发邮件）。

use chrono::{Duration, Utc};
use lettre::{
    transport::smtp::authentication::Credentials, AsyncSmtpTransport, AsyncTransport, Message,
    Tokio1Executor,
};
use rand::Rng;
use sha2::{Digest, Sha256};
use sqlx::MySqlPool;

use crate::config::Config;
use crate::error::AppError;
use crate::models::VerificationCodeRow;

/// 6 位数字验证码。
pub fn generate_code() -> String {
    format!("{:06}", rand::thread_rng().gen_range(0..1_000_000))
}

/// SHA256(code + JWT_SECRET)。
pub fn hash_code(code: &str, secret: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(format!("{}{}", code, secret).as_bytes());
    format!("{:x}", hasher.finalize())
}

/// 发送验证码：60s 频率限制 → 生成 → 落库 → dev 日志 / smtp 邮件。
pub async fn send_code(
    pool: &MySqlPool,
    config: &Config,
    target: &str,
    purpose: &str,
) -> Result<(), AppError> {
    let last: Option<chrono::NaiveDateTime> = sqlx::query_scalar(
        "SELECT created_at FROM verification_codes WHERE target=? AND purpose=? ORDER BY id DESC LIMIT 1",
    )
    .bind(target)
    .bind(purpose)
    .fetch_optional(pool)
    .await?;

    if let Some(last_at) = last {
        let elapsed = Utc::now().naive_utc().signed_duration_since(last_at);
        if elapsed.num_seconds() < config.code_retry_seconds {
            return Err(AppError::CodeTooFrequent);
        }
    }

    let code = generate_code();
    let code_hash = hash_code(&code, &config.jwt_secret);
    let expires_at = Utc::now().naive_utc() + Duration::seconds(config.code_ttl_seconds);
    sqlx::query(
        "INSERT INTO verification_codes (target, purpose, code_hash, expires_at) VALUES (?, ?, ?, ?)",
    )
    .bind(target)
    .bind(purpose)
    .bind(&code_hash)
    .bind(expires_at)
    .execute(pool)
    .await?;

    if config.code_sender == "dev" {
        tracing::info!("[DEV 验证码] target={} purpose={} code={}", target, purpose, code);
    } else {
        send_email_smtp(config, target, &code).await?;
    }
    Ok(())
}

/// 校验验证码：未使用、未过期、哈希匹配；成功后置 used_at（一次性）。
pub async fn verify_code(
    pool: &MySqlPool,
    config: &Config,
    target: &str,
    purpose: &str,
    code: &str,
) -> Result<(), AppError> {
    let row: Option<VerificationCodeRow> = sqlx::query_as(
        "SELECT id, code_hash, created_at FROM verification_codes \
         WHERE target=? AND purpose=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() \
         ORDER BY id DESC LIMIT 1",
    )
    .bind(target)
    .bind(purpose)
    .fetch_optional(pool)
    .await?;

    let matched = row
        .as_ref()
        .map(|r| r.code_hash == hash_code(code, &config.jwt_secret))
        .unwrap_or(false);
    if !matched {
        return Err(AppError::CodeInvalid);
    }

    let id = row.unwrap().id;
    sqlx::query("UPDATE verification_codes SET used_at=UTC_TIMESTAMP() WHERE id=?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

/// SMTP 发送（CODE_SENDER=smtp 时）。使用 lettre，支持 TLS/STARTTLS + AUTH LOGIN。
/// 465 → implicit TLS；587 → STARTTLS。
async fn send_email_smtp(config: &Config, to: &str, code: &str) -> Result<(), AppError> {
    let from: lettre::Address = config
        .smtp_from
        .parse()
        .map_err(|_| AppError::Internal("SMTP_FROM 不是合法邮箱地址".into()))?;
    let to_addr: lettre::Address = to
        .parse()
        .map_err(|_| AppError::Internal("收件邮箱格式非法".into()))?;

    let email = Message::builder()
        .from(lettre::message::Mailbox::new(None, from))
        .to(lettre::message::Mailbox::new(None, to_addr))
        .subject("NavHub 验证码")
        .body(format!("您的验证码是: {}（5 分钟内有效）", code))
        .map_err(|e| AppError::Internal(format!("构造邮件失败: {:?}", e)))?;

    let creds = Credentials::new(config.smtp_user.clone(), config.smtp_pass.clone());

    // 465 用 smtps://（implicit TLS）；其余端口（如 587）用 STARTTLS。
    let url = if config.smtp_port == 465 {
        format!("smtps://{}:{}", config.smtp_host, config.smtp_port)
    } else {
        format!("smtp://{}:{}", config.smtp_host, config.smtp_port)
    };
    let mailer: AsyncSmtpTransport<Tokio1Executor> = AsyncSmtpTransport::<Tokio1Executor>::from_url(&url)
        .map_err(|e| AppError::Internal(format!("SMTP URL 非法: {:?}", e)))?
        .credentials(creds)
        .build();

    mailer
        .send(email)
        .await
        .map_err(|e| AppError::Internal(format!("SMTP 发送失败: {:?}", e)))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn code_is_six_digits() {
        for _ in 0..20 {
            let code = generate_code();
            assert_eq!(code.len(), 6);
            assert!(code.chars().all(|c| c.is_ascii_digit()));
        }
    }

    /// 真实发信验证：需 .env 配好 SMTP（默认发到测试邮箱）。
    /// 正常 cargo test 跳过；用 `cargo test -- --ignored --nocapture` 显式运行。
    #[tokio::test]
    #[ignore]
    async fn smtp_real_send_smoke() {
        let config = Config::from_env();
        let target = std::env::var("SMTP_TEST_TO").unwrap_or_else(|_| config.smtp_user.clone());
        send_email_smtp(&config, &target, "123456")
            .await
            .expect("SMTP 真实发信失败");
        println!("SMTP 真实发信成功 -> {}", target);
    }

    #[test]
    fn code_hash_is_deterministic_and_secret_bound() {
        let h1 = hash_code("123456", "secret-a");
        let h2 = hash_code("123456", "secret-a");
        let h3 = hash_code("123456", "secret-b");
        assert_eq!(h1, h2);
        assert_ne!(h1, h3);
        assert_eq!(h1.len(), 64);
        assert!(h1.chars().all(|c| c.is_ascii_hexdigit()));
    }
}
