//! SaaS 个人导航 MVP —— 后端入口。

use axum::{
    middleware,
    routing::{get, patch, post, put},
    Router,
};
use nav_backend::auth::auth_middleware;
use nav_backend::config::Config;
use nav_backend::cors::cors_layer;
use nav_backend::db;
use nav_backend::routes::{auth, boards, columns, links};
use nav_backend::state::AppState;
use std::sync::Arc;
use tower_http::{services::ServeDir, trace::TraceLayer};

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    let config = Config::from_env();
    let port = config.port;
    let pool = db::init(&config.database_url).await;
    let state = AppState { pool, config: Arc::new(config) };

    let api = Router::new()
        // 认证（白名单，中间件内放行）
        .route("/auth/code/send", post(auth::send_code_handler))
        .route("/auth/register", post(auth::register))
        .route("/auth/login/password", post(auth::login_password))
        .route("/auth/login/code", post(auth::login_code))
        .route("/auth/me", get(auth::me))
        // 面板
        .route("/boards", get(boards::list_boards).post(boards::create_board))
        .route("/boards/active", put(boards::set_active_board))
        .route(
            "/boards/{id}",
            patch(boards::update_board).delete(boards::delete_board),
        )
        .route("/boards/{id}/reorder", post(boards::reorder_board))
        .route("/boards/{id}/columns", post(boards::create_column))
        // 分栏
        .route(
            "/columns/{id}",
            patch(columns::update_column).delete(columns::delete_column),
        )
        .route("/columns/{id}/reorder", post(columns::reorder_column))
        .route("/columns/{id}/move", post(columns::move_column))
        .route("/columns/{id}/links", post(columns::create_link))
        // 链接
        .route(
            "/links/{id}",
            patch(links::update_link).delete(links::delete_link),
        )
        .route("/links/{id}/reorder", post(links::reorder_link))
        .route("/links/{id}/move", post(links::move_link))
        .layer(middleware::from_fn_with_state(state.clone(), auth_middleware));

    // 静态目录用编译期绝对路径，避免依赖进程启动时的当前工作目录。
    // 从 backend/、项目根、target/debug 或任意位置启动都能正确找到 ui/dist。
    let ui_dist = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("ui")
        .join("dist");
    tracing::info!("静态资源目录: {}", ui_dist.display());

    // fallback 先注册，再统一套 layer，确保静态资源与 API 都经过 CORS / Trace。
    let app = Router::new()
        .nest("/api", api)
        .fallback_service(
            ServeDir::new(ui_dist).append_index_html_on_directories(true),
        )
        .layer(TraceLayer::new_for_http())
        .layer(cors_layer())
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{}", port))
        .await
        .unwrap_or_else(|e| panic!("无法监听端口 {}: {:?}", port, e));
    tracing::info!("NavHub backend listening on http://0.0.0.0:{}", port);
    axum::serve(listener, app)
        .await
        .unwrap_or_else(|e| panic!("服务异常退出: {:?}", e));
}
