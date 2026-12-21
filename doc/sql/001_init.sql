-- SaaS 个人导航 · 初始化脚本
-- MySQL 8.0+  |  utf8mb4
-- 可重复执行（全部 IF NOT EXISTS）

CREATE DATABASE IF NOT EXISTS navigation
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;
USE navigation;

-- 用户（邮箱 / 手机号至少有一个）
CREATE TABLE IF NOT EXISTS users (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email         VARCHAR(120) NULL,
  phone         VARCHAR(20)  NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_users_email (email),
  UNIQUE KEY uk_users_phone (phone),
  CONSTRAINT chk_user_target CHECK (email IS NOT NULL OR phone IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 面板
CREATE TABLE IF NOT EXISTS boards (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    BIGINT UNSIGNED NOT NULL,
  name       VARCHAR(64) NOT NULL,
  position   INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_boards_user (user_id, position),
  CONSTRAINT fk_boards_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 分栏（表名避开 MySQL 保留字 columns）
CREATE TABLE IF NOT EXISTS nav_columns (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  board_id   BIGINT UNSIGNED NOT NULL,
  name       VARCHAR(64) NOT NULL,
  position   INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_cols_board (board_id, position),
  CONSTRAINT fk_cols_board FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 链接
CREATE TABLE IF NOT EXISTS links (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  column_id   BIGINT UNSIGNED NOT NULL,
  name        VARCHAR(64) NOT NULL,
  url         VARCHAR(2048) NOT NULL,
  position    INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_links_col (column_id, position),
  CONSTRAINT fk_links_col FOREIGN KEY (column_id) REFERENCES nav_columns(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 验证码
CREATE TABLE IF NOT EXISTS verification_codes (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  target     VARCHAR(120) NOT NULL COMMENT '邮箱或手机号',
  purpose    VARCHAR(16)  NOT NULL COMMENT 'register|login|reset',
  code_hash  CHAR(64) NOT NULL COMMENT 'SHA256(code + JWT_SECRET)',
  expires_at DATETIME NOT NULL,
  used_at    DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_code_lookup (target, purpose, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 注意：
-- 1. 不给 (parent_id, position) 加 UNIQUE —— 排序交换 position 时会短暂重复。
-- 2. 级联删除全部交给外键 ON DELETE CASCADE，后端不手写多条 DELETE。
-- 3. 所有按 id 的改删接口必须 JOIN 回 users.id 做归属校验。
