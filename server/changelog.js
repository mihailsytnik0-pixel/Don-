import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { STORAGE_DIR, getBuilding } from './config.js';

const OWNER_CONFIG_PATH = path.join(STORAGE_DIR, 'owner_config.json');
const CHANGELOG_PATH = path.join(STORAGE_DIR, 'changelog.json');

let writeChain = Promise.resolve();

function enqueueLog(fn) {
  const next = writeChain.then(fn, fn);
  writeChain = next;
  return next;
}

export async function getOrCreateOwnerConfig() {
  await fsp.mkdir(STORAGE_DIR, { recursive: true });
  try {
    const raw = await fsp.readFile(OWNER_CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed?.ownerKey) return parsed;
  } catch {
    // create below
  }
  const cfg = {
    ownerKey: crypto.randomBytes(12).toString('hex'),
    claimed: false,
    createdAt: new Date().toISOString(),
  };
  await fsp.writeFile(OWNER_CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
  return cfg;
}

export async function setOwnerKey(newKey) {
  const clean = String(newKey || '').trim();
  if (clean.length < 4) throw new Error('Ключ владельца должен быть минимум 4 символа');
  const cfg = { ownerKey: clean, claimed: true, updatedAt: new Date().toISOString() };
  await fsp.mkdir(STORAGE_DIR, { recursive: true });
  await fsp.writeFile(OWNER_CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
  return cfg;
}

export async function verifyOwnerKey(candidate) {
  const cfg = await getOrCreateOwnerConfig();
  if (!candidate) return false;
  return candidate === cfg.ownerKey;
}

export async function readChangeLog() {
  try {
    const raw = await fsp.readFile(CHANGELOG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function appendChangeEvents(events) {
  if (!events || events.length === 0) return;
  return enqueueLog(async () => {
    await fsp.mkdir(STORAGE_DIR, { recursive: true });
    const list = await readChangeLog();
    for (const ev of events) {
      const b = ev.buildingId ? getBuilding(ev.buildingId) : null;
      list.unshift({
        id: `chg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        ts: new Date().toISOString(),
        actor: ev.actor || 'Пользователь',
        role: ev.role || 'admin',
        deviceId: ev.deviceId || 'server',
        buildingId: ev.buildingId ? Number(ev.buildingId) : null,
        buildingName: ev.buildingName || b?.name || '',
        apartmentNumber: ev.apartmentNumber ? Number(ev.apartmentNumber) : null,
        category: ev.category || 'meta', // meta | photo | status | flag | comment | delete
        action: ev.action || 'Изменение',
        field: ev.field || '',
        oldValue: ev.oldValue ?? '',
        newValue: ev.newValue ?? '',
      });
    }
    const trimmed = list.slice(0, 5000);
    const tmp = `${CHANGELOG_PATH}.${crypto.randomUUID()}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(trimmed, null, 2), 'utf8');
    await fsp.rename(tmp, CHANGELOG_PATH);
  });
}

export async function clearChangeLog() {
  return enqueueLog(async () => {
    await fsp.mkdir(STORAGE_DIR, { recursive: true });
    await fsp.writeFile(CHANGELOG_PATH, '[]', 'utf8');
  });
}
