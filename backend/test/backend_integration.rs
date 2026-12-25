//! 后端单元测试（独立目录 backend/test，通过 Cargo.toml [[test]] 挂载）。
//! 覆盖：账号/URL 校验、密码哈希、JWT、验证码哈希、错误码表、响应信封、排序邻居规则。

use nav_backend::auth::{decode_token, hash_password, sign_token, verify_password};
use nav_backend::code::{generate_code, hash_code};
use nav_backend::error::{error_json, AppError};
use nav_backend::response::ApiResponse;
use nav_backend::validation::{
    detect_account_kind, is_passwordless_account, is_test_account, is_valid_direction, is_valid_email,
    is_valid_name, is_valid_password, is_valid_phone, is_valid_url, AccountKind, TEST_EMAIL,
    TEST_PASSWORD, TEST_PHONE, TEST_PHONE_EMAIL,
};

#[test]
fn test_account_whitelist_bypasses_code() {
    assert_eq!(detect_account_kind(TEST_PHONE), Some(AccountKind::Phone));
    assert_eq!(detect_account_kind(TEST_EMAIL), Some(AccountKind::Email));
    assert!(is_test_account(TEST_PHONE));
    assert!(is_test_account(TEST_EMAIL));
    assert!(is_test_account(TEST_PHONE_EMAIL));
    assert!(is_valid_password(TEST_PASSWORD));
    assert!(!is_test_account("13800138000"));
}

#[test]
fn email_and_phone_validation_rules() {
    assert!(is_valid_email("user@example.com"));
    assert!(is_valid_email("  a.b@example.com  "));
    assert!(!is_valid_email("abc"));
    assert!(!is_valid_email("a@b"));
    assert!(is_valid_phone("13800000000"));
    assert!(is_valid_phone("19912345678"));
    assert!(!is_valid_phone("12345678901"));
    assert!(!is_valid_phone("12800138000"));
    assert!(!is_valid_phone("1380013800"));
}

#[test]
fn passwordless_login_is_phone_only() {
    assert!(is_passwordless_account(TEST_PHONE));
    assert!(!is_passwordless_account(TEST_EMAIL));
    assert!(!is_passwordless_account("13800138000"));
}

#[test]
fn account_format_rules() {
    assert_eq!(detect_account_kind("13800138000"), Some(AccountKind::Phone));
    assert_eq!(detect_account_kind("a@b.com"), Some(AccountKind::Email));
    assert_eq!(detect_account_kind("abc"), None);
    assert_eq!(detect_account_kind("1991234567"), None);
}

#[test]
fn url_validation_rules() {
    assert!(is_valid_url("https://chat.deepseek.com"));
    assert!(is_valid_url("http://example.com/path?q=1"));
    assert!(!is_valid_url("ftp://example.com"));
    assert!(!is_valid_url("javascript:alert(1)"));
    assert!(!is_valid_url("https://"));
}

#[test]
fn password_and_name_validation() {
    assert!(is_valid_password("12345678"));
    assert!(!is_valid_password("short"));
    assert!(is_valid_name("AI 工具箱"));
    assert!(!is_valid_name("   "));
}

#[test]
fn argon2_password_roundtrip() {
    let hash = hash_password("AtLeast8Chars").expect("hash password");
    assert_ne!(hash, "AtLeast8Chars");
    assert!(verify_password(&hash, "AtLeast8Chars"));
    assert!(!verify_password(&hash, "AtLeast8Chars!"));
}

#[test]
fn jwt_sign_and_decode() {
    let secret = "integration-test-secret-32chars-min";
    let token = sign_token(42, secret, 7).expect("sign token");
    assert_eq!(token.split('.').count(), 3);
    assert_eq!(decode_token(&token, secret).expect("decode token"), 42);
    assert!(decode_token(&token, "another-secret").is_err());
}

#[test]
fn code_generation_and_hash() {
    let code = generate_code();
    assert_eq!(code.len(), 6);
    assert!(code.chars().all(|c| c.is_ascii_digit()));
    let h = hash_code(&code, "secret");
    assert_eq!(h.len(), 64);
    assert_eq!(h, hash_code(&code, "secret"));
    assert_ne!(h, hash_code(&code, "other-secret"));
}

#[test]
fn error_code_table_matches_contract() {
    let table = [
        (AppError::BadRequest, 40000),
        (AppError::AccountFormat, 40001),
        (AppError::CodeInvalid, 40002),
        (AppError::PasswordWrong, 40003),
        (AppError::AccountExists, 40004),
        (AppError::UrlInvalid, 40005),
        (AppError::CodeTooFrequent, 40006),
        (AppError::Unauthorized, 40100),
        (AppError::Forbidden, 40300),
        (AppError::NotFound, 40400),
        (AppError::Internal("x".into()), 50000),
    ];
    for (err, expected_code) in table {
        assert_eq!(err.code(), expected_code);
        assert_eq!(error_json(&err)["code"], expected_code);
        assert_eq!(error_json(&err)["data"], serde_json::Value::Null);
    }
}

#[test]
fn api_envelope_serde() {
    let ok: ApiResponse<()> = ApiResponse::ok(());
    let json = serde_json::to_value(&ok).unwrap();
    assert_eq!(json["code"], 0);
    assert_eq!(json["message"], "ok");
    assert_eq!(json["data"], serde_json::Value::Null);

    let fail: ApiResponse<()> = ApiResponse::fail(40002, "验证码错误或已过期");
    let json = serde_json::to_value(&fail).unwrap();
    assert_eq!(json["code"], 40002);
    assert_eq!(json["message"], "验证码错误或已过期");
}

#[test]
fn reorder_direction_validation() {
    assert!(is_valid_direction("up"));
    assert!(is_valid_direction("down"));
    assert!(!is_valid_direction("sideways"));
}

#[test]
fn move_id_to_index_rules() {
    use nav_backend::routes::move_id_to_index;

    // 同列表内前移 / 后移 / 原位不动
    assert_eq!(move_id_to_index(&[1, 2, 3, 4], 3, 0), vec![3, 1, 2, 4]);
    assert_eq!(move_id_to_index(&[1, 2, 3, 4], 1, 2), vec![2, 3, 1, 4]);
    assert_eq!(move_id_to_index(&[1, 2, 3, 4], 2, 1), vec![1, 2, 3, 4]);
    // 跨容器插入（ids 不含 id）
    assert_eq!(move_id_to_index(&[10, 11], 99, 0), vec![99, 10, 11]);
    assert_eq!(move_id_to_index(&[10, 11], 99, 1), vec![10, 99, 11]);
    // 越界夹取到末尾 / 空列表
    assert_eq!(move_id_to_index(&[10, 11], 99, 99), vec![10, 11, 99]);
    assert_eq!(move_id_to_index(&[], 99, 3), vec![99]);
}
