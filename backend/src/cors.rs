//! CORS 跨域放行规则。
//!
//! 放行范围（Origin 头）：
//! - `cow8.cn` 及其任意层级子域，例如 `cow8.cn`、`www.cow8.cn`、`a.b.cow8.cn`
//! - `localhost` 及 `*.localhost`
//! - 本机 / 内网 IP：IPv4 回环(127/8)、私网(10/8、172.16/12、192.168/16)、
//!   链路本地(169.254/16)；IPv6 回环(::1)、唯一本地(fc00::/7)、链路本地(fe80::/10)
//! - 任意端口，http / https 均可
//!
//! 规则用纯函数实现，便于单元测试；`cors_layer()` 供 main.rs 与测试共用。

use std::net::{Ipv4Addr, Ipv6Addr};
use tower_http::cors::{AllowOrigin, CorsLayer};

/// 判断一个 `Origin` 头是否应当放行。
pub fn is_allowed_origin(origin: &str) -> bool {
    let origin = origin.trim();
    if origin.is_empty() || origin.eq_ignore_ascii_case("null") {
        return false;
    }

    let (scheme, authority) = match origin.split_once("://") {
        Some(v) => v,
        None => return false,
    };
    if !scheme.eq_ignore_ascii_case("http") && !scheme.eq_ignore_ascii_case("https") {
        return false;
    }

    // 合法的 Origin 只包含 scheme://host[:port]，带路径/查询/片段的一律视为畸形。
    let authority = authority.trim();
    if authority.is_empty() || authority.chars().any(|c| c == '/' || c == '?' || c == '#') {
        return false;
    }

    let host = strip_port(authority);
    if host.is_empty() {
        return false;
    }
    let host = host.to_ascii_lowercase();

    // cow8.cn 父域及所有子域
    if host == "cow8.cn" || host.ends_with(".cow8.cn") {
        return true;
    }
    // localhost 及 *.localhost
    if host == "localhost" || host.ends_with(".localhost") {
        return true;
    }

    // IPv6 字面量形如 [::1] 或 [::1]:8080，先去掉方括号再解析
    let ip = host
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(&host);

    if let Ok(v6) = ip.parse::<Ipv6Addr>() {
        return v6.is_loopback() || v6.is_unique_local() || v6.is_unicast_link_local();
    }
    if let Ok(v4) = ip.parse::<Ipv4Addr>() {
        return v4.is_loopback() || v4.is_private() || v4.is_link_local();
    }

    false
}

/// 从 authority 中剥离端口，保留主机名或 IP 字面量。
///
/// - `example.com:8080` -> `example.com`
/// - `[::1]:8080`       -> `[::1]`
/// - `192.168.1.3`      -> `192.168.1.3`
fn strip_port(authority: &str) -> &str {
    if authority.starts_with('[') {
        return match authority.find(']') {
            Some(idx) => &authority[..=idx],
            None => authority,
        };
    }
    match authority.rsplit_once(':') {
        Some((host, port)) if !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()) => host,
        _ => authority,
    }
}

/// 构造统一的 CORS 中间件：按规则回显 Origin，支持凭据，预检缓存 1 天。
pub fn cors_layer() -> CorsLayer {
    CorsLayer::new()
        .allow_origin(AllowOrigin::predicate(|origin, _parts| {
            origin.to_str().map(is_allowed_origin).unwrap_or(false)
        }))
        .allow_methods([
            axum::http::Method::GET,
            axum::http::Method::POST,
            axum::http::Method::PATCH,
            axum::http::Method::PUT,
            axum::http::Method::DELETE,
            axum::http::Method::OPTIONS,
        ])
        .allow_headers([
            axum::http::header::AUTHORIZATION,
            axum::http::header::CONTENT_TYPE,
        ])
        .allow_credentials(true)
        .max_age(std::time::Duration::from_secs(86400))
}
