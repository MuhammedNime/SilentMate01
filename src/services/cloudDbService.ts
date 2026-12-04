import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { parsePgnOrFen } from './chessService';
import type {
  CloudUserProfile,
  DiscoveredGameResult,
  GameEraType,
  GameSourceType,
  ParsedGame,
  PlayerWatchlistItem,
  SavedGame,
  SyncedPlayerProfile,
} from '../types/chess';

function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 120);
  return cleaned.length >= 1 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' ? val : parseInt(String(val || ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function parseYearFromDate(dateStr?: string): number {
  if (!dateStr) return new Date().getFullYear();
  const match = dateStr.match(/(\d{4})/);
  if (!match) return new Date().getFullYear();
  return clampInt(parseInt(match[1], 10), 1400, 2100, new Date().getFullYear());
}

function sanitizeTags(list: string[], maxItems = 10, maxLen = 64): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const clean = raw.trim().slice(0, maxLen);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export async function ensureUserProfile(
  user: User,
  autoSyncOnBoot = true
): Promise<CloudUserProfile> {
  const uid = sanitizeId(user.uid, 'user');
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const displayName = clampStr(user.displayName || data.displayName || 'Chess Creator', 120) || 'Chess Creator';
      const photoURL = clampStr(user.photoURL || data.photoURL || '', 500);
      await updateDoc(ref, {
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
      return {
        uid,
        email: clampStr(data.email || user.email || '', 200),
        displayName,
        photoURL: photoURL || undefined,
        autoSyncOnBoot: Boolean(data.autoSyncOnBoot),
        lastSyncAt:
          data.lastSyncAt instanceof Timestamp ? data.lastSyncAt.toMillis() : undefined,
      };
    }

    const email = clampStr(user.email || '', 200);
    const displayName = clampStr(user.displayName || email.split('@')[0] || 'Chess Creator', 120) || 'Chess Creator';
    const photoURL = clampStr(user.photoURL || '', 500);

    await setDoc(ref, {
      uid,
      email,
      displayName,
      ...(photoURL ? { photoURL } : {}),
      autoSyncOnBoot,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid,
      email,
      displayName,
      photoURL: photoURL || undefined,
      autoSyncOnBoot,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserSyncSettings(
  uid: string,
  patch: { autoSyncOnBoot?: boolean; markSyncedNow?: boolean; displayName?: string; photoURL?: string }
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}`;
  try {
    const ref = doc(db, 'users', safeUid);
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.autoSyncOnBoot !== undefined) payload.autoSyncOnBoot = Boolean(patch.autoSyncOnBoot);
    if (patch.markSyncedNow) payload.lastSyncAt = serverTimestamp();
    if (patch.displayName) payload.displayName = clampStr(patch.displayName, 120);
    if (patch.photoURL !== undefined) payload.photoURL = clampStr(patch.photoURL, 500);
    await updateDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveGameToCloud(
  uid: string,
  game: ParsedGame,
  meta?: {
    source?: GameSourceType;
    era?: GameEraType;
    tags?: string[];
    externalUrl?: string;
  }
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const gameId = sanitizeId(game.id, 'game');
  const path = `users/${safeUid}/savedGames/${gameId}`;

  const white = clampStr(game.headers.White || 'White', 100) || 'White';
  const black = clampStr(game.headers.Black || 'Black', 100) || 'Black';
  const whiteElo = clampInt(game.headers.WhiteElo, 0, 4000, 0);
  const blackElo = clampInt(game.headers.BlackElo, 0, 4000, 0);
  const ratedCount = (whiteElo > 0 ? 1 : 0) + (blackElo > 0 ? 1 : 0);
  const avgElo = ratedCount > 0 ? Math.round((whiteElo + blackElo) / ratedCount) : 0;

  const year = parseYearFromDate(game.headers.Date);
  const era: GameEraType = meta?.era || (year >= 2015 ? 'modern' : 'classic');
  const source: GameSourceType = meta?.source || 'manual';

  const resultCandidate = game.result;
  const result =
    resultCandidate === '1-0' ||
    resultCandidate === '0-1' ||
    resultCandidate === '1/2-1/2' ||
    resultCandidate === '*'
      ? resultCandidate
      : '*';

  const searchTokens = sanitizeTags([
    white.toLowerCase(),
    black.toLowerCase(),
    game.eco.toLowerCase(),
    game.openingName.toLowerCase(),
    String(year),
    era,
    source,
  ]);

  const tags = sanitizeTags([
    ...(meta?.tags || []),
    game.eco,
    result,
    era,
    avgElo >= 2700 ? 'SuperGM' : avgElo >= 2500 ? 'GM' : '',
  ]);

  const pgnTrimmed = game.pgn.slice(0, 40000);
  if (!pgnTrimmed) return;

  try {
    const ref = doc(db, 'users', safeUid, 'savedGames', gameId);
    const existingSnap = await getDoc(ref);
    const basePayload = {
      id: gameId,
      userId: safeUid,
      title: clampStr(game.title || `${white} vs ${black}`, 220) || `${white} vs ${black}`,
      white,
      black,
      whiteElo,
      blackElo,
      avgElo,
      event: clampStr(game.headers.Event || '', 160),
      date: clampStr(game.headers.Date || '', 32),
      year,
      result,
      eco: clampStr(game.eco || '', 16),
      opening: clampStr(game.openingName || '', 160),
      source,
      era,
      totalPlies: clampInt(game.totalPlies, 0, 1000, game.moves.length),
      pgn: pgnTrimmed,
      tags,
      searchTokens,
      ...(meta?.externalUrl ? { externalUrl: clampStr(meta.externalUrl, 300) } : {}),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      const { id: _i, userId: _u, ...updatable } = basePayload;
      await updateDoc(ref, updatable);
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveDiscoveredGameToCloud(
  uid: string,
  discovered: DiscoveredGameResult
): Promise<SavedGame | null> {
  const parsed = parsePgnOrFen(discovered.pgn);
  if (!parsed.game) return null;
  const game: ParsedGame = {
    ...parsed.game,
    id: sanitizeId(discovered.id, 'game'),
    title: discovered.title || parsed.game.title,
  };
  await saveGameToCloud(uid, game, {
    source: discovered.source,
    era: discovered.era,
    tags: discovered.tags,
    externalUrl: discovered.url,
  });
  return {
    id: game.id,
    title: game.title,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    game,
    tags: discovered.tags,
    whiteElo: discovered.whiteElo,
    blackElo: discovered.blackElo,
    avgElo: discovered.avgElo,
    year: discovered.year,
    source: discovered.source,
    era: discovered.era,
    externalUrl: discovered.url,
    syncedToCloud: true,
  };
}

export async function deleteCloudGame(uid: string, gameId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeGameId = sanitizeId(gameId, 'game');
  const path = `users/${safeUid}/savedGames/${safeGameId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'savedGames', safeGameId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeCloudGames(
  uid: string,
  onData: (games: SavedGame[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/savedGames`;
  const q = query(
    collection(db, 'users', safeUid, 'savedGames'),
    where('userId', '==', safeUid),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const results: SavedGame[] = [];
      for (const docSnap of snapshot.docs) {
        const d = docSnap.data();
        const pgn = typeof d.pgn === 'string' ? d.pgn : '';
        if (!pgn) continue;
        const parsed = parsePgnOrFen(pgn);
        if (!parsed.game) continue;

        const createdAt =
          d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
        const updatedAt =
          d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : Date.now();

        results.push({
          id: docSnap.id,
          title: typeof d.title === 'string' ? d.title : parsed.game.title,
          createdAt,
          updatedAt,
          game: {
            ...parsed.game,
            id: docSnap.id,
            title: typeof d.title === 'string' ? d.title : parsed.game.title,
          },
          tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
          whiteElo: typeof d.whiteElo === 'number' ? d.whiteElo : undefined,
          blackElo: typeof d.blackElo === 'number' ? d.blackElo : undefined,
          avgElo: typeof d.avgElo === 'number' ? d.avgElo : undefined,
          year: typeof d.year === 'number' ? d.year : undefined,
          source: d.source as GameSourceType | undefined,
          era: d.era as GameEraType | undefined,
          externalUrl: typeof d.externalUrl === 'string' ? d.externalUrl : undefined,
          syncedToCloud: true,
        });
      }
      onData(results);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
      }
    }
  );
}

export async function upsertWatchlistItem(
  uid: string,
  item: {
    platform: 'lichess' | 'chesscom';
    username: string;
    displayName?: string;
    latestRating?: number;
    avatarUrl?: string;
    autoSync?: boolean;
    markSyncedNow?: boolean;
  }
): Promise<PlayerWatchlistItem> {
  const safeUid = sanitizeId(uid, 'user');
  const cleanUser = item.username.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const watchId = sanitizeId(`${item.platform}_${cleanUser.toLowerCase()}`, 'watch');
  const path = `users/${safeUid}/watchlists/${watchId}`;
  const ref = doc(db, 'users', safeUid, 'watchlists', watchId);

  try {
    const snap = await getDoc(ref);
    const displayName = clampStr(item.displayName || cleanUser, 100) || cleanUser;
    const latestRating = clampInt(item.latestRating, 0, 4000, 0);
    const avatarUrl = clampStr(item.avatarUrl || '', 500);
    const autoSync = item.autoSync !== false;

    if (snap.exists()) {
      await updateDoc(ref, {
        displayName,
        latestRating,
        ...(avatarUrl ? { avatarUrl } : {}),
        autoSync,
        ...(item.markSyncedNow ? { lastSyncedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: watchId,
        userId: safeUid,
        platform: item.platform,
        username: cleanUser.slice(0, 60),
        displayName,
        latestRating,
        ...(avatarUrl ? { avatarUrl } : {}),
        autoSync,
        ...(item.markSyncedNow ? { lastSyncedAt: serverTimestamp() } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      id: watchId,
      platform: item.platform,
      username: cleanUser,
      displayName,
      latestRating,
      avatarUrl: avatarUrl || undefined,
      autoSync,
      lastSyncedAt: item.markSyncedNow ? Date.now() : undefined,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteWatchlistItem(uid: string, watchId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const safeWatchId = sanitizeId(watchId, 'watch');
  const path = `users/${safeUid}/watchlists/${safeWatchId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'watchlists', safeWatchId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeWatchlist(
  uid: string,
  onData: (items: PlayerWatchlistItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/watchlists`;
  const q = query(
    collection(db, 'users', safeUid, 'watchlists'),
    where('userId', '==', safeUid),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: PlayerWatchlistItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          platform: d.platform === 'chesscom' ? 'chesscom' : 'lichess',
          username: String(d.username || ''),
          displayName: String(d.displayName || d.username || ''),
          latestRating: typeof d.latestRating === 'number' ? d.latestRating : 0,
          avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : undefined,
          autoSync: Boolean(d.autoSync),
          lastSyncedAt:
            d.lastSyncedAt instanceof Timestamp ? d.lastSyncedAt.toMillis() : undefined,
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
      }
    }
  );
}

export async function upsertPlayerProfile(
  uid: string,
  profile: Omit<SyncedPlayerProfile, 'id'> & { id?: string }
): Promise<void> {
  const safeUid = sanitizeId(uid, 'user');
  const playerId = sanitizeId(
    profile.id || `${profile.platform}_${profile.username || profile.name}`.toLowerCase(),
    'player'
  );
  const path = `users/${safeUid}/playerProfiles/${playerId}`;
  const ref = doc(db, 'users', safeUid, 'playerProfiles', playerId);

  try {
    const snap = await getDoc(ref);
    const payload = {
      name: clampStr(profile.name, 100) || 'Player',
      username: clampStr(profile.username || '', 60),
      title: clampStr(profile.title || '', 16),
      blitzRating: clampInt(profile.blitzRating, 0, 4000, 0),
      rapidRating: clampInt(profile.rapidRating, 0, 4000, 0),
      bulletRating: clampInt(profile.bulletRating, 0, 4000, 0),
      classicalRating: clampInt(profile.classicalRating, 0, 4000, 0),
      fideRating: clampInt(profile.fideRating, 0, 4000, 0),
      ...(profile.avatarUrl ? { avatarUrl: clampStr(profile.avatarUrl, 500) } : {}),
      updatedAt: serverTimestamp(),
    };

    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id: playerId,
        userId: safeUid,
        platform: profile.platform,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribePlayerProfiles(
  uid: string,
  onData: (profiles: SyncedPlayerProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/playerProfiles`;
  const q = query(
    collection(db, 'users', safeUid, 'playerProfiles'),
    where('userId', '==', safeUid),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const profiles: SyncedPlayerProfile[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: String(d.name || ''),
          platform:
            d.platform === 'chesscom' || d.platform === 'fide' ? d.platform : 'lichess',
          username: typeof d.username === 'string' ? d.username : undefined,
          title: typeof d.title === 'string' ? d.title : undefined,
          blitzRating: typeof d.blitzRating === 'number' ? d.blitzRating : 0,
          rapidRating: typeof d.rapidRating === 'number' ? d.rapidRating : 0,
          bulletRating: typeof d.bulletRating === 'number' ? d.bulletRating : 0,
          classicalRating: typeof d.classicalRating === 'number' ? d.classicalRating : 0,
          fideRating: typeof d.fideRating === 'number' ? d.fideRating : 0,
          avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : undefined,
          updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : undefined,
        };
      });
      onData(profiles);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
      }
    }
  );
}
