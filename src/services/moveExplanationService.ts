import { Chess, type Square } from 'chess.js';
import type {
  GameAnalysisSummary,
  GameMove,
  MoveClassification,
  ParsedGame,
  SideAccuracyCounts,
} from '../types/chess';
import { evalToWhitePercent, formatEval } from './chessService';

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_NAME_EN: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const PIECE_NAME_AR: Record<string, string> = {
  p: 'البيدق',
  n: 'الحصان',
  b: 'الفيل',
  r: 'الرخ',
  q: 'الوزير',
  k: 'الملك',
};

export interface VerifiedTactics {
  legalMovesCount: number;
  materialBeforeWhite: number;
  materialAfterWhite: number;
  isSacrifice: boolean;
  attacksEnemyKingZone: boolean;
  doubleAttackCount: number;
  capturesEqualOrHigher: boolean;
  defendsCheckedOrAttackedPiece: boolean;
}

function getMaterialBalanceWhite(chess: Chess): number {
  let score = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      const v = PIECE_VALUES[cell.type] || 0;
      score += cell.color === 'w' ? v : -v;
    }
  }
  return score;
}

function getKingRingSquares(kingSq: string): string[] {
  const file = kingSq.charCodeAt(0) - 97;
  const rank = parseInt(kingSq[1], 10);
  const out: string[] = [];
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const nf = file + df;
      const nr = rank + dr;
      if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) {
        out.push(`${String.fromCharCode(97 + nf)}${nr}`);
      }
    }
  }
  return out;
}

export function verifyBoardTactics(move: GameMove): VerifiedTactics {
  const beforeChess = new Chess(move.beforeFen);
  const afterChess = new Chess(move.afterFen);
  const legalMovesCount = beforeChess.moves().length;

  const materialBeforeWhite = getMaterialBalanceWhite(beforeChess);
  const materialAfterWhite = getMaterialBalanceWhite(afterChess);

  const moverColor = move.color;
  const enemyColor = moverColor === 'w' ? 'b' : 'w';
  const movedValue = PIECE_VALUES[move.piece] || 0;
  const capturedValue = move.captured ? PIECE_VALUES[move.captured] || 0 : 0;

  // Check if moved piece landed on a square attacked by enemy (real material offer / sacrifice)
  const landedAttacked = afterChess.isAttacked(move.to as Square, enemyColor);
  const isSacrifice =
    !move.isCheckmate &&
    movedValue >= 3 &&
    landedAttacked &&
    movedValue - capturedValue >= 2;

  // Check if enemy king ring is attacked by mover in afterFen
  let enemyKingSq: string | null = null;
  const board = afterChess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (cell && cell.type === 'k' && cell.color === enemyColor) {
        enemyKingSq = `${String.fromCharCode(97 + c)}${8 - r}`;
      }
    }
  }
  const kingRing = enemyKingSq ? getKingRingSquares(enemyKingSq) : [];
  const attacksEnemyKingZone =
    move.isCheck ||
    kingRing.some((sq) => afterChess.isAttacked(sq as Square, moverColor));

  // Count how many valuable enemy pieces (N/B/R/Q) are attacked from the new position
  // Flip turn temporarily in FEN to inspect mover's attacks from afterFen
  let doubleAttackCount = 0;
  try {
    const fenParts = move.afterFen.split(' ');
    fenParts[1] = moverColor;
    fenParts[3] = '-';
    const probe = new Chess(fenParts.join(' '));
    const attacks = probe.moves({ square: move.to as Square, verbose: true });
    const attackedTargets = new Set<string>();
    for (const a of attacks) {
      if (a.captured && PIECE_VALUES[a.captured] >= 3) {
        attackedTargets.add(a.to);
      }
    }
    doubleAttackCount = attackedTargets.size;
  } catch {
    doubleAttackCount = 0;
  }

  const capturesEqualOrHigher = Boolean(move.captured && capturedValue >= movedValue && movedValue > 0);
  const defendsCheckedOrAttackedPiece = beforeChess.inCheck() && !afterChess.inCheck();

  return {
    legalMovesCount,
    materialBeforeWhite,
    materialAfterWhite,
    isSacrifice,
    attacksEnemyKingZone,
    doubleAttackCount,
    capturesEqualOrHigher,
    defendsCheckedOrAttackedPiece,
  };
}

export function buildMoveExplanations(params: {
  move: GameMove;
  classification: MoveClassification;
  tactics: VerifiedTactics;
  evalBeforeCp?: number;
  evalBeforeMate?: number;
  evalAfterCp?: number;
  evalAfterMate?: number;
  bestMoveSan: string;
  bestContinuationSan: string[];
  opponentReplySan: string[];
}): {
  explanationEn: string;
  explanationAr: string;
  tacticalIdeaEn: string;
  tacticalIdeaAr: string;
  tacticalTag?: string;
} {
  const {
    move,
    classification,
    tactics,
    evalBeforeCp,
    evalBeforeMate,
    evalAfterCp,
    evalAfterMate,
    bestMoveSan,
    bestContinuationSan,
    opponentReplySan,
  } = params;

  const moverEn = move.color === 'w' ? 'White' : 'Black';
  const oppEn = move.color === 'w' ? 'Black' : 'White';
  const moverAr = move.color === 'w' ? 'الأبيض' : 'الأسود';
  const oppAr = move.color === 'w' ? 'الأسود' : 'الأبيض';
  const pieceEn = PIECE_NAME_EN[move.piece];
  const pieceAr = PIECE_NAME_AR[move.piece];
  const capEn = move.captured ? PIECE_NAME_EN[move.captured] : '';
  const capAr = move.captured ? PIECE_NAME_AR[move.captured] : '';

  const pvSnippet = bestContinuationSan.slice(0, 3).join(' ');
  const oppReplySnippet = opponentReplySan.slice(0, 3).join(' ');
  const evalBeforeStr = formatEval(evalBeforeCp, evalBeforeMate);
  const evalAfterStr = formatEval(evalAfterCp, evalAfterMate);

  let tacticalTag: string | undefined;
  if (move.isCheckmate) tacticalTag = 'Checkmate';
  else if (tactics.isSacrifice) tacticalTag = 'Piece Sacrifice';
  else if (tactics.doubleAttackCount >= 2) tacticalTag = 'Double Attack / Fork';
  else if (move.isCheck) tacticalTag = 'Check';
  else if (move.promotion) tacticalTag = 'Promotion';
  else if (move.isCastleKingside || move.isCastleQueenside) tacticalTag = 'King Safety (Castling)';

  // Build verified tactical idea string
  let tacticalIdeaEn = '';
  let tacticalIdeaAr = '';
  if (move.isCheckmate) {
    tacticalIdeaEn = `Delivers immediate checkmate on ${move.to}.`;
    tacticalIdeaAr = `توجيه ضربة كش مات فورية على المربع ${move.to}.`;
  } else if (classification === 'blunder' || classification === 'mistake' || classification === 'missed_win') {
    tacticalIdeaEn = oppReplySnippet
      ? `${oppEn} can punish this with ${oppReplySnippet}. Best was ${bestMoveSan}${pvSnippet ? ` (${pvSnippet})` : ''}.`
      : `Engine recommends ${bestMoveSan} instead of ${move.san}.`;
    tacticalIdeaAr = oppReplySnippet
      ? `يمكن للخصم (${oppAr}) الرد بقوة عبر ${oppReplySnippet}. الأفضل كان ${bestMoveSan}${pvSnippet ? ` (${pvSnippet})` : ''}.`
      : `يوصي المحرك بنقلة ${bestMoveSan} بدلاً من ${move.san}.`;
  } else if (tactics.isSacrifice) {
    tacticalIdeaEn = pvSnippet
      ? `Verified tactical sacrifice on ${move.to}; key line: ${pvSnippet}.`
      : `Verified tactical sacrifice on ${move.to} targeting ${oppEn}'s position.`;
    tacticalIdeaAr = pvSnippet
      ? `تضحية تكتيكية موثقة على ${move.to}؛ التفريع الرئيسي: ${pvSnippet}.`
      : `تضحية تكتيكية موثقة على ${move.to} لفتح دفاعات الخصم.`;
  } else if (tactics.doubleAttackCount >= 2) {
    tacticalIdeaEn = `Creates a multi-target attack from ${move.to}${pvSnippet ? ` · Line: ${pvSnippet}` : ''}.`;
    tacticalIdeaAr = `تخلق هجوماً مزدوجاً على عدة قطع من ${move.to}${pvSnippet ? ` · التفريع: ${pvSnippet}` : ''}.`;
  } else if (pvSnippet) {
    tacticalIdeaEn = `Engine continuation: ${pvSnippet}.`;
    tacticalIdeaAr = `التكملة الموصى بها من المحرك: ${pvSnippet}.`;
  } else {
    tacticalIdeaEn = `Maintains position balance (${evalBeforeStr} → ${evalAfterStr}).`;
    tacticalIdeaAr = `يحافظ على توازن الموقف (${evalBeforeStr} ← ${evalAfterStr}).`;
  }

  // Build concise classification-accurate explanation
  let explanationEn = '';
  let explanationAr = '';

  switch (classification) {
    case 'brilliant':
      explanationEn = tactics.attacksEnemyKingZone
        ? `An outstanding tactical sacrifice! ${moverEn} offers the ${pieceEn} on ${move.to} to expose ${oppEn}'s king and maintain a decisive initiative (${evalBeforeStr} → ${evalAfterStr}).`
        : `A brilliant tactical stroke! ${moverEn} sacrifices material on ${move.to}, forcing favorable engine lines (${evalAfterStr}).`;
      explanationAr = tactics.attacksEnemyKingZone
        ? `تضحية تكتيكية عبقرية! يضحي ${moverAr} بـ${pieceAr} على ${move.to} لكشف ملك ${oppAr} وفرض هجوم حاسم (${evalBeforeStr} ← ${evalAfterStr}).`
        : `نقلة عبقرية! يضحي ${moverAr} بالعتاد على ${move.to} لفرض تفوق تكتيكي مؤكد (${evalAfterStr}).`;
      break;

    case 'great':
      explanationEn = `${moverEn} finds the critical resource ${move.san}, decisively outperforming alternatives and seizing the initiative (${evalBeforeStr} → ${evalAfterStr}).`;
      explanationAr = `يجد ${moverAr} النقلة الحاسمة ${move.san} التي تتفوق بوضوح على البدائل وتمنح المبادرة (${evalBeforeStr} ← ${evalAfterStr}).`;
      break;

    case 'forced':
      explanationEn = `${move.san} is the only legal move available in this position (${tactics.legalMovesCount} legal reply).`;
      explanationAr = `النقلة ${move.san} هي النقلة القانونية الوحيدة المتاحة في هذا الموقف.`;
      break;

    case 'only_move':
      explanationEn = `${move.san} is the sole move that holds the position; every alternative drops significant advantage (${evalAfterStr}).`;
      explanationAr = `النقلة ${move.san} هي النقلة الوحيدة التي تحافظ على الموقف، وأي بديل آخر يفقد الأفضلية (${evalAfterStr}).`;
      break;

    case 'strong_tactical':
      explanationEn = tactics.doubleAttackCount >= 2
        ? `Sharp tactical play! Moving the ${pieceEn} to ${move.to} creates simultaneous threats while keeping full engine accuracy.`
        : move.isCheck
        ? `Forcing tactical check with ${move.san}, keeping ${oppEn} under pressure (${evalAfterStr}).`
        : `Accurate tactical strike with ${move.san} that improves piece coordination and creates concrete threats.`;
      explanationAr = tactics.doubleAttackCount >= 2
        ? `ضربة تكتيكية قوية! تحريك ${pieceAr} إلى ${move.to} يخلق تهديدات متزامنة بدقة عالية.`
        : move.isCheck
        ? `كش تكتيكي ضاغط عبر ${move.san} يُبقي ${oppAr} تحت الضغط (${evalAfterStr}).`
        : `نقلة تكتيكية دقيقة عبر ${move.san} تعزز تنسيق القطع وتولد تهديدات ملموسة.`;
      break;

    case 'book':
      explanationEn = `Standard opening theory (${move.san}), developing smoothly with balanced prospects (${evalAfterStr}).`;
      explanationAr = `نقلة افتتاحية نظرية معروفة (${move.san}) تطور القطع بسلاسة مع توازن في الموقف (${evalAfterStr}).`;
      break;

    case 'best':
      explanationEn = move.isCheckmate
        ? `${moverEn} delivers checkmate with ${move.san}, concluding the game cleanly.`
        : move.captured
        ? `The engine's top choice: capturing the ${capEn} on ${move.to} preserves maximum pressure (${evalAfterStr}).`
        : `The strongest engine continuation (${move.san}), preserving the initiative and limiting ${oppEn}'s counterplay (${evalAfterStr}).`;
      explanationAr = move.isCheckmate
        ? `يوجه ${moverAr} كش مات حاسمة بالنقلة ${move.san} لينهي المباراة.`
        : move.captured
        ? `الخيار الأول للمحرك: أسر ${capAr} على ${move.to} يحافظ على أقصى ضغط ممكن (${evalAfterStr}).`
        : `أقوى استمرار للمحرك (${move.san})، يحافظ على الأفضلية ويحد من اللعب المضاد لـ${oppAr} (${evalAfterStr}).`;
      break;

    case 'excellent':
      explanationEn = `An accurate move (${move.san}) very close to the engine's top line ${bestMoveSan} (${evalAfterStr}).`;
      explanationAr = `نقلة ممتازة ودقيقة (${move.san}) قريبة جداً من خيار المحرك الأول ${bestMoveSan} (${evalAfterStr}).`;
      break;

    case 'good':
      explanationEn = `A solid practical choice (${move.san}), though ${bestMoveSan} offered slightly sharper precision (${evalAfterStr}).`;
      explanationAr = `خيار عملي جيد (${move.san})، وإن كانت النقلة ${bestMoveSan} تمنح دقة أعلى قليلاً (${evalAfterStr}).`;
      break;

    case 'inaccuracy':
      explanationEn = `A slight slip (${move.san}). ${bestMoveSan} was more accurate to maintain control (${evalBeforeStr} → ${evalAfterStr}).`;
      explanationAr = `عدم دقة طفيف (${move.san}). كانت النقلة ${bestMoveSan} أدق للحفاظ على السيطرة (${evalBeforeStr} ← ${evalAfterStr}).`;
      break;

    case 'mistake': {
      const moverAfterEq = (move.color === 'w' ? 1 : -1) * (evalAfterMate !== undefined ? (evalAfterMate > 0 ? 1500 : -1500) : (evalAfterCp ?? 0));
      if (moverAfterEq >= 80) {
        explanationEn = `A missed opportunity (${move.san}) that lets ${oppEn} back into the game (${evalBeforeStr} → ${evalAfterStr}). ${bestMoveSan} was much stronger.`;
        explanationAr = `فرصة ضائعة (${move.san}) تمنح ${oppAr} مجالاً للعودة (${evalBeforeStr} ← ${evalAfterStr}). كانت النقلة ${bestMoveSan} أقوى بكثير.`;
      } else {
        explanationEn = oppReplySnippet
          ? `A costly mistake allowing ${oppEn} active play via ${oppReplySnippet}. Stockfish prefers ${bestMoveSan} (${evalBeforeStr} → ${evalAfterStr}).`
          : `A mistake that surrenders key ground. The engine recommends ${bestMoveSan} (${evalBeforeStr} → ${evalAfterStr}).`;
        explanationAr = oppReplySnippet
          ? `خطأ مكلف يمنح ${oppAr} نشاطاً عبر ${oppReplySnippet}. يفضل المحرك ${bestMoveSan} (${evalBeforeStr} ← ${evalAfterStr}).`
          : `خطأ يُفقد المبادرة في الموقف. يوصي المحرك بنقلة ${bestMoveSan} (${evalBeforeStr} ← ${evalAfterStr}).`;
      }
      break;
    }

    case 'missed_win':
      explanationEn = `${moverEn} missed a decisive winning continuation! Playing ${bestMoveSan} instead of ${move.san} kept a winning advantage (${evalBeforeStr} → ${evalAfterStr}).`;
      explanationAr = `أضاع ${moverAr} فوزاً حاسماً! لعب ${bestMoveSan} بدلاً من ${move.san} كان يحسم المباراة (${evalBeforeStr} ← ${evalAfterStr}).`;
      break;

    case 'blunder': {
      const moverAfterEq = (move.color === 'w' ? 1 : -1) * (evalAfterMate !== undefined ? (evalAfterMate > 0 ? 1500 : -1500) : (evalAfterCp ?? 0));
      if (moverAfterEq >= 80) {
        explanationEn = `A major slip (${move.san}) that surrenders much of the winning margin (${evalBeforeStr} → ${evalAfterStr}). The engine recommends ${bestMoveSan}.`;
        explanationAr = `تراجع كبير (${move.san}) يبدد جزءاً كبيراً من الأفضلية (${evalBeforeStr} ← ${evalAfterStr}). يوصي المحرك بنقلة ${bestMoveSan}.`;
      } else if (moverAfterEq > -50) {
        explanationEn = `A serious blunder that throws away the advantage and equalizes the position (${evalBeforeStr} → ${evalAfterStr}). ${bestMoveSan} kept control.`;
        explanationAr = `خطأ فادح يبدد الأفضلية ويعيد التوازن للمباراة (${evalBeforeStr} ← ${evalAfterStr}). كانت ${bestMoveSan} تحافظ على التفوق.`;
      } else {
        explanationEn = oppReplySnippet
          ? `A serious blunder! ${move.san} allows ${oppEn} to seize the advantage with ${oppReplySnippet}. The engine recommends ${bestMoveSan} (${evalBeforeStr} → ${evalAfterStr}).`
          : `A major tactical oversight that swings the evaluation (${evalBeforeStr} → ${evalAfterStr}). The engine recommends ${bestMoveSan}.`;
        explanationAr = oppReplySnippet
          ? `خطأ فادح! تسمح ${move.san} للخصم (${oppAr}) بقلب الموقف عبر ${oppReplySnippet}. يوصي المحرك بـ${bestMoveSan} (${evalBeforeStr} ← ${evalAfterStr}).`
          : `هفوة فادحة تقلب التقييم (${evalBeforeStr} ← ${evalAfterStr}). كان الواجب لعب ${bestMoveSan}.`;
      }
      break;
    }
  }

  return {
    explanationEn,
    explanationAr,
    tacticalIdeaEn,
    tacticalIdeaAr,
    tacticalTag,
  };
}

export function computeMoveAccuracyFromWinLoss(winProbLoss: number): number {
  const clampedLoss = Math.max(0, winProbLoss);
  const acc = 103.1668 * Math.exp(-0.04354 * clampedLoss) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

function emptySideCounts(): SideAccuracyCounts {
  return {
    accuracy: 100,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
    missed_win: 0,
    forced: 0,
    only_move: 0,
    strong_tactical: 0,
  };
}

export function computeGameAnalysisSummary(game: ParsedGame): GameAnalysisSummary {
  const white = emptySideCounts();
  const black = emptySideCounts();
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];

  let bestMoveOfGame: GameMove | undefined;
  let bestPriority = -1;
  let biggestMistake: GameMove | undefined;
  let biggestLoss = -1;
  let mostCriticalMoment: GameMove | undefined;
  let biggestSwing = -1;

  for (let i = 0; i < game.moves.length; i++) {
    const m = game.moves[i];
    if (!m.classification || !m.analysis) continue;

    const target = m.color === 'w' ? white : black;
    target[m.classification] += 1;

    const moveAcc = computeMoveAccuracyFromWinLoss(m.analysis.winProbLoss);
    if (m.color === 'w') whiteAccs.push(moveAcc);
    else blackAccs.push(moveAcc);

    // Best move ranking: brilliant > great > strong_tactical > only_move > best
    const prioMap: Partial<Record<MoveClassification, number>> = {
      brilliant: 5,
      great: 4,
      strong_tactical: 3,
      only_move: 2,
      best: 1,
    };
    const prio = prioMap[m.classification] ?? 0;
    if (prio > bestPriority || (prio === bestPriority && prio > 0 && m.analysis.winProbAfter > (bestMoveOfGame?.analysis?.winProbAfter ?? 0))) {
      bestPriority = prio;
      bestMoveOfGame = m;
    }

    if (m.analysis.winProbLoss > biggestLoss && (m.classification === 'blunder' || m.classification === 'mistake' || m.classification === 'missed_win' || m.classification === 'inaccuracy')) {
      biggestLoss = m.analysis.winProbLoss;
      biggestMistake = m;
    }

    // Critical moment = largest win probability swing in either direction
    const prevWpWhite = evalToWhitePercent(m.analysis.evalBeforeCp, m.analysis.evalBeforeMate);
    const afterWpWhite = evalToWhitePercent(m.analysis.evalAfterCp, m.analysis.evalAfterMate);
    const swing = Math.abs(afterWpWhite - prevWpWhite);
    if (swing > biggestSwing) {
      biggestSwing = swing;
      mostCriticalMoment = m;
    }
  }

  white.accuracy = whiteAccs.length > 0 ? Number((whiteAccs.reduce((a, b) => a + b, 0) / whiteAccs.length).toFixed(1)) : 100;
  black.accuracy = blackAccs.length > 0 ? Number((blackAccs.reduce((a, b) => a + b, 0) / blackAccs.length).toFixed(1)) : 100;

  const summaryEn = `${game.headers.White} (${white.accuracy}% accuracy) vs ${game.headers.Black} (${black.accuracy}% accuracy) in the ${game.openingName}. ${
    bestMoveOfGame ? `Standout move: ${bestMoveOfGame.moveNumber}${bestMoveOfGame.color === 'w' ? '.' : '...'} ${bestMoveOfGame.san}.` : ''
  }`;
  const summaryAr = `${game.headers.White} (دقة ${white.accuracy}%) ضد ${game.headers.Black} (دقة ${black.accuracy}%) في افتتاح ${game.openingName}. ${
    bestMoveOfGame ? `أبرز نقلة: ${bestMoveOfGame.moveNumber}${bestMoveOfGame.color === 'w' ? '.' : '...'} ${bestMoveOfGame.san}.` : ''
  }`;

  return {
    white,
    black,
    bestMoveOfGame,
    biggestMistake,
    mostCriticalMoment,
    openingName: game.openingName,
    eco: game.eco,
    result: game.result,
    summaryEn,
    summaryAr,
  };
}
