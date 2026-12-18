// Захиалгын түүх бичих — ЗӨВХӨН серверт. Алдаа гарсан ч үндсэн үйлдлийг саатуулахгүй.
import { query } from './db';

// Түүхэнд хадгалах баганууд
export const TRACKED = [
  'status', 'booking_date', 'booking_time', 'artist_name', 'service_name', 'duration_min',
  'total_price', 'deposit_amount', 'paid', 'payment_method', 'customer_phone', 'customer_name', 'notes',
];

// Хэн хийсэн бэ — admin имэйл, артист, нэвтэрсэн үйлчлүүлэгч, зочин, эсвэл систем (QPay, автомат)
export function actorLabel(identity) {
  if (!identity) return 'Үйлчлүүлэгч (зочин)';
  if (identity.role === 'admin') return identity.email || 'Систем';
  return identity.email || identity.phone || 'Хэрэглэгч';
}

const norm = (c, v) => {
  if (v === undefined) return undefined;
  if (c === 'paid') return v === true || v === 1 || v === '1' ? 1 : 0;
  if (c === 'booking_time' && v) return String(v).slice(0, 5);
  if (v === null || v === '') return null;
  return typeof v === 'number' ? v : String(v);
};

export async function logBooking({ bookingId, action, before, after, actor }) {
  try {
    const changes = {};
    if (action === 'updated') {
      for (const c of TRACKED) {
        if (!(c in (after || {}))) continue;
        const o = norm(c, before?.[c]), n = norm(c, after[c]);
        if (o !== n && !(o == null && n == null)) changes[c] = [o ?? null, n ?? null];
      }
      if (!Object.keys(changes).length) return; // бодит өөрчлөлтгүй
    } else {
      const snap = action === 'deleted' ? before : after;
      for (const c of ['booking_date', 'booking_time', 'artist_name', 'service_name', 'customer_phone', 'total_price']) {
        if (snap?.[c] != null) changes[c] = norm(c, snap[c]);
      }
    }
    await query(
      'INSERT INTO booking_logs (booking_id, action, from_status, to_status, changes, actor) VALUES (?, ?, ?, ?, ?, ?)',
      [
        bookingId, action,
        action === 'created' ? null : (before?.status ?? null),
        action === 'deleted' ? null : (after?.status ?? before?.status ?? null),
        JSON.stringify(changes), String(actor || '').slice(0, 255),
      ]
    );
  } catch (e) {
    // booking_logs хүснэгт үүсээгүй байсан ч захиалга хэвийн ажиллана
    console.warn('[bookingLog]', e.message);
  }
}
