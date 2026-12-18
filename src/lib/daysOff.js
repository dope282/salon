// Тодорхой огноогоор амрах өдрийн туслахууд (days_off хүснэгт).
// artist_id NULL → салон бүхэлдээ хаалттай; artist_id = N → зөвхөн тэр артист амарна.

// Date → 'YYYY-MM-DD' (локал цагаар)
export const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Тухайн артист (id) тухайн өдөр амрах уу? Таарсан мөрийг буцаана (салон хаалттай бол түүнийг), үгүй бол null.
export function findDayOff(daysOff, artistId, dateStr) {
  if (!daysOff?.length || !dateStr) return null;
  return (
    daysOff.find(o => o.off_date === dateStr && o.artist_id == null) ||
    (artistId != null ? daysOff.find(o => o.off_date === dateStr && o.artist_id === artistId) : null) ||
    null
  );
}

export const dayOffLabel = (o) =>
  (o.artist_id == null ? 'Салон хаалттай' : 'Артист амарна') + (o.reason ? ` — ${o.reason}` : '');
