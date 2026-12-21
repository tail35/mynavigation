//! 纯函数校验工具：账号格式 / 密码 / URL / 测试账号白名单。
//! 这里不依赖数据库或网络，便于单元测试。

use regex::Regex;
use std::sync::OnceLock;

/// 以下为单测用通用假值（非真实账号），保证编译产物不含真实凭据。
/// 真实测试账号从根目录 secrets.env 读取，见 runtime_test_* 函数。
pub const TEST_PHONE: &str = "13800000000";
pub const TEST_EMAIL: &str = "test@example.com";
/// 手机号注册强制配套的测试邮箱（专用，避免与 TEST_EMAIL 唯一键冲突）。
pub const TEST_PHONE_EMAIL: &str = "13800000000@test.navhub.local";
/// 测试账号初始密码（注册时写入；登录时按此校验）。
pub const TEST_PASSWORD: &str = "Password123!";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccountKind {
    Email,
    Phone,
}

fn email_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[^\s@]+@[^\s@]+\.[^\s@]+$").unwrap())
}

fn phone_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^1[3-9]\d{9}$").unwrap())
}

/// 中国大陆手机号号段校验（较严格）：过滤 123/128 等无效号段。
fn phone_segment_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^1(3[3-9]|4[5-9]|5[0-35-9]|6[2567]|7[0-8]|8[0-9]|9[0-35-9])\d{8}$").unwrap()
    })
}

/// 识别账号类型；非邮箱/手机号返回 None。
pub fn detect_account_kind(account: &str) -> Option<AccountKind> {
    let a = account.trim();
    if phone_re().is_match(a) {
        Some(AccountKind::Phone)
    } else if email_re().is_match(a) {
        Some(AccountKind::Email)
    } else {
        None
    }
}

/// 邮箱格式校验（trim 后）。
pub fn is_valid_email(email: &str) -> bool {
    email_re().is_match(email.trim())
}

/// 手机号合法性校验（号段级，trim 后）。
pub fn is_valid_phone(phone: &str) -> bool {
    phone_segment_re().is_match(phone.trim())
}

/// 密码长度至少 8 位。
pub fn is_valid_password(password: &str) -> bool {
    password.len() >= 8
}

/// URL 只校验 http(s):// 前缀，不做可达性探测（最简原则）。
pub fn is_valid_url(url: &str) -> bool {
    let u = url.trim();
    let rest = u
        .strip_prefix("https://")
        .or_else(|| u.strip_prefix("http://"));
    match rest {
        Some(host) => !host.trim().is_empty() && !host.starts_with('/'),
        None => false,
    }
}

/// 名称非空（trim 后）。
pub fn is_valid_name(name: &str) -> bool {
    !name.trim().is_empty()
}

/// 测试邮箱域名后缀：该域下任意邮箱绕过验证码（供黑盒/人工测试用）。
pub const TEST_EMAIL_DOMAIN: &str = "@test.navhub.local";

/// 运行时从 secrets.env 加载的真实测试账号（由 config.rs 启动时注入环境变量）。
/// 用 OnceLock 缓存；未配置时为空列表，生产环境默认不放行任何后门。
fn runtime_test_accounts() -> &'static [String] {
    static CACHE: OnceLock<Vec<String>> = OnceLock::new();
    CACHE.get_or_init(|| {
        ["TEST_PHONE", "TEST_EMAIL", "TEST_PHONE_EMAIL"]
            .iter()
            .filter_map(|key| std::env::var(key).ok())
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .collect()
    })
}

/// 运行时真实测试手机号（免密登录后门用）。
fn runtime_test_phone() -> Option<&'static str> {
    static CACHE: OnceLock<Option<String>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
            std::env::var("TEST_PHONE")
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        })
        .as_deref()
}

/// 是否为可绕过验证码的测试账号（邮箱维度）。
/// 注册时验证码发往邮箱，故以 email 判断；手机号注册的配套邮箱见 TEST_PHONE_EMAIL。
/// 放行 `@test.navhub.local` 测试域，便于自动化测试批量造账号。
/// 真实测试账号来自 secrets.env；编译期常量仅为单测假值。
pub fn is_test_account(account: &str) -> bool {
    let a = account.trim();
    a == TEST_PHONE
        || a == TEST_EMAIL
        || a == TEST_PHONE_EMAIL
        || a.to_ascii_lowercase().ends_with(TEST_EMAIL_DOMAIN)
        || runtime_test_accounts()
            .iter()
            .any(|v| v.eq_ignore_ascii_case(a))
}

/// 是否为免密码登录账号（仅测试手机号）。
/// 注意：这是一个仅限测试账号的后门，其他账号（含测试邮箱）仍必须校验密码。
pub fn is_passwordless_account(account: &str) -> bool {
    let a = account.trim();
    a == TEST_PHONE || runtime_test_phone().is_some_and(|v| v == a)
}

/// 排序方向合法值。
pub fn is_valid_direction(direction: &str) -> bool {
    direction == "up" || direction == "down"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn account_kind_detection() {
        assert_eq!(detect_account_kind(TEST_PHONE), Some(AccountKind::Phone));
        assert_eq!(detect_account_kind(TEST_EMAIL), Some(AccountKind::Email));
        assert_eq!(detect_account_kind("not-an-account"), None);
        assert_eq!(detect_account_kind("12345"), None);
        assert_eq!(detect_account_kind(" 13800138000 "), Some(AccountKind::Phone));
    }

    #[test]
    fn password_and_name_rules() {
        assert!(is_valid_password("12345678"));
        assert!(!is_valid_password("1234567"));
        assert!(is_valid_name("  AI 工具箱 "));
        assert!(!is_valid_name("   "));
    }

    #[test]
    fn email_format_rules() {
        assert!(is_valid_email("user@example.com"));
        assert!(is_valid_email("  a.b+c@example.co  "));
        assert!(!is_valid_email("abc"));
        assert!(!is_valid_email("a@b"));
        assert!(!is_valid_email(""));
    }

    #[test]
    fn phone_segment_rules() {
        assert!(is_valid_phone("13800000000"));
        assert!(is_valid_phone("13800138000"));
        assert!(is_valid_phone("19912345678"));
        assert!(is_valid_phone(" 13800000000 "));
        assert!(!is_valid_phone("12345678901"));
        assert!(!is_valid_phone("12800138000"));
        assert!(!is_valid_phone("1380013800"));
        assert!(!is_valid_phone("abcdefghijk"));
    }

    #[test]
    fn phone_register_test_email_is_whitelisted() {
        assert!(is_test_account(TEST_PHONE_EMAIL));
        assert!(is_test_account(TEST_EMAIL));
        assert!(is_test_account("anything@test.navhub.local"));
        assert!(is_test_account("MixedCase@TEST.NAVHUB.LOCAL"));
        assert!(!is_test_account("someone@qq.com"));
        assert!(!is_test_account("someone@test.navhub.local.evil.com"));
    }

    #[test]
    fn url_rule() {
        assert!(is_valid_url("https://chat.deepseek.com"));
        assert!(is_valid_url("http://example.com"));
        assert!(!is_valid_url("ftp://example.com"));
        assert!(!is_valid_url("example.com"));
        assert!(!is_valid_url("https://"));
    }

    #[test]
    fn test_account_bypass() {
        assert!(is_test_account(TEST_PHONE));
        assert!(is_test_account(TEST_EMAIL));
        assert!(!is_test_account("13800138000"));
    }

    #[test]
    fn passwordless_account_is_phone_only() {
        assert!(is_passwordless_account(TEST_PHONE));
        assert!(is_passwordless_account(" 13800000000 "));
        assert!(!is_passwordless_account(TEST_EMAIL));
        assert!(!is_passwordless_account("13800138000"));
    }

    #[test]
    fn direction_rule() {
        assert!(is_valid_direction("up"));
        assert!(is_valid_direction("down"));
        assert!(!is_valid_direction("left"));
    }
}
