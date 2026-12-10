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

export const COLOR_HIGHLIGHTS = {
  red: {
    id: 'red',
    label: 'Красный',
    dot: 'bg-red-500',
    ring: 'ring-2 ring-red-500 border-red-400',
    cardClass: 'border-red-400 bg-red-50/80 ring-1 ring-red-300',
    rowClass: 'bg-red-50/75 hover:bg-red-100/70',
    chessClass: 'bg-red-100 hover:bg-red-200 border-red-500 text-red-950 ring-1 ring-red-400',
    badgeClass: 'bg-red-100 text-red-800 border-red-300',
    activeBtn: 'bg-red-600 text-white border-red-600 shadow-xs',
    filterBtn: 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100',
  },
  orange: {
    id: 'orange',
    label: 'Оранжевый',
    dot: 'bg-orange-500',
    ring: 'ring-2 ring-orange-500 border-orange-400',
    cardClass: 'border-orange-400 bg-orange-50/80 ring-1 ring-orange-300',
    rowClass: 'bg-orange-50/75 hover:bg-orange-100/70',
    chessClass: 'bg-orange-100 hover:bg-orange-200 border-orange-500 text-orange-950 ring-1 ring-orange-400',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
    activeBtn: 'bg-orange-500 text-white border-orange-500 shadow-xs',
    filterBtn: 'border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100',
  },
  green: {
    id: 'green',
    label: 'Зелёный',
    dot: 'bg-emerald-500',
    ring: 'ring-2 ring-emerald-500 border-emerald-400',
    cardClass: 'border-emerald-400 bg-emerald-50/80 ring-1 ring-emerald-300',
    rowClass: 'bg-emerald-50/75 hover:bg-emerald-100/70',
    chessClass: 'bg-emerald-100 hover:bg-emerald-200 border-emerald-500 text-emerald-950 ring-1 ring-emerald-400',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    activeBtn: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    filterBtn: 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
  },
};

export const COLOR_HIGHLIGHT_LIST = [
  COLOR_HIGHLIGHTS.red,
  COLOR_HIGHLIGHTS.orange,
  COLOR_HIGHLIGHTS.green,
];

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

export const APARTMENT_DEFECTS = [
  {
    id: 'open_no_key',
    label: 'Открыта, нет ключа',
    short: 'Откр. без ключа',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    activeBtn: 'bg-amber-600 text-white border-amber-600 shadow-xs',
  },
  {
    id: 'closed_no_key',
    label: 'Закрыта, нет ключа',
    short: 'Закр. без ключа',
    badgeClass: 'bg-slate-800 text-white border-slate-800',
    activeBtn: 'bg-slate-900 text-white border-slate-900 shadow-xs',
  },
  {
    id: 'glass_defect',
    label: 'Дефект стекла',
    short: 'Дефект стекла',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    activeBtn: 'bg-rose-600 text-white border-rose-600 shadow-xs',
  },
  {
    id: 'no_radiator',
    label: 'Отсутствие батареи',
    short: 'Нет батареи',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    activeBtn: 'bg-orange-600 text-white border-orange-600 shadow-xs',
  },
  {
    id: 'no_balcony',
    label: 'Отсутствие балкона',
    short: 'Нет балкона',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    activeBtn: 'bg-purple-600 text-white border-purple-600 shadow-xs',
  },
  {
    id: 'no_drip',
    label: 'Отсутствие отлива',
    short: 'Нет отлива',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    activeBtn: 'bg-sky-600 text-white border-sky-600 shadow-xs',
  },
  {
    id: 'not_cleaned',
    label: 'Не убрано',
    short: 'Не убрано',
    badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-300',
    activeBtn: 'bg-yellow-600 text-white border-yellow-600 shadow-xs',
  },
  {
    id: 'ready_to_show',
    label: 'Готова к показу',
    short: 'Готова к показу',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    activeBtn: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
  },
];

export function getDefectLabel(id) {
  return APARTMENT_DEFECTS.find((d) => d.id === id)?.label || id;
}

export const DOOR_DEFECT_DETAILS = [
  'Замок / личинка',
  'Перекос коробки',
  'Царапина полотна',
  'Нет доводчика',
  'Сломана ручка',
  'Нет уплотнителя',
  'Порог / наличник',
];

export const WINDOW_DETAILS = [
  'Отсутствует створка',
  'Разбит стеклопакет',
  'Нет фурнитуры / ручки',
  'Продувание',
  'Повреждена рама',
  'Откос / подоконник',
];

export const STORAGE_MATERIALS = [
  'Плитка / керамогранит',
  'Гипсокартон / профиль',
  'Сухие смеси / мешки',
  'Инструмент / леса',
  'Сантехника / трубы',
  'Двери / окна',
  'Личные вещи / мусор',
];

export const USER_ROLES = [
  { id: 'admin', label: 'Администратор', desc: 'Полный доступ ко всем функциям и удалению' },
  { id: 'inspector', label: 'Инспектор', desc: 'Осмотр, загрузка фото, отметки и экспорт' },
  { id: 'contractor', label: 'Подрядчик', desc: 'Добавление фото «Стало» и комментариев' },
  { id: 'viewer', label: 'Заказчик (только просмотр)', desc: 'Просмотр и выгрузка отчётов без правок' },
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
  companyName: '',
  contractNumber: '',
  companyLogo: '',
  inspectorName: '',
  userRole: 'admin',
  ownerKey: '',
  strictOwnerLink: false,
  lastSeenChangeTs: '',
  autoCompress: true,
  autoWatermark: false,
  darkMode: false,
  gloveMode: false,
  customerDemoMode: false,
  softDeleteMode: true,
  structuredFilenames: true,
  pdfCols: 2,
  perFloor: 13,
  readOnlyMode: false,
  pinCode: '',
  apiBaseUrl: '',
  cloudConfig: {
    provider: 'none', // none | webdav | webhook
    endpoint: '',
    token: '',
  },
  backupReminderHours: 8,
  lastBackupAt: '',
  customTags: DEFAULT_TAGS,
  quickCaptions: DEFAULT_QUICK_CAPTIONS,
  checklistItems: DEFAULT_CHECKLIST_ITEMS,
};

const SETTINGS_KEY = 'don_app_settings_v2';
const RECENT_KEY = 'don_recent_apts_v1';
const LOG_KEY = 'don_activity_log_v1';
const DEVICE_KEY = 'don_device_id_v1';
const FLAG_HISTORY_KEY = 'don_flag_history_v1';
const ACCESS_SESSION_KEY = 'don_access_session_v1';

export function generateOwnerKey() {
  const bytes = new Uint8Array(8);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = `dev-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'dev-local';
  }
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      const fresh = { ...DEFAULT_SETTINGS, ownerKey: generateOwnerKey() };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(fresh));
      return fresh;
    }
    const parsed = JSON.parse(raw);
    const ownerKey = parsed.ownerKey || generateOwnerKey();
    const merged = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      ownerKey,
      cloudConfig: {
        ...DEFAULT_SETTINGS.cloudConfig,
        ...(parsed.cloudConfig || {}),
      },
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
    if (!parsed.ownerKey) {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS, ownerKey: generateOwnerKey() };
  }
}

export function saveSettings(next) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

export function resolveAccessState(settings) {
  const hash = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
  const params = new URLSearchParams(hash);
  const accessParam = params.get('access');
  const keyParam = params.get('k');
  const flagParam = params.get('flag') || '';
  const srvParam = params.get('srv') || '';
  const demoParam = params.get('demo') === '1';

  if (srvParam && settings && srvParam !== settings.apiBaseUrl) {
    saveSettings({ ...settings, apiBaseUrl: srvParam });
  }

  let savedSession = null;
  try {
    const raw = sessionStorage.getItem(ACCESS_SESSION_KEY);
    if (raw) savedSession = JSON.parse(raw);
  } catch {
    // ignore
  }

  if (accessParam === 'viewer' || accessParam === 'customer') {
    const state = {
      accessMode: 'viewer',
      contractorFilter: { flag: flagParam },
      customerDemo: demoParam,
    };
    try {
      sessionStorage.setItem(ACCESS_SESSION_KEY, JSON.stringify(state));
    } catch { /* ignore */ }
    return state;
  }

  if (accessParam === 'contractor') {
    const state = {
      accessMode: 'contractor',
      contractorFilter: { flag: flagParam },
      customerDemo: false,
    };
    try {
      sessionStorage.setItem(ACCESS_SESSION_KEY, JSON.stringify(state));
    } catch { /* ignore */ }
    return state;
  }

  if (accessParam === 'owner') {
    if (!settings?.ownerKey || keyParam === settings.ownerKey || !settings.strictOwnerLink) {
      const nextSettings = keyParam && !settings?.ownerKey
        ? { ...settings, ownerKey: keyParam }
        : settings;
      if (keyParam && settings && keyParam !== settings.ownerKey && !settings.strictOwnerLink) {
        saveSettings({ ...settings, ownerKey: keyParam });
      }
      const state = {
        accessMode: 'owner',
        contractorFilter: { flag: '' },
        customerDemo: false,
        ownerKey: nextSettings?.ownerKey,
      };
      try {
        sessionStorage.setItem(ACCESS_SESSION_KEY, JSON.stringify(state));
      } catch { /* ignore */ }
      return state;
    }
    return { accessMode: 'contractor', contractorFilter: { flag: '' }, customerDemo: false };
  }

  if (savedSession?.accessMode) {
    return savedSession;
  }

  if (settings?.strictOwnerLink) {
    return { accessMode: 'contractor', contractorFilter: { flag: '' }, customerDemo: false };
  }

  return { accessMode: 'owner', contractorFilter: { flag: '' }, customerDemo: false };
}

export function getPermissions(settings, accessState = null) {
  const acc = accessState || resolveAccessState(settings);
  if (acc.accessMode === 'viewer') {
    return {
      role: 'viewer',
      readOnly: true,
      isContractor: false,
      isViewer: true,
      isOwner: false,
      canTrackChanges: false,
      canManageLinks: false,
      canOpenSettings: false,
      canEditMeta: false,
      canUploadAny: false,
      canUploadAfter: false,
      canComment: false,
      canDelete: false,
      canWipe: false,
    };
  }
  if (acc.accessMode === 'contractor') {
    return {
      role: 'contractor',
      readOnly: false,
      isContractor: true,
      isViewer: false,
      isOwner: false,
      canTrackChanges: false,
      canManageLinks: false,
      canOpenSettings: false,
      canEditMeta: false,
      canUploadAny: false,
      canUploadAfter: true,
      canComment: true,
      canDelete: false,
      canWipe: false,
    };
  }
  const role = settings?.userRole || 'admin';
  const readOnly = Boolean(settings?.readOnlyMode) || role === 'viewer';
  const isContractor = !readOnly && role === 'contractor';
  const isViewer = readOnly || role === 'viewer';
  const isOwner = !readOnly && role === 'admin';
  return {
    role,
    readOnly,
    isContractor,
    isViewer,
    isOwner,
    canTrackChanges: isOwner,
    canManageLinks: isOwner,
    canOpenSettings: !isContractor && !acc.accessMode?.startsWith('viewer'),
    canEditMeta: !readOnly && !isContractor,
    canUploadAny: !readOnly && !isContractor,
    canUploadAfter: !readOnly,
    canComment: !readOnly,
    canDelete: !readOnly && !isContractor,
    canWipe: !readOnly && role === 'admin',
  };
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
      role: settings.userRole || 'admin',
      deviceId: getDeviceId(),
      ts: new Date().toISOString(),
    });
    localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(0, 300)));
  } catch {
    // ignore quota errors
  }
}

export function clearActivityLog() {
  localStorage.removeItem(LOG_KEY);
}

export function loadFlagHistory() {
  try {
    const raw = localStorage.getItem(FLAG_HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function recordFlagSnapshot(buildings = []) {
  try {
    if (!buildings.length) return;
    const today = new Date().toISOString().slice(0, 10);
    const totals = { door_defect: 0, no_window: 0, foreign_storage: 0, no_key: 0, done: 0, issues: 0 };
    for (const b of buildings) {
      const fc = b.stats?.flagCounts || {};
      const sc = b.stats?.statusCounts || {};
      totals.door_defect += fc.door_defect || 0;
      totals.no_window += fc.no_window || 0;
      totals.foreign_storage += fc.foreign_storage || 0;
      totals.no_key += fc.no_key || 0;
      totals.done += sc.done || 0;
      totals.issues += sc.issues || 0;
    }
    const list = loadFlagHistory().filter((x) => x.date !== today);
    list.push({ date: today, ...totals });
    list.sort((a, b) => (a.date < b.date ? -1 : 1));
    localStorage.setItem(FLAG_HISTORY_KEY, JSON.stringify(list.slice(-30)));
  } catch {
    // ignore
  }
}

const CAPTION_SYNONYMS = [
  [/\bдв\.?/gi, 'дверь'],
  [/\bзам\.?/gi, 'замок'],
  [/\bстп\.?/gi, 'стеклопакет'],
  [/\bотк\.?/gi, 'откос'],
  [/\bпод\.?/gi, 'подоконник'],
  [/\bэл\.?/gi, 'электрика'],
  [/\bсч\.?/gi, 'счётчик'],
  [/\bкв\.?/gi, 'квартира'],
  [/\bцар\.?/gi, 'царапина'],
  [/\bтрещ\.?/gi, 'трещина'],
  [/\bотсут\.?/gi, 'отсутствует'],
];

export function normalizeCaptionText(text = '') {
  let out = String(text || '').trim();
  for (const [regex, replacement] of CAPTION_SYNONYMS) {
    out = out.replace(regex, replacement);
  }
  out = out.replace(/\s+/g, ' ');
  if (out.length > 0) {
    out = out.charAt(0).toUpperCase() + out.slice(1);
  }
  return out;
}

export function suggestFromCaption(text = '') {
  const t = String(text || '').toLowerCase();
  const flags = [];
  let tag = null;
  if (/двер|замок|ручк|личинк|доводчик|коробк|полотно/.test(t)) {
    flags.push('door_defect');
    tag = 'Дефект двери';
  }
  if (/окн|створк|стеклопакет|откос|подокон|рама|фурнитур/.test(t)) {
    if (/нет\s*окн|отсут|разбит/.test(t)) flags.push('no_window');
    if (!tag) tag = /отсут/.test(t) ? 'Отсутствие окна' : 'Окна / Двери';
  }
  if (/склад|плитк|гипсокартон|смес|материал|мешк|чуж/.test(t)) {
    flags.push('foreign_storage');
    if (!tag) tag = 'Чужой склад';
  }
  if (/ключ|закрыт|не\s*открыть|заперт/.test(t)) {
    flags.push('no_key');
    if (!tag) tag = 'Нет ключа';
  }
  if (!tag && /счётчик|счетчик|гвс|хвс|водомер/.test(t)) tag = 'Счётчики / Узлы';
  if (!tag && /щит|розет|выключ|кабел|провод/.test(t)) tag = 'Электрика';
  if (!tag && /унитаз|раковин|труб|стояк|теч|кран/.test(t)) tag = 'Сантехника';
  if (!tag && /устранен|исправлен|готово/.test(t)) tag = 'Устранено';
  return { flags, tag };
}

export function sanitizeFilenamePart(str) {
  if (!str) return '';
  return String(str)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 50);
}

export function buildStructuredFileName({
  buildingId,
  aptNumber,
  index = 0,
  tag = '',
  caption = '',
  createdAt = null,
  ext = '.jpg',
}) {
  const num = String(index + 1).padStart(2, '0');
  const aptStr = String(aptNumber).padStart(3, '0');
  const tagPart = sanitizeFilenamePart(tag || 'Фото');
  const capPart = sanitizeFilenamePart(caption);
  const datePart = (createdAt ? new Date(createdAt) : new Date())
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '');
  const desc = capPart ? `${tagPart}_${capPart}` : tagPart;
  return `К${buildingId}_Кв${aptStr}_${num}_${desc}_${datePart}${ext}`;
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

export function getApartmentFloor(building, aptNumber) {
  const from = Number(building?.from) || 398;
  const startFloor = Number(building?.startFloor) || (from === 398 ? 3 : 1);
  const perFloor = Number(building?.perFloor) || 13;
  const idx = Math.max(0, Number(aptNumber) - from);
  return startFloor + Math.floor(idx / perFloor);
}

export function getBuildingFloors(building) {
  if (!building) return [];
  const map = new Map();
  for (let apt = Number(building.from); apt <= Number(building.to); apt++) {
    const fl = getApartmentFloor(building, apt);
    if (!map.has(fl)) map.set(fl, []);
    map.get(fl).push(apt);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([floorNum, aptNumbers]) => ({
      floorNum,
      count: aptNumbers.length,
      from: aptNumbers[0],
      to: aptNumbers[aptNumbers.length - 1],
    }));
}

