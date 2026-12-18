// Админ: туршилтын SMS илгээх (тохиргоо зөв эсэхийг шалгах)
import { NextResponse } from 'next/server';
import { identityFromRequest, isAdmin } from '@/lib/authToken';
import { query } from '@/lib/db';
import { normalizePhone, sendSms, smsConfigured, toLatin, loadSmsSettings } from '@/lib/sms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Тохиргооны төлөв (URL-ийн нууц утгыг буцаахгүй)
export async function GET(req) {
  if (!isAdmin(identityFromRequest(req))) return NextResponse.json({ error: 'Эрхгүй' }, { status: 403 });
  return NextResponse.json({ configured: smsConfigured(), cronKey: !!process.env.SMS_CRON_KEY });
}

export async function POST(req) {
  if (!isAdmin(identityFromRequest(req))) return NextResponse.json({ error: 'Эрхгүй' }, { status: 403 });
  let body = {};
  try { body = await req.json(); } catch {}
  const phone = normalizePhone(body.phone);
  if (!phone) return NextResponse.json({ error: 'Утасны дугаар 8 оронтой байх ёстой' }, { status: 400 });
  const s = await loadSmsSettings();
  const raw = String(body.message || 'Hatantsetseg lash: Туршилтын SMS.').slice(0, 300);
  const message = s.latin ? toLatin(raw) : raw;
  const r = await sendSms(phone, message);
  const status = r.ok ? 'sent' : r.skipped ? 'skipped' : 'failed';
  await query('INSERT INTO sms_logs (booking_id, kind, phone, message, status, error) VALUES (NULL, ?, ?, ?, ?, ?)',
    ['test', phone, message, status, r.error ? String(r.error).slice(0, 255) : null]);
  return NextResponse.json({ status, error: r.error || null });
}
