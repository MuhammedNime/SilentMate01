import { Chess, type Move } from 'chess.js';
import type { BotProfile, EngineLine } from '../types/chess';
import { StockfishEngine, scoreToCpEquivalent } from './stockfishService';

export interface BotMoveChoice {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  san: string;
  uci: string;
  evalCp?: number;
  evalMate?: number;
}

function toUci(m: Move): string {
  return `${m.from}${m.to}${m.promotion || ''}`;
}

function parseUciMove(chess: Chess, uci: string): Move | null {
  if (!uci || uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = (uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) || undefined;
  const legal = chess.moves({ verbose: true });
  return (
    legal.find(
      (m) => m.from === from && m.to === to && (m.promotion || undefined) === promotion
    ) || null
  );
}

function moverScore(color: 'w' | 'b', cp?: number, mate?: number): number {
  const whiteEq = scoreToCpEquivalent(cp, mate);
  return color === 'w' ? whiteEq : -whiteEq;
}

function computeStyleScore(move: Move, bot: BotProfile): number {
  let score = 0;
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const isCapture = Boolean(move.captured);
  const isCheck = move.san.includes('+') || move.san.includes('#');
  const isCentral = ['d4', 'e4', 'd5', 'e5', 'c4', 'c5', 'f4', 'f5'].includes(move.to);

  if (move.san.includes('#')) return 1000;

  switch (bot.style) {
    case 'aggressive':
    case 'gambit':
      if (isCheck) score += 65 * bot.styleBias;
      if (isCapture) score += 45 * bot.styleBias;
      if (move.piece === 'q' && isCheck) score += 25 * bot.styleBias;
      if (move.piece === 'p' && ['f', 'g', 'h'].includes(move.to[0])) score += 22 * bot.styleBias;
      break;
    case 'tactical':
      if (isCheck) score += 55 * bot.styleBias;
      if (isCapture) score += 50 * bot.styleBias;
      if (move.promotion) score += 80;
      break;
    case 'positional':
      if (isCastle) score += 55 * bot.styleBias;
      if (isCentral) score += 35 * bot.styleBias;
      if (move.piece === 'n' || move.piece === 'b') score += 20 * bot.styleBias;
      break;
    case 'chaotic':
      if (move.piece === 'p') score += 25;
      if (isCapture) score += 30;
      break;
    default:
      if (isCastle) score += 18 * bot.styleBias;
      if (isCentral) score += 12 * bot.styleBias;
      break;
  }

  return score;
}

export async function chooseBotMove(
  engine: StockfishEngine,
  fen: string,
  bot: BotProfile,
  plyCount: number,
  signal?: AbortSignal
): Promise<BotMoveChoice | null> {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;

  const sideToMove = chess.turn();

  // Immediate checkmate or single forced legal move
  if (legal.length === 1) {
    const only = legal[0];
    return {
      from: only.from,
      to: only.to,
      promotion: only.promotion as BotMoveChoice['promotion'],
      san: only.san,
      uci: toUci(only),
    };
  }

  // Run Stockfish MultiPV evaluation calibrated to bot depth
  const multiPv = bot.elo >= 2850 ? 2 : 4;
  const searchDepth = Math.max(4, Math.min(18, bot.depth));
  const lines: EngineLine[] = await engine.analyzePosition(
    fen,
    searchDepth,
    multiPv,
    undefined,
    signal
  );
  if (signal?.aborted) return null;

  const bestLine = lines[0];
  const evalCp = bestLine?.cp;
  const evalMate = bestLine?.mate;
  const bestMoverCp = moverScore(sideToMove, bestLine?.cp, bestLine?.mate);

  // Instant mate-in-1 detection for bots >= 900 Elo
  const mateInOneMove = legal.find((m) => m.san.includes('#'));
  if (mateInOneMove && (bot.elo >= 850 || Math.random() > 0.35)) {
    return {
      from: mateInOneMove.from,
      to: mateInOneMove.to,
      promotion: mateInOneMove.promotion as BotMoveChoice['promotion'],
      san: mateInOneMove.san,
      uci: toUci(mateInOneMove),
      evalCp,
      evalMate,
    };
  }

  // 1. Low/Mid Elo intentional blunder simulation
  const roll = Math.random();
  if (roll < bot.blunderChance) {
    // Low Elo bots sample freely from legal moves or weak MultiPV lines
    if (bot.elo <= 650) {
      const checksOrCaps = legal.filter((m) => m.captured || m.san.includes('+'));
      const pool = checksOrCaps.length > 0 && Math.random() < 0.45 ? checksOrCaps : legal;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return {
        from: pick.from,
        to: pick.to,
        promotion: pick.promotion as BotMoveChoice['promotion'],
        san: pick.san,
        uci: toUci(pick),
        evalCp,
        evalMate,
      };
    }

    // Club / Casual blunder: pick 3rd/4th engine line or random non-mate-in-1 move
    const weakerLines = lines.slice(1).filter((l) => l.bestMoveUci);
    if (weakerLines.length > 0 && Math.random() < 0.7) {
      const pickLine = weakerLines[weakerLines.length - 1];
      const parsed = parseUciMove(chess, pickLine.bestMoveUci);
      if (parsed) {
        return {
          from: parsed.from,
          to: parsed.to,
          promotion: parsed.promotion as BotMoveChoice['promotion'],
          san: parsed.san,
          uci: toUci(parsed),
          evalCp,
          evalMate,
        };
      }
    }

    const pick = legal[Math.floor(Math.random() * legal.length)];
    return {
      from: pick.from,
      to: pick.to,
      promotion: pick.promotion as BotMoveChoice['promotion'],
      san: pick.san,
      uci: toUci(pick),
      evalCp,
      evalMate,
    };
  }

  // 2. Map engine lines to legal moves
  const candidatePool: Array<{
    move: Move;
    moverCp: number;
    rankScore: number;
  }> = [];

  const maxDropCp =
    bot.elo >= 2850
      ? 10
      : bot.elo >= 2500
      ? 25
      : bot.elo >= 2100
      ? 45
      : bot.elo >= 1650
      ? 75
      : bot.elo >= 1200
      ? 125
      : 210;

  for (const line of lines) {
    if (!line.bestMoveUci) continue;
    const parsed = parseUciMove(chess, line.bestMoveUci);
    if (!parsed) continue;
    const lineMoverCp = moverScore(sideToMove, line.cp, line.mate);
    const cpDiff = bestMoverCp - lineMoverCp;
    if (cpDiff > maxDropCp && roll >= bot.blunderChance + bot.inaccuracyChance) {
      continue;
    }
    const styleBonus = computeStyleScore(parsed, bot);
    const openingNoise = plyCount < 10 ? Math.random() * (bot.elo >= 2600 ? 14 : 35) : Math.random() * 12;
    candidatePool.push({
      move: parsed,
      moverCp: lineMoverCp,
      rankScore: lineMoverCp + styleBonus + openingNoise,
    });
  }

  // 3. Inaccuracy roll: select 2nd or 3rd engine candidate when available
  if (
    roll < bot.blunderChance + bot.inaccuracyChance &&
    lines.length > 1
  ) {
    const idx = Math.min(lines.length - 1, Math.random() < 0.65 ? 1 : 2);
    const alt = parseUciMove(chess, lines[idx]?.bestMoveUci || '');
    if (alt) {
      return {
        from: alt.from,
        to: alt.to,
        promotion: alt.promotion as BotMoveChoice['promotion'],
        san: alt.san,
        uci: toUci(alt),
        evalCp,
        evalMate,
      };
    }
  }

  if (candidatePool.length > 0) {
    candidatePool.sort((a, b) => b.rankScore - a.rankScore);
    const chosen = candidatePool[0].move;
    return {
      from: chosen.from,
      to: chosen.to,
      promotion: chosen.promotion as BotMoveChoice['promotion'],
      san: chosen.san,
      uci: toUci(chosen),
      evalCp,
      evalMate,
    };
  }

  // Fallback to bestMove or first legal move
  const fallback =
    (bestLine?.bestMoveUci ? parseUciMove(chess, bestLine.bestMoveUci) : null) || legal[0];
  return {
    from: fallback.from,
    to: fallback.to,
    promotion: fallback.promotion as BotMoveChoice['promotion'],
    san: fallback.san,
    uci: toUci(fallback),
    evalCp,
    evalMate,
  };
}

export async function getPositionEvaluationAndHint(
  engine: StockfishEngine,
  fen: string,
  depth = 12,
  signal?: AbortSignal
): Promise<{
  bestUci?: string;
  bestSan?: string;
  evalCp?: number;
  evalMate?: number;
}> {
  const lines = await engine.analyzePosition(fen, depth, 1, undefined, signal);
  const top = lines[0];
  return {
    bestUci: top?.bestMoveUci,
    bestSan: top?.bestMoveSan,
    evalCp: top?.cp,
    evalMate: top?.mate,
  };
}
