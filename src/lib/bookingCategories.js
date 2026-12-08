// Захиалгын цонхны "Үйлчилгээ сонгох" хэсгийн ангиллууд (табууд).
// Админ "Үйлчилгээний ангилал" хэсгээс тохируулна — site_settings.booking_categories (JSON) -д хадгална.
// Нэг үйлчилгээ олон ангилалд байж болно (жишээ нь "Вакс" ба "Хямдартай үйлчилгээ").
//
// Бүтэц: [{ id, name, type: 'services' | 'packages', service_ids: number[] }]
//   type 'packages' → тухайн таб дээр багцууд харагдана (service_ids хэрэглэгдэхгүй)

export const CATEGORIES_KEY = 'booking_categories';

// Тохиргоо хадгалагдаагүй үед: "Үйлчилгээ" таб бүх үйлчилгээг агуулна, бусад нь хоосон
export const defaultCategories = (allServiceIds = []) => [
  { id: 'svc',      name: 'Үйлчилгээ',             type: 'services', service_ids: [...allServiceIds] },
  { id: 'lash',     name: 'Сормуус суулгалт',      type: 'services', service_ids: [] },
  { id: 'lami',     name: 'Хөмсөг сормуусны хими', type: 'services', service_ids: [] },
  { id: 'wax',      name: 'Вакс',                  type: 'services', service_ids: [] },
  { id: 'pkg',      name: 'Багц',                  type: 'packages', service_ids: [] },
  { id: 'discount', name: 'Хямдартай үйлчилгээ',   type: 'services', service_ids: [] },
];

// site_settings-ийн утгыг уншина; алдаатай/хоосон бол default буцаана
export const parseCategories = (raw, allServiceIds = []) => {
  if (!raw) return defaultCategories(allServiceIds);
  try {
    const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(list) || list.length === 0) return defaultCategories(allServiceIds);
    return list
      .filter(c => c && c.id && c.name)
      .map(c => ({
        id: String(c.id),
        name: String(c.name),
        type: c.type === 'packages' ? 'packages' : 'services',
        service_ids: Array.isArray(c.service_ids) ? c.service_ids.map(Number) : [],
      }));
  } catch {
    return defaultCategories(allServiceIds);
  }
};
