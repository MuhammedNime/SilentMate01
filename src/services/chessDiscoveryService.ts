import { CHESS_PLAYERS_DB } from '../data/chessPlayersDb';
import { CURATED_GAMES } from '../data/masterGames';
import { isNativeAndroid } from './androidNativeService';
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
  { platform: 'lichess', username: 'DrNykterstein', displayName: 'Magnus Carlsen' },
  { platform: 'lichess', username: 'Hikaru', displayName: 'Hikaru Nakamura' },
  { platform: 'lichess', username: 'Firouzja2003', displayName: 'Alireza Firouzja' },
  { platform: 'lichess', username: 'FabianoCaruana', displayName: 'Fabiano Caruana' },
  { platform: 'lichess', username: 'GukeshD', displayName: 'Gukesh Dommaraju' },
  { platform: 'chesscom', username: 'MagnusCarlsen', displayName: 'Magnus Carlsen (Chess.com)' },
];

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
  {
    id: 'hikaru_blitz',
    labelEn: 'Hikaru Nakamura',
    labelAr: 'هيكارو ناكامورا',
    query: 'هيكارو ناكامورا Hikaru',
    era: 'modern',
    minElo: 0,
  },
];

function resolveApiBase(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  return typeof configured === 'string' ? configured.trim().replace(/\/+$/, '') : '';
}

function canUseBackendApi(): boolean {
  const base = resolveApiBase();
  return !isNativeAndroid() || Boolean(base);
}

function apiEndpoint(path: string): string {
  const base = resolveApiBase();
  return base ? `${base}${path}` : path;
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

export async function fetchLiveBroadcasts(): Promise<LiveBroadcastTournament[]> {
  if (canUseBackendApi()) {
    try {
      const res = await fetch(apiEndpoint('/api/discovery/broadcasts'), {
        signal: AbortSignal.timeout(9000),
      });
      if (res.ok) {
        const data = (await res.json()) as { tournaments?: LiveBroadcastTournament[] };
        if (Array.isArray(data.tournaments)) return data.tournaments;
      }
    } catch {
      // Fallback to direct CORS fetch
    }
  }

  const directRes = await fetch('https://lichess.org/api/broadcast?nb=14', {
    headers: { Accept: 'application/x-ndjson, application/json' },
    signal: AbortSignal.timeout(9000),
  });
  if (!directRes.ok) {
    throw new Error(`Broadcast API returned ${directRes.status}`);
  }
  const raw = (await directRes.text()).trim();
  if (!raw) return [];
  const items: Array<Record<string, unknown>> = raw.startsWith('[')
    ? (JSON.parse(raw) as Array<Record<string, unknown>>)
    : raw
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>);

  return items.map((item) => {
    const tour = (item.tour as Record<string, unknown> | undefined) || item;
    const rounds = Array.isArray(item.rounds)
      ? (item.rounds as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id || ''),
          name: String(r.name || 'Round'),
          ongoing: Boolean(r.ongoing),
          finished: Boolean(r.finished),
          startsAt: typeof r.startsAt === 'number' ? r.startsAt : undefined,
          url: typeof r.url === 'string' ? r.url : undefined,
        }))
      : [];
    return {
      id: String(tour.id || ''),
      name: String(tour.name || 'Chess Broadcast'),
      slug: typeof tour.slug === 'string' ? tour.slug : undefined,
      tier: typeof tour.tier === 'number' ? tour.tier : undefined,
      description: typeof tour.description === 'string' ? tour.description : undefined,
      url: typeof tour.url === 'string' ? tour.url : undefined,
      ongoing: rounds.some((r) => r.ongoing),
      rounds,
    };
  });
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
  const chunks = splitMultiplePgns(text).slice(0, 32);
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
    accounts.slice(0, 6).map(async ({ platform, username }) => {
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
                  `cc_${lower}`,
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
        signal: AbortSignal.timeout(16000),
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

  // Fallback for standalone APK or if backend returned zero remote games
  if (remoteGames.length === 0) {
    try {
      const broadcasts = await fetchLiveBroadcasts();
      const firstOngoing = broadcasts[0]?.rounds.find((r) => r.ongoing) || broadcasts[0]?.rounds[0];
      if (firstOngoing?.id) {
        const bcGames = await fetchBroadcastRoundGames(firstOngoing.id, broadcasts[0]?.name);
        remoteGames.push(...bcGames);
      }
    } catch {
      // ignore network failure
    }
  }

  // Merge curated local matches + remote games, deduplicated and relevance-ranked
  const mergedMap = new Map<string, DiscoveredGameResult>();
  for (const g of [...curatedLocal, ...remoteGames]) {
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

  const ranked = Array.from(mergedMap.values())
    .filter((g) => {
      if (req.era && req.era !== 'all' && g.era !== req.era) return false;
      if (req.minElo && req.minElo > 0 && g.avgElo > 0 && g.avgElo < req.minElo) return false;
      if (req.maxPlies && req.maxPlies > 0 && g.totalPlies > req.maxPlies) return false;
      return true;
    })
    .map((g) => {
      let score = 0;
      const hay = `${g.white} ${g.black} ${g.event} ${g.opening} ${g.eco} ${g.tags.join(' ')}`.toLowerCase();
      for (const tok of tokenPool) {
        if (hay.includes(tok)) score += 30;
      }
      if (g.tags.includes('CuratedMaster') && tokenPool.some((t) => hay.includes(t))) {
        score += 20;
      }
      if (g.avgElo >= 2700) score += 8;
      else if (g.avgElo >= 2500) score += 4;
      if (g.result === '1-0' || g.result === '0-1') score += 3;
      return { g, score };
    })
    .sort((a, b) => (b.score - a.score) || (b.g.avgElo - a.g.avgElo) || (b.g.year - a.g.year))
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
  const watchlist = (options?.watchlist || DEFAULT_GM_WATCHLIST.slice(0, 4).map((w) => ({
    platform: w.platform,
    username: w.username,
  }))).slice(0, 5);

  let games: DiscoveredGameResult[] = [];
  if (canUseBackendApi()) {
    try {
      const res = await fetch(apiEndpoint('/api/discovery/recent-finished'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ watchlist, minElo }),
        signal: AbortSignal.timeout(14000),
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
      const targetRounds: Array<{ id: string; name: string }> = [];
      for (const t of tours) {
        const round =
          t.rounds.find((r) => r.ongoing) ||
          [...t.rounds].reverse().find((r) => r.finished) ||
          t.rounds[t.rounds.length - 1];
        if (round?.id) targetRounds.push({ id: round.id, name: t.name });
        if (targetRounds.length >= 2) break;
      }
      const roundResults = await Promise.allSettled(
        targetRounds.map((r) => fetchBroadcastRoundGames(r.id, r.name))
      );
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
      const playerSynced = await syncWatchlistPlayers(watchlist.slice(0, 3), 2).catch(() => ({
        profiles: [],
        games: [],
      }));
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
    .sort((a, b) => ((b.dramaScore || 0) - (a.dramaScore || 0)) || (b.avgElo - a.avgElo))
    .slice(0, 24);
}
