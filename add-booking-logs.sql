-- Захиалгын түүх (лог): хэн, хэзээ, юу өөрчилсөн.
-- Зөвхөн ШИНЭ хүснэгт нэмнэ — одоо байгаа өгөгдөлд хүрэхгүй.
-- Мөн "Ирээгүй" статус (no_show) нэмэгдсэн — bookings.status VARCHAR(16) тул бүтэц өөрчлөх шаардлагагүй.

CREATE TABLE IF NOT EXISTS booking_logs (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  booking_id  CHAR(36) NOT NULL,
  action      VARCHAR(16) NOT NULL,        -- created | updated | deleted
  from_status VARCHAR(16) NULL,
  to_status   VARCHAR(16) NULL,
  changes     TEXT NULL,                   -- JSON: { багана: [хуучин, шинэ] }
  actor       VARCHAR(255) NULL,           -- админы имэйл / Үйлчлүүлэгч / Систем
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  KEY idx_bl_booking (booking_id),
  KEY idx_bl_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
