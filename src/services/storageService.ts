import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppSettings, BrandPreset, SavedGame, VideoProject } from '../types/chess';

interface ZigraxDB extends DBSchema {
  projects: {
    key: string;
    value: VideoProject;
    indexes: { 'by-updated': number };
  };
  games: {
    key: string;
    value: SavedGame;
    indexes: { 'by-updated': number };
  };
  settings: {
    key: string;
    value: AppSettings;
  };
  brandPresets: {
    key: string;
    value: BrandPreset;
    indexes: { 'by-created': number };
  };
}

const DB_NAME = 'zigrax_studio_db';
const DB_VERSION = 2;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  language: 'en',
  defaultResolution: '720p',
  defaultAspectRatio: '16:9',
  defaultBoardTheme: 'obsidian_gold',
  defaultPieceTheme: 'classic_staunton',
  stockfishDepth: 12,
  stockfishMultiPv: 3,
  encoderPreference: 'auto',
  hapticsEnabled: true,
};

let dbPromise: Promise<IDBPDatabase<ZigraxDB>> | null = null;

function getDb(): Promise<IDBPDatabase<ZigraxDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ZigraxDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
          projectStore.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('games')) {
          const gameStore = db.createObjectStore('games', { keyPath: 'id' });
          gameStore.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('brandPresets')) {
          const bpStore = db.createObjectStore('brandPresets', { keyPath: 'id' });
          bpStore.createIndex('by-created', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllProjects(): Promise<VideoProject[]> {
  const db = await getDb();
  const list = await db.getAll('projects');
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(project: VideoProject): Promise<void> {
  const db = await getDb();
  await db.put('projects', project);
}

export async function renameProject(id: string, newName: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get('projects', id);
  if (!existing) return;
  existing.name = newName.trim() || existing.name;
  existing.updatedAt = Date.now();
  await db.put('projects', existing);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('projects', id);
}

export async function getAllSavedGames(): Promise<SavedGame[]> {
  const db = await getDb();
  const list = await db.getAll('games');
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveGameToLibrary(game: SavedGame): Promise<void> {
  const db = await getDb();
  await db.put('games', game);
}

export async function deleteSavedGame(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('games', id);
}

export async function loadAppSettings(): Promise<AppSettings> {
  try {
    const db = await getDb();
    const saved = await db.get('settings', 'app_settings');
    if (saved) {
      return { ...DEFAULT_APP_SETTINGS, ...saved };
    }
  } catch {
    // ignore fallback
  }
  return { ...DEFAULT_APP_SETTINGS };
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', settings, 'app_settings');
}

export async function clearAllStudioData(): Promise<void> {
  const db = await getDb();
  await db.clear('projects');
  await db.clear('games');
}

export async function getAllBrandPresets(): Promise<BrandPreset[]> {
  const db = await getDb();
  const list = await db.getAll('brandPresets');
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveBrandPreset(preset: BrandPreset): Promise<void> {
  const db = await getDb();
  await db.put('brandPresets', preset);
}

export async function deleteBrandPreset(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('brandPresets', id);
}

