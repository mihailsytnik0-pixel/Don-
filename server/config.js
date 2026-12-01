import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const STORAGE_DIR = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.join(ROOT_DIR, 'storage');

export const BUILDINGS = [
  { id: 1, name: 'Корпус 1', shortName: '1 корпус', from: 1, to: 224 },
  { id: 2, name: 'Корпус 2', shortName: '2 корпус', from: 225, to: 397 },
  { id: 3, name: 'Корпус 3', shortName: '3 корпус', from: 398, to: 614 },
];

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
