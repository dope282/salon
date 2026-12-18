// SMS сануулга — ЗӨВХӨН серверт.
// Үйлчилгээ үзүүлэгчийн API-г .env-ээр тохируулна (Skytel, Unitel, MessagePro гэх мэт аль нь ч болно):
//   SMS_API_URL      = https://provider/send?token=XXX&to={phone}&text={message}
//   SMS_API_METHOD   = GET (анхдагч) | POST
//   SMS_API_BODY     = POST үед body загвар, жишээ: {"to":"{phone}","text":"{message}"}
//   SMS_API_HEADERS  = POST үед нэмэлт header JSON, жишээ: {"Content-Type":"application/json"}
//   SMS_API_OK_MATCH = (заавал биш) хариунд энэ текст байвал амжилттай гэж үзнэ
//   SMS_CRON_KEY     = өдөр бүрийн сануулгын cron URL-ийн нууц түлхүүр
// SMS_API_URL тохируулаагүй бол SMS илгээхгүй, зөвхөн "skipped" гэж логт бичнэ (туршилтад тохиромжтой).
import { query } from './db';

import { SMS_SETTINGS_KEY, mergeSettings, renderSms, toLatin } from './smsTemplates';
export { SMS_SETTINGS_KEY, DEFAULT_SMS_SETTINGS, SMS_KINDS, mergeSettings, renderSms, toLatin } from './smsTemplates';

export async function loadSmsSettings() {
  const rows = await query('SELECT value FROM site_settings WHERE `key` = ? LIMIT 1', [SMS_SETTINGS_KEY]);
  return mergeSettings(rows[0]?.value);
}

export const normalizePhone = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  const local = d.length === 11 && d.startsWith('976') ? d.slice(3) : d;
  return /^[0-9]{8}$/.test(local) ? local : null;
};

export const smsConfigured = () => !!process.env.SMS_API_URL;

// Үйлчилгээ үзүүлэгч рүү бодитоор илгээх. { ok, error }
export async function sendSms(phone, message) {
  const url = process.env.SMS_API_URL;
  if (!url) return { ok: false, skipped: true, error: 'SMS_API_URL тохируулаагүй (туршилтын горим)' };
  const method = (process.env.SMS_API_METHOD || 'GET').toUpperCase();
  const fill = (tpl, enc) => tpl.replace(/\{phone\}/g, enc(phone)).replace(/\{message\}/g, enc(message));
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    let res;
    if (method === 'POST') {
      let headers = {};
      try { headers = JSON.parse(process.env.SMS_API_HEADERS || '{}'); } catch {}
      const jsonEsc = (v) => JSON.stringify(String(v)).slice(1, -1);
      res = await fetch(fill(url, encodeURIComponent), {
        method: 'POST', headers, body: fill(process.env.SMS_API_BODY || '', jsonEsc), signal: ctrl.signal,
      });
    } else {
      res = await fetch(fill(url, encodeURIComponent), { signal: ctrl.signal });
    }
    clearTimeout(timer);
    const body = (await res.text()).slice(0, 500);
    const match = process.env.SMS_API_OK_MATCH;
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${body.slice(0, 180)}` };
    if (match && !body.includes(match)) return { ok: false, error: `Хариу: ${body.slice(0, 200)}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'Хугацаа хэтэрсэн (15с)' : (e.message || 'Алдаа') };
  }
}

// Монголын цагаар өнөөдөр 'YYYY-MM-DD'
export function ubDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ulaanbaatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// Монголын цагаар одоо: { date: 'YYYY-MM-DD', minutes: өдрийн эхнээс хойш минут }
export function ubNow() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ulaanbaatar', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

// Нэг захиалгад тухайн төрлийн SMS илгээх. Давхар илгээхээс UNIQUE (booking_id, kind)-ээр хамгаална.
// Буцаана: 'sent' | 'failed' | 'skipped' | 'duplicate' | 'disabled'
export async function notifyBooking(booking, kind, settings) {
  const s = settings || (await loadSmsSettings());
  if (!s.enabled?.[kind]) return 'disabled';
  if (!booking?.id) return 'skipped';
  const phone = normalizePhone(booking.customer_phone);
  const message = renderSms(s.templates[kind], booking, s);

  // "claim" — эхлээд мөр оруулна; аль хэдийн байвал дахин илгээхгүй
  const ins = await query(
    'INSERT IGNORE INTO sms_logs (booking_id, kind, phone, message, status) VALUES (?, ?, ?, ?, ?)',
    [booking.id, kind, phone || String(booking.customer_phone || '').slice(0, 20), message, 'sending']
  );
  if (!ins.affectedRows) return 'duplicate';

  let status, error = null;
  if (!phone) { status = 'skipped'; error = 'Утасны дугаар буруу'; }
  else {
    const r = await sendSms(phone, message);
    status = r.ok ? 'sent' : r.skipped ? 'skipped' : 'failed';
    error = r.error || null;
  }
  await query('UPDATE sms_logs SET status = ?, error = ? WHERE booking_id = ? AND kind = ?',
    [status, error ? String(error).slice(0, 255) : null, booking.id, kind]);
  if (status === 'failed') console.warn(`[sms] ${kind} ${booking.id}: ${error}`);
  return status;
}

// Захиалгын статус өөрчлөгдөхөд (queryEngine-ээс) дуудагдана. Алдаа гаргахгүй.
export async function onBookingStatus(bookingIds, newStatus) {
  const kind = newStatus === 'confirmed' ? 'confirm' : newStatus === 'cancelled' ? 'cancel' : null;
  if (!kind || !bookingIds?.length) return;
  try {
    const s = await loadSmsSettings();
    if (!s.enabled?.[kind]) return;
    const rows = await query(
      'SELECT id, customer_name, customer_phone, service_name, artist_name, booking_date, booking_time, paid, payment_method FROM bookings WHERE id IN (?)',
      [bookingIds]
    );
    const today = ubDate(0);
    for (const b of rows) {
      if (!b.booking_date || b.booking_date < today) continue; // өнгөрсөн захиалгад илгээхгүй
      // Төлбөр хийгээгүй QPay түр захиалга (5 мин дотор цуцлагдсан) — үйлчлүүлэгчид цуцлалт илгээхгүй
      if (kind === 'cancel' && b.payment_method === 'qpay' && !b.paid && !(await wasConfirmed(b.id))) continue;
      await notifyBooking(b, kind, s);
    }
  } catch (e) {
    console.warn('[sms] onBookingStatus:', e.message);
  }
}

// Өмнө нь баталгаажсан SMS очсон уу (эсвэл баталгаажсан статустай байсан уу) — цуцлалтын SMS-д хэрэглэнэ
async function wasConfirmed(bookingId) {
  const r = await query("SELECT 1 FROM sms_logs WHERE booking_id = ? AND kind = 'confirm' LIMIT 1", [bookingId]);
  return r.length > 0;
}
