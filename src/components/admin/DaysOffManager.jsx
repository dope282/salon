'use client';
import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { ymd } from '@/lib/daysOff';

const DAY_MN = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
const MAX_RANGE = 62; // нэг удаад нэмэх хамгийн их хоног

const fmtDate = (s) => {
  const d = new Date(s + 'T00:00');
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} · ${DAY_MN[d.getDay()]}`;
};

// Тодорхой огноогоор амрах өдөр: артист амрах эсвэл салон бүхэлдээ хаалттай.
// Энд нэмсэн өдөр захиалгын цонхны хуанли дээр хаагдана.
export default function DaysOffManager({ showToast }) {
  const today = ymd(new Date());
  const [artists, setArtists] = useState([]);
  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [f, setF] = useState({ who: '', from: today, to: today, reason: '' });

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    const [{ data: a }, { data: d }] = await Promise.all([
      supabase.from('artists').select('id, name').eq('active', true).order('id'),
      supabase.from('days_off').select('*').order('off_date'),
    ]);
    setArtists(a || []);
    setRows(d || []);
    setLoading(false);
  };

  const artistName = (id) => (id == null ? null : artists.find(a => a.id === id)?.name || `Артист #${id}`);

  const visible = useMemo(() => {
    const list = rows.filter(r => (showPast ? r.off_date < today : r.off_date >= today));
    return showPast ? [...list].reverse() : list;
  }, [rows, showPast, today]);

  const add = async () => {
    if (!f.from) { showToast('Эхлэх огноо сонгоно уу', 'err'); return; }
    const to = f.to && f.to >= f.from ? f.to : f.from;
    const dates = [];
    for (let d = new Date(f.from + 'T00:00'); ymd(d) <= to; d.setDate(d.getDate() + 1)) dates.push(ymd(d));
    if (dates.length > MAX_RANGE) { showToast(`Нэг удаад ${MAX_RANGE}-аас ихгүй хоног нэмнэ үү`, 'err'); return; }

    const artistId = f.who === '' ? null : Number(f.who);
    // Аль хэдийн бүртгэгдсэн өдрүүдийг алгасна
    const fresh = dates.filter(ds => !rows.some(r => r.off_date === ds && (r.artist_id ?? null) === artistId));
    if (!fresh.length) { showToast('Эдгээр өдөр аль хэдийн бүртгэгдсэн байна', 'err'); return; }

    // Тэр өдрүүдэд идэвхтэй захиалга байвал анхааруулна (захиалгыг автоматаар цуцлахгүй)
    let q = supabase.from('bookings').select('booking_date, booking_time, artist_name, customer_phone')
      .neq('status', 'cancelled').in('booking_date', fresh);
    if (artistId != null) q = q.eq('artist_name', artistName(artistId));
    const { data: clash } = await q;
    if (clash?.length) {
      const list = clash.slice(0, 8).map(b => `• ${b.booking_date} ${String(b.booking_time).slice(0, 5)} — ${b.artist_name} (${b.customer_phone})`).join('\n');
      if (!confirm(`Анхаар: эдгээр өдөр ${clash.length} идэвхтэй захиалга байна:\n${list}${clash.length > 8 ? '\n…' : ''}\n\nАмралт нэмэхэд эдгээр захиалга цуцлагдахгүй — үйлчлүүлэгчтэй өөрөө холбогдоно уу. Үргэлжлүүлэх үү?`)) return;
    }

    setSaving(true);
    const { error } = await supabase.from('days_off').insert(
      fresh.map(ds => ({ artist_id: artistId, off_date: ds, reason: f.reason.trim() || null }))
    );
    setSaving(false);
    if (error) { showToast('Алдаа: ' + error.message, 'err'); return; }
    showToast(`${fresh.length} өдөр нэмэгдлээ ✓`, 'ok');
    setF(p => ({ ...p, reason: '' }));
    load();
  };

  const remove = async (r) => {
    if (!confirm(`${fmtDate(r.off_date)} — ${artistName(r.artist_id) || 'Салон хаалттай'} амралтыг устгах уу?`)) return;
    const { error } = await supabase.from('days_off').delete().eq('id', r.id);
    if (error) { showToast('Алдаа: ' + error.message, 'err'); return; }
    showToast('Устгагдлаа', 'ok');
    setRows(rs => rs.filter(x => x.id !== r.id));
  };

  const inp = {
    width: '100%', padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--gray-200)', fontSize: 13,
    fontFamily: 'Inter,sans-serif', outline: 'none', color: 'var(--dark)', background: '#fff', boxSizing: 'border-box',
  };
  const lbl = { fontSize: 11, fontWeight: 700, color: 'var(--gray-500)', display: 'block', marginBottom: 5, textTransform: 'uppercase', letterSpacing: .6 };

  if (loading) return <div className="card" style={{ color: 'var(--gray-500)' }}>Ачааллаж байна...</div>;

  return (
    <>
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--dark)', marginBottom: 4 }}>Амралтын өдөр нэмэх</h3>
        <p style={{ fontSize: 13, color: 'var(--gray-500)', lineHeight: 1.5, marginBottom: 16 }}>
          Артист тодорхой өдөр амрах, эсвэл салон бүхэлдээ хаалттай өдрийг (баяр, сургалт гэх мэт) энд оруулна.
          Тэр өдөр үйлчлүүлэгч сайтаас цаг авах боломжгүй болно. Долоо хоног бүрийн тогтмол амралтыг Артистууд хэсгийн хуваарьт тохируулна.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 14 }}>
          <div>
            <label style={lbl}>Хэн</label>
            <select value={f.who} onChange={e => setF(p => ({ ...p, who: e.target.value }))} style={inp}>
              <option value="">🏠 Бүх салон (хаалттай)</option>
              {artists.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label style={lbl}>Эхлэх өдөр</label>
            <input type="date" value={f.from} min={today}
              onChange={e => setF(p => ({ ...p, from: e.target.value, to: p.to < e.target.value ? e.target.value : p.to }))} style={inp} />
          </div>
          <div>
            <label style={lbl}>Дуусах өдөр</label>
            <input type="date" value={f.to} min={f.from} onChange={e => setF(p => ({ ...p, to: e.target.value }))} style={inp} />
          </div>
          <div>
            <label style={lbl}>Шалтгаан (заавал биш)</label>
            <input value={f.reason} maxLength={255} placeholder="Жишээ: Шинэ жил" onChange={e => setF(p => ({ ...p, reason: e.target.value }))} style={inp} />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn-primary" onClick={add} disabled={saving} style={{ fontSize: 13, padding: '10px 28px' }}>
            {saving ? 'Нэмж байна...' : '+ Амралт нэмэх'}
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title" style={{ marginBottom: 0 }}>{showPast ? 'Өнгөрсөн амралтууд' : 'Ирэх амралтууд'}</div>
          <button className="btn-outline-sm" onClick={() => setShowPast(s => !s)}>
            {showPast ? 'Ирэх амралт харах' : 'Өнгөрснийг харах'}
          </button>
        </div>
        {visible.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--gray-400)', fontSize: 14 }}>
            {showPast ? 'Өнгөрсөн амралт алга' : 'Ирэх амралт бүртгэгдээгүй байна'}
          </div>
        ) : (
          <div className="tbl-scroll">
            <table>
              <thead><tr><th>Огноо</th><th>Хэн</th><th>Шалтгаан</th><th style={{ width: 90 }}></th></tr></thead>
              <tbody>
                {visible.map(r => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtDate(r.off_date)}</td>
                    <td>
                      {r.artist_id == null
                        ? <span className="badge fail">🏠 Салон хаалттай</span>
                        : <span className="badge pend">{artistName(r.artist_id)}</span>}
                    </td>
                    <td style={{ fontSize: 13, color: r.reason ? 'var(--dark)' : 'var(--gray-300)' }}>{r.reason || '—'}</td>
                    <td>
                      <button className="btn-outline-sm" style={{ color: 'var(--red)', borderColor: 'var(--red)' }} onClick={() => remove(r)}>Устгах</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
