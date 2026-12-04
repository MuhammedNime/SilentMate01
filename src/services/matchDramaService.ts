import type { DiscoveredGameResult, Language, ParsedGame } from '../types/chess';

export interface DramaReport {
  score: number; // 0..100
  isQuietDraw: boolean;
  badges: string[];
}

/**
 * Evaluates how exciting / video-worthy a finished chess game is from its PGN text & metadata.
 */
export function evaluateGameDrama(
  pgn: string,
  meta: {
    result?: string;
    avgElo?: number;
    totalPlies?: number;
  },
  lang: Language = 'en'
): DramaReport {
  const result = meta.result || '*';
  const avgElo = meta.avgElo || 0;
  const plies = meta.totalPlies || 0;

  const moveSection = pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ');
  const checkMatches = moveSection.match(/\+/g)?.length || 0;
  const captureMatches = moveSection.match(/x/g)?.length || 0;
  const promotionMatches = moveSection.match(/=[QRBN]/g)?.length || 0;
  const hasCheckmate = /#/.test(moveSection);
  const hasOppositeCastling =
    /\bO-O\b/.test(moveSection) && /\bO-O-O\b/.test(moveSection);

  const isQuietDraw = result === '1/2-1/2' && plies > 0 && plies < 36 && checkMatches <= 2;

  let score = 20;

  // Result decisiveness
  if (result === '1-0' || result === '0-1') score += 24;
  else if (result === '1/2-1/2') score += plies >= 70 ? 12 : isQuietDraw ? -14 : 4;

  // Finish drama
  if (hasCheckmate) score += 24;
  if (promotionMatches > 0) score += Math.min(18, promotionMatches * 10);
  if (hasOppositeCastling) score += 12;

  // Tactical sharpness
  score += Math.min(16, checkMatches * 2);
  score += Math.min(14, Math.floor(captureMatches / 2));

  // Prestige / ELO bonus
  if (avgElo >= 2720) score += 16;
  else if (avgElo >= 2600) score += 12;
  else if (avgElo >= 2450) score += 7;

  // Short crushing miniatures (decisive & < 46 plies)
  if ((result === '1-0' || result === '0-1') && plies >= 14 && plies <= 48) {
    score += 12;
  }

  const clamped = Math.max(5, Math.min(100, Math.round(score)));
  const badges: string[] = [];

  if (hasCheckmate) badges.push(lang === 'ar' ? 'كش مات حاسم' : 'Checkmate');
  if (promotionMatches > 0) badges.push(lang === 'ar' ? 'ترقية نارية' : 'Promotion');
  if (hasOppositeCastling) badges.push(lang === 'ar' ? 'هجوم متعاكس' : 'Opposite Castling');
  if (avgElo >= 2700) badges.push('2700+ SuperGM');
  else if (avgElo >= 2550) badges.push('GM Clash');
  if ((result === '1-0' || result === '0-1') && plies > 0 && plies <= 46) {
    badges.push(lang === 'ar' ? 'حسم سريع للشورتس' : 'Shorts Friendly');
  }
  if (isQuietDraw) badges.push(lang === 'ar' ? 'تعادل هادئ' : 'Quiet Draw');

  return { score: clamped, isQuietDraw, badges };
}

export function attachDramaToDiscoveredGame(
  item: DiscoveredGameResult,
  lang: Language = 'en'
): DiscoveredGameResult {
  const report = evaluateGameDrama(
    item.pgn,
    { result: item.result, avgElo: item.avgElo, totalPlies: item.totalPlies },
    lang
  );
  return {
    ...item,
    dramaScore: report.score,
    dramaBadges: report.badges,
  };
}

/**
 * Picks optimal start/end plies for YouTube Shorts target durations (15s, 30s, 45s) around the sharpest climax.
 */
export function pickShortsHighlightByDuration(
  game: ParsedGame,
  targetSeconds: 15 | 30 | 45,
  secPerMove = 1.4
): { startPly: number; endPly: number; peakPly?: number } {
  const moves = game.moves;
  if (moves.length === 0) return { startPly: 1, endPly: 1 };
  const windowPlies = Math.max(8, Math.min(moves.length, Math.round(targetSeconds / Math.max(0.6, secPerMove))));
  if (moves.length <= windowPlies) {
    return { startPly: 1, endPly: moves.length, peakPly: moves[moves.length - 1]?.ply };
  }

  const moveDrama = (idx: number) => {
    const m = moves[idx];
    let s = 0;
    if (m.isCheckmate) s += 130;
    if (m.classification === 'brilliant') s += 100;
    else if (m.classification === 'blunder') s += 90;
    else if (m.classification === 'missed_win') s += 80;
    else if (m.classification === 'great' || m.classification === 'strong_tactical') s += 65;
    if (m.analysis?.isSacrifice) s += 45;
    if (m.promotion) s += 35;
    if (m.isCheck) s += 18;
    if (m.captured) s += 12;
    return s;
  };

  let bestScore = -1;
  let bestStart = Math.max(0, moves.length - windowPlies);
  for (let i = 0; i <= moves.length - windowPlies; i++) {
    let sum = 0;
    for (let j = i; j < i + windowPlies; j++) {
      sum += moveDrama(j);
    }
    sum += (i / moves.length) * 20;
    if (sum > bestScore) {
      bestScore = sum;
      bestStart = i;
    }
  }

  let peakPly = moves[bestStart]?.ply;
  let peakVal = -1;
  for (let j = bestStart; j < bestStart + windowPlies; j++) {
    const val = moveDrama(j);
    if (val > peakVal) {
      peakVal = val;
      peakPly = moves[j].ply;
    }
  }

  return {
    startPly: moves[bestStart].ply,
    endPly: moves[bestStart + windowPlies - 1].ply,
    peakPly,
  };
}
