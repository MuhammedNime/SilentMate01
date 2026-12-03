import type {
  BoardArrow,
  GameMove,
  Language,
  ParsedGame,
  VideoMoveAnnotation,
  VideoSettings,
} from '../types/chess';

export interface AutoDirectorResult {
  annotations: Record<number, VideoMoveAnnotation>;
  annotatedCount: number;
  suggestedClipStartPly: number;
  suggestedClipEndPly: number;
  suggestedPuzzlePly?: number;
  headlineEn: string;
  headlineAr: string;
  suggestedViralHook?: string;
}

function scoreMoveDrama(move: GameMove): number {
  let score = 0;
  if (move.isCheckmate) score += 120;
  if (move.classification === 'brilliant') score += 95;
  else if (move.classification === 'blunder') score += 88;
  else if (move.classification === 'missed_win') score += 80;
  else if (move.classification === 'great') score += 72;
  else if (move.classification === 'strong_tactical') score += 68;
  else if (move.classification === 'mistake') score += 52;
  else if (move.classification === 'only_move') score += 45;
  else if (move.classification === 'inaccuracy') score += 24;

  if (move.analysis?.isSacrifice) score += 40;
  if (move.analysis?.isCriticalMoment) score += 28;
  if (move.promotion) score += 35;
  if (move.isCheck) score += 18;
  if (move.captured === 'q') score += 32;
  else if (move.captured === 'r') score += 18;
  else if (move.captured) score += 8;

  return score;
}

function buildShortCaption(move: GameMove, lang: Language): string {
  const player = move.color === 'w' ? (lang === 'ar' ? 'الأبيض' : 'White') : (lang === 'ar' ? 'الأسود' : 'Black');
  if (move.isCheckmate) {
    return lang === 'ar'
      ? `كش مات حاسم عبر ${move.san}! ${player} يحسم المعركة.`
      : `Checkmate with ${move.san}! ${player} seals the victory.`;
  }

  if (move.analysis) {
    const base = lang === 'ar' ? move.analysis.tacticalIdeaAr : move.analysis.tacticalIdeaEn;
    if (base && base.trim().length > 6) {
      return `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san} — ${base}`;
    }
    const expl = lang === 'ar' ? move.analysis.explanationAr : move.analysis.explanationEn;
    if (expl) return expl.slice(0, 120);
  }

  if (move.promotion) {
    return lang === 'ar'
      ? `ترقية حاسمة إلى وزير عبر ${move.san}!`
      : `Decisive promotion on ${move.to}!`;
  }
  if (move.isCheck && move.captured) {
    return lang === 'ar'
      ? `أسر تكتيكي مع كش ملك (${move.san})!`
      : `Tactical capture with check (${move.san})!`;
  }
  if (move.isCheck) {
    return lang === 'ar' ? `كش ملك ضاغط عبر ${move.san}.` : `Forcing check with ${move.san}.`;
  }
  if (move.captured) {
    return lang === 'ar' ? `تبادل وأسر مهم على ${move.to}.` : `Sharp capture on ${move.to}.`;
  }
  return lang === 'ar' ? `نقلة محورية: ${move.san}` : `Key moment: ${move.san}`;
}

export function suggestBestClipRange(
  game: ParsedGame,
  windowPlies = 18
): { startPly: number; endPly: number; peakPly?: number } {
  const moves = game.moves;
  if (moves.length === 0) return { startPly: 1, endPly: 1 };
  if (moves.length <= windowPlies) {
    const peak = [...moves].sort((a, b) => scoreMoveDrama(b) - scoreMoveDrama(a))[0];
    return { startPly: 1, endPly: moves.length, peakPly: peak?.ply };
  }

  let bestScore = -1;
  let bestStartIdx = Math.max(0, moves.length - windowPlies);

  for (let s = 0; s <= moves.length - windowPlies; s++) {
    let sum = 0;
    for (let k = s; k < s + windowPlies; k++) {
      sum += scoreMoveDrama(moves[k]);
    }
    // Slight recency bonus toward endgame/climax
    sum += (s / moves.length) * 25;
    if (sum > bestScore) {
      bestScore = sum;
      bestStartIdx = s;
    }
  }

  const slice = moves.slice(bestStartIdx, bestStartIdx + windowPlies);
  const peak = [...slice].sort((a, b) => scoreMoveDrama(b) - scoreMoveDrama(a))[0];
  return {
    startPly: slice[0].ply,
    endPly: slice[slice.length - 1].ply,
    peakPly: peak?.ply,
  };
}

export function generateAutoDirectorPlan(
  game: ParsedGame,
  lang: Language,
  _currentSettings?: VideoSettings
): AutoDirectorResult {
  const annotations: Record<number, VideoMoveAnnotation> = {};
  const moves = game.moves;
  if (moves.length === 0) {
    return {
      annotations,
      annotatedCount: 0,
      suggestedClipStartPly: 1,
      suggestedClipEndPly: 1,
      headlineEn: 'CHECKMATE!',
      headlineAr: 'نهاية مذهلة!',
    };
  }

  // Rank moves by tactical/dramatic significance
  const ranked = [...moves]
    .map((m) => ({ move: m, score: scoreMoveDrama(m) }))
    .sort((a, b) => b.score - a.score);

  const maxAnnotated = Math.min(10, Math.max(3, Math.ceil(moves.length * 0.25)));
  const picked = ranked.slice(0, maxAnnotated).filter((item) => item.score >= 16);

  // Ensure checkmate/last move and opening move 1st highlight if very few scored
  const lastMove = moves[moves.length - 1];
  if (lastMove && !picked.some((p) => p.move.ply === lastMove.ply)) {
    picked.push({ move: lastMove, score: scoreMoveDrama(lastMove) + 30 });
  }

  let topHighlightMove = picked[0]?.move || lastMove;

  for (const { move } of picked) {
    const arrows: BoardArrow[] = [];
    if (move.analysis?.bestMoveUci && move.analysis.bestMoveUci.length >= 4) {
      if (move.classification === 'blunder' || move.classification === 'mistake' || move.classification === 'missed_win') {
        arrows.push({
          from: move.analysis.bestMoveUci.slice(0, 2),
          to: move.analysis.bestMoveUci.slice(2, 4),
          color: 'green',
          dashed: true,
        });
        if (move.analysis.opponentReplyUci[0]?.length >= 4) {
          arrows.push({
            from: move.analysis.opponentReplyUci[0].slice(0, 2),
            to: move.analysis.opponentReplyUci[0].slice(2, 4),
            color: 'red',
            label: '!',
          });
        }
      } else {
        const seq = move.analysis.opponentReplyUci.slice(0, 2);
        seq.forEach((uci, idx) => {
          if (uci.length >= 4) {
            arrows.push({
              from: uci.slice(0, 2),
              to: uci.slice(2, 4),
              color: idx === 0 ? 'cyan' : 'orange',
              label: String(idx + 1),
            });
          }
        });
      }
    } else if (move.isCheckmate || move.isCheck) {
      arrows.push({
        from: move.from,
        to: move.to,
        color: move.isCheckmate ? 'cyan' : 'orange',
      });
    }

    const isBigClimax =
      move.isCheckmate ||
      move.classification === 'brilliant' ||
      move.classification === 'blunder' ||
      move.classification === 'missed_win';

    const badge =
      move.classification ||
      (move.isCheckmate ? 'brilliant' : move.isCheck ? 'strong_tactical' : 'best');

    annotations[move.ply] = {
      badge,
      caption: buildShortCaption(move, lang),
      captionPosition: 'bottom',
      zoomScale: isBigClimax ? 1.32 : move.captured || move.isCheck ? 1.16 : 1,
      zoomTarget: move.to,
      spotlight: move.isCheckmate || move.classification === 'brilliant',
      pauseSec: move.isCheckmate ? 1.5 : isBigClimax ? 1.2 : 0.7,
      impactFx: isBigClimax || Boolean(move.captured && move.isCheck),
      arrows: arrows.length > 0 ? arrows : undefined,
      highlights: [
        {
          square: move.to,
          color:
            move.classification === 'blunder'
              ? 'red'
              : move.classification === 'brilliant' || move.isCheckmate
              ? 'cyan'
              : 'gold',
        },
      ],
    };
  }

  const clip = suggestBestClipRange(game);

  let headlineEn = 'GENIUS TACTICAL FINISH!';
  let headlineAr = 'نهاية تكتيكية عبقرية!';
  let viralHookEn = `UNBELIEVABLE ENDING IN ${moves[moves.length - 1]?.moveNumber || 10} MOVES!!`;
  if (topHighlightMove?.classification === 'blunder') {
    headlineEn = 'SHOCKING BLUNDER!!';
    headlineAr = 'خطأ كارثي قلب المباراة!!';
    viralHookEn = `ONE MOVE ON ${topHighlightMove.to.toUpperCase()} RUINED EVERYTHING!!`;
  } else if (topHighlightMove?.classification === 'brilliant' || topHighlightMove?.analysis?.isSacrifice) {
    headlineEn = 'BRILLIANT SACRIFICE !!';
    headlineAr = 'تضحية عبقرية مذهلة !!';
    viralHookEn = `INSANE SACRIFICE ON MOVE ${topHighlightMove.moveNumber}!!`;
  } else if (lastMove?.isCheckmate) {
    headlineEn = 'UNSTOPPABLE CHECKMATE!';
    headlineAr = 'كش مات لا يصد!';
    viralHookEn = `CHECKMATE IN ${lastMove.moveNumber} MOVES — WATCH THIS!`;
  }

  return {
    annotations,
    annotatedCount: Object.keys(annotations).length,
    suggestedClipStartPly: clip.startPly,
    suggestedClipEndPly: clip.endPly,
    suggestedPuzzlePly: clip.peakPly,
    headlineEn,
    headlineAr,
    suggestedViralHook: viralHookEn,
  };
}

export function autoDirectPlaylistItems(
  items: Array<{ id: string; title: string; game: ParsedGame; moveAnnotations?: Record<number, VideoMoveAnnotation>; clipStartPly?: number; clipEndPly?: number; chapterNote?: string }>,
  currentSettings?: VideoSettings
) {
  return items.map((item) => {
    // User opted for concise English commentary in viral compilations
    const plan = generateAutoDirectorPlan(item.game, 'en', currentSettings);
    return {
      ...item,
      moveAnnotations: plan.annotations,
    };
  });
}
