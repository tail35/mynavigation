-- 记住用户最后停留的面板（全局单值；失效由前端回落兜底）
-- 增量脚本：在已有 001_init.sql 结构的库上执行。
-- 不建物理外键：避免 users↔boards 循环外键；面板删除由应用层清空（见 routes/boards.rs::delete_board）。
-- 可重复执行：通过 information_schema 判断列是否已存在。

SET @col_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'last_active_board_id'
);

SET @sql = IF(@col_exists = 0,
  'ALTER TABLE users ADD COLUMN last_active_board_id BIGINT UNSIGNED NULL COMMENT ''最后停留的面板ID''',
  'SELECT ''last_active_board_id 已存在，跳过'' AS msg'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 验证
SHOW COLUMNS FROM users LIKE 'last_active_board_id';
