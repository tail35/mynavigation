//! MySQL 连接池初始化与连通性验证。

use sqlx::mysql::MySqlPoolOptions;
use sqlx::MySqlPool;

pub async fn init(url: &str) -> MySqlPool {
    let pool = MySqlPoolOptions::new()
        .max_connections(10)
        .connect(url)
        .await
        .unwrap_or_else(|e| panic!("无法连接数据库 {}: {:?}", url, e));
    pool.acquire()
        .await
        .unwrap_or_else(|e| panic!("数据库连通性验证失败: {:?}", e));
    tracing::info!("database connected");
    pool
}
