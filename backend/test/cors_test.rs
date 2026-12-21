//! CORS 单元测试（backend/test）。
//! 覆盖：放行规则纯函数 + 真实 CorsLayer 的响应头 / 预检行为。

use axum::{
    body::Body,
    http::{header, Method, Request, Response, StatusCode},
    routing::get,
    Router,
};
use nav_backend::cors::{cors_layer, is_allowed_origin};
use tower::ServiceExt;

#[test]
fn allows_cow8_parent_and_all_subdomains() {
    for origin in [
        "http://cow8.cn",
        "https://cow8.cn",
        "https://www.cow8.cn",
        "http://a.b.cow8.cn:3000",
        "https://t.cow8.cn:33306",
        "http://COW8.CN:8080",
    ] {
        assert!(is_allowed_origin(origin), "should allow: {origin}");
    }
}

#[test]
fn rejects_lookalike_and_foreign_domains() {
    for origin in [
        "https://evil-cow8.cn",
        "https://cow8.cn.evil.com",
        "https://cow8.cn.com",
        "https://notcow8.cn",
        "http://cow8.cn.attacker.net:443",
        "https://example.com",
    ] {
        assert!(!is_allowed_origin(origin), "should reject: {origin}");
    }
}

#[test]
fn allows_localhost_and_ipv4_loopback() {
    for origin in [
        "http://localhost",
        "http://localhost:5173",
        "https://localhost:3000",
        "http://app.localhost:8080",
        "http://127.0.0.1",
        "http://127.0.0.1:18080",
        "http://127.0.0.2:9000",
    ] {
        assert!(is_allowed_origin(origin), "should allow: {origin}");
    }
}

#[test]
fn allows_private_and_link_local_ips() {
    for origin in [
        "http://192.168.1.3",
        "http://192.168.1.3:8080",
        "http://10.0.0.5:1234",
        "http://172.16.0.1",
        "http://172.31.255.255",
        "http://169.254.1.2",
        "http://[::1]",
        "http://[::1]:5173",
        "http://[fc00::1]",
        "http://[fe80::1]",
    ] {
        assert!(is_allowed_origin(origin), "should allow: {origin}");
    }
}

#[test]
fn rejects_public_ips_and_malformed_origins() {
    for origin in [
        "http://8.8.8.8",
        "https://1.1.1.1:443",
        "http://172.32.0.1",
        "ftp://cow8.cn",
        "javascript:alert(1)",
        "null",
        "",
        "cow8.cn",
        "https://",
        "http://cow8.cn:abc",
        "http://cow8.cn/",
    ] {
        assert!(!is_allowed_origin(origin), "should reject: {origin}");
    }
}

fn test_app() -> Router {
    Router::new()
        .route("/ping", get(|| async { "pong" }))
        .layer(cors_layer())
}

async fn request(
    method: Method,
    origin: Option<&str>,
    extra: &[(&str, &str)],
) -> Response<Body> {
    let mut builder = Request::builder().method(method).uri("/ping");
    if let Some(origin) = origin {
        builder = builder.header(header::ORIGIN, origin);
    }
    for (name, value) in extra {
        builder = builder.header(*name, *value);
    }
    test_app()
        .oneshot(builder.body(Body::empty()).expect("build request"))
        .await
        .expect("service call")
}

#[tokio::test]
async fn cors_echoes_allowed_origin() {
    let origin = "https://a.b.cow8.cn:8443";
    let resp = request(Method::GET, Some(origin), &[]).await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(
        resp.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN).unwrap(),
        origin
    );
    assert_eq!(
        resp.headers().get(header::ACCESS_CONTROL_ALLOW_CREDENTIALS).unwrap(),
        "true"
    );
}

#[tokio::test]
async fn cors_does_not_echo_disallowed_origin() {
    let resp = request(Method::GET, Some("https://evil.example.com"), &[]).await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert!(resp.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN).is_none());
}

#[tokio::test]
async fn cors_preflight_allowed_for_localhost() {
    let resp = request(
        Method::OPTIONS,
        Some("http://localhost:5173"),
        &[("access-control-request-method", "POST")],
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(
        resp.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN).unwrap(),
        "http://localhost:5173"
    );
    let methods = resp
        .headers()
        .get(header::ACCESS_CONTROL_ALLOW_METHODS)
        .unwrap()
        .to_str()
        .unwrap();
    assert!(methods.contains("POST") && methods.contains("PATCH") && methods.contains("PUT") && methods.contains("DELETE"));
}

#[tokio::test]
async fn cors_preflight_denied_for_public_origin() {
    let resp = request(
        Method::OPTIONS,
        Some("https://example.com"),
        &[("access-control-request-method", "POST")],
    )
    .await;
    assert!(resp.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN).is_none());
}

#[tokio::test]
async fn cors_passes_through_request_without_origin() {
    let resp = request(Method::GET, None, &[]).await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert!(resp.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN).is_none());
}
