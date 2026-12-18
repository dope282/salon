import { NextResponse } from 'next/server';
import { checkPayment } from '@/lib/qpay';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { markPaid } from '@/lib/qpayPaid';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TBL = (t) => (t === 'product_orders' ? 'product_orders' : 'bookings');

// Клиент энэ route-аар төлбөр төлөгдсөн эсэхийг тогтмол шалгана (polling)
export async function POST(req) {
  try {
    const body = await req.json();
    const recordId = body.recordId || body.bookingId;
    const tbl = TBL(body.table);
    if (!recordId) return NextResponse.json({ error: 'recordId шаардлагатай' }, { status: 400 });

    const { data: rec } = await supabaseAdmin.from(tbl)
      .select('qpay_invoice_id, paid').eq('id', recordId).single();
    if (!rec?.qpay_invoice_id) return NextResponse.json({ paid: false });
    if (rec.paid) return NextResponse.json({ paid: true });

    const result = await checkPayment(rec.qpay_invoice_id);
    if (result.paid) await markPaid(tbl, recordId);
    return NextResponse.json({ paid: result.paid });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
