// SMS сануулга — cPanel → Cron Jobs дээр 5 минут тутамд дуудна:
//   */5 * * * *  curl -s "https://hatantsetseglash.mn/api/sms/reminders?key=SMS_CRON_KEY"
// Нэг дуудлагаар хоёр төрлийн сануулгыг шалгана:
//   • reminder — маргааш цагтай үйлчлүүлэгчдэд (Монголын цагаар 10:00-аас хойш, өдөрт нэг удаа)
//   • soon     — БАТЛАГДСАН захиалгын цагаас 1 цагийн өмнө (Cron 5 мин тул 55–60 минутын өмнө очно)
// Давхар дуудагдсан ч нэг захиалгад төрөл бүрээс нэг л удаа илгээнэ (sms_logs UNIQUE).
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { query } from '@/lib/db';
import { loadSmsSettings, notifyBooking, ubDate, ubNow } from '@/lib/sms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY_REMINDER_FROM = 10 * 60; // өмнөх өдрийн сануулгыг 10:00-аас өмнө явуулахгүй (шөнө SMS очихгүй)
const SOON_LEAD = 60;              // захиалгын цагаас 60 минутын өмнө (эсвэл дараагийн Cron-оор) илгээнэ

const keyOk = (given) => {
  const want = process.env.SMS_CRON_KEY || '';
  if (!want || !given) return false;
  const a = Buffer.from(String(given)), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
};

const toMin = (t) => { const [h, m] = String(t || '').split(':').map(Number); return h * 60 + (m || 0); };

const ACTIVE = `status IN ('pending','confirmed') AND (payment_method <> 'qpay' OR paid = 1)`;
const COLS = 'id, customer_name, customer_phone, service_name, artist_name, booking_date, booking_time';

async function sendAll(rows, kind, s) {
  const counts = { total: rows.length };
  for (const b of rows) {
    const r = await notifyBooking(b, kind, s);
    counts[r] = (counts[r] || 0) + 1;
  }
  return counts;
}

export async function GET(req) {
  if (!keyOk(req.nextUrl.searchParams.get('key'))) {
    return NextResponse.json({ error: 'Эрхгүй' }, { status: 403 });
  }
  try {
    const s = await loadSmsSettings();
    const now = ubNow();
    const out = { ok: true, now: `${now.date} ${String(Math.floor(now.minutes / 60)).padStart(2, '0')}:${String(now.minutes % 60).padStart(2, '0')}` };

    // 1) Өмнөх өдрийн сануулга
    if (!s.enabled?.reminder) out.reminder = 'disabled';
    else if (now.minutes < DAY_REMINDER_FROM) out.reminder = 'waiting (10:00-аас хойш)';
    else {
      const rows = await query(`SELECT ${COLS} FROM bookings WHERE booking_date = ? AND ${ACTIVE}`, [ubDate(1)]);
      out.reminder = await sendAll(rows, 'reminder', s);
    }

    // 2) 1 цагийн өмнөх сануулга
    if (!s.enabled?.soon) out.soon = 'disabled';
    else {
      // Зөвхөн батлагдсан захиалга. age = захиалга үүсгэснээс хойш өнгөрсөн минут (DB цагийн бүсээс хамаарахгүй)
      const rows = await query(
        `SELECT ${COLS}, TIMESTAMPDIFF(MINUTE, created_at, NOW()) AS age
           FROM bookings WHERE booking_date = ? AND status = 'confirmed'`,
        [now.date]
      );
      const due = rows.filter((b) => {
        const left = toMin(b.booking_time) - now.minutes;
        // 1 цаг хүрэхгүй үлдсэн, гэхдээ эхлээгүй; захиалгыг эхлэхээс 1 цагаас өмнө хийсэн байх
        return left > 0 && left <= SOON_LEAD && Number(b.age) + left >= SOON_LEAD;
      });
      out.soon = await sendAll(due, 'soon', s);
    }

    return NextResponse.json(out);
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
