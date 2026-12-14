-- MySQL 8.0.16+ required (CHECK constraints and generated columns)
CREATE DATABASE IF NOT EXISTS lawyer_site
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE lawyer_site;

-- One-time email login codes (stored hashed, expire quickly)
CREATE TABLE IF NOT EXISTS otp_codes (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email       VARCHAR(190) NOT NULL,
  code_hash   VARCHAR(255) NOT NULL,
  expires_at  DATETIME     NOT NULL,
  attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  used_at     DATETIME     NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_otp_email (email, created_at)
) ENGINE=InnoDB;

-- Consultation requests
-- status: new (just submitted, client sees "under review"), review (lawyer opened it),
--         accepted / rejected  => both appear under "previous" in the dashboard
CREATE TABLE IF NOT EXISTS requests (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name        VARCHAR(190) NOT NULL,
  national_id      VARCHAR(20)  NOT NULL,
  email            VARCHAR(190) NOT NULL,
  phone            VARCHAR(20)  NOT NULL,
  consultation_type ENUM('in_person','online') NOT NULL,
  branch           ENUM('abha','jazan') NULL,
  description      TEXT NOT NULL,
  status           ENUM('new','review','accepted','rejected') NOT NULL DEFAULT 'new',
  appointment_date DATE NOT NULL,
  appointment_time TIME NOT NULL,
  zoom_link        VARCHAR(500) NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  -- in-person needs a branch, online must not have one
  CONSTRAINT chk_branch CHECK (
    (consultation_type = 'in_person' AND branch IS NOT NULL) OR
    (consultation_type = 'online'    AND branch IS NULL)
  ),

  -- a slot is taken by any request that is not rejected; rejected ones free it (NULL is ignored by UNIQUE)
  slot_key VARCHAR(30) GENERATED ALWAYS AS (
    IF(status = 'rejected', NULL, CONCAT(appointment_date, ' ', appointment_time))
  ) STORED,
  UNIQUE KEY uq_slot (slot_key),

  INDEX idx_requests_email  (email),
  INDEX idx_requests_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attachments (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id    INT UNSIGNED NOT NULL,
  file_path     VARCHAR(500) NOT NULL,   -- stored name on disk (server/uploads), never the client's file name
  original_name VARCHAR(255) NOT NULL,
  mime_type     VARCHAR(100) NOT NULL,
  size_bytes    INT UNSIGNED NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_att_request FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Lawyer dashboard login
CREATE TABLE IF NOT EXISTS admins (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email         VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Single-row profile shown in the dashboard "about" section
CREATE TABLE IF NOT EXISTS lawyer_profile (
  id            TINYINT UNSIGNED PRIMARY KEY DEFAULT 1,
  full_name     VARCHAR(190) NOT NULL,
  doc_number    VARCHAR(50)  NULL,   -- رقم التوثيق
  membership_no VARCHAR(50)  NULL,   -- العضوية
  license_no    VARCHAR(50)  NULL,   -- الترخيص
  CONSTRAINT chk_single_row CHECK (id = 1)
) ENGINE=InnoDB;

INSERT INTO lawyer_profile (id, full_name)
VALUES (1, 'عبدالرحمن مبارك القحطاني')
ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);
-- then fill the numbers, e.g.:
-- UPDATE lawyer_profile SET doc_number='...', membership_no='...', license_no='...' WHERE id=1;
