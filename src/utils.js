export const STATUS_CONFIG = {
  not_started: {
    label: 'Не начато',
    bg: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
    cellBg: 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700',
  },
  in_progress: {
    label: 'В работе',
    bg: 'bg-blue-50 text-blue-700 border-blue-200',
    dot: 'bg-blue-500',
    cellBg: 'bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-800',
  },
  issues: {
    label: 'Есть замечания',
    bg: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    cellBg: 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900',
  },
  done: {
    label: 'Готово',
    bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
    cellBg: 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800',
  },
};

export const SPECIAL_FLAGS = [
  {
    id: 'door_defect',
    label: 'Дефект двери',
    short: 'Дверь',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    activeBtn: 'bg-rose-600 text-white border-rose-600 shadow-xs',
  },
  {
    id: 'no_window',
    label: 'Отсутствие окна',
    short: 'Окно',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    activeBtn: 'bg-orange-600 text-white border-orange-600 shadow-xs',
  },
  {
    id: 'foreign_storage',
    label: 'Чужой склад',
    short: 'Склад',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    activeBtn: 'bg-purple-600 text-white border-purple-600 shadow-xs',
  },
  {
    id: 'no_key',
    label: 'Нет ключа',
    short: 'Ключ',
    badgeClass: 'bg-slate-800 text-white border-slate-800',
    activeBtn: 'bg-slate-900 text-white border-slate-900 shadow-xs',
  },
];

export const ROOM_OPTIONS = [
  'Общее',
  'Прихожая',
  'Кухня',
  'Комната 1',
  'Комната 2',
  'Санузел',
  'Балкон',
];

export const DEFAULT_TAGS = [
  'Общий вид',
  'Черновые работы',
  'Электрика',
  'Сантехника',
  'Отделка',
  'Окна / Двери',
  'Счётчики / Узлы',
  'Дефект двери',
  'Отсутствие окна',
  'Чужой склад',
  'Нет ключа',
  'Замечание',
  'Устранено',
];

export const DEFAULT_QUICK_CAPTIONS = [
  'Дефект двери',
  'Отсутствие окна',
  'Чужой склад',
  'Нет ключа',
  'Щиток собран',
  'Счётчики ГВС/ХВС',
  'Окна проверены',
  'Замечание устранено',
];

export const DEFAULT_CHECKLIST_ITEMS = [
  { id: 'door', label: 'Входная дверь' },
  { id: 'windows', label: 'Окна и откосы' },
  { id: 'electric', label: 'Электрика / Щиток' },
  { id: 'plumbing', label: 'Сантехника' },
  { id: 'meters', label: 'Счётчики' },
];

export const DEFAULT_SETTINGS = {
  projectTitle: 'Фотоотчётность по квартирам',
  inspectorName: '',
  autoCompress: true,
  autoWatermark: false,
  pdfCols: 2,
  perFloor: 8,
  readOnlyMode: false,
  pinCode: '',
  apiBaseUrl: '',
  customTags: DEFAULT_TAGS,
  quickCaptions: DEFAULT_QUICK_CAPTIONS,
  checklistItems: DEFAULT_CHECKLIST_ITEMS,
};

const SETTINGS_KEY = 'don_app_settings_v2';
const RECENT_KEY = 'don_recent_apts_v1';
const LOG_KEY = 'don_activity_log_v1';

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      customTags:
        Array.isArray(parsed.customTags) && parsed.customTags.length > 0
          ? parsed.customTags
          : DEFAULT_TAGS,
      quickCaptions:
        Array.isArray(parsed.quickCaptions) && parsed.quickCaptions.length > 0
          ? parsed.quickCaptions
          : DEFAULT_QUICK_CAPTIONS,
      checklistItems:
        Array.isArray(parsed.checklistItems) && parsed.checklistItems.length > 0
          ? parsed.checklistItems
          : DEFAULT_CHECKLIST_ITEMS,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(next) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

export function loadRecentApartments() {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function pushRecentApartment(buildingId, buildingName, apartmentNumber) {
  const list = loadRecentApartments().filter(
    (x) => !(x.buildingId === buildingId && x.apartmentNumber === apartmentNumber)
  );
  list.unshift({
    buildingId,
    buildingName,
    apartmentNumber,
    ts: new Date().toISOString(),
  });
  const trimmed = list.slice(0, 8);
  localStorage.setItem(RECENT_KEY, JSON.stringify(trimmed));
  return trimmed;
}

export function loadActivityLog() {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function addActivityLog(action, detail = '') {
  try {
    const settings = loadSettings();
    const list = loadActivityLog();
    list.unshift({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      action,
      detail,
      actor: settings.inspectorName || 'Пользователь',
      ts: new Date().toISOString(),
    });
    localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    // ignore quota errors
  }
}

export function clearActivityLog() {
  localStorage.removeItem(LOG_KEY);
}

export function formatBytes(bytes) {
  if (!bytes) return '0 Б';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function pluralizePhotos(n) {
  return `${n} фото`;
}

export function pluralizeApartments(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} квартира`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} квартиры`;
  return `${n} квартир`;
}
