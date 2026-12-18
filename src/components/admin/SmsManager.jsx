'use client';
import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { SMS_SETTINGS_KEY, SMS_KINDS, mergeSettings, renderSms } from '@/lib/smsTemplates';

const KIND_MN = {
  confirm:  { label: 'Захиалга баталгаажихад', hint: 'QPay төлбөр орох, эсвэл админ "Батлах" дарах / гараар цаг нэмэх үед' },
  reminder: { label: 'Өмнөх өдөр сануулга',    hint: 'Маргааш цагтай үйлчлүүлэгчдэд, өдөр бүр 10:00-аас хойш (cPanel Cron)' },
  soon:     { label: '1 цагийн өмнө сануулга',  hint: 'Батлагдсан захиалгын цагаас 1 цагийн өмнө (cPanel Cron 5 минут тутамд). 1 цагаас бага хугацааны өмнө хийсэн захиалгад явуулахгүй' },
  cancel:   { label: 'Цуцлагдахад',            hint: 'Админ захиалгыг "Цуцлах" үед' },
  test:     { label: 'Туршилт',                hint: '' },
};
const STATUS_MN = {
  sent:    { label: 'Илгээсэн',   cls: 'ok' },
  failed:  { label: 'Алдаа',      cls: 'fail' },
  skipped: { label: 'Илгээгээгүй', cls: 'pend' },
  sending: { label: 'Илгээж байна', cls: 'info' },
};
const SAMPLE = {
  id: 'x', customer_name: 'Сараа', customer_phone: '99112233', service_name: 'Сормуус суулгалт',
  artist_name: 'Оливиа', booking_date: '2026-12-24', booking_time: '14:30',
};

export default function SmsManager({ showToast }) {
  const [cfg, setCfg]       = useState(mergeSettings(null));
  const [logs, setLogs]     = useState([]);
  const [status, setStatus] = useState(null); // { configured, cronKey }
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    const [{ data: row }, { data: l }, st] = await Promise.all([
      supabase.from('site_settings').select('value').eq('key', SMS_SETTINGS_KEY).maybeSingle(),
      supabase.from('sms_logs').select('*').order('created_at', { ascending: false }).limit(200),
      fetch('/api/sms/test').then(r => r.json()).catch(() => null),
    ]);
    setCfg(mergeSettings(row?.value));
    setLogs(l || []);
    setStatus(st);
    setLoading(false);
  };

  const monthStats = useMemo(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const m = logs.filter(x => String(x.created_at || '').startsWith(ym));
    return { sent: m.filter(x => x.status === 'sent').length, failed: m.filter(x => x.status === 'failed').length };
  }, [logs]);

  const setTpl = (k, v) => setCfg(c => ({ ...c, templates: { ...c.templates, [k]: v } }));
  const setOn  = (k, v) => setCfg(c => ({ ...c, enabled: { ...c.enabled, [k]: v } }));

  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from('site_settings')
      .upsert({ key: SMS_SETTINGS_KEY, value: JSON.stringify(cfg), updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) showToast('Хадгалахад алдаа: ' + error.message, 'err');
    else showToast('SMS тохиргоо хадгалагдлаа ✓', 'ok');
  };

  const sendTest = async () => {
    if (!/^[0-9]{8}$/.test(testPhone.trim())) { showToast('Утасны дугаар 8 оронтой байх ёстой', 'err'); return; }
    setTesting(true);
    const r = await fetch('/api/sms/test', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: testPhone.trim(), message: renderSms(cfg.templates.confirm, SAMPLE, { ...cfg, latin: false }) }),
    }).then(x => x.json()).catch(e => ({ error: e.message }));
    setTesting(false);
    if (r.status === 'sent') showToast('Туршилтын SMS илгээгдлээ ✓', 'ok');
    else showToast((r.status === 'skipped' ? 'Илгээгээгүй: ' : 'Алдаа: ') + (r.error || ''), 'err');
    load();
  };

  const inp = {
    width: '100%', padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--gray-200)', fontSize: 13,
    fontFamily: 'Inter,sans-serif', outline: 'none', color: 'var(--dark)', background: '#fff', boxSizing: 'border-box',
  };
  const lbl = { fontSize: 11, fontWeight: 700, color: 'var(--gray-500)', display: 'block', marginBottom: 5, textTransform: 'uppercase', letterSpacing: .6 };

  if (loading) return <div className="card" style={{ color: 'var(--gray-500)' }}>Ачааллаж байна...</div>;

  return (
    <>
      {/* Төлөв */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'stretch' }}>
          <div style={{ flex: '1 1 260px', padding: 14, borderRadius: 14, background: status?.configured ? '#ECFDF5' : '#FFF7ED', border: `1px solid ${status?.configured ? '#A7F3D0' : '#FED7AA'}` }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: status?.configured ? '#065F46' : '#9A3412' }}>
              {status?.configured ? '✓ SMS үйлчилгээ холбогдсон' : '⚠ SMS үйлчилгээ холбогдоогүй (туршилтын горим)'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--gray-500)', marginTop: 4, lineHeight: 1.5 }}>
              {status?.configured
                ? 'Захиалгын үйлдлүүдэд SMS автоматаар илгээгдэнэ.'
                : 'SMS үйлчилгээ үзүүлэгчтэй гэрээ хийж, серверийн .env-д SMS_API_URL оруулсны дараа бодитоор илгээнэ. Одоо зөвхөн логт "Илгээгээгүй" гэж бичигдэнэ.'}
            </div>
            {!status?.cronKey && (
              <div style={{ fontSize: 12, color: '#9A3412', marginTop: 6 }}>Сануулга ажиллахад SMS_CRON_KEY болон cPanel Cron (5 минут тутамд) тохируулах шаардлагатай.</div>
            )}
          </div>
          <div style={{ flex: '0 1 200px', padding: 14, borderRadius: 14, background: '#F9FAFB', border: '1px solid var(--gray-200)' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray-500)', textTransform: 'uppercase', letterSpacing: .6 }}>Энэ сар</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--dark)', marginTop: 4 }}>{monthStats.sent} <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--gray-500)' }}>илгээсэн</span></div>
            {monthStats.failed > 0 && <div style={{ fontSize: 12, color: '#DC2626', fontWeight: 600 }}>{monthStats.failed} алдаатай</div>}
          </div>
        </div>
      </div>

      {/* Загварууд */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--dark)', marginBottom: 4 }}>SMS-ийн төрөл ба текст</h3>
        <p style={{ fontSize: 13, color: 'var(--gray-500)', lineHeight: 1.5, marginBottom: 16 }}>
          Текстэд <code>{'{date}'}</code> <code>{'{time}'}</code> <code>{'{service}'}</code> <code>{'{artist}'}</code> <code>{'{name}'}</code> <code>{'{salon_phone}'}</code> гэж бичвэл
          захиалгын мэдээллээр солигдоно.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 18 }}>
          <div>
            <label style={lbl}>Салоны утас ({'{salon_phone}'})</label>
            <input value={cfg.salon_phone} maxLength={30} placeholder="Жишээ: 99xxxxxx" onChange={e => setCfg(c => ({ ...c, salon_phone: e.target.value }))} style={inp} />
            {!cfg.salon_phone.trim() && <div style={{ fontSize: 11, color: '#9A3412', marginTop: 4 }}>Оруулаагүй бол "Лавлах: ..." хэсэг SMS-д орохгүй.</div>}
          </div>
          <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, cursor: 'pointer', paddingTop: 18 }}>
            <input type="checkbox" checked={cfg.latin} onChange={e => setCfg(c => ({ ...c, latin: e.target.checked }))} />
            <span><strong>Латин үсгээр илгээх</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500)' }}>1 SMS = 160 тэмдэгт (кирилл бол 70 — үнэ 2 дахин өснө)</span></span>
          </label>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {SMS_KINDS.map(k => {
            const preview = renderSms(cfg.templates[k], SAMPLE, cfg);
            const limit = cfg.latin ? 160 : 70;
            const parts = Math.max(1, Math.ceil(preview.length / limit));
            return (
              <div key={k} style={{ border: '1.5px solid var(--gray-200)', borderRadius: 14, padding: 14, opacity: cfg.enabled[k] ? 1 : .6 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 8 }}>
                  <input type="checkbox" checked={!!cfg.enabled[k]} onChange={e => setOn(k, e.target.checked)} />
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{KIND_MN[k].label}</span>
                  <span style={{ fontSize: 12, color: 'var(--gray-500)' }}>· {KIND_MN[k].hint}</span>
                </label>
                <textarea value={cfg.templates[k]} rows={2} onChange={e => setTpl(k, e.target.value)} style={{ ...inp, resize: 'vertical' }} />
                <div style={{ marginTop: 8, fontSize: 12, color: 'var(--gray-500)', background: '#F9FAFB', borderRadius: 10, padding: '8px 10px' }}>
                  <span style={{ fontWeight: 700 }}>Жишээ:</span> {preview}
                  <span style={{ marginLeft: 8, fontWeight: 700, color: parts > 1 ? '#DC2626' : '#059669' }}>
                    {preview.length}/{limit}{parts > 1 ? ` · ${parts} SMS` : ''}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', marginTop: 18 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input value={testPhone} onChange={e => setTestPhone(e.target.value)} placeholder="Туршилтын дугаар" style={{ ...inp, width: 170 }} />
            <button className="btn-outline" onClick={sendTest} disabled={testing} style={{ fontSize: 13, padding: '9px 16px', whiteSpace: 'nowrap' }}>
              {testing ? 'Илгээж байна...' : 'Туршилт илгээх'}
            </button>
          </div>
          <button className="btn-primary" onClick={save} disabled={saving} style={{ fontSize: 13, padding: '10px 28px' }}>
            {saving ? 'Хадгалж байна...' : 'Хадгалах'}
          </button>
        </div>
      </div>

      {/* Лог */}
      <div className="card">
        <div className="card-header">
          <div className="card-title" style={{ marginBottom: 0 }}>SMS лог (сүүлийн 200)</div>
          <button style={{ padding: '7px 14px', fontSize: 12, border: '1px solid var(--gray-200)', borderRadius: 50, background: '#fff', cursor: 'pointer' }} onClick={load}>
            <i className="fas fa-sync-alt" />
          </button>
        </div>
        {logs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--gray-400)', fontSize: 14 }}>SMS илгээгээгүй байна</div>
        ) : (
          <div className="tbl-scroll">
            <table>
              <thead><tr><th>Огноо</th><th>Төрөл</th><th>Утас</th><th>Текст</th><th>Төлөв</th></tr></thead>
              <tbody>
                {logs.map(x => {
                  const st = STATUS_MN[x.status] || { label: x.status, cls: 'pend' };
                  return (
                    <tr key={x.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--gray-500)' }}>{String(x.created_at || '').slice(5, 16).replace('T', ' ')}</td>
                      <td style={{ fontSize: 12 }}>{KIND_MN[x.kind]?.label || x.kind}</td>
                      <td><strong>{x.phone}</strong></td>
                      <td style={{ fontSize: 12, maxWidth: 360 }}>{x.message}</td>
                      <td>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                        {x.error && <div style={{ fontSize: 11, color: 'var(--gray-500)', marginTop: 3, maxWidth: 220 }}>{x.error}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
