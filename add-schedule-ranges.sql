-- Артистын хуваарь: нэг өдөрт хэд хэдэн ажлын цаг (жишээ нь 09–10, 19–20).
-- Зөвхөн ШИНЭ багана нэмнэ — одоогийн хуваарь (start_time/end_time) хэвээр ажиллана.
-- NULL бол start_time–end_time гэсэн нэг хүрээ гэж тооцно.
ALTER TABLE artist_schedules ADD COLUMN ranges TEXT NULL;
