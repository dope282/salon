'use client';
import { GRID_HOURS, rangesToHours, hoursToRanges, fmtRanges } from '@/lib/schedule';

// Долоо хоногийн хуваарь: өдөр бүрт цагуудыг товшиж нээх/хаах (нэг өдөрт завсартай ч болно)
// schedule: [{ day, label, active, ranges:[{start,end}] }]
export default function WeekScheduleEditor({ schedule, setSchedule }) {
  const setDay = (i, patch) => setSchedule(prev => prev.map((s, j) => j === i ? { ...s, ...patch } : s));

  const toggleHour = (i, h) => {
    const hours = rangesToHours(schedule[i].ranges || []);
    hours.has(h) ? hours.delete(h) : hours.add(h);
    setDay(i, { ranges: hoursToRanges(hours) });
  };
  const preset = (i, kind) => {
    const hours = new Set();
    const add = (a, b) => { for (let h = a; h < b; h++) hours.add(h); };
    if (kind === 'full') add(9, 18);
    if (kind === 'late') add(10, 20);
    setDay(i, { ranges: hoursToRanges(hours), active: kind !== 'clear' || schedule[i].active });
  };
  const copyToAll = (i) => {
    const src = schedule[i];
    setSchedule(prev => prev.map(s => s.active ? { ...s, ranges: src.ranges.map(r => ({ ...r })) } : s));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 12, color: 'var(--gray-500)', lineHeight: 1.5 }}>
        Цагийг товшиж нээнэ/хаана. <strong style={{ color: 'var(--pink-dark)' }}>Ягаан</strong> = захиалга авна.
        Нэг өдөрт завсартай ажиллаж болно (жишээ нь 09–10, 19–20).
      </div>
      {schedule.map((d, i) => {
        const hours = rangesToHours(d.ranges || []);
        const empty = d.active && hours.size === 0;
        return (
          <div key={d.day} style={{ padding: '10px 12px', borderRadius: 12, background: d.active ? '#fff' : 'var(--gray-100)', border: `1.5px solid ${empty ? '#FCA5A5' : d.active ? 'var(--gray-200)' : 'var(--gray-100)'}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ width: 62, fontSize: 13, fontWeight: 700, color: d.active ? 'var(--dark)' : 'var(--gray-500)' }}>{d.label}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }} onClick={() => setDay(i, { active: !d.active })}>
                <div style={{ width: 36, height: 20, borderRadius: 10, background: d.active ? 'var(--pink)' : 'var(--gray-200)', position: 'relative', transition: 'background .2s' }}>
                  <div style={{ position: 'absolute', top: 2, left: d.active ? 17 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.2)', transition: 'left .2s' }} />
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: d.active ? 'var(--pink-dark)' : 'var(--gray-500)', minWidth: 50 }}>{d.active ? 'Ажиллана' : 'Амарна'}</span>
              </div>
              {d.active && (
                <span style={{ fontSize: 12, fontWeight: 600, color: empty ? '#DC2626' : '#15803D' }}>
                  {empty ? 'Цаг сонгоогүй — захиалга авахгүй' : fmtRanges(d.ranges)}
                </span>
              )}
              {d.active && (
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                  {[['full', '09–18'], ['late', '10–20'], ['clear', 'Цэвэрлэх']].map(([k, l]) => (
                    <button key={k} type="button" onClick={() => preset(i, k)}
                      style={{ fontSize: 11, padding: '3px 9px', borderRadius: 50, border: '1px solid var(--gray-200)', background: '#fff', color: 'var(--gray-500)', cursor: 'pointer' }}>{l}</button>
                  ))}
                  <button type="button" onClick={() => copyToAll(i)} title="Энэ өдрийн цагийг бусад ажлын өдрүүдэд хуулах"
                    style={{ fontSize: 11, padding: '3px 9px', borderRadius: 50, border: '1px solid var(--pink-light)', background: '#fff', color: 'var(--pink-dark)', cursor: 'pointer' }}>Бүгдэд хуулах</button>
                </div>
              )}
            </div>
            {d.active && (
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${GRID_HOURS.length}, minmax(34px, 1fr))`, gap: 4, marginTop: 10, overflowX: 'auto' }}>
                {GRID_HOURS.map(h => {
                  const on = hours.has(h);
                  return (
                    <button key={h} type="button" onClick={() => toggleHour(i, h)} title={`${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`}
                      style={{
                        padding: '7px 0', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                        border: on ? '1.5px solid var(--pink)' : '1.5px dashed var(--gray-200)',
                        background: on ? 'linear-gradient(135deg,#FF3399,#FF66B2)' : '#fff',
                        color: on ? '#fff' : 'var(--gray-400, #9CA3AF)',
                      }}>
                      {String(h).padStart(2, '0')}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
