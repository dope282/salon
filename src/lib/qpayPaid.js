// QPay төлбөр төлөгдсөнийг бүртгэх — callback / check / cancel route-ууд хуваалцана. ЗӨВХӨН серверт.
import { supabaseAdmin } from './supabaseAdmin';

export async function markPaid(tbl, recordId) {
  const paidAt = new Date().toISOString();
  if (tbl !== 'bookings') {
    await supabaseAdmin.from(tbl).update({ paid: true, paid_at: paidAt, status: 'paid' }).eq('id', recordId);
    return;
  }
  const { error } = await supabaseAdmin.from(tbl).update({ paid: true, paid_at: paidAt, status: 'confirmed' }).eq('id', recordId);
  if (error) {
    // Ховор тохиолдол: түр захиалгын хугацаа дуусаж цуцлагдсаны дараа төлбөр орж, тэр цагийг өөр хүн авсан.
    // Төлбөрийг заавал бүртгэнэ (статус цуцлагдсан хэвээр) — админ Төлбөрүүд хэсгээс харж буцаалт/шилжүүлэг хийнэ.
    await supabaseAdmin.from(tbl).update({ paid: true, paid_at: paidAt }).eq('id', recordId);
    console.warn(`[qpay] ${recordId}: төлбөр орсон боловч цаг давхцсан — ${error.message}`);
  }
}
