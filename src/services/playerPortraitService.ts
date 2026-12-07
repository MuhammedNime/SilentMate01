import { CHESS_PLAYERS_DB, type ChessPlayerPortraitEntry } from '../data/chessPlayersDb';
import { canReachBackendApi, resolveApiUrl } from './androidNativeService';

const TITLE_REGEX = /^(?:gm|wgm|im|wim|fm|wfm|cm|wcm|nm|wnm|agm|aim|afm|acm)\s+/i;

const PRIORITY_SURNAMES = new Map<string, string>([
  ['carlsen', 'Magnus Carlsen'],
  ['sindarov', 'Javokhir Sindarov'],
  ['kasparov', 'Garry Kasparov'],
  ['fischer', 'Bobby Fischer'],
  ['karpov', 'Anatoly Karpov'],
  ['tal', 'Mikhail Tal'],
  ['capablanca', 'José Raúl Capablanca'],
  ['alekhine', 'Alexander Alekhine'],
  ['anand', 'Viswanathan Anand'],
  ['kramnik', 'Vladimir Kramnik'],
  ['nakamura', 'Hikaru Nakamura'],
  ['caruana', 'Fabiano Caruana'],
  ['firouzja', 'Alireza Firouzja'],
  ['gukesh', 'Gukesh Dommaraju'],
  ['praggnanandhaa', 'R Praggnanandhaa'],
  ['abdusattorov', 'Nodirbek Abdusattorov'],
  ['erigaisi', 'Arjun Erigaisi'],
  ['nepomniachtchi', 'Ian Nepomniachtchi'],
  ['ding', 'Ding Liren'],
  ['giri', 'Anish Giri'],
  ['aronian', 'Levon Aronian'],
  ['mamedyarov', 'Shakhriyar Mamedyarov'],
  ['grischuk', 'Alexander Grischuk'],
  ['svidler', 'Peter Svidler'],
  ['karjakin', 'Sergey Karjakin'],
  ['vachier-lagrave', 'Maxime Vachier-Lagrave'],
  ['rapport', 'Richárd Rapport'],
  ['duda', 'Jan-Krzysztof Duda'],
  ['keymer', 'Vincent Keymer'],
  ['niemann', 'Hans Niemann'],
  ['vidit', 'Vidit Gujrathi'],
  ['morphy', 'Paul Morphy'],
  ['anderssen', 'Adolf Anderssen'],
  ['steinitz', 'Wilhelm Steinitz'],
  ['lasker', 'Emanuel Lasker'],
  ['botvinnik', 'Mikhail Botvinnik'],
  ['petrosian', 'Tigran Petrosian'],
  ['spassky', 'Boris Spassky'],
  ['smyslov', 'Vasily Smyslov'],
  ['euwe', 'Max Euwe'],
  ['korchnoi', 'Viktor Korchnoi'],
  ['polgar', 'Judit Polgár'],
  ['nimzowitsch', 'Aron Nimzowitsch'],
  ['rubinstein', 'Akiba Rubinstein'],
  ['tarrasch', 'Siegbert Tarrasch'],
  ['bronstein', 'David Bronstein'],
  ['najdorf', 'Miguel Najdorf'],
  ['larsen', 'Bent Larsen'],
  ['dubov', 'Daniil Dubov'],
  ['esipenko', 'Andrey Esipenko'],
  ['maghsoodloo', 'Parham Maghsoodloo'],
  ['artemiev', 'Vladislav Artemiev'],
  ['fedoseev', 'Vladimir Fedoseev'],
  ['harikrishna', 'Pentala Harikrishna'],
  ['naroditsky', 'Daniel Naroditsky'],
  ['rozman', 'Levy Rozman'],
  ['gothamchess', 'Levy Rozman'],
  ['agadmator', 'Antonio Radić'],
  ['amin', 'Bassem Amin'],
  ['adly', 'Ahmed Adly'],
  ['salem', 'Salem Saleh'],
  ['hou', 'Hou Yifan'],
  ['ju', 'Ju Wenjun'],
  ['goryachkina', 'Aleksandra Goryachkina'],
  ['humpy', 'Koneru Humpy'],
  ['vaishali', 'R Vaishali'],
]);

export function normalizePlayerKey(raw: string): string {
  if (!raw) return '';
  let s = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b\d{3,4}\b/g, ' ')
    .trim();

  // Strip common FIDE titles
  while (TITLE_REGEX.test(s)) {
    s = s.replace(TITLE_REGEX, '').trim();
  }

  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/['"`’‘.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

interface PortraitIndex {
  byExact: Map<string, ChessPlayerPortraitEntry>;
  byInitialLast: Map<string, ChessPlayerPortraitEntry | null>;
  bySurname: Map<string, ChessPlayerPortraitEntry | null>;
  byTokenPair: Map<string, ChessPlayerPortraitEntry>;
}

let cachedIndex: PortraitIndex | null = null;

function getIndex(): PortraitIndex {
  if (cachedIndex) return cachedIndex;

  const byExact = new Map<string, ChessPlayerPortraitEntry>();
  const byInitialLast = new Map<string, ChessPlayerPortraitEntry | null>();
  const bySurname = new Map<string, ChessPlayerPortraitEntry | null>();
  const byTokenPair = new Map<string, ChessPlayerPortraitEntry>();
  const byCanonicalLower = new Map<string, ChessPlayerPortraitEntry>();

  for (const entry of CHESS_PLAYERS_DB) {
    byCanonicalLower.set(entry.name.toLowerCase(), entry);
  }

  const registerExact = (key: string, entry: ChessPlayerPortraitEntry) => {
    if (!key) return;
    if (!byExact.has(key)) {
      byExact.set(key, entry);
    }
  };

  const registerInitialLast = (key: string, entry: ChessPlayerPortraitEntry) => {
    if (!key) return;
    if (!byInitialLast.has(key)) {
      byInitialLast.set(key, entry);
    } else if (byInitialLast.get(key) !== entry) {
      byInitialLast.set(key, null);
    }
  };

  const registerSurname = (surname: string, entry: ChessPlayerPortraitEntry) => {
    if (!surname || surname.length < 2) return;
    if (!bySurname.has(surname)) {
      bySurname.set(surname, entry);
    } else if (bySurname.get(surname) !== entry) {
      bySurname.set(surname, null);
    }
  };

  for (const entry of CHESS_PLAYERS_DB) {
    const normName = normalizePlayerKey(entry.name);
    registerExact(normName, entry);

    const parts = normName.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      const first = parts[0];
      const last = parts[parts.length - 1];
      registerExact(`${last} ${first}`, entry);
      registerExact(`${first} ${last}`, entry);
      registerInitialLast(`${first[0]} ${last}`, entry);
      registerInitialLast(`${last} ${first[0]}`, entry);
      registerSurname(last, entry);
      if (parts.length === 2) {
        byTokenPair.set(`${first}|${last}`, entry);
      }
      // Handle multi-word last names like "Vachier-Lagrave"
      if (last.includes('-')) {
        for (const sub of last.split('-')) {
          if (sub.length >= 4) registerSurname(sub, entry);
        }
      }
    }

    for (const alias of entry.aliases) {
      const normAlias = normalizePlayerKey(alias);
      registerExact(normAlias, entry);
      const aParts = normAlias.split(' ').filter(Boolean);
      if (aParts.length === 1 && aParts[0].length >= 3) {
        registerExact(aParts[0], entry);
      } else if (aParts.length >= 2) {
        registerExact(`${aParts[aParts.length - 1]} ${aParts[0]}`, entry);
      }
    }
  }

  // Override ambiguous surnames for iconic grandmasters
  for (const [surname, canonicalName] of PRIORITY_SURNAMES.entries()) {
    const target = byCanonicalLower.get(canonicalName.toLowerCase());
    if (target) {
      bySurname.set(normalizePlayerKey(surname), target);
      registerExact(normalizePlayerKey(surname), target);
    }
  }

  cachedIndex = { byExact, byInitialLast, bySurname, byTokenPair };
  return cachedIndex;
}

function stripArabicPrefix(token: string): string {
  return token.startsWith('ال') && token.length > 4 ? token.slice(2) : token;
}

export function findLocalPlayerPortrait(rawName?: string): ChessPlayerPortraitEntry | null {
  if (!rawName) return null;
  const trimmed = rawName.trim();
  if (!trimmed || trimmed === '?' || trimmed === '-' || /^white|black|الابيض|الاسود$/i.test(trimmed)) {
    return null;
  }

  const index = getIndex();

  // Build candidate variations ("Carlsen, Magnus" -> "Magnus Carlsen")
  const candidates: string[] = [];
  if (trimmed.includes(',')) {
    const [lastPart, firstPart] = trimmed.split(',').map((s) => s.trim());
    if (firstPart && lastPart) {
      candidates.push(`${firstPart} ${lastPart}`);
      candidates.push(`${lastPart} ${firstPart}`);
    }
  }
  candidates.push(trimmed);

  for (const cand of candidates) {
    const norm = normalizePlayerKey(cand);
    if (!norm) continue;

    // 1. Direct exact / alias match
    const exact = index.byExact.get(norm);
    if (exact) return exact;

    // 2. Initial + surname match ("M. Carlsen", "Carlsen, M", "G Kasparov")
    const il = index.byInitialLast.get(norm);
    if (il) return il;

    const tokens = norm.split(' ').filter(Boolean);
    if (tokens.length >= 2) {
      const firstLastKey = `${tokens[0]} ${tokens[tokens.length - 1]}`;
      const flMatch = index.byExact.get(firstLastKey);
      if (flMatch) return flMatch;

      const initKey = `${tokens[0][0]} ${tokens[tokens.length - 1]}`;
      const initMatch = index.byInitialLast.get(initKey);
      if (initMatch) return initMatch;

      const revInitKey = `${tokens[tokens.length - 1][0]} ${tokens[0]}`;
      const revInitMatch = index.byInitialLast.get(revInitKey);
      if (revInitMatch) return revInitMatch;

      const pair = index.byTokenPair.get(`${tokens[0]}|${tokens[tokens.length - 1]}`);
      if (pair) return pair;
    }

    // 3. Unique / iconic surname match
    if (tokens.length === 1) {
      const single = stripArabicPrefix(tokens[0]);
      const bySingleExact = index.byExact.get(single);
      if (bySingleExact) return bySingleExact;

      const bySur = index.bySurname.get(single);
      if (bySur) return bySur;
    } else if (tokens.length >= 2) {
      const last = stripArabicPrefix(tokens[tokens.length - 1]);
      const surLast = index.bySurname.get(last);
      if (surLast) {
        const firstTok = tokens[0];
        const targetNorm = normalizePlayerKey(surLast.name);
        if (
          targetNorm.includes(firstTok) ||
          targetNorm.split(' ')[0]?.startsWith(firstTok[0]) ||
          firstTok.length === 1
        ) {
          return surLast;
        }
      }
      const first = stripArabicPrefix(tokens[0]);
      const surFirst = index.bySurname.get(first);
      if (surFirst) {
        const targetNorm = normalizePlayerKey(surFirst.name);
        if (targetNorm.includes(last)) {
          return surFirst;
        }
      }
    }
  }

  return null;
}

export function isAutoMatchedPortraitUrl(url?: string): boolean {
  if (!url) return true;
  return !url.startsWith('data:');
}

const remoteLookupCache = new Map<string, string | null>();
const inflightLookups = new Map<string, Promise<string | null>>();

async function fetchWikipediaPortraitCors(rawName: string): Promise<string | null> {
  const cleaned = rawName.includes(',')
    ? rawName
        .split(',')
        .map((p) => p.trim())
        .reverse()
        .join(' ')
    : rawName.trim();
  if (cleaned.length < 2) return null;

  const isArabic = /[\u0600-\u06FF]/.test(cleaned);
  const wikiHost = isArabic ? 'ar.wikipedia.org' : 'en.wikipedia.org';
  const searchUrl = `https://${wikiHost}/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    isArabic ? `${cleaned} شطرنج` : `${cleaned} chess player`
  )}&gsrlimit=3&prop=pageimages|description&pithumbsize=330&format=json&origin=*`;

  try {
    const res = await fetch(searchUrl, { signal: AbortSignal.timeout(5500) });
    if (!res.ok) return null;
    const wikiData = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            index?: number;
            description?: string;
            thumbnail?: { source?: string };
          }
        >;
      };
    };
    const pages = Object.values(wikiData.query?.pages || {}).sort(
      (a, b) => (a.index ?? 99) - (b.index ?? 99)
    );
    for (const p of pages) {
      const desc = (p.description || '').toLowerCase();
      const isChessBio = /chess|grandmaster|master|شطرنج|لاعب/.test(desc) || pages.length === 1;
      if (isChessBio && p.thumbnail?.source && p.thumbnail.source.startsWith('https://')) {
        return p.thumbnail.source.split('?')[0];
      }
    }
  } catch {
    // ignore network failure
  }
  return null;
}

export async function resolvePlayerPortraitUrl(rawName?: string): Promise<string | null> {
  if (!rawName) return null;
  const local = findLocalPlayerPortrait(rawName);
  if (local) return local.imageUrl;

  const key = normalizePlayerKey(rawName);
  if (!key || key.length < 3) return null;
  if (remoteLookupCache.has(key)) {
    return remoteLookupCache.get(key) ?? null;
  }

  const existingReq = inflightLookups.get(key);
  if (existingReq) return existingReq;

  const req = (async () => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 5000);
    try {
      if (canReachBackendApi()) {
        try {
          const res = await fetch(
            resolveApiUrl(`/api/player-portrait?name=${encodeURIComponent(rawName.trim())}`),
            { signal: ctrl.signal }
          );
          if (res.ok) {
            const contentType = (res.headers.get('content-type') || '').toLowerCase();
            if (contentType.includes('application/json')) {
              const data = (await res.json()) as { imageUrl?: string | null };
              const url = typeof data.imageUrl === 'string' && data.imageUrl.startsWith('https://')
                ? data.imageUrl
                : null;
              if (url) {
                remoteLookupCache.set(key, url);
                return url;
              }
            }
          }
        } catch {
          // Fall through to direct Wikipedia CORS lookup
        }
      }

      const corsUrl = await fetchWikipediaPortraitCors(rawName);
      remoteLookupCache.set(key, corsUrl);
      return corsUrl;
    } catch {
      remoteLookupCache.set(key, null);
      return null;
    } finally {
      window.clearTimeout(timer);
      inflightLookups.delete(key);
    }
  })();

  inflightLookups.set(key, req);
  return req;
}

export function searchLocalPlayers(query: string, limit = 8): ChessPlayerPortraitEntry[] {
  const q = normalizePlayerKey(query);
  if (!q) return CHESS_PLAYERS_DB.slice(0, limit);
  const results: ChessPlayerPortraitEntry[] = [];
  for (const p of CHESS_PLAYERS_DB) {
    const normName = normalizePlayerKey(p.name);
    if (
      normName.includes(q) ||
      p.aliases.some((a) => normalizePlayerKey(a).includes(q))
    ) {
      results.push(p);
      if (results.length >= limit) break;
    }
  }
  return results;
}

export const CHESS_PLAYERS_COUNT = CHESS_PLAYERS_DB.length;
