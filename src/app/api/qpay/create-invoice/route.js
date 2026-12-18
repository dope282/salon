import { NextResponse } from 'next/server';
import { createInvoice } from '@/lib/qpay';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { query } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TBL = (t) => (t === 'product_orders' ? 'product_orders' : 'bookings');

// Төлөх дүнг ЗӨВХӨН database-ээс тооцно — client-ийн илгээсэн amount-д итгэхгүй.
async function amountFor(tbl, recordId) {
  if (tbl === 'bookings') {
    const rows = await query(
      'SELECT status, paid, payment_method, total_price, deposit_amount FROM bookings WHERE id = ? LIMIT 1', [recordId]);
    const b = rows[0];
    if (!b) return { error: 'Захиалга олдсонгүй', status: 404 };
    if (b.paid) return { error: 'Аль хэдийн төлөгдсөн', status: 409 };
    if (b.status !== 'pending' || b.payment_method !== 'qpay') return { error: 'Энэ захиалгад QPay нэхэмжлэл үүсгэх боломжгүй', status: 409 };
    // bookingGuard insert үед deposit_amount-г серверт тооцсон (урьдчилгаа, эсвэл бүтэн үнэ)
    const amount = Number(b.deposit_amount) > 0 ? Number(b.deposit_amount) : Number(b.total_price) || 0;
    return { amount };
  }
  // product_orders — бүтээгдэхүүн эсвэл сургалт
  const rows = await query('SELECT item_type, product_id, product_name, paid, status FROM product_orders WHERE id = ? LIMIT 1', [recordId]);
  const o = rows[0];
  if (!o) return { error: 'Захиалга олдсонгүй', status: 404 };
  if (o.paid) return { error: 'Аль хэдийн төлөгдсөн', status: 409 };
  let amount = 0;
  if (o.item_type === 'training') {
    const title = String(o.product_name || '').replace(/^🎓\s*/, '');
    const t = (await query('SELECT price, deposit FROM trainings WHERE title = ? AND active = 1 LIMIT 1', [title]))[0];
    if (!t) return { error: 'Сургалт олдсонгүй', status: 404 };
    amount = Number(t.deposit) > 0 ? Number(t.deposit) : Number(t.price) || 0;
  } else {
    const p = (await query('SELECT name, price FROM products WHERE id = ? AND active = 1 LIMIT 1', [o.product_id]))[0];
    if (!p) return { error: 'Бүтээгдэхүүн олдсонгүй', status: 404 };
    amount = Number(p.price) || 0;
    await query('UPDATE product_orders SET product_name = ? WHERE id = ?', [p.name, recordId]);
  }
  await query('UPDATE product_orders SET price = ?, quantity = 1 WHERE id = ?', [amount, recordId]);
  return { amount };
}

export async function POST(req) {
  try {
    const body = await req.json();
    const { description, table } = body;
    const recordId = body.recordId || body.bookingId;
    if (!recordId) {
      return NextResponse.json({ error: 'recordId шаардлагатай' }, { status: 400 });
    }
    const tbl = TBL(table);
    const a = await amountFor(tbl, recordId);
    if (a.error) return NextResponse.json({ error: a.error }, { status: a.status || 400 });
    if (!(a.amount > 0)) return NextResponse.json({ error: 'Төлөх дүн 0 байна' }, { status: 400 });

    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
    const callbackUrl = `${baseUrl}/api/qpay/callback?id=${recordId}&table=${tbl}`;

    const invoice = await createInvoice({
      amount: a.amount,
      description: String(description || '').slice(0, 200),
      senderInvoiceNo: recordId,
      callbackUrl,
    });

    await supabaseAdmin.from(tbl).update({ qpay_invoice_id: invoice.invoice_id }).eq('id', recordId);

    return NextResponse.json({
      invoice_id: invoice.invoice_id,
      amount: a.amount,
      qr_text: invoice.qr_text,
      qr_image: invoice.qr_image,
      short_url: invoice.qPay_shortUrl,
      urls: invoice.urls || [],
    });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
