// Захиалгыг серверт дахин шалгах — ЗӨВХӨН серверт.
// Хөтөч дээрх сул цагийн тооцоо нь зөвхөн харуулах зориулалттай; эцсийн шийдвэрийг энд гаргана:
//   • тухайн артистын тэр өдрийн өөр захиалгатай давхцахгүй (бүгдэд)
//   • ажлын цаг, амралтын өдөр, BOOKING_DAYS хязгаар, өнгөрсөн цаг (үйлчлүүлэгчид)
// Зэрэг ирсэн хоёр хүсэлт хоёулаа "сул" гэж харахгүйн тулд артист+өдөр тутамд MySQL GET_LOCK ашиглана.
import { getPool } from './db';
import { logBooking } from './bookingLog';
import { dayRanges, inRanges } from './schedule';

const WORK_START = '09:00', WORK_END = '18:00';
const BOOKING_DAYS = 30;   // BookingModal-тай ижил
const LEAD_MIN = 10;       // одооноос хамгийн багадаа (client 20 мин; цагийн зөрүүнд зай үлдээв)

const toMin = (t) => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };

// Улаанбаатарын цагаар { date: 'YYYY-MM-DD', min: өдрийн минут }
function ubNow(offsetDays = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ulaanbaatar', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(Date.now() + offsetDays * 86_400_000));
  const g = (t) => parts.find((p) => p.type === t)?.value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, min: Number(g('hour')) * 60 + Number(g('minute')) };
}

// QPay-ээр төлөхөөр үүссэн боловч төлөгдөөгүй түр захиалга энэ хугацааны дараа цагаа чөлөөлнө
// (үйлчлүүлэгч QR гарсны дараа хөтчөө хааж орхисон тохиолдол). Client-ийн QR хугацаа 5 минут.
export const HOLD_MINUTES = 15;
const MULTI_SERVICE_DEPOSIT = 15000; // BookingModal computeDeposit-тай ижил

let lastExpire = 0;
// Хугацаа нь дууссан QPay түр захиалгыг цуцална (минутад нэгээс илүүгүй)
export async function expireStaleHolds(force = false) {
  if (!force && Date.now() - lastExpire < 60_000) return;
  lastExpire = Date.now();
  try {
    const [stale] = await getPool().query(
      `SELECT id FROM bookings WHERE status = 'pending' AND payment_method = 'qpay' AND paid = 0
          AND created_at < NOW() - INTERVAL ? MINUTE`,
      [HOLD_MINUTES]
    );
    if (!stale.length) return;
    const ids = stale.map((r) => r.id);
    await getPool().query(
      `UPDATE bookings SET status = 'cancelled',
              notes = CONCAT(COALESCE(notes, ''), IF(notes IS NULL OR notes = '', '', ' · '), 'QPay төлөгдөөгүй — автоматаар цуцлагдсан')
        WHERE id IN (?) AND status = 'pending' AND paid = 0`,
      [ids]
    );
    for (const id of ids) {
      await logBooking({ bookingId: id, action: 'updated', before: { status: 'pending' }, after: { status: 'cancelled' },
        actor: `Систем (QPay ${HOLD_MINUTES} мин дотор төлөгдөөгүй)` });
    }
  } catch (e) { console.warn('[bookingGuard] expireStaleHolds:', e.message); }
}

// Үнэ ба урьдчилгааг DB-ээс тооцно (client-ийн илгээсэн дүнд итгэхгүй). { total, deposit } | { error }
async function priceFor(conn, serviceName) {
  const name = String(serviceName || '').trim();
  if (name.startsWith('🎁')) {
    const [r] = await conn.query('SELECT price, deposit FROM packages WHERE name = ? AND active = 1 LIMIT 1', [name.replace(/^🎁\s*/, '')]);
    if (!r[0]) return { error: 'Багц олдсонгүй.' };
    return { total: Number(r[0].price) || 0, deposit: Number(r[0].deposit) || 0 };
  }
  const parts = name.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return { error: 'Үйлчилгээ сонгоно уу.' };
  const [r] = await conn.query('SELECT name_mn, price_from, deposit FROM services WHERE name_mn IN (?) AND active = 1', [parts]);
  if (r.length !== new Set(parts).size) return { error: 'Үйлчилгээ олдсонгүй.' };
  const total = r.reduce((s, x) => s + (Number(x.price_from) || 0), 0);
  const deposit = parts.length >= 2 ? MULTI_SERVICE_DEPOSIT : r.reduce((s, x) => s + (Number(x.deposit) || 0), 0);
  return { total, deposit };
}

const lockName = (artist, date) => `salon_bk:${String(artist).slice(0, 40)}:${date}`;

// Тухайн артист/өдрийн давхцал шалгах. excludeId — өөрийгөө тооцохгүй (update үед)
async function findOverlap(conn, artist, date, start, dur, excludeId) {
  const [rows] = await conn.query(
    `SELECT id, booking_time, duration_min FROM bookings
      WHERE artist_name = ? AND booking_date = ? AND status <> 'cancelled' ${excludeId ? 'AND id <> ?' : ''}`,
    excludeId ? [artist, date, excludeId] : [artist, date]
  );
  return rows.find((b) => {
    const s = toMin(b.booking_time); const e = s + (Number(b.duration_min) || 60);
    return start < e && s < start + dur;
  }) || null;
}

// Үйлчилгээ/багцын жинхэнэ үргэлжлэх хугацаа (client бага утга илгээж давхцлаас зугтахаас сэргийлнэ)
async function realDuration(conn, serviceName) {
  const name = String(serviceName || '').trim();
  if (!name) return null;
  if (name.startsWith('🎁')) {
    const [r] = await conn.query('SELECT duration_min FROM packages WHERE name = ? LIMIT 1', [name.replace(/^🎁\s*/, '')]);
    return r[0]?.duration_min || null;
  }
  const parts = name.split(',').map((s) => s.trim()).filter(Boolean);
  const [r] = await conn.query('SELECT name_mn, duration_min FROM services WHERE name_mn IN (?)', [parts]);
  if (!r.length) return null;
  return r.reduce((s, x) => s + (Number(x.duration_min) || 0), 0) || null;
}

// Үйлчлүүлэгчийн шинэ захиалгын нэмэлт шалгалт (ажлын цаг, амралт, хугацааны хязгаар)
async function customerRules(conn, row, start, dur) {
  const now = ubNow(0);
  const maxDate = ubNow(BOOKING_DAYS).date;
  if (row.booking_date < now.date) return 'Өнгөрсөн өдөрт захиалга өгөх боломжгүй.';
  if (row.booking_date > maxDate) return `Зөвхөн ${BOOKING_DAYS} хоногийн дотор захиалга өгнө.`;
  if (row.booking_date === now.date && start < now.min + LEAD_MIN) return 'Энэ цаг өнгөрсөн байна. Өөр цаг сонгоно уу.';

  const [arts] = await conn.query('SELECT id, active, pay_qpay, pay_cash FROM artists WHERE name = ? LIMIT 1', [row.artist_name]);
  const artist = arts[0];
  if (!artist || !artist.active) return 'Артист олдсонгүй.';
  // Төлбөрийн арга — артистын зөвшөөрсөн аргаар л (BookingModal payMethods-тай ижил: QPay анхдагч, бэлэн зөвхөн асаасан бол)
  if (row.payment_method === 'cash' && !artist.pay_cash) return 'Энэ артист бэлэн төлбөр авдаггүй. QPay-ээр төлнө үү.';
  if (row.payment_method === 'qpay' && artist.pay_qpay === 0 && artist.pay_cash) return 'Энэ артист QPay төлбөр авдаггүй.';
  if (!['qpay', 'cash'].includes(row.payment_method)) return 'Төлбөрийн арга буруу байна.';

  const [offs] = await conn.query(
    'SELECT artist_id FROM days_off WHERE off_date = ? AND (artist_id IS NULL OR artist_id = ?) LIMIT 1',
    [row.booking_date, artist.id]
  ).catch(() => [[]]); // days_off хүснэгт хараахан үүсээгүй бол алгасна
  if (offs.length) return offs[0].artist_id == null ? 'Салон энэ өдөр амарна.' : 'Артист энэ өдөр амарна.';

  const dow = new Date(`${row.booking_date}T00:00:00Z`).getUTCDay();
  const [sch] = await conn.query('SELECT * FROM artist_schedules WHERE artist_id = ? AND day_of_week = ? LIMIT 1', [artist.id, dow]);
  if (sch[0] && !sch[0].is_active) return 'Артист энэ өдөр ажиллахгүй.';
  // Нэг өдөрт хэд хэдэн ажлын цаг байж болно — захиалга аль нэгэнд нь бүтэн багтах ёстой
  if (!inRanges(dayRanges(sch[0], WORK_START, WORK_END), start, start + dur)) return 'Сонгосон цаг ажлын цагаас гадуур байна.';
  return null;
}

// Шинэ захиалгуудыг шалгаж, lock дотор оруулна.
// insertFn(conn) — бодит INSERT-ийг ижил холболтоор хийнэ. Буцаана: { error } | { result }
export async function guardedBookingInsert(rows, { admin }, insertFn) {
  const conn = await getPool().getConnection();
  const locks = [...new Set(rows.filter((r) => r.artist_name && r.booking_date).map((r) => lockName(r.artist_name, r.booking_date)))].sort();
  const held = [];
  await expireStaleHolds();
  try {
    for (const name of locks) {
      const [[{ ok }]] = await conn.query('SELECT GET_LOCK(?, 8) AS ok', [name]);
      if (ok !== 1) return { error: 'Систем завгүй байна. Дахин оролдоно уу.' };
      held.push(name);
    }
    for (const row of rows) {
      if (row.status === 'cancelled') continue;
      if (!row.artist_name || !row.booking_date || !row.booking_time) {
        if (admin) continue; // админ огноогүй бүртгэл хийж болно
        return { error: 'Артист, огноо, цаг заавал шаардлагатай.' };
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.booking_date)) return { error: 'Огноо буруу байна.' };
      const start = toMin(row.booking_time);
      if (Number.isNaN(start)) return { error: 'Цаг буруу байна.' };

      // Үргэлжлэх хугацаа — DB дээрх утгаас багагүй
      const real = await realDuration(conn, row.service_name);
      let dur = Number(row.duration_min) || 60;
      if (!admin && real && dur < real) { dur = real; row.duration_min = real; }
      if (!admin && (dur < 15 || dur > 600)) return { error: 'Үргэлжлэх хугацаа буруу байна.' };

      if (!admin) {
        const msg = await customerRules(conn, row, start, dur);
        if (msg) return { error: msg };
        // Үнэ, урьдчилгааг серверт тооцож бичнэ. QPay-ээр төлөх дүн: урьдчилгаа байвал түүгээр, үгүй бол бүтэн үнэ
        const pr = await priceFor(conn, row.service_name);
        if (pr.error) return { error: pr.error };
        row.total_price = pr.total;
        row.deposit_amount = row.payment_method === 'qpay' ? (pr.deposit > 0 ? pr.deposit : pr.total) : 0;
      }
      const clash = await findOverlap(conn, row.artist_name, row.booking_date, start, dur, null);
      if (clash) return { error: `Уучлаарай, ${String(row.booking_time).slice(0, 5)} цаг саяхан захиалагдсан байна. Өөр цаг сонгоно уу.`, code: 'SLOT_TAKEN' };
    }
    return { result: await insertFn(conn) };
  } finally {
    for (const name of held) { try { await conn.query('SELECT RELEASE_LOCK(?)', [name]); } catch {} }
    conn.release();
  }
}

// Update-ийн дараа давхцал үүсэх эсэхийг урьдчилан шалгах (цуцалснаа сэргээх, цаг/артист солих).
// rows — шинэчлэгдэх мөрүүдийн одоогийн утга; vals — шинэ утгууд
export async function checkBookingUpdate(rows, vals) {
  const touches = ['status', 'booking_date', 'booking_time', 'duration_min', 'artist_name'].some((c) => c in vals);
  if (!touches) return null;
  const conn = await getPool().getConnection();
  try {
    for (const old of rows) {
      const m = { ...old, ...vals };
      if (m.status === 'cancelled' || !m.artist_name || !m.booking_date || !m.booking_time) continue;
      // Зөвхөн статус өөрчлөгдөж байгаа бөгөөд аль хэдийн идэвхтэй байсан бол шалгах шаардлагагүй
      const onlyStatus = Object.keys(vals).every((c) => c === 'status' || !['booking_date', 'booking_time', 'duration_min', 'artist_name'].includes(c));
      if (onlyStatus && old.status !== 'cancelled') continue;
      const clash = await findOverlap(conn, m.artist_name, m.booking_date, toMin(m.booking_time), Number(m.duration_min) || 60, m.id);
      if (clash) return `Энэ цагт (${String(m.booking_time).slice(0, 5)}) ${m.artist_name}-д өөр захиалга байна — давхцах тул хадгалсангүй.`;
    }
    return null;
  } finally {
    conn.release();
  }
}
