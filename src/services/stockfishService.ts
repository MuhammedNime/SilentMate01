import { Chess } from 'chess.js';
import type { EngineLine, GameMove, MoveClassification } from '../types/chess';
import { evalToWhitePercent } from './chessService';
import {
  buildMoveExplanations,
  verifyBoardTactics,
  type VerifiedTactics,
} from './moveExplanationService';

function uciLineToSan(fen: string, pvUci: string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of pvUci) {
    if (!uci || uci.length < 4) break;
    try {
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const moved = chess.move({ from, to, promotion });
      if (!moved) break;
      sans.push(moved.san);
    } catch {
      break;
    }
  }
  return sans;
}

export class StockfishEngine {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private listeners: Set<(line: string) => void> = new Set();
  private isDisposed = false;

  private async ensureWorker(): Promise<Worker> {
    if (this.isDisposed) {
      throw new Error('StockfishEngine has been disposed.');
    }
    if (this.worker && this.readyPromise) {
      await this.readyPromise;
      return this.worker;
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let worker: Worker;
      try {
        worker = new Worker('/stockfish/stockfish-19-lite-single.js');
      } catch {
        try {
          worker = new Worker('/stockfish/stockfish-19-asm.js');
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Failed to start Stockfish Web Worker'));
          return;
        }
      }

      this.worker = worker;
      let uciOk = false;

      const timeoutId = window.setTimeout(() => {
        if (!uciOk) {
          worker.terminate();
          try {
            const asmWorker = new Worker('/stockfish/stockfish-19-asm.js');
            this.worker = asmWorker;
            asmWorker.onmessage = (ev) => handleMsg(String(ev.data || ''));
            asmWorker.postMessage('uci');
          } catch {
            reject(new Error('Stockfish initialization timed out'));
          }
        }
      }, 8000);

      const handleMsg = (raw: string) => {
        const lines = raw.split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          if (trimmed === 'uciok' && !uciOk) {
            uciOk = true;
            this.worker?.postMessage('isready');
          } else if (trimmed === 'readyok') {
            window.clearTimeout(timeoutId);
            resolve();
          }
          for (const cb of this.listeners) {
            cb(trimmed);
          }
        }
      };

      worker.onmessage = (ev) => handleMsg(String(ev.data || ''));
      worker.onerror = (err) => {
        window.clearTimeout(timeoutId);
        reject(new Error(err.message || 'Stockfish worker error'));
      };

      worker.postMessage('uci');
    });

    await this.readyPromise;
    return this.worker!;
  }

  public stop() {
    if (this.worker) {
      this.worker.postMessage('stop');
    }
  }

  public terminate() {
    this.isDisposed = true;
    if (this.worker) {
      try {
        this.worker.postMessage('quit');
      } catch {
        // ignore
      }
      this.worker.terminate();
      this.worker = null;
    }
    this.readyPromise = null;
    this.listeners.clear();
  }

  public async analyzePosition(
    fen: string,
    depth = 14,
    multiPv = 3,
    onProgress?: (lines: EngineLine[]) => void,
    signal?: AbortSignal
  ): Promise<EngineLine[]> {
    const worker = await this.ensureWorker();
    const chess = new Chess(fen);

    if (chess.isGameOver()) {
      if (chess.isCheckmate()) {
        const mateScore = chess.turn() === 'w' ? -1 : 1;
        return [
          {
            multipv: 1,
            depth: 0,
            mate: mateScore,
            nps: 0,
            nodes: 0,
            pvUci: [],
            pvSan: [],
            bestMoveUci: '',
            bestMoveSan: '',
          },
        ];
      }
      return [
        {
          multipv: 1,
          depth: 0,
          cp: 0,
          nps: 0,
          nodes: 0,
          pvUci: [],
          pvSan: [],
          bestMoveUci: '',
          bestMoveSan: '',
        },
      ];
    }

    const sideToMove = chess.turn();
    const linesMap = new Map<number, EngineLine>();

    return new Promise<EngineLine[]>((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        this.listeners.delete(onLine);
        if (signal) {
          signal.removeEventListener('abort', onAbort);
        }
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        worker.postMessage('stop');
        cleanup();
        resolve(Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv));
      };

      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort);
      }

      const onLine = (line: string) => {
        if (settled) return;

        if (line.startsWith('info ') && line.includes(' pv ')) {
          const depthMatch = /\bdepth (\d+)/.exec(line);
          const multipvMatch = /\bmultipv (\d+)/.exec(line);
          const cpMatch = /\bscore cp (-?\d+)/.exec(line);
          const mateMatch = /\bscore mate (-?\d+)/.exec(line);
          const npsMatch = /\bnps (\d+)/.exec(line);
          const nodesMatch = /\bnodes (\d+)/.exec(line);
          const pvMatch = /\bpv (.+)$/.exec(line);

          if (!pvMatch) return;
          const pvUci = pvMatch[1].trim().split(/\s+/);
          const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
          const d = depthMatch ? Number(depthMatch[1]) : 1;
          const nps = npsMatch ? Number(npsMatch[1]) : 0;
          const nodes = nodesMatch ? Number(nodesMatch[1]) : 0;

          let cp: number | undefined;
          let mate: number | undefined;
          if (cpMatch) {
            const rawCp = Number(cpMatch[1]);
            cp = sideToMove === 'b' ? -rawCp : rawCp;
          } else if (mateMatch) {
            const rawMate = Number(mateMatch[1]);
            mate = sideToMove === 'b' ? -rawMate : rawMate;
          }

          const pvSan = uciLineToSan(fen, pvUci.slice(0, 8));
          const parsedLine: EngineLine = {
            multipv,
            depth: d,
            cp,
            mate,
            nps,
            nodes,
            pvUci,
            pvSan,
            bestMoveUci: pvUci[0] || '',
            bestMoveSan: pvSan[0] || pvUci[0] || '',
          };

          linesMap.set(multipv, parsedLine);
          if (onProgress) {
            onProgress(Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv));
          }
        } else if (line.startsWith('bestmove ')) {
          settled = true;
          cleanup();
          const sorted = Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv);
          if (sorted.length === 0) {
            const bm = line.split(/\s+/)[1] || '';
            const san = bm && bm !== '(none)' ? uciLineToSan(fen, [bm])[0] || bm : '';
            resolve([
              {
                multipv: 1,
                depth,
                cp: 0,
                nps: 0,
                nodes: 0,
                pvUci: bm ? [bm] : [],
                pvSan: san ? [san] : [],
                bestMoveUci: bm,
                bestMoveSan: san,
              },
            ]);
          } else {
            resolve(sorted);
          }
        }
      };

      this.listeners.add(onLine);

      try {
        worker.postMessage('stop');
        worker.postMessage(`setoption name MultiPV value ${Math.max(1, Math.min(4, multiPv))}`);
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(`go depth ${Math.max(4, Math.min(22, depth))}`);
      } catch (err) {
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error('Failed to send UCI command'));
      }
    });
  }
}

export function scoreToCpEquivalent(cp?: number, mate?: number): number {
  if (mate !== undefined) {
    return mate > 0 ? 1500 - Math.min(50, mate) * 10 : -1500 + Math.min(50, Math.abs(mate)) * 10;
  }
  return cp ?? 0;
}

function getMoverWinProb(color: 'w' | 'b', cp?: number, mate?: number): number {
  const whitePct = evalToWhitePercent(cp, mate);
  return color === 'w' ? whitePct : 100 - whitePct;
}

export function classifyMoveDetailed(params: {
  move: GameMove;
  tactics: VerifiedTactics;
  beforeLines: EngineLine[];
  afterLine?: EngineLine;
}): {
  cpLoss: number;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  classification: MoveClassification;
  isCriticalMoment: boolean;
} {
  const { move, tactics, beforeLines, afterLine } = params;
  const pv1 = beforeLines[0];
  const pv2 = beforeLines[1];

  const beforeCp = pv1?.cp;
  const beforeMate = pv1?.mate;
  const afterCp = afterLine?.cp ?? (move.isCheckmate ? (move.color === 'w' ? 1500 : -1500) : 0);
  const afterMate = afterLine?.mate;

  const beforeEq = scoreToCpEquivalent(beforeCp, beforeMate);
  const afterEq = scoreToCpEquivalent(afterCp, afterMate);

  const moverBeforeEq = move.color === 'w' ? beforeEq : -beforeEq;
  const moverAfterEq = move.color === 'w' ? afterEq : -afterEq;

  const cpLoss = Math.max(0, Math.round(moverBeforeEq - moverAfterEq));
  const winProbBefore = getMoverWinProb(move.color, beforeCp, beforeMate);
  const winProbAfter = getMoverWinProb(move.color, afterCp, afterMate);
  const winProbLoss = Math.max(0, Number((winProbBefore - winProbAfter).toFixed(2)));

  // Gap between PV1 and PV2 from mover's perspective
  const pv2Eq = pv2 ? scoreToCpEquivalent(pv2.cp, pv2.mate) : undefined;
  const moverPv2Eq = pv2Eq !== undefined ? (move.color === 'w' ? pv2Eq : -pv2Eq) : undefined;
  const secondBestGapCp = moverPv2Eq !== undefined ? Math.max(0, moverBeforeEq - moverPv2Eq) : 0;
  const winProbPv2 = pv2 ? getMoverWinProb(move.color, pv2.cp, pv2.mate) : undefined;
  const secondBestWinGap = winProbPv2 !== undefined ? Math.max(0, winProbBefore - winProbPv2) : 0;

  const playedBest = Boolean(pv1?.bestMoveUci && move.uci === pv1.bestMoveUci);
  const isCriticalMoment =
    Math.abs(winProbAfter - winProbBefore) >= 12 || secondBestWinGap >= 15 || tactics.isSacrifice;

  // 1. Forced Move (strictly 1 legal move)
  if (tactics.legalMovesCount === 1) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'forced', isCriticalMoment };
  }

  // 2. Missed Win (had forced mate or >=82% win prob / +300cp, dropped to drawish >= -40cp & < +140cp without self-blundering into lost)
  const hadClearWin = (beforeMate !== undefined && (move.color === 'w' ? beforeMate > 0 : beforeMate < 0)) || moverBeforeEq >= 280;
  const stillNotLost = moverAfterEq >= -60 && moverAfterEq <= 145 && afterMate === undefined;
  if (!playedBest && hadClearWin && stillNotLost && winProbLoss >= 14) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'missed_win', isCriticalMoment: true };
  }

  // 3. Blunder
  const allowedMate =
    afterMate !== undefined && (move.color === 'w' ? afterMate < 0 : afterMate > 0);
  const lostForcedMateToLosing =
    beforeMate !== undefined &&
    (move.color === 'w' ? beforeMate > 0 : beforeMate < 0) &&
    moverAfterEq < 100;
  const stillClearlyWinning =
    !allowedMate && (moverAfterEq >= 150 || (afterMate !== undefined && (move.color === 'w' ? afterMate > 0 : afterMate < 0)));
  if (!playedBest && !stillClearlyWinning && (winProbLoss >= 20 || (cpLoss >= 260 && winProbLoss >= 14) || allowedMate || lostForcedMateToLosing)) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'blunder', isCriticalMoment: true };
  }

  // 4. Mistake
  if (!playedBest && ((!stillClearlyWinning && (winProbLoss >= 10 || (cpLoss >= 120 && winProbLoss >= 8))) || (stillClearlyWinning && winProbLoss >= 18))) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'mistake', isCriticalMoment };
  }

  // 5. Inaccuracy
  if (!playedBest && (winProbLoss >= 5 || (cpLoss >= 50 && winProbLoss >= 4.2))) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'inaccuracy', isCriticalMoment };
  }

  // 6. Book Move (early opening theory within top balance)
  if (move.ply <= 8 && cpLoss <= 25 && Math.abs(moverAfterEq) <= 130 && !tactics.isSacrifice) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'book', isCriticalMoment: false };
  }

  // 7. Brilliant Move (!!) — Real verified sacrifice + top move + strong resulting position + non-trivial gap (or mate-forcing sacrifice)
  const deliversForcedMate = afterMate !== undefined && (move.color === 'w' ? afterMate > 0 : afterMate < 0);
  const pv2IsNotSameQuickMate = !pv2?.mate || (deliversForcedMate && secondBestGapCp >= 20);
  if (
    tactics.isSacrifice &&
    (playedBest || cpLoss <= 18) &&
    moverAfterEq >= 110 &&
    (moverBeforeEq < 750 || (deliversForcedMate && pv2IsNotSameQuickMate)) &&
    (secondBestGapCp >= 75 || move.isCheck || (pv1?.pvUci.length ?? 0) >= 3)
  ) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'brilliant', isCriticalMoment: true };
  }

  // 8. Only Move — Multiple legal moves, played best/near-best, alternatives lose >= 18% win prob or >= 180cp
  if ((playedBest || cpLoss <= 15) && tactics.legalMovesCount > 1 && (secondBestWinGap >= 18 || secondBestGapCp >= 180)) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'only_move', isCriticalMoment: true };
  }

  // 9. Great Move (!) — Finds critical move significantly outperforming PV2 and swinging/securing position
  if (
    (playedBest || cpLoss <= 15) &&
    (secondBestGapCp >= 105 || secondBestWinGap >= 10) &&
    moverBeforeEq < 160 &&
    moverAfterEq >= 90
  ) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'great', isCriticalMoment: true };
  }

  // 10. Strong Tactical Move — High-accuracy tactical strike (fork, check, promotion, king-zone attack)
  if (
    (playedBest || cpLoss <= 24) &&
    (tactics.doubleAttackCount >= 2 ||
      (move.isCheck && moverAfterEq >= 40) ||
      Boolean(move.promotion) ||
      (tactics.attacksEnemyKingZone && tactics.capturesEqualOrHigher && moverAfterEq >= 60))
  ) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'strong_tactical', isCriticalMoment };
  }

  // 11. Best Move
  if (playedBest || cpLoss <= 12 || winProbLoss <= 1.2) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'best', isCriticalMoment };
  }

  // 12. Excellent Move
  if (cpLoss <= 28 || winProbLoss <= 2.8) {
    return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'excellent', isCriticalMoment };
  }

  // 13. Good Move
  return { cpLoss, winProbBefore, winProbAfter, winProbLoss, classification: 'good', isCriticalMoment };
}

export async function analyzeFullGameWithStockfish(
  engine: StockfishEngine,
  moves: GameMove[],
  initialFen: string,
  depth: number,
  onMoveAnalyzed: (plyIndex: number, total: number, updatedMoves: GameMove[]) => void,
  signal?: AbortSignal
): Promise<GameMove[]> {
  if (moves.length === 0) return [];

  const updated = moves.map((m) => ({ ...m }));

  // Analyze starting position with MultiPV=3
  let beforeLines = await engine.analyzePosition(initialFen, depth, 3, undefined, signal);

  for (let i = 0; i < updated.length; i++) {
    if (signal?.aborted) break;

    const move = updated[i];
    // Evaluate afterFen with MultiPV=3 so it serves both as after-eval/refutation AND next ply's before-lines
    const afterLines = await engine.analyzePosition(move.afterFen, depth, 3, undefined, signal);
    if (signal?.aborted) break;

    const afterLine = afterLines[0];
    const beforeBest = beforeLines[0];
    const beforeAlt = beforeLines[1];

    const tactics = verifyBoardTactics(move);
    const verdict = classifyMoveDetailed({
      move,
      tactics,
      beforeLines,
      afterLine,
    });

    const evalAfterCp = afterLine?.mate !== undefined ? undefined : afterLine?.cp ?? (move.isCheckmate ? (move.color === 'w' ? 1500 : -1500) : 0);
    const evalAfterMate = afterLine?.mate;

    const bestMoveSan = beforeBest?.bestMoveSan || move.san;
    const bestMoveUci = beforeBest?.bestMoveUci || move.uci;
    const bestContinuationSan = beforeBest?.pvSan ?? [bestMoveSan];
    const bestContinuationUci = beforeBest?.pvUci ?? [bestMoveUci];
    const opponentReplySan = afterLine?.pvSan ?? [];
    const opponentReplyUci = afterLine?.pvUci ?? [];

    // Pick alternative candidate distinct from played move
    const altLine =
      beforeBest && beforeBest.bestMoveUci !== move.uci
        ? beforeAlt
        : beforeAlt;

    const explanations = buildMoveExplanations({
      move,
      classification: verdict.classification,
      tactics,
      evalBeforeCp: beforeBest?.cp,
      evalBeforeMate: beforeBest?.mate,
      evalAfterCp,
      evalAfterMate,
      bestMoveSan,
      bestContinuationSan,
      opponentReplySan,
    });

    updated[i] = {
      ...move,
      evalCp: evalAfterCp,
      evalMate: evalAfterMate,
      bestMoveSan,
      bestMoveUci,
      pvSan: bestContinuationSan,
      cpLoss: verdict.cpLoss,
      classification: verdict.classification,
      analysis: {
        evalBeforeCp: beforeBest?.cp,
        evalBeforeMate: beforeBest?.mate,
        evalAfterCp,
        evalAfterMate,
        winProbBefore: verdict.winProbBefore,
        winProbAfter: verdict.winProbAfter,
        winProbLoss: verdict.winProbLoss,
        depth: beforeBest?.depth || afterLine?.depth || depth,
        bestMoveSan,
        bestMoveUci,
        bestContinuationSan,
        bestContinuationUci,
        opponentReplySan,
        opponentReplyUci,
        alternativeMoveSan: altLine?.bestMoveSan,
        alternativeMoveUci: altLine?.bestMoveUci,
        alternativeContinuationSan: altLine?.pvSan,
        alternativeContinuationUci: altLine?.pvUci,
        isSacrifice: tactics.isSacrifice,
        isCriticalMoment: verdict.isCriticalMoment,
        tacticalTag: explanations.tacticalTag,
        explanationEn: explanations.explanationEn,
        explanationAr: explanations.explanationAr,
        tacticalIdeaEn: explanations.tacticalIdeaEn,
        tacticalIdeaAr: explanations.tacticalIdeaAr,
      },
    };

    beforeLines = afterLines;
    onMoveAnalyzed(i + 1, updated.length, [...updated]);
  }

  return updated;
}
