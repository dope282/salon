// Артистын өдрийн ажлын цаг — нэг өдөрт хэд хэдэн хүрээ (жишээ нь 09–10, 19–20).
// artist_schedules.ranges = JSON '[["09:00","10:00"],["19:00","20:00"]]' (NULL бол start_time–end_time).
// Client болон серверт хоёуланд ашиглана.

export const toMin = (t) => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
export const toHHMM = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

// Хүснэгтэд товшиж нээх цагууд (цаг бүр нэг нүд): 07:00 … 21:00 (сүүлийн нүд 21–22)
export const GRID_FROM = 7, GRID_TO = 22;
export const GRID_HOURS = Array.from({ length: GRID_TO - GRID_FROM }, (_, i) => GRID_FROM + i);

export function parseRanges(raw) {
  if (!raw) return null;
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return null;
    const ok = arr.filter((r) => Array.isArray(r) && !isNaN(toMin(r[0])) && toMin(r[1]) > toMin(r[0]));
    return ok.length ? ok.map((r) => [String(r[0]).slice(0, 5), String(r[1]).slice(0, 5)]) : null;
  } catch { return null; }
}

// Тухайн өдрийн ажлын хүрээнүүд, минутаар: [{start,end}] (эрэмбэлсэн)
export function dayRanges(sched, defStart = '09:00', defEnd = '18:00') {
  const rr = parseRanges(sched?.ranges) || [[sched?.start_time || defStart, sched?.end_time || defEnd]];
  return rr.map(([s, e]) => ({ start: toMin(s), end: toMin(e) }))
    .filter((r) => r.end > r.start).sort((a, b) => a.start - b.start);
}

// Хүрээнүүдийн хоорондох завсар (ажиллахгүй цаг) — захиалгатай адил "завгүй" гэж тооцоход хэрэглэнэ
export function rangeGaps(ranges) {
  const gaps = [];
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].start > ranges[i - 1].end) gaps.push({ start: ranges[i - 1].end, end: ranges[i].start });
  }
  return gaps;
}

export const inRanges = (ranges, s, e) => ranges.some((r) => s >= r.start && e <= r.end);
export const fmtRanges = (ranges) => ranges.map((r) => `${toHHMM(r.start)}–${toHHMM(r.end)}`).join(', ');

// ── Засварлагч (товшиж нээх нүд) ──
export function rangesToHours(ranges) {
  const set = new Set();
  GRID_HOURS.forEach((h) => { if (ranges.some((r) => r.start < (h + 1) * 60 && h * 60 < r.end)) set.add(h); });
  return set;
}
export function hoursToRanges(hours) {
  const hs = [...hours].sort((a, b) => a - b);
  const out = [];
  hs.forEach((h) => {
    const last = out[out.length - 1];
    if (last && last.end === h * 60) last.end = (h + 1) * 60;
    else out.push({ start: h * 60, end: (h + 1) * 60 });
  });
  return out;
}

// Засварлагчийн өдөр { day, label, active, ranges:[{start,end}] } ↔ DB мөр
export function dayFromRow(d, row) {
  if (!row) return d;
  return { ...d, active: !!row.is_active, ranges: dayRanges(row) };
}
export function rowFromDay(artistId, d) {
  const rr = d.ranges || [];
  const active = d.active && rr.length > 0;
  const first = rr[0] || { start: 9 * 60 }, last = rr[rr.length - 1] || { end: 18 * 60 };
  return {
    artist_id: artistId, day_of_week: d.day, is_active: active,
    start_time: toHHMM(first.start), end_time: toHHMM(last.end),
    ranges: rr.length > 1 ? JSON.stringify(rr.map((r) => [toHHMM(r.start), toHHMM(r.end)])) : null,
  };
}

export const WEEK_DAYS = [
  { day: 1, label: 'Даваа' }, { day: 2, label: 'Мягмар' }, { day: 3, label: 'Лхагва' },
  { day: 4, label: 'Пүрэв' }, { day: 5, label: 'Баасан' }, { day: 6, label: 'Бямба' }, { day: 0, label: 'Ням' },
];
export const defaultWeek = () => WEEK_DAYS.map((d) => ({
  ...d, active: d.day >= 1 && d.day <= 5, ranges: [{ start: 9 * 60, end: 18 * 60 }],
}));
