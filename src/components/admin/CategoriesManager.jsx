'use client';
import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { CATEGORIES_KEY, parseCategories } from '@/lib/bookingCategories';

// Захиалгын цонхны ангилал (табууд)-ыг тохируулах:
// нэр солих, дараалал өөрчлөх, нэмэх/устгах, ангилал бүрт үйлчилгээ оноох.
export default function CategoriesManager({ showToast }) {
  const [cats, setCats]         = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    const [{ data: sData }, { data: cfg }] = await Promise.all([
      supabase.from('services').select('id, name_mn, emoji, duration_min, price_from, active').order('id'),
      supabase.from('site_settings').select('value').eq('key', CATEGORIES_KEY).maybeSingle(),
    ]);
    const svcs = sData || [];
    setServices(svcs);
    setCats(parseCategories(cfg?.value, svcs.filter(s => s.active).map(s => s.id)));
    setLoading(false);
  };

  const update = (idx, patch) => setCats(cs => cs.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  const move = (idx, dir) => setCats(cs => {
    const j = idx + dir;
    if (j < 0 || j >= cs.length) return cs;
    const next = [...cs];
    [next[idx], next[j]] = [next[j], next[idx]];
    return next;
  });
  const remove = (idx) => {
    if (!confirm(`"${cats[idx].name}" ангиллыг устгах уу? (Үйлчилгээнүүд өөрсдөө устахгүй)`)) return;
    setCats(cs => cs.filter((_, i) => i !== idx));
  };
  const add = () => setCats(cs => [...cs, { id: 'c' + Date.now().toString(36), name: 'Шинэ ангилал', type: 'services', service_ids: [] }]);
  const toggleSvc = (idx, sid) => setCats(cs => cs.map((c, i) => (i !== idx ? c : {
    ...c,
    service_ids: c.service_ids.includes(sid) ? c.service_ids.filter(x => x !== sid) : [...c.service_ids, sid],
  })));

  const save = async () => {
    if (cats.some(c => !c.name.trim())) { showToast('Ангиллын нэр хоосон байж болохгүй', 'err'); return; }
    setSaving(true);
    const payload = cats.map(c => ({ ...c, name: c.name.trim() }));
    const { error } = await supabase.from('site_settings')
      .upsert({ key: CATEGORIES_KEY, value: JSON.stringify(payload), updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) showToast('Хадгалахад алдаа: ' + error.message, 'err');
    else showToast('Ангиллууд хадгалагдлаа ✓', 'ok');
  };

  const inp = {
    flex: 1, minWidth: 0, padding: '9px 13px', borderRadius: 10,
    border: '1.5px solid var(--gray-200)', fontSize: 14, fontWeight: 600,
    fontFamily: 'Inter,sans-serif', outline: 'none', color: 'var(--dark)', background: '#fff',
  };
  const iconBtn = (disabled) => ({
    width: 34, height: 34, borderRadius: 10, border: '1.5px solid var(--gray-200)', background: '#fff',
    cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.35 : 1, fontSize: 13, color: 'var(--gray-500)', flexShrink: 0,
  });

  if (loading) return <div className="card" style={{ color: 'var(--gray-500)' }}>Ачааллаж байна...</div>;

  return (
    <div className="card">
      <div style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--dark)', marginBottom: 4 }}>Захиалгын ангиллууд</h3>
        <p style={{ fontSize: 13, color: 'var(--gray-500)', lineHeight: 1.5 }}>
          Үйлчлүүлэгч цаг захиалахдаа эхлээд эдгээр табаас сонгоно. Ангилал бүрт харагдах үйлчилгээг сонгоно уу —
          нэг үйлчилгээ хэд хэдэн ангилалд байж болно. Үйлчилгээгүй ангилал захиалгын цонхонд харагдахгүй.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
        {cats.map((c, idx) => (
          <div key={c.id} style={{ border: '1.5px solid var(--gray-200)', borderRadius: 14, padding: 14, background: '#fff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: c.type === 'services' ? 12 : 0 }}>
              <span style={{ width: 26, height: 26, borderRadius: '50%', background: 'var(--pink-light)', color: 'var(--pink-dark)', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{idx + 1}</span>
              <input value={c.name} onChange={e => update(idx, { name: e.target.value })} style={inp} placeholder="Ангиллын нэр" />
              <button title="Дээш" onClick={() => move(idx, -1)} disabled={idx === 0} style={iconBtn(idx === 0)}>▲</button>
              <button title="Доош" onClick={() => move(idx, 1)} disabled={idx === cats.length - 1} style={iconBtn(idx === cats.length - 1)}>▼</button>
              {c.type === 'services'
                ? <button title="Устгах" onClick={() => remove(idx)} style={{ ...iconBtn(false), color: '#E53E3E' }}>✕</button>
                : <span style={{ width: 34, flexShrink: 0 }} />}
            </div>

            {c.type === 'packages' ? (
              <div style={{ fontSize: 12, color: 'var(--gray-500)', marginTop: 8, marginLeft: 34 }}>
                🎁 Энэ табд идэвхтэй <strong>багцууд</strong> харагдана (Багц үйлчилгээ хэсгээс удирдана).
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginLeft: 34 }}>
                {services.length === 0 && <span style={{ fontSize: 12, color: 'var(--gray-500)' }}>Үйлчилгээ бүртгэгдээгүй байна</span>}
                {services.map(s => {
                  const on = c.service_ids.includes(s.id);
                  return (
                    <button key={s.id} onClick={() => toggleSvc(idx, s.id)}
                      title={s.active ? '' : 'Идэвхгүй үйлчилгээ — захиалгад харагдахгүй'}
                      style={{
                        padding: '6px 12px', borderRadius: 50, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                        border: `1.5px solid ${on ? 'var(--pink)' : 'var(--gray-200)'}`,
                        background: on ? 'var(--pink-light)' : '#fff',
                        color: on ? 'var(--pink-dark)' : 'var(--gray-500)',
                        opacity: s.active ? 1 : 0.5,
                      }}>
                      {on ? '✓ ' : ''}{s.name_mn}{s.duration_min ? ` · ${s.duration_min}мин` : ''}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <button className="btn-outline" onClick={add} style={{ fontSize: 13, padding: '9px 18px' }}>+ Ангилал нэмэх</button>
        <button className="btn-primary" onClick={save} disabled={saving} style={{ fontSize: 13, padding: '10px 28px' }}>
          {saving ? 'Хадгалж байна...' : 'Хадгалах'}
        </button>
      </div>
    </div>
  );
}
