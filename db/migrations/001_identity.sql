CREATE TABLE IF NOT EXISTS pass_admin (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id = 1),
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(160) CHARACTER SET ascii NOT NULL,
  credential_version BINARY(16) NOT NULL,
  totp_box VARBINARY(80) NOT NULL,
  last_totp_step BIGINT NOT NULL DEFAULT -1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pass_sessions (
  token_hash BINARY(32) NOT NULL PRIMARY KEY,
  admin_id TINYINT UNSIGNED NOT NULL,
  assurance TINYINT UNSIGNED NOT NULL CHECK (assurance IN (1, 2)),
  expires_at DATETIME(6) NOT NULL,
  INDEX pass_sessions_expiry (expires_at),
  FOREIGN KEY (admin_id) REFERENCES pass_admin (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pass_rate_limits (
  bucket VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  hits INT UNSIGNED NOT NULL,
  expires_at DATETIME(6) NOT NULL
) ENGINE=InnoDB;
