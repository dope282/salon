'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// Нэг захиалгын түүх: хэн, хэзээ, юу өөрчилсөн (booking_logs)
const STATUS_MN = {
  pending: 'Хүлээгдэж байна', confirmed: 'Батлагдсан', completed: 'Дууссан', cancelled: 'Цуцлагдсан', no_show: 'Ирээгүй',
};
const COL_MN = {
  status: 'Статус', booking_date: 'Огноо', booking_time: 'Цаг', artist_name: 'Артист', service_name: 'Үйлчилгээ',
  duration_min: 'Хугацаа (мин)', total_price: 'Үнэ', deposit_amount: 'Урьдчилгаа', paid: 'Төлбөр',
  payment_method: 'Төлбөрийн арга', customer_phone: 'Утас', customer_name: 'Нэр', notes: 'Тэмдэглэл',
};
const ACTION = {
  created: { icon: 'fa-plus-circle', color: '#059669', label: 'Үүсгэсэн' },
  updated: { icon: 'fa-pen', color: '#2563EB', label: 'Өөрчилсөн' },
  deleted: { icon: 'fa-trash', color: '#DC2626', label: 'Устгасан' },
};

const fmtVal = (col, v) => {
  if (v == null || v === '') return '—';
  if (col === 'status') return STATUS_MN[v] || v;
  if (col === 'paid') return v ? 'Төлсөн' : 'Төлөөгүй';
  if (col === 'payment_method') return { qpay: 'QPay', cash: 'Бэлэн' }[v] || v;
  if (col === 'total_price' || col === 'deposit_amount') return `₮${Number(v).toLocaleString()}`;
  return String(v);
};
const fmtWhen = (s) => String(s || '').slice(0, 16).replace('T', ' ');

export default function BookingHistory({ booking, onClose }) {
  const [logs, setLogs] = useState(null);

  useEffect(() => {
    supabase.from('booking_logs').select('*').eq('booking_id', booking.id).order('id')
      .then(({ data }) => setLogs(data || []));
  }, [booking.id]);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 3100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: '#fff', borderRadius: 20, padding: 24, maxWidth: 520, width: '100%', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 24px 80px rgba(0,0,0,.18)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}><i className="fas fa-history" style={{ marginRight: 8, color: 'var(--pink)' }} />Захиалгын түүх</h3>
          <button onClick={onClose} style={{ background: 'var(--gray-100)', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', color: 'var(--gray-500)' }}>✕</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--gray-500)', marginBottom: 16 }}>
          {booking.customer_phone} · {booking.service_name} · {booking.booking_date} {String(booking.booking_time || '').slice(0, 5)} · {booking.artist_name}
        </div>

        {logs === null ? (
          <div style={{ color: 'var(--gray-500)', fontSize: 13 }}>Ачааллаж байна...</div>
        ) : logs.length === 0 ? (
          <div style={{ color: 'var(--gray-400)', fontSize: 13, textAlign: 'center', padding: 20 }}>
            Түүх алга. (Энэ боломж нэмэгдэхээс өмнө үүссэн захиалга байж магадгүй.)
          </div>
        ) : (
          <div style={{ position: 'relative', paddingLeft: 22 }}>
            <div style={{ position: 'absolute', left: 7, top: 6, bottom: 6, width: 2, background: 'var(--gray-200)' }} />
            {logs.map(l => {
              const a = ACTION[l.action] || ACTION.updated;
              let ch = {};
              try { ch = JSON.parse(l.changes || '{}'); } catch {}
              const statusChange = l.action === 'updated' && ch.status;
              const others = l.action === 'updated' ? Object.entries(ch).filter(([k]) => k !== 'status') : [];
              return (
                <div key={l.id} style={{ position: 'relative', marginBottom: 16 }}>
                  <span style={{ position: 'absolute', left: -22, top: 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', border: `2px solid ${a.color}` }} />
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--dark)' }}>
                    <i className={`fas ${a.icon}`} style={{ color: a.color, marginRight: 6, fontSize: 12 }} />
                    {statusChange ? `${fmtVal('status', ch.status[0])} → ${fmtVal('status', ch.status[1])}` : a.label}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--gray-500)', marginTop: 2 }}>{fmtWhen(l.created_at)} · {l.actor || '—'}</div>
                  {others.length > 0 && (
                    <div style={{ marginTop: 6, fontSize: 12, background: '#F9FAFB', borderRadius: 10, padding: '6px 10px' }}>
                      {others.map(([k, [o, n]]) => (
                        <div key={k}><span style={{ color: 'var(--gray-500)' }}>{COL_MN[k] || k}:</span> {fmtVal(k, o)} → <strong>{fmtVal(k, n)}</strong></div>
                      ))}
                    </div>
                  )}
                  {l.action !== 'updated' && Object.keys(ch).length > 0 && (
                    <div style={{ marginTop: 6, fontSize: 12, color: 'var(--gray-500)' }}>
                      {Object.entries(ch).map(([k, v]) => `${COL_MN[k] || k}: ${fmtVal(k, v)}`).join(' · ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
