import { isNativeAndroid } from './androidNativeService';
import type { Language, ParsedGame } from '../types/chess';

interface ExplorerMoveStats {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
}

interface ExplorerResponse {
  white?: number;
  draws?: number;
  black?: number;
  opening?: { eco?: string; name?: string } | null;
  moves?: ExplorerMoveStats[];
}

export interface NoveltyDetectionResult {
  found: boolean;
  noveltyPly?: number;
  noveltyMoveNumber?: number;
  noveltyColor?: 'w' | 'b';
  noveltySan?: string;
  masterGamesBefore?: number;
  masterGamesAfter?: number;
  topMasterAlternativeSan?: string;
  openingEco?: string;
  openingName?: string;
  summaryEn: string;
  summaryAr: string;
}

function apiEndpoint(path: string): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const base = typeof configured === 'string' ? configured.trim().replace(/\/+$/, '') : '';
  return base ? `${base}${path}` : path;
}

function canUseBackend(): boolean {
  const configured = import.meta.env.VITE_API_BASE_URL;
  return !isNativeAndroid() || Boolean(configured && configured.trim());
}

async function queryMastersExplorer(fen: string): Promise<ExplorerResponse | null> {
  if (canUseBackend()) {
    try {
      const res = await fetch(
        apiEndpoint(`/api/discovery/opening-explorer?fen=${encodeURIComponent(fen)}`),
        { signal: AbortSignal.timeout(6000) }
      );
      if (res.ok) {
        return (await res.json()) as ExplorerResponse;
      }
    } catch {
      // Fall through to direct CORS endpoint
    }
  }

  try {
    const res = await fetch(
      `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=5&topGames=0`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    return (await res.json()) as ExplorerResponse;
  } catch {
    return null;
  }
}

function totalGamesCount(data: ExplorerResponse | null): number {
  if (!data) return 0;
  return (data.white || 0) + (data.draws || 0) + (data.black || 0);
}

/**
 * Binary-searches Lichess Masters Opening Explorer (placing ~4-5 fast queries)
 * to identify the exact first theoretical Novelty (TN) in a game.
 */
export async function detectOpeningNovelty(
  game: ParsedGame,
  opts?: { lang?: Language; maxCheckPlies?: number }
): Promise<NoveltyDetectionResult> {
  const lang = opts?.lang || 'en';
  const maxPly = Math.min(game.moves.length, opts?.maxCheckPlies ?? 30);

  if (maxPly < 4) {
    return {
      found: false,
      summaryEn: 'Game is too short to evaluate opening novelty.',
      summaryAr: 'المباراة قصيرة جداً لاكتشاف نقلة نظرية جديدة.',
    };
  }

  // Binary search: find largest index idx in [0..maxPly-1] where afterFen still has >= 2 master games
  let low = 0;
  let high = maxPly - 1;
  let lastKnownTheoryIdx = -1;
  let lastKnownData: ExplorerResponse | null = null;
  let networkFailed = false;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const data = await queryMastersExplorer(game.moves[mid].afterFen);
    if (!data) {
      networkFailed = true;
      break;
    }
    const count = totalGamesCount(data);
    if (count >= 2) {
      lastKnownTheoryIdx = mid;
      lastKnownData = data;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (networkFailed && lastKnownTheoryIdx < 0) {
    return {
      found: false,
      summaryEn:
        lang === 'ar'
          ? 'تعذر الاتصال بقاعدة الافتتاحيات الآن.'
          : 'Could not reach the Lichess Masters Explorer right now.',
      summaryAr: 'تعذر الاتصال بقاعدة الافتتاحيات الآن.',
    };
  }

  const noveltyIdx = lastKnownTheoryIdx + 1;
  if (noveltyIdx < 2 || noveltyIdx >= maxPly) {
    return {
      found: false,
      openingEco: lastKnownData?.opening?.eco || game.eco,
      openingName: lastKnownData?.opening?.name || game.openingName,
      summaryEn:
        lastKnownTheoryIdx >= maxPly - 1
          ? `Entire opening (${maxPly} plies) remains established master theory.`
          : 'No clear theoretical novelty detected inside the opening phase.',
      summaryAr:
        lastKnownTheoryIdx >= maxPly - 1
          ? `الافتتاحية بأكملها (${maxPly} نقلة) ما زالت ضمن نظرية الأساتذة المعروفة.`
          : 'لم يتم رصد نقلة نظرية جديدة واضحة في مرحلة الافتتاح.',
    };
  }

  const noveltyMove = game.moves[noveltyIdx];
  const beforeData =
    lastKnownTheoryIdx >= 0
      ? lastKnownData
      : await queryMastersExplorer(noveltyMove.beforeFen);
  const afterData = await queryMastersExplorer(noveltyMove.afterFen);

  const masterBefore = totalGamesCount(beforeData);
  const masterAfter = totalGamesCount(afterData);
  const topAlt = beforeData?.moves?.[0]?.san;
  const eco = beforeData?.opening?.eco || game.eco;
  const openName = beforeData?.opening?.name || game.openingName;
  const notation = `${noveltyMove.moveNumber}${noveltyMove.color === 'w' ? '.' : '...'} ${noveltyMove.san}`;

  const summaryEn = topAlt && topAlt !== noveltyMove.san
    ? `Theoretical Novelty at ${notation} (${masterAfter === 0 ? 'brand new move' : `${masterAfter} rare game`} vs ${masterBefore.toLocaleString()} master games playing ${topAlt}).`
    : `Theoretical Novelty at ${notation} (departing from ${masterBefore.toLocaleString()} master games in ${openName}).`;

  const summaryAr = topAlt && topAlt !== noveltyMove.san
    ? `نقلة نظرية جديدة عند ${notation} (${masterAfter === 0 ? 'تُلعَب لأول مرة' : `لعبت ${masterAfter} مرة فقط`} مقارنة بـ ${masterBefore.toLocaleString()} مباراة أساتذة لعبت ${topAlt}).`
    : `نقلة نظرية جديدة عند ${notation} (خروج عن مسار ${masterBefore.toLocaleString()} مباراة في ${openName}).`;

  return {
    found: true,
    noveltyPly: noveltyMove.ply,
    noveltyMoveNumber: noveltyMove.moveNumber,
    noveltyColor: noveltyMove.color,
    noveltySan: noveltyMove.san,
    masterGamesBefore: masterBefore,
    masterGamesAfter: masterAfter,
    topMasterAlternativeSan: topAlt,
    openingEco: eco,
    openingName: openName,
    summaryEn,
    summaryAr,
  };
}
