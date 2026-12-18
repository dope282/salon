-- SMS илгээлтийн бүртгэл (лог). Зөвхөн ШИНЭ хүснэгт нэмнэ — одоо байгаа өгөгдөлд хүрэхгүй.
-- UNIQUE (booking_id, kind) — нэг захиалгад нэг төрлийн SMS-ийг давхар илгээхээс сэргийлнэ.

CREATE TABLE IF NOT EXISTS sms_logs (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  booking_id VARCHAR(36) NULL,
  kind       VARCHAR(20) NOT NULL,          -- confirm | reminder | cancel | test
  phone      VARCHAR(20) NOT NULL,
  message    TEXT NOT NULL,
  status     VARCHAR(12) NOT NULL DEFAULT 'sending', -- sending | sent | failed | skipped
  error      VARCHAR(255) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_sms_booking_kind (booking_id, kind),
  KEY idx_sms_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
