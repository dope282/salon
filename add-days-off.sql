-- Тодорхой огноогоор амрах өдөр (артист эсвэл бүх салон)
-- artist_id NULL  → тэр өдөр салон бүхэлдээ хаалттай (бүх артист)
-- artist_id = N   → зөвхөн тухайн артист амарна
-- Зөвхөн ШИНЭ хүснэгт нэмнэ — одоо байгаа өгөгдөлд хүрэхгүй.

CREATE TABLE IF NOT EXISTS days_off (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  artist_id  INT NULL,
  off_date   DATE NOT NULL,
  reason     VARCHAR(255) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  KEY idx_off_date (off_date),
  CONSTRAINT fk_off_art FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
