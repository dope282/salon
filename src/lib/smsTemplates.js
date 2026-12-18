// SMS загвар ба туслахууд — client болон серверт хоёуланд нь ашиглана (DB хэрэглэхгүй).

export const SMS_SETTINGS_KEY = 'sms_settings';

export const DEFAULT_SMS_SETTINGS = {
  // Анхдагч: зөвхөн захиалгын цагаас 1 цагийн өмнөх сануулга. Бусдыг admin-аас асааж болно.
  enabled: { confirm: false, reminder: false, soon: true, cancel: false },
  latin: true, // кирилл → латин (1 SMS = 160 тэмдэгт; кирилл бол 70)
  salon_phone: '',
  templates: {
    confirm:  'Hatantsetseg lash: Таны {date} {time} цагийн {service} захиалга баталгаажлаа. Артист: {artist}.',
    reminder: 'Hatantsetseg lash: Маргааш {date} {time} цагт таны {service} захиалга байна. Лавлах: {salon_phone}',
    soon:     'Hatantsetseg lash: Таны {service} захиалга өнөөдөр {time} цагт эхэлнэ. Tel: {salon_phone}',
    cancel:   'Hatantsetseg lash: Таны {date} {time} цагийн захиалга цуцлагдлаа. Лавлах: {salon_phone}',
  },
};

export const SMS_KINDS = ['confirm', 'reminder', 'soon', 'cancel'];

// ── Кирилл → латин ──
const MAP = {
  а:'a', б:'b', в:'v', г:'g', д:'d', е:'ye', ё:'yo', ж:'j', з:'z', и:'i', й:'i', к:'k', л:'l', м:'m', н:'n',
  о:'o', ө:'u', п:'p', р:'r', с:'s', т:'t', у:'u', ү:'u', ф:'f', х:'kh', ц:'ts', ч:'ch', ш:'sh', щ:'sh',
  ъ:'', ы:'i', ь:'i', э:'e', ю:'yu', я:'ya',
};
export function toLatin(text) {
  return String(text).replace(/[Ѐ-ӿ]/g, (ch) => {
    const lower = ch.toLowerCase();
    const t = MAP[lower];
    if (t === undefined) return ch;
    return ch === lower ? t : (t.charAt(0).toUpperCase() + t.slice(1));
  });
}

export function mergeSettings(raw) {
  let s = {};
  if (raw) { try { s = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { s = {}; } }
  return {
    ...DEFAULT_SMS_SETTINGS, ...s,
    enabled:   { ...DEFAULT_SMS_SETTINGS.enabled,   ...(s.enabled || {}) },
    templates: { ...DEFAULT_SMS_SETTINGS.templates, ...(s.templates || {}) },
  };
}

// 2026-12-14 → 12/14
const fmtDate = (ds) => { const [, m, d] = String(ds || '').split('-'); return m && d ? `${Number(m)}/${Number(d)}` : ''; };

export function renderSms(template, booking, settings) {
  const svc = String(booking.service_name || '').replace(/^🎁\s*/, '');
  // Салоны утас оруулаагүй бол {salon_phone}-тэй өгүүлбэрийг бүхэлд нь хасна ("Лавлах:" гэж хоосон үлдэхгүй)
  const tpl = settings.salon_phone ? String(template || '')
    : String(template || '').replace(/[^.!?]*\{salon_phone\}[^.!?]*[.!?]?/g, '');
  const text = tpl
    .replace(/\{date\}/g, fmtDate(booking.booking_date))
    .replace(/\{time\}/g, String(booking.booking_time || '').slice(0, 5))
    .replace(/\{service\}/g, svc)
    .replace(/\{artist\}/g, booking.artist_name || '')
    .replace(/\{name\}/g, booking.customer_name && booking.customer_name !== booking.customer_phone ? booking.customer_name : '')
    .replace(/\{salon_phone\}/g, settings.salon_phone || '')
    .replace(/[^\S\n]+/g, ' ').trim();
  // Emoji болон SMS-д ордоггүй тэмдэгтийг хасна
  const clean = text.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}️]/gu, '');
  return settings.latin ? toLatin(clean) : clean;
}
