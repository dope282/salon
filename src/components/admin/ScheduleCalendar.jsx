'use client';
import { useState, useEffect, useMemo } from 'react';
import { ymd, findDayOff } from '@/lib/daysOff';
import { dayRanges, fmtRanges } from '@/lib/schedule';

// Өдрийн цагийн хуваарь: артист бүр нэг багана, захиалга цагийн дагуу хайрцгаар.
// Хоосон 30 минутын нүдэн дээр дарвал тэр артист, цагтай "Гараар цаг нэмэх" нээгдэнэ.

const DAY_MN = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
const STEP = 30;          // нүдний хэмжээ (мин)
const ROW_H = 32;         // 30 минутын мөрийн өндөр (px)
const PX = ROW_H / STEP;  // 1 минут = px
const DEF_START = '09:00', DEF_END = '18:00';

const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const addDays = (s, n) => { const d = new Date(s + 'T00:00'); d.setDate(d.getDate() + n); return ymd(d); };

const STATUS = {
  pending:   { bg: '#FFF7ED', border: '#FB923C', text: '#9A3412', label: 'Хүлээгдэж байна' },
  confirmed: { bg: '#ECFDF5', border: '#10B981', text: '#065F46', label: 'Батлагдсан' },
  completed: { bg: '#EFF6FF', border: '#60A5FA', text: '#1E40AF', label: 'Дууссан' },
  no_show:   { bg: '#F5F3FF', border: '#A78BFA', text: '#5B21B6', label: 'Ирээгүй' },
};

export default function ScheduleCalendar({ bookings, artists, schedMap, daysOff, onPickSlot, onSetStatus, updating, noShowByPhone = {}, onHistory }) {
  const [date, setDate] = useState(ymd(new Date()));
  const [open, setOpen] = useState(null); // дэлгэрэнгүй харуулах захиалга
  const [now, setNow]   = useState(() => new Date());

  useEffect(() => { const iv = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(iv); }, []);

  const dow     = new Date(date + 'T00:00').getDay();
  const today   = ymd(now);
  const isToday = date === today;
  const isPast  = date < today;
  const nowMin  = now.getHours() * 60 + now.getMinutes();

  const dayBookings = useMemo(
    () => (bookings || []).filter(b => b.booking_date === date && b.status !== 'cancelled' && b.booking_time),
    [bookings, date]
  );

  // Багана: идэвхтэй артистууд + (хуучин/идэвхгүй артистын захиалга байвал) тэдгээр нэрс
  const columns = useMemo(() => {
    const cols = artists.map(a => {
      const sched = (schedMap[a.id] || []).find(s => s.day_of_week === dow) || null;
      const off   = findDayOff(daysOff, a.id, date);
      const working = !off && (!sched || sched.is_active);
      return {
        key: a.name, name: a.name, id: a.id, off, working,
        ...(() => {
          const rr = dayRanges(sched, DEF_START, DEF_END);
          return { ranges: rr, start: rr[0]?.start ?? toMin(DEF_START), end: rr[rr.length - 1]?.end ?? toMin(DEF_END) };
        })(),
      };
    });
    const known = new Set(cols.map(c => c.name));
    [...new Set(dayBookings.map(b => b.artist_name).filter(n => n && !known.has(n)))].forEach(n =>
      cols.push({ key: n, name: n, id: null, off: null, working: false, ranges: [], start: toMin(DEF_START), end: toMin(DEF_END), extra: true }));
    return cols;
  }, [artists, schedMap, daysOff, date, dow, dayBookings]);

  // Харуулах цагийн хүрээ: бүх ажлын цаг болон захиалгыг багтаана
  const [gridStart, gridEnd] = useMemo(() => {
    let s = toMin(DEF_START), e = toMin(DEF_END);
    columns.forEach(c => { if (c.working) { s = Math.min(s, c.start); e = Math.max(e, c.end); } });
    dayBookings.forEach(b => { const st = toMin(b.booking_time); s = Math.min(s, st); e = Math.max(e, st + (b.duration_min || 60)); });
    return [Math.floor(s / 60) * 60, Math.ceil(e / 60) * 60];
  }, [columns, dayBookings]);

  const rows = [];
  for (let m = gridStart; m < gridEnd; m += STEP) rows.push(m);
  const salonOff = findDayOff(daysOff, null, date);

  // Нэг баганын захиалгуудыг давхцвал зэрэгцүүлэн (lane) байрлуулна
  const placed = (name) => {
    const list = dayBookings.filter(b => b.artist_name === name)
      .map(b => { const s = toMin(b.booking_time); return { b, s, e: s + (b.duration_min || 60) }; })
      .sort((x, y) => x.s - y.s);
    const laneEnds = [];
    list.forEach(it => {
      let lane = laneEnds.findIndex(end => end <= it.s);
      if (lane === -1) { lane = laneEnds.length; laneEnds.push(it.e); } else laneEnds[lane] = it.e;
      it.lane = lane;
    });
    list.forEach(it => { it.lanes = Math.max(1, laneEnds.length); });
    return list;
  };

  const busyAt = (name, m) => dayBookings.some(b => {
    if (b.artist_name !== name) return false;
    const s = toMin(b.booking_time); return m < s + (b.duration_min || 60) && s < m + STEP;
  });

  const navBtn = { padding: '7px 13px', fontSize: 13, border: '1px solid var(--gray-200)', borderRadius: 50, background: '#fff', cursor: 'pointer' };
  const d = new Date(date + 'T00:00');

  return (
    <div style={{ padding: '14px 20px 20px' }}>
      {/* Огноо сонгох */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button style={navBtn} onClick={() => setDate(s => addDays(s, -1))} aria-label="Өмнөх өдөр">‹</button>
        <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)}
          style={{ ...navBtn, cursor: 'text', fontFamily: 'Inter,sans-serif' }} />
        <button style={navBtn} onClick={() => setDate(s => addDays(s, 1))} aria-label="Дараагийн өдөр">›</button>
        {!isToday && <button style={navBtn} onClick={() => setDate(today)}>Өнөөдөр</button>}
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--dark)', marginLeft: 6 }}>
          {d.getMonth() + 1}-р сарын {d.getDate()} · {DAY_MN[dow]}
        </span>
        <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 50, background: '#F3E8FF', color: '#7C3AED' }}>
          {dayBookings.length} захиалга
        </span>
      </div>

      {salonOff && (
        <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', borderRadius: 12, padding: '9px 14px', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
          🏠 Салон энэ өдөр хаалттай{salonOff.reason ? ` — ${salonOff.reason}` : ''}
        </div>
      )}

      {columns.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 30, color: 'var(--gray-400)' }}>Идэвхтэй артист алга</div>
      ) : (
        <div style={{ overflowX: 'auto', border: '1px solid var(--gray-200)', borderRadius: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: `56px repeat(${columns.length}, minmax(150px, 1fr))`, minWidth: 56 + columns.length * 150 }}>
            {/* Толгой */}
            <div style={{ position: 'sticky', left: 0, zIndex: 3, background: '#FAFAFA', borderBottom: '1px solid var(--gray-200)' }} />
            {columns.map(c => (
              <div key={c.key} style={{ padding: '10px 8px', borderBottom: '1px solid var(--gray-200)', borderLeft: '1px solid var(--gray-200)', background: '#FAFAFA', textAlign: 'center' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--dark)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</div>
                <div style={{ fontSize: 11, color: c.working ? 'var(--gray-500)' : '#DC2626', marginTop: 2 }}>
                  {c.extra ? 'Идэвхгүй артист'
                    : c.off ? (c.off.artist_id == null ? 'Салон хаалттай' : `Амарна${c.off.reason ? ' · ' + c.off.reason : ''}`)
                    : c.working ? fmtRanges(c.ranges) : 'Амрах өдөр'}
                </div>
              </div>
            ))}

            {/* Цагийн шугам */}
            <div style={{ position: 'sticky', left: 0, zIndex: 2, background: '#fff' }}>
              {rows.map(m => (
                <div key={m} style={{ height: ROW_H, fontSize: 10, color: 'var(--gray-400)', textAlign: 'right', paddingRight: 6, borderTop: m % 60 === 0 ? '1px solid var(--gray-200)' : '1px dashed #F1F1F1', boxSizing: 'border-box', lineHeight: '14px' }}>
                  {m % 60 === 0 ? toTime(m) : ''}
                </div>
              ))}
            </div>

            {/* Артистын баганууд */}
            {columns.map(c => (
              <div key={c.key} style={{ position: 'relative', borderLeft: '1px solid var(--gray-200)' }}>
                {rows.map(m => {
                  const inHours = c.working && c.ranges.some(r => m >= r.start && m + STEP <= r.end);
                  const past = isPast || (isToday && m + STEP <= nowMin);
                  const free = inHours && !past && !busyAt(c.name, m);
                  return (
                    <div key={m}
                      onClick={free ? () => onPickSlot(c.name, date, toTime(m)) : undefined}
                      title={free ? `${c.name} · ${toTime(m)} — цаг нэмэх` : ''}
                      className={free ? 'sched-free' : ''}
                      style={{
                        height: ROW_H, boxSizing: 'border-box',
                        borderTop: m % 60 === 0 ? '1px solid var(--gray-200)' : '1px dashed #F1F1F1',
                        background: inHours ? (past ? '#FCFCFC' : '#fff') : 'repeating-linear-gradient(45deg,#F7F7F8,#F7F7F8 6px,#EFEFF1 6px,#EFEFF1 12px)',
                        cursor: free ? 'pointer' : 'default',
                      }} />
                  );
                })}

                {/* Захиалгууд */}
                {placed(c.name).map(({ b, s, e, lane, lanes }) => {
                  const st = STATUS[b.status] || STATUS.pending;
                  const h = Math.max((e - s) * PX - 2, 18);
                  return (
                    <button key={b.id} onClick={() => setOpen(b)}
                      title={`${toTime(s)}–${toTime(e)} · ${b.service_name} · ${b.customer_phone}`}
                      style={{
                        position: 'absolute', top: (s - gridStart) * PX + 1, height: h,
                        left: `calc(${(lane / lanes) * 100}% + 3px)`, width: `calc(${100 / lanes}% - 6px)`,
                        background: st.bg, borderLeft: `4px solid ${st.border}`,
                        borderTop: `1px solid ${st.border}55`, borderRight: `1px solid ${st.border}55`, borderBottom: `1px solid ${st.border}55`,
                        borderRadius: 8, padding: '3px 6px', textAlign: 'left', cursor: 'pointer', overflow: 'hidden',
                        color: st.text, fontSize: 11, lineHeight: 1.3, zIndex: 1, fontFamily: 'Inter,sans-serif',
                      }}>
                      <div style={{ fontWeight: 700 }}>{toTime(s)}–{toTime(e)}{b.paid ? ' · ✓' : ''}</div>
                      {h > 30 && <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.service_name}</div>}
                      {h > 46 && <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', opacity: .8 }}>{b.customer_name && b.customer_name !== b.customer_phone ? `${b.customer_name} · ` : ''}{b.customer_phone}</div>}
                    </button>
                  );
                })}

                {/* Одоогийн цагийн шугам */}
                {isToday && nowMin > gridStart && nowMin < gridEnd && (
                  <div style={{ position: 'absolute', left: 0, right: 0, top: (nowMin - gridStart) * PX, height: 2, background: '#EF4444', zIndex: 2, pointerEvents: 'none' }} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10, fontSize: 11, color: 'var(--gray-500)' }}>
        {Object.values(STATUS).map(s => (
          <span key={s.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: s.bg, border: `2px solid ${s.border}` }} />{s.label}
          </span>
        ))}
        <span>· Хоосон нүдэн дээр дарж цаг нэмнэ</span>
      </div>

      {/* Захиалгын дэлгэрэнгүй */}
      {open && (() => {
        const b = (bookings || []).find(x => x.id === open.id) || open;
        const s = toMin(b.booking_time), e = s + (b.duration_min || 60);
        const st = STATUS[b.status];
        const dis = updating === b.id;
        const row = (k, v) => v ? <div style={{ display: 'flex', gap: 10, fontSize: 13, padding: '5px 0', borderBottom: '1px solid #F3F4F6' }}><span style={{ width: 92, color: 'var(--gray-500)', flexShrink: 0 }}>{k}</span><span style={{ fontWeight: 600 }}>{v}</span></div> : null;
        const act = (label, status, color) => (
          <button className="btn-outline-sm" disabled={dis} style={{ color, borderColor: color }}
            onClick={async () => { await onSetStatus(b.id, status); if (status === 'cancelled') setOpen(null); }}>{label}</button>
        );
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
            onClick={ev => { if (ev.target === ev.currentTarget) setOpen(null); }}>
            <div style={{ background: '#fff', borderRadius: 20, padding: 24, maxWidth: 420, width: '100%', boxShadow: '0 24px 80px rgba(0,0,0,.18)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ fontSize: 16, fontWeight: 700 }}>{toTime(s)}–{toTime(e)} · {b.artist_name}</h3>
                <button onClick={() => setOpen(null)} style={{ background: 'var(--gray-100)', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', color: 'var(--gray-500)' }}>✕</button>
              </div>
              {st && <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 50, background: st.bg, color: st.text, border: `1px solid ${st.border}`, marginBottom: 10 }}>{st.label}</span>}
              {row('Үйлчилгээ', b.service_name)}
              {row('Утас', b.customer_phone)}
              {row('Нэр', b.customer_name !== b.customer_phone ? b.customer_name : null)}
              {row('Үнэ', b.total_price ? `₮${Number(b.total_price).toLocaleString()}` : null)}
              {row('Урьдчилгаа', b.paid ? `✓ Төлсөн${b.deposit_amount ? ` · ₮${Number(b.deposit_amount).toLocaleString()}` : ''}` : null)}
              {row('Тэмдэглэл', b.notes)}
              {noShowByPhone[b.customer_phone] > 0 && row('Анхаар', `⚠ Өмнө нь ${noShowByPhone[b.customer_phone]} удаа ирээгүй`)}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 16 }}>
                {b.status === 'pending' && <>{act('Батлах', 'confirmed', 'var(--green)')}{act('Цуцлах', 'cancelled', 'var(--red)')}</>}
                {b.status === 'confirmed' && <>{act('Дуусгах', 'completed', 'var(--gold)')}{act('Цуцлах', 'cancelled', 'var(--red)')}</>}
                {b.status === 'completed' && <span style={{ color: 'var(--gray-500)', fontSize: 12 }}>Дууссан захиалга</span>}
                {(b.status === 'pending' || b.status === 'confirmed') && new Date(`${b.booking_date}T${toTime(s)}`) <= now && act('Ирээгүй', 'no_show', '#6B21A8')}
                {b.status === 'no_show' && act('Буцаах', 'confirmed', 'var(--gray-500)')}
                {onHistory && (
                  <button className="btn-outline-sm" style={{ marginLeft: 'auto' }} onClick={() => { onHistory(b); setOpen(null); }}>
                    <i className="fas fa-history" style={{ marginRight: 4 }} />Түүх
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
