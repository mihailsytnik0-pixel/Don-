import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const STORAGE_DIR = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.join(ROOT_DIR, 'storage');

export const BUILDINGS = [
  {
    id: 3,
    name: 'Корпус 2.2',
    shortName: 'Корпус 2.2',
    from: 398,
    to: 614,
    startFloor: 3,
    perFloor: 13,
  },
];

export function getApartmentFloor(building, aptNumber) {
  if (!building) return 1;
  const from = Number(building.from) || 398;
  const startFloor = Number(building.startFloor) || (from === 398 ? 3 : 1);
  const perFloor = Number(building.perFloor) || 13;
  const idx = Math.max(0, Number(aptNumber) - from);
  return startFloor + Math.floor(idx / perFloor);
}

export const APARTMENT_STATUSES = [
  { id: 'not_started', label: 'Не начато' },
  { id: 'in_progress', label: 'В работе' },
  { id: 'issues', label: 'Есть замечания' },
  { id: 'done', label: 'Готово' },
];

export const SPECIAL_FLAGS = [
  { id: 'door_defect', label: 'Дефект двери' },
  { id: 'no_window', label: 'Отсутствие окна' },
  { id: 'foreign_storage', label: 'Чужой склад' },
  { id: 'no_key', label: 'Нет ключа' },
];

export const APARTMENT_DEFECTS = [
  { id: 'open_no_key', label: 'Открыта, нет ключа' },
  { id: 'closed_no_key', label: 'Закрыта, нет ключа' },
  { id: 'glass_defect', label: 'Дефект стекла' },
  { id: 'no_radiator', label: 'Отсутствие батареи' },
  { id: 'no_balcony', label: 'Отсутствие балкона' },
  { id: 'no_drip', label: 'Отсутствие отлива' },
  { id: 'not_cleaned', label: 'Не убрано' },
  { id: 'ready_to_show', label: 'Готова к показу' },
];

export const PHOTO_TAGS = [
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

export const ROOM_OPTIONS = [
  'Общее',
  'Прихожая',
  'Кухня',
  'Комната 1',
  'Комната 2',
  'Санузел',
  'Балкон',
];

export function getBuilding(buildingId) {
  const id = Number(buildingId);
  return BUILDINGS.find((b) => b.id === id) || null;
}

export function isValidApartment(buildingId, aptNumber) {
  const b = getBuilding(buildingId);
  if (!b) return false;
  const num = Number(aptNumber);
  return Number.isInteger(num) && num >= b.from && num <= b.to;
}
