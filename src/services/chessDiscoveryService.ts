import { CHESS_PLAYERS_DB } from '../data/chessPlayersDb';
import { CURATED_GAMES } from '../data/masterGames';
import { canReachBackendApi, resolveApiUrl } from './androidNativeService';
import { parsePgnOrFen, splitMultiplePgns } from './chessService';
import { attachDramaToDiscoveredGame } from './matchDramaService';
import type {
  DiscoveredGameResult,
  GameEraType,
  GameSourceType,
  Language,
  LiveBroadcastTournament,
  PlayerWatchlistItem,
  SmartSearchRequest,
  SyncedPlayerProfile,
} from '../types/chess';

export interface WatchlistSeed {
  platform: 'lichess' | 'chesscom';
  username: string;
  displayName: string;
}

export const DEFAULT_GM_WATCHLIST: WatchlistSeed[] = [
  { platform: 'chesscom', username: 'GukeshDommaraju', displayName: 'Gukesh Dommaraju' },
  { platform: 'chesscom', username: 'Javokhir_Sindarov', displayName: 'Javokhir Sindarov' },
  { platform: 'lichess', username: 'DrNykterstein', displayName: 'Magnus Carlsen' },
  { platform: 'chesscom', username: 'NodirbekAbdusattorov', displayName: 'Nodirbek Abdusattorov' },
  { platform: 'lichess', username: 'Hikaru', displayName: 'Hikaru Nakamura' },
  { platform: 'lichess', username: 'Firouzja2003', displayName: 'Alireza Firouzja' },
  { platform: 'lichess', username: 'FabianoCaruana', displayName: 'Fabiano Caruana' },
  { platform: 'lichess', username: 'GukeshD', displayName: 'Gukesh D (Lichess)' },
];

const GM_ACCOUNT_MAP: Record<string, Array<{ platform: 'lichess' | 'chesscom'; username: string }>> = {
  gukesh: [
    { platform: 'chesscom', username: 'GukeshDommaraju' },
    { platform: 'lichess', username: 'GukeshD' },
  ],
  sindarov: [
    { platform: 'chesscom', username: 'Javokhir_Sindarov' },
    { platform: 'lichess', username: 'Javokhir_Sindarov05' },
  ],
  abdusattorov: [
    { platform: 'chesscom', username: 'NodirbekAbdusattorov' },
    { platform: 'lichess', username: 'ChessWarrior7197' },
  ],
  carlsen: [
    { platform: 'lichess', username: 'DrNykterstein' },
    { platform: 'chesscom', username: 'MagnusCarlsen' },
  ],
  nakamura: [
    { platform: 'lichess', username: 'Hikaru' },
    { platform: 'chesscom', username: 'Hikaru' },
  ],
  firouzja: [
    { platform: 'lichess', username: 'Firouzja2003' },
    { platform: 'chesscom', username: 'Firouzja2003' },
  ],
  caruana: [
    { platform: 'lichess', username: 'FabianoCaruana' },
    { platform: 'chesscom', username: 'FabianoCaruana' },
  ],
  praggnanandhaa: [{ platform: 'chesscom', username: 'rpragchess' }],
  erigaisi: [{ platform: 'chesscom', username: 'ArjunErigaisi' }],
  nepomniachtchi: [{ platform: 'lichess', username: 'lachesisQ' }],
};

export interface QuickRequestChip {
  id: string;
  labelEn: string;
  labelAr: string;
  query: string;
  era?: 'all' | 'modern' | 'classic';
  minElo?: number;
}

export const QUICK_SMART_REQUESTS: QuickRequestChip[] = [
  {
    id: 'gukesh_latest',
    labelEn: 'Gukesh Dommaraju',
    labelAr: 'مباريات جوكيش',
    query: 'جوكيش Gukesh',
    era: 'modern',
    minElo: 2500,
  },
  {
    id: 'sindarov_latest',
    labelEn: 'Javokhir Sindarov',
    labelAr: 'مباريات سنداروف',
    query: 'سنداروف Sindarov',
    era: 'modern',
    minElo: 2500,
  },
  {
    id: 'carlsen_latest',
    labelEn: 'Magnus Carlsen Latest',
    labelAr: 'أحدث مباريات كارلسن',
    query: 'ماغنوس كارلسن Magnus Carlsen',
    era: 'modern',
    minElo: 2600,
  },
  {
    id: 'live_supergm',
    labelEn: 'Live 2700+ Tournaments',
    labelAr: 'بطولات مباشرة +2700',
    query: 'بطولة مباشرة حديث 2700',
    era: 'modern',
    minElo: 2700,
  },
  {
    id: 'tal_classic',
    labelEn: 'Mikhail Tal Classics',
    labelAr: 'تضحيات ميخائيل تال',
    query: 'ميخائيل تال Tal كلاسيك',
    era: 'classic',
    minElo: 0,
  },
  {
    id: 'kasparov_immortals',
    labelEn: 'Kasparov Classics',
    labelAr: 'روائع كاسباروف',
    query: 'كاسباروف Kasparov',
    era: 'classic',
    minElo: 2600,
  },
  {
    id: 'sicilian_najdorf',
    labelEn: 'Sicilian Najdorf',
    labelAr: 'الدفاع الصقلي ناجدورف',
    query: 'صقلي ناجدورف Sicilian Najdorf',
    era: 'all',
    minElo: 2400,
  },
];

const canUseBackendApi = canReachBackendApi;
const apiEndpoint = resolveApiUrl;

function extractLichessGameIdFromUrl(urlObj: URL): string | null {
  const parts = urlObj.pathname.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  if (parts[0] === 'game' && parts[1] === 'export' && parts[2]) {
    return parts[2].replace(/\.pgn$/i, '').slice(0, 8);
  }
  const candidate = parts[0].replace(/[^a-zA-Z0-9]/g, '');
  if (candidate.length >= 8 && parts[0] !== 'broadcast') {
    return candidate.slice(0, 8);
  }
  return null;
}

function extractChessComGameInfoFromUrl(urlObj: URL): { type: 'live' | 'daily'; id: string } | null {
  const parts = urlObj.pathname.split('/').filter(Boolean);
  for (let i = 0; i < parts.length - 1; i++) {
    if ((parts[i] === 'live' || parts[i] === 'daily') && /^\d+$/.test(parts[i + 1])) {
      return { type: parts[i] as 'live' | 'daily', id: parts[i + 1] };
    }
    if (parts[i] === 'game' && /^\d+$/.test(parts[i + 1])) {
      return { type: 'live', id: parts[i + 1] };
    }
  }
  return null;
}

/**
 * Imports a public chess game PGN from a URL.
 * Uses the backend proxy when reachable, and falls back directly to Lichess / broadcast CORS APIs
 * so standalone Android APKs and static builds work with zero backend server.
 */
export async function importChessGameFromUrl(
  rawUrl: string,
  lang: Language = 'en'
): Promise<string> {
  const cleaned = rawUrl.trim();
  if (!cleaned) {
    throw new Error(lang === 'ar' ? 'أدخل رابط مباراة شطرنج صحيح.' : 'Please enter a valid chess game URL.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(cleaned);
  } catch {
    throw new Error(lang === 'ar' ? 'صيغة الرابط غير صحيحة.' : 'Invalid URL format.');
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error(lang === 'ar' ? 'يدعم التطبيق روابط HTTP/HTTPS فقط.' : 'Only HTTP/HTTPS URLs are supported.');
  }

  // 1. Try backend proxy first if configured/reachable
  if (canReachBackendApi()) {
    try {
      const res = await fetch(resolveApiUrl('/api/import-url'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned }),
        signal: AbortSignal.timeout(10000),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as { pgn?: string; error?: string };
        if (res.ok && data.pgn) {
          return data.pgn;
        }
        if (res.ok === false && res.status !== 404 && data.error) {
          throw new Error(data.error);
        }
      }
    } catch (err) {
      // If it was an explicit domain error from backend (not 404/network/HTML), propagate on non-Lichess URLs
      const msg = err instanceof Error ? err.message : '';
      if (msg && !/failed to fetch|network|abort|timeout|404/i.test(msg)) {
        const hostCheck = parsedUrl.hostname.toLowerCase();
        if (!hostCheck.includes('lichess.org')) {
          throw err;
        }
      }
    }
  }

  // 2. Direct client-side CORS import (100% serverless)
  const host = parsedUrl.hostname.toLowerCase();

  if (host === 'lichess.org' || host.endsWith('.lichess.org')) {
    const parts = parsedUrl.pathname.split('/').filter(Boolean);
    if (parts[0] === 'broadcast' && parts.length >= 3) {
      const lastSeg = parts[parts.length - 1].replace(/[^a-zA-Z0-9]/g, '');
      if (lastSeg.length >= 6) {
        const bcRes = await fetch(
          `https://lichess.org/api/broadcast/round/${encodeURIComponent(lastSeg)}.pgn`,
          { signal: AbortSignal.timeout(10000) }
        );
        if (bcRes.ok) {
          const bcPgn = (await bcRes.text()).trim();
          if (bcPgn.length >= 5) return bcPgn;
        }
      }
    }

    const gameId = extractLichessGameIdFromUrl(parsedUrl);
    if (!gameId) {
      throw new Error(
        lang === 'ar'
          ? 'تعذر استخراج معرّف مباراة Lichess من هذا الرابط.'
          : 'Could not extract a Lichess game ID from this URL.'
      );
    }

    const upstream = await fetch(
      `https://lichess.org/game/export/${encodeURIComponent(gameId)}?clocks=true&evals=false`,
      {
        headers: { Accept: 'application/x-chess-pgn, text/plain' },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!upstream.ok) {
      throw new Error(
        lang === 'ar'
          ? `أرجع موقع Lichess الرمز ${upstream.status}. تأكد من أن المباراة عامة.`
          : `Lichess returned status ${upstream.status}. Ensure the game is public.`
      );
    }
    const pgn = (await upstream.text()).trim();
    if (pgn.length < 5) {
      throw new Error(lang === 'ar' ? 'ملف PGN فارغ من Lichess.' : 'Empty PGN returned from Lichess.');
    }
    return pgn;
  }

  if (host === 'chess.com' || host === 'www.chess.com' || host.endsWith('.chess.com')) {
    const info = extractChessComGameInfoFromUrl(parsedUrl);
    if (info) {
      try {
        const cbRes = await fetch(
          `https://www.chess.com/callback/${info.type}/game/${info.id}`,
          {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (cbRes.ok) {
          const cbData = (await cbRes.json()) as { game?: { pgn?: string } };
          if (cbData?.game?.pgn) {
            return cbData.game.pgn;
          }
        }
      } catch {
        // Chess.com blocks direct cross-origin callback requests on browsers/WebViews
      }
    }
    throw new Error(
      lang === 'ar'
        ? 'روابط Chess.com الفردية مقيدة بالمتصفح بدون خادم؛ استورد مباريات اللاعب من تبويب "حساب لاعب (Chess.com)" أو الصق نص PGN.'
        : 'Chess.com restricts direct single-game URL fetch without a proxy server. Use the "Player Profile (Chess.com)" tab or paste PGN.'
    );
  }

  throw new Error(
    lang === 'ar'
      ? 'الروابط المباشرة المدعومة حالياً هي Lichess و Chess.com. للمواقع الأخرى انسخ PGN والصقه مباشرة.'
      : 'Supported URLs are lichess.org and chess.com. For other sites, paste or upload the PGN directly.'
  );
}

function parseYear(dateStr?: string): number {
  const m = (dateStr || '').match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : new Date().getFullYear();
}

function makeSimpleId(prefix: string, seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}_${(hash >>> 0).toString(36)}`;
}

function pgnChunkToDiscovered(
  rawPgn: string,
  source: GameSourceType,
  idPrefix: string,
  extraTags: string[] = [],
  externalUrl?: string
): DiscoveredGameResult | null {
  const parsed = parsePgnOrFen(rawPgn);
  if (!parsed.game || parsed.game.totalPlies < 4) return null;
  const g = parsed.game;
  const whiteElo = parseInt(g.headers.WhiteElo, 10) || 0;
  const blackElo = parseInt(g.headers.BlackElo, 10) || 0;
  const count = (whiteElo > 0 ? 1 : 0) + (blackElo > 0 ? 1 : 0);
  const avgElo = count > 0 ? Math.round((whiteElo + blackElo) / count) : 0;
  const year = parseYear(g.headers.Date);
  const era: GameEraType = year >= 2015 ? 'modern' : 'classic';
  const tags = Array.from(
    new Set([
      g.eco,
      era,
      avgElo >= 2700 ? 'SuperGM' : avgElo >= 2500 ? 'GM' : '',
      ...extraTags,
    ].filter(Boolean))
  );

  return {
    id: makeSimpleId(idPrefix, `${g.headers.White}_${g.headers.Black}_${g.headers.Date}_${g.totalPlies}`),
    title: g.title,
    white: g.headers.White,
    black: g.headers.Black,
    whiteElo,
    blackElo,
    avgElo,
    event: g.headers.Event,
    date: g.headers.Date,
    year,
    result: g.result,
    eco: g.eco,
    opening: g.openingName,
    totalPlies: g.totalPlies,
    source,
    era,
    url: externalUrl,
    pgn: rawPgn.trim(),
    tags,
  };
}

export function resolvePlayerAliasesFromQuery(query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches = new Set<string>();
  for (const entry of CHESS_PLAYERS_DB) {
    const englishName = entry.name.toLowerCase();
    const lastToken = englishName.split(/\s+/).pop() || englishName;
    if (lastToken.length >= 3 && q.includes(lastToken)) {
      matches.add(entry.name);
      matches.add(lastToken);
      continue;
    }
    for (const alias of entry.aliases) {
      const aLow = alias.toLowerCase();
      if (aLow.length >= 3 && q.includes(aLow)) {
        matches.add(entry.name);
        matches.add(lastToken);
        break;
      }
    }
  }
  return Array.from(matches);
}

export function searchCuratedLocalGames(req: SmartSearchRequest): DiscoveredGameResult[] {
  const qLower = req.query.trim().toLowerCase();
  const resolvedAliases = resolvePlayerAliasesFromQuery(req.query).map((s) => s.toLowerCase());
  const words = qLower.split(/\s+/).filter((w) => w.length >= 2);

  const items: DiscoveredGameResult[] = [];
  for (const entry of CURATED_GAMES) {
    const discovered = pgnChunkToDiscovered(
      entry.pgn,
      'masters_db',
      `cur_${entry.id}`,
      [entry.category, 'CuratedMaster']
    );
    if (!discovered) continue;

    if (req.era && req.era !== 'all' && discovered.era !== req.era) continue;
    if (req.minElo && req.minElo > 0 && discovered.avgElo > 0 && discovered.avgElo < req.minElo) continue;
    if (req.maxPlies && req.maxPlies > 0 && discovered.totalPlies > req.maxPlies) continue;

    if (!qLower) {
      items.push(discovered);
      continue;
    }

    const hay = `${entry.titleEn} ${entry.titleAr} ${entry.subtitleEn} ${entry.subtitleAr} ${discovered.white} ${discovered.black} ${discovered.opening} ${discovered.eco}`.toLowerCase();
    const aliasHit = resolvedAliases.some((a) => hay.includes(a));
    const wordHit = words.some((w) => hay.includes(w));
    if (aliasHit || wordHit) {
      items.push(discovered);
    }
  }
  return items;
}

function parseClientBroadcastItem(item: Record<string, unknown>): LiveBroadcastTournament | null {
  const tour = (item.tour as Record<string, unknown> | undefined) || item;
  const id = String(tour.id || '').trim();
  if (!id) return null;

  const rawRounds = Array.isArray(item.rounds)
    ? (item.rounds as Array<Record<string, unknown>>)
    : item.round && typeof item.round === 'object'
    ? [item.round as Record<string, unknown>]
    : [];

  const rounds = rawRounds
    .map((r) => ({
      id: String(r.id || ''),
      name: String(r.name || 'Round'),
      ongoing: Boolean(r.ongoing),
      finished: Boolean(r.finished),
      startsAt: typeof r.startsAt === 'number' ? r.startsAt : undefined,
      url: typeof r.url === 'string' ? r.url : undefined,
    }))
    .filter((r) => Boolean(r.id));

  return {
    id,
    name: String(tour.name || 'Chess Broadcast'),
    slug: typeof tour.slug === 'string' ? tour.slug : undefined,
    tier: typeof tour.tier === 'number' ? tour.tier : undefined,
    description: typeof tour.description === 'string' ? tour.description : undefined,
    url: typeof tour.url === 'string' ? tour.url : undefined,
    ongoing: rounds.some((r) => r.ongoing) || Boolean(tour.active),
    rounds,
  };
}

export async function fetchLiveBroadcasts(): Promise<LiveBroadcastTournament[]> {
  if (canUseBackendApi()) {
    try {
      const res = await fetch(apiEndpoint('/api/discovery/broadcasts'), {
        signal: AbortSignal.timeout(9000),
      });
      if (res.ok) {
        const data = (await res.json()) as { tournaments?: LiveBroadcastTournament[] };
        if (Array.isArray(data.tournaments) && data.tournaments.length > 0) {
          return data.tournaments;
        }
      }
    } catch {
      // Fallback to direct CORS fetch
    }
  }

  const [topRes, directRes] = await Promise.allSettled([
    fetch('https://lichess.org/api/broadcast/top', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(9000),
    }),
    fetch('https://lichess.org/api/broadcast?nb=20', {
      headers: { Accept: 'application/x-ndjson, application/json' },
      signal: AbortSignal.timeout(9000),
    }),
  ]);

  const byId = new Map<string, LiveBroadcastTournament>();

  if (directRes.status === 'fulfilled' && directRes.value.ok) {
    const raw = (await directRes.value.text()).trim();
    if (raw) {
      const items: Array<Record<string, unknown>> = raw.startsWith('[')
        ? (JSON.parse(raw) as Array<Record<string, unknown>>)
        : raw
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .map((l) => JSON.parse(l) as Record<string, unknown>);
      for (const item of items) {
        const parsed = parseClientBroadcastItem(item);
        if (parsed) byId.set(parsed.id, parsed);
      }
    }
  }

  if (topRes.status === 'fulfilled' && topRes.value.ok) {
    try {
      const topJson = (await topRes.value.json()) as {
        active?: Array<Record<string, unknown>>;
        past?: { currentPageResults?: Array<Record<string, unknown>> };
      };
      const entries = [
        ...(Array.isArray(topJson.active) ? topJson.active : []),
        ...(Array.isArray(topJson.past?.currentPageResults) ? topJson.past.currentPageResults : []),
      ];
      for (const item of entries) {
        const parsed = parseClientBroadcastItem(item);
        if (!parsed) continue;
        const prev = byId.get(parsed.id);
        if (prev) {
          byId.set(parsed.id, {
            ...parsed,
            rounds: prev.rounds.length >= parsed.rounds.length ? prev.rounds : parsed.rounds,
            ongoing: prev.ongoing || parsed.ongoing,
            tier: Math.max(prev.tier || 0, parsed.tier || 0) || undefined,
          });
        } else {
          byId.set(parsed.id, parsed);
        }
      }
    } catch {
      // ignore parse issue
    }
  }

  if (byId.size === 0) {
    throw new Error('Could not reach live broadcasts API');
  }

  return Array.from(byId.values()).sort(
    (a, b) =>
      (Number(b.ongoing) - Number(a.ongoing)) ||
      ((b.tier || 0) - (a.tier || 0)) ||
      (b.rounds.length - a.rounds.length)
  );
}

async function fetchBroadcastSearchToursDirect(query: string): Promise<LiveBroadcastTournament[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetch(`https://lichess.org/api/broadcast/search?q=${encodeURIComponent(q)}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { currentPageResults?: Array<Record<string, unknown>> };
  const tours: LiveBroadcastTournament[] = [];
  for (const item of data.currentPageResults || []) {
    const parsed = parseClientBroadcastItem(item);
    if (parsed) tours.push(parsed);
  }
  return tours.sort((a, b) => ((b.tier || 0) - (a.tier || 0)) || (Number(b.ongoing) - Number(a.ongoing)));
}

export async function fetchBroadcastTournamentGames(
  tourId: string,
  _tournamentName?: string,
  maxGames = 48
): Promise<DiscoveredGameResult[]> {
  const direct = await fetch(`https://lichess.org/api/broadcast/${encodeURIComponent(tourId)}.pgn`, {
    signal: AbortSignal.timeout(11000),
  });
  if (!direct.ok) return [];
  const text = await direct.text();
  const allChunks = splitMultiplePgns(text);
  const sampleChunks =
    allChunks.length > 260 ? [...allChunks.slice(0, 80), ...allChunks.slice(-180)] : allChunks;
  const out: DiscoveredGameResult[] = [];
  for (const ch of sampleChunks) {
    const parsed = pgnChunkToDiscovered(ch, 'lichess_broadcast', `bt_${tourId}`, ['LiveBroadcast']);
    if (parsed) {
      out.push(parsed);
    }
  }
  return out
    .sort((a, b) => b.date.localeCompare(a.date) || (b.avgElo - a.avgElo))
    .slice(0, maxGames);
}

export async function fetchBroadcastRoundGames(
  roundId: string,
  tournamentName?: string
): Promise<DiscoveredGameResult[]> {
  if (canUseBackendApi()) {
    try {
      const qs = new URLSearchParams({ roundId, ...(tournamentName ? { tournament: tournamentName } : {}) });
      const res = await fetch(apiEndpoint(`/api/discovery/broadcast-round?${qs.toString()}`), {
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const data = (await res.json()) as { games?: DiscoveredGameResult[] };
        if (Array.isArray(data.games)) return data.games;
      }
    } catch {
      // Fallback to direct CORS fetch
    }
  }

  const direct = await fetch(`https://lichess.org/api/broadcast/round/${encodeURIComponent(roundId)}.pgn`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!direct.ok) {
    throw new Error(`Broadcast round returned ${direct.status}`);
  }
  const text = await direct.text();
  const chunks = splitMultiplePgns(text).slice(0, 60);
  const out: DiscoveredGameResult[] = [];
  for (const ch of chunks) {
    const parsed = pgnChunkToDiscovered(ch, 'lichess_broadcast', `bc_${roundId}`, ['LiveBroadcast']);
    if (parsed) out.push(parsed);
  }
  return out.sort((a, b) => b.avgElo - a.avgElo);
}

export async function syncWatchlistPlayers(
  accounts: Array<{ platform: 'lichess' | 'chesscom'; username: string }>,
  maxPerPlayer = 4
): Promise<{
  profiles: Array<Omit<SyncedPlayerProfile, 'id'> & { id?: string }>;
  games: DiscoveredGameResult[];
}> {
  if (accounts.length === 0) return { profiles: [], games: [] };

  if (canUseBackendApi()) {
    try {
      const res = await fetch(apiEndpoint('/api/discovery/sync-players'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accounts: accounts.slice(0, 8), maxPerPlayer }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          profiles?: Array<Omit<SyncedPlayerProfile, 'id'> & { id?: string }>;
          games?: DiscoveredGameResult[];
        };
        return {
          profiles: Array.isArray(data.profiles) ? data.profiles : [],
          games: Array.isArray(data.games) ? data.games : [],
        };
      }
    } catch {
      // Fallback to direct CORS fetches below
    }
  }

  // Direct CORS client fallback (works in standalone Capacitor Android APKs)
  const profiles: Array<Omit<SyncedPlayerProfile, 'id'> & { id?: string }> = [];
  const games: DiscoveredGameResult[] = [];

  await Promise.allSettled(
    accounts.slice(0, 8).map(async ({ platform, username }) => {
      if (platform === 'lichess') {
        const [uRes, gRes] = await Promise.all([
          fetch(`https://lichess.org/api/user/${encodeURIComponent(username)}`, {
            signal: AbortSignal.timeout(7000),
          }),
          fetch(
            `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${maxPerPlayer}&pgnInJson=true&clocks=true&opening=true`,
            {
              headers: { Accept: 'application/x-ndjson' },
              signal: AbortSignal.timeout(9000),
            }
          ),
        ]);
        if (uRes.ok) {
          const u = (await uRes.json()) as {
            username?: string;
            title?: string;
            profile?: { firstName?: string; lastName?: string; fideRating?: number };
            perfs?: Record<string, { rating?: number }>;
          };
          const fullName = [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ').trim();
          profiles.push({
            id: `lichess_${username.toLowerCase()}`,
            name: fullName || u.username || username,
            platform: 'lichess',
            username: u.username || username,
            title: u.title,
            blitzRating: u.perfs?.blitz?.rating || 0,
            rapidRating: u.perfs?.rapid?.rating || 0,
            bulletRating: u.perfs?.bullet?.rating || 0,
            classicalRating: u.perfs?.classical?.rating || 0,
            fideRating: u.profile?.fideRating || 0,
          });
        }
        if (gRes.ok) {
          const raw = await gRes.text();
          for (const line of raw.split('\n')) {
            const clean = line.trim();
            if (!clean) continue;
            try {
              const obj = JSON.parse(clean) as { id?: string; pgn?: string; speed?: string };
              if (!obj.pgn) continue;
              const d = pgnChunkToDiscovered(
                obj.pgn,
                'lichess_player',
                `li_${obj.id || username}`,
                [obj.speed || 'lichess'],
                obj.id ? `https://lichess.org/${obj.id}` : undefined
              );
              if (d) games.push(d);
            } catch {
              // ignore line
            }
          }
        }
      } else {
        const lower = username.toLowerCase();
        const [pRes, sRes, aRes] = await Promise.all([
          fetch(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}`, {
            signal: AbortSignal.timeout(7000),
          }),
          fetch(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}/stats`, {
            signal: AbortSignal.timeout(7000),
          }),
          fetch(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}/games/archives`, {
            signal: AbortSignal.timeout(7000),
          }),
        ]);
        if (pRes.ok) {
          const p = (await pRes.json()) as {
            username?: string;
            name?: string;
            title?: string;
            avatar?: string;
          };
          const st = sRes.ok
            ? ((await sRes.json()) as {
                chess_blitz?: { last?: { rating?: number } };
                chess_rapid?: { last?: { rating?: number } };
                chess_bullet?: { last?: { rating?: number } };
                fide?: number;
              })
            : {};
          profiles.push({
            id: `chesscom_${lower}`,
            name: p.name || p.username || username,
            platform: 'chesscom',
            username: p.username || username,
            title: p.title,
            blitzRating: st.chess_blitz?.last?.rating || 0,
            rapidRating: st.chess_rapid?.last?.rating || 0,
            bulletRating: st.chess_bullet?.last?.rating || 0,
            classicalRating: 0,
            fideRating: st.fide || 0,
            avatarUrl: p.avatar,
          });
        }
        if (aRes.ok) {
          const aj = (await aRes.json()) as { archives?: string[] };
          const latest = (aj.archives || []).slice(-1)[0];
          if (latest) {
            const mr = await fetch(latest, { signal: AbortSignal.timeout(8000) });
            if (mr.ok) {
              const mj = (await mr.json()) as {
                games?: Array<{ url?: string; pgn?: string; time_class?: string }>;
              };
              let added = 0;
              for (const g of [...(mj.games || [])].reverse()) {
                if (!g.pgn) continue;
                const d = pgnChunkToDiscovered(
                  g.pgn,
                  'chesscom_player',
                  `cc_${g.url?.split('/').pop() || lower}`,
                  [g.time_class || 'chesscom'],
                  g.url
                );
                if (d) {
                  games.push(d);
                  added++;
                  if (added >= maxPerPlayer) break;
                }
              }
            }
          }
        }
      }
    })
  );

  return { profiles, games };
}

export async function runSmartChessSearch(
  req: SmartSearchRequest,
  watchlistItems?: PlayerWatchlistItem[]
): Promise<{
  games: DiscoveredGameResult[];
  detectedPlayers: string[];
  detectedOpening: string | null;
}> {
  const curatedLocal = searchCuratedLocalGames(req);
  const localAliases = resolvePlayerAliasesFromQuery(req.query);

  const payload: SmartSearchRequest = {
    ...req,
    watchlist:
      req.watchlist ||
      (watchlistItems || [])
        .filter((w) => w.autoSync)
        .slice(0, 6)
        .map((w) => ({ platform: w.platform, username: w.username })),
  };

  let remoteGames: DiscoveredGameResult[] = [];
  let detectedPlayers: string[] = [];
  let detectedOpening: string | null = null;

  if (canUseBackendApi()) {
    try {
      const res = await fetch(apiEndpoint('/api/discovery/smart-search'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(18000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          games?: DiscoveredGameResult[];
          detectedPlayers?: string[];
          detectedOpening?: string | null;
        };
        remoteGames = Array.isArray(data.games) ? data.games : [];
        detectedPlayers = Array.isArray(data.detectedPlayers) ? data.detectedPlayers : [];
        detectedOpening = data.detectedOpening ?? null;
      }
    } catch {
      // Fallback below
    }
  }

  // Direct CORS fallback for standalone Capacitor APK or if backend returned zero remote games
  if (remoteGames.length === 0) {
    try {
      const surnameHints = localAliases.filter((a) => !a.includes(' ')).map((a) => a.toLowerCase());
      const matchedAccounts: Array<{ platform: 'lichess' | 'chesscom'; username: string }> = [];
      for (const s of surnameHints) {
        const mapped = GM_ACCOUNT_MAP[s];
        if (mapped) matchedAccounts.push(...mapped);
      }
      for (const w of payload.watchlist || []) {
        if (
          !matchedAccounts.some(
            (a) => a.platform === w.platform && a.username.toLowerCase() === w.username.toLowerCase()
          )
        ) {
          matchedAccounts.push(w);
        }
      }

      const broadcastSearchTerms = Array.from(
        new Set([
          ...surnameHints,
          ...(/^[a-zA-Z0-9\s.'-]{3,40}$/.test(req.query.trim()) && surnameHints.length === 0
            ? [req.query.trim()]
            : []),
        ])
      ).slice(0, 2);

      const [broadcastListRes, playerSyncRes, ...searchTourRes] = await Promise.allSettled([
        fetchLiveBroadcasts(),
        matchedAccounts.length > 0 && req.sourceFilter !== 'broadcasts' && req.sourceFilter !== 'masters'
          ? syncWatchlistPlayers(matchedAccounts.slice(0, 5), 5)
          : Promise.resolve({ profiles: [], games: [] as DiscoveredGameResult[] }),
        ...broadcastSearchTerms.map((term) => fetchBroadcastSearchToursDirect(term)),
      ]);

      const targetTours: LiveBroadcastTournament[] = [];
      const seenTour = new Set<string>();
      for (const sr of searchTourRes) {
        if (sr.status === 'fulfilled') {
          for (const t of sr.value.slice(0, 3)) {
            if (!seenTour.has(t.id)) {
              seenTour.add(t.id);
              targetTours.push(t);
            }
          }
        }
      }
      if (broadcastListRes.status === 'fulfilled') {
        for (const t of broadcastListRes.value.slice(0, 4)) {
          if (!seenTour.has(t.id)) {
            seenTour.add(t.id);
            targetTours.push(t);
          }
        }
      }

      if (req.sourceFilter !== 'players' && req.sourceFilter !== 'masters') {
        const tourResults = await Promise.allSettled(
          targetTours.slice(0, 4).map(async (t, idx) => {
            if ((broadcastSearchTerms.length > 0 && idx < 2) || t.rounds.length === 0) {
              const full = await fetchBroadcastTournamentGames(t.id, t.name, 45).catch(
                () => [] as DiscoveredGameResult[]
              );
              if (full.length > 0) return full;
            }
            const round =
              [...t.rounds].reverse().find((r) => r.finished) ||
              t.rounds.find((r) => r.ongoing) ||
              t.rounds[t.rounds.length - 1];
            return round?.id ? fetchBroadcastRoundGames(round.id, t.name) : [];
          })
        );
        for (const tr of tourResults) {
          if (tr.status === 'fulfilled') remoteGames.push(...tr.value);
        }
      }

      if (playerSyncRes.status === 'fulfilled') {
        remoteGames.push(...playerSyncRes.value.games);
      }
    } catch {
      // ignore network failure
    }
  }

  // Merge curated local matches + remote games, deduplicated and relevance-ranked
  const mergedMap = new Map<string, DiscoveredGameResult>();
  for (const g of [...remoteGames, ...curatedLocal]) {
    if (!mergedMap.has(g.id)) {
      mergedMap.set(g.id, g);
    }
  }

  const qLower = req.query.trim().toLowerCase();
  const tokenPool = Array.from(
    new Set([
      ...detectedPlayers.map((s) => s.toLowerCase()),
      ...localAliases.map((s) => s.toLowerCase()),
      ...qLower.split(/\s+/).filter((w) => w.length >= 3 && !/[\u0600-\u06FF]/.test(w)),
    ])
  );

  const scoredAll = Array.from(mergedMap.values())
    .filter((g) => {
      if (req.era && req.era !== 'all' && g.era !== req.era) return false;
      if (req.minElo && req.minElo > 0 && g.avgElo > 0 && g.avgElo < req.minElo) return false;
      if (req.maxPlies && req.maxPlies > 0 && g.totalPlies > req.maxPlies) return false;
      return true;
    })
    .map((g) => {
      let score = 0;
      const hay = `${g.white} ${g.black} ${g.event} ${g.opening} ${g.eco} ${g.tags.join(' ')}`.toLowerCase();
      let tokenHits = 0;
      for (const tok of tokenPool) {
        if (hay.includes(tok)) {
          score += 55;
          tokenHits++;
        }
      }
      if (g.tags.includes('CuratedMaster') && tokenHits > 0) {
        score += 15;
      }
      if (g.avgElo >= 2700) score += 8;
      else if (g.avgElo >= 2500) score += 4;
      if (g.result === '1-0' || g.result === '0-1') score += 3;
      return { g, score, tokenHits };
    });

  // If user searched for specific player/keyword and we found exact matches, prioritize exact matches instead of flooding with unrelated generic boards
  const hasExactHits = tokenPool.length > 0 && scoredAll.some((x) => x.tokenHits > 0);
  const filteredFinal = hasExactHits ? scoredAll.filter((x) => x.tokenHits > 0) : scoredAll;

  const ranked = filteredFinal
    .sort(
      (a, b) =>
        (b.score - a.score) ||
        b.g.date.localeCompare(a.g.date) ||
        (b.g.year - a.g.year) ||
        (b.g.avgElo - a.g.avgElo)
    )
    .slice(0, 32)
    .map((x) => attachDramaToDiscoveredGame(x.g));

  return {
    games: ranked,
    detectedPlayers: detectedPlayers.length > 0 ? detectedPlayers : localAliases.slice(0, 4),
    detectedOpening,
  };
}

export async function fetchRecentFinishedMatches(options?: {
  watchlist?: Array<{ platform: 'lichess' | 'chesscom'; username: string }>;
  minElo?: number;
  lang?: Language;
}): Promise<DiscoveredGameResult[]> {
  const lang = options?.lang || 'en';
  const minElo = options?.minElo || 0;
  const watchlist = (
    options?.watchlist && options.watchlist.length > 0
      ? options.watchlist
      : DEFAULT_GM_WATCHLIST.map((w) => ({
          platform: w.platform,
          username: w.username,
        }))
  ).slice(0, 8);

  let games: DiscoveredGameResult[] = [];
  if (canUseBackendApi()) {
    try {
      const res = await fetch(apiEndpoint('/api/discovery/recent-finished'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ watchlist, minElo }),
        signal: AbortSignal.timeout(16000),
      });
      if (res.ok) {
        const data = (await res.json()) as { games?: DiscoveredGameResult[] };
        if (Array.isArray(data.games)) {
          games = data.games;
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Standalone APK / direct CORS fallback
  if (games.length === 0) {
    const collected: DiscoveredGameResult[] = [];
    const seen = new Set<string>();
    try {
      const tours = await fetchLiveBroadcasts();
      const topTours = tours.slice(0, 5);
      const [roundResults, playerSynced] = await Promise.all([
        Promise.allSettled(
          topTours.map(async (t) => {
            const finishedRound = [...t.rounds].reverse().find((r) => r.finished);
            const ongoingRound = t.rounds.find((r) => r.ongoing);
            const preferredRound = finishedRound || ongoingRound || t.rounds[t.rounds.length - 1];
            if (preferredRound?.id) {
              const rGames = await fetchBroadcastRoundGames(preferredRound.id, t.name).catch(
                () => [] as DiscoveredGameResult[]
              );
              const done = rGames.filter((g) => g.result !== '*' && g.totalPlies >= 8);
              if (done.length > 0) return done;
            }
            return fetchBroadcastTournamentGames(t.id, t.name, 28).catch(() => []);
          })
        ),
        syncWatchlistPlayers(watchlist.slice(0, 6), 3).catch(() => ({
          profiles: [],
          games: [] as DiscoveredGameResult[],
        })),
      ]);

      for (const rr of roundResults) {
        if (rr.status === 'fulfilled') {
          for (const g of rr.value) {
            if (g.result === '*' || g.totalPlies < 8) continue;
            if (!seen.has(g.id)) {
              seen.add(g.id);
              collected.push(g);
            }
          }
        }
      }
      for (const g of playerSynced.games) {
        if (g.result === '*' || g.totalPlies < 8) continue;
        if (!seen.has(g.id)) {
          seen.add(g.id);
          collected.push(g);
        }
      }
    } catch {
      // ignore offline
    }
    games = collected;
  }

  return games
    .map((g) => attachDramaToDiscoveredGame(g, lang))
    .filter((g) => (minElo > 0 && g.avgElo > 0 ? g.avgElo >= minElo : true))
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        ((b.dramaScore || 0) - (a.dramaScore || 0)) ||
        (b.avgElo - a.avgElo)
    )
    .slice(0, 28);
}
