import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  BookmarkPlus,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Copy,
  Cpu,
  Download,
  FlipVertical2,
  GitBranch,
  Monitor,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { BOARD_THEMES, PIECE_THEMES } from '../data/themesAndTemplates';
import type { Translations } from '../i18n/translations';
import { downloadAnnotatedPgn } from '../services/annotatedPgnService';
import { playLiveMoveSound } from '../services/audioMixerService';
import { buildParsedGameFromMoves, evalToWhitePercent, formatEval } from '../services/chessService';
import { computeGameAnalysisSummary } from '../services/moveExplanationService';
import { detectOpeningNovelty, type NoveltyDetectionResult } from '../services/openingNoveltyService';
import { StockfishEngine, analyzeFullGameWithStockfish } from '../services/stockfishService';
import type {
  AppSettings,
  ArrowDisplayOptions,
  BoardArrow,
  BoardThemeId,
  EngineLine,
  GameMove,
  Language,
  ParsedGame,
  PieceThemeId,
} from '../types/chess';
import { GameSummaryReport } from './GameSummaryReport';
import { InteractiveChessboard } from './InteractiveChessboard';
import { CLASSIFICATION_META, MoveAnalysisCard } from './MoveAnalysisCard';
import { ObsLiveOverlayModal } from './ObsLiveOverlayModal';

interface GameAnalyzerProps {
  t: Translations;
  lang: Language;
  game: ParsedGame;
  appSettings: AppSettings;
  onGameChange: (game: ParsedGame) => void;
  onSaveGame: (game: ParsedGame) => void;
  onSendToStudio: (game: ParsedGame) => void;
}

interface VariationState {
  baseFen: string;
  pvUci: string[];
  pvSan: string[];
  stepIndex: number;
  title: string;
}

interface VerifiedStep {
  from: string;
  to: string;
  color: 'w' | 'b';
  step: number;
  san: string;
}

function verifyContinuationSteps(startFen: string, pvUci: string[], maxSteps = 4): VerifiedStep[] {
  const steps: VerifiedStep[] = [];
  try {
    const sim = new Chess(startFen);
    for (let i = 0; i < pvUci.length && steps.length < maxSteps; i++) {
      const uci = pvUci[i];
      if (!uci || uci.length < 4) break;
      const moved = sim.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      if (!moved) break;
      steps.push({
        from: moved.from,
        to: moved.to,
        color: moved.color,
        step: i + 1,
        san: moved.san,
      });
    }
  } catch {
    return steps;
  }
  return steps;
}

function uciToSanList(startFen: string, pvUci: string[]): string[] {
  const out: string[] = [];
  try {
    const sim = new Chess(startFen);
    for (const uci of pvUci) {
      if (!uci || uci.length < 4) break;
      const moved = sim.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      if (!moved) break;
      out.push(moved.san);
    }
  } catch {
    return out;
  }
  return out;
}

function getEvalMarkerColor(move: GameMove): string {
  if (move.classification === 'brilliant') return '#22D3EE';
  if (move.classification === 'great') return '#38BDF8';
  if (move.classification === 'blunder' || move.classification === 'missed_win') return '#F87171';
  if (move.classification === 'mistake') return '#FB923C';
  if (move.classification === 'inaccuracy') return '#FBBF24';
  if (move.analysis?.isCriticalMoment || move.classification === 'strong_tactical') return '#D4A853';
  return '#34D399';
}

export const GameAnalyzer: React.FC<GameAnalyzerProps> = ({
  t,
  lang,
  game,
  appSettings,
  onGameChange,
  onSaveGame,
  onSendToStudio,
}) => {
  const [plyIndex, setPlyIndex] = useState<number>(game.moves.length);
  const [redoStack, setRedoStack] = useState<
    Array<{ from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }>
  >([]);
  const [flipped, setFlipped] = useState(false);
  const [boardTheme, setBoardTheme] = useState<BoardThemeId>(appSettings.defaultBoardTheme);
  const [pieceTheme, setPieceTheme] = useState<PieceThemeId>(appSettings.defaultPieceTheme);

  // Replay & Variation / Compare States
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [comparingBest, setComparingBest] = useState(false);
  const [variationState, setVariationState] = useState<VariationState | null>(null);
  const [hoveredGraphPly, setHoveredGraphPly] = useState<number | null>(null);

  // Configurable 6-Color Arrow System
  const [arrowOptions, setArrowOptions] = useState<ArrowDisplayOptions>({
    showBestMove: true,
    showPlayedThreat: true,
    showAlternatives: true,
    showContinuation: true,
    showSequenceNumbers: true,
  });

  // Live Stockfish Position Engine
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [engineSearching, setEngineSearching] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const liveEngineRef = useRef<StockfishEngine | null>(null);

  // Full Game Analysis
  const [analyzingGame, setAnalyzingGame] = useState(false);
  const [fullProgress, setFullProgress] = useState(0);
  const fullAbortRef = useRef<AbortController | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [noveltyLoading, setNoveltyLoading] = useState(false);
  const [noveltyResult, setNoveltyResult] = useState<NoveltyDetectionResult | null>(null);
  const [obsOverlayOpen, setObsOverlayOpen] = useState(false);

  useEffect(() => {
    setPlyIndex(game.moves.length);
    setRedoStack([]);
    setVariationState(null);
    setComparingBest(false);
    setAutoPlaying(false);
    setNoveltyResult(null);
  }, [game.id]);

  // Reset compare mode if moving away or move doesn't support comparison
  const currentMoveObj = plyIndex > 0 ? game.moves[plyIndex - 1] : undefined;
  const nextMoveObj = plyIndex < game.moves.length ? game.moves[plyIndex] : undefined;

  useEffect(() => {
    if (!currentMoveObj?.analysis || currentMoveObj.analysis.bestMoveUci === currentMoveObj.uci) {
      setComparingBest(false);
    }
  }, [plyIndex, currentMoveObj]);

  // Auto-play main game timer
  useEffect(() => {
    if (!autoPlaying) return;
    if (variationState) {
      setAutoPlaying(false);
      return;
    }
    if (plyIndex >= game.moves.length) {
      setAutoPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const nextPly = plyIndex + 1;
      const m = game.moves[nextPly - 1];
      if (m) {
        playLiveMoveSound({
          captured: m.captured,
          isCastleKingside: m.isCastleKingside,
          isCastleQueenside: m.isCastleQueenside,
          promotion: m.promotion,
          isCheck: m.isCheck,
          isCheckmate: m.isCheckmate,
        });
      }
      setPlyIndex(nextPly);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [autoPlaying, plyIndex, game.moves, variationState]);

  const currentFen = useMemo(() => {
    if (plyIndex <= 0 || game.moves.length === 0) return game.initialFen;
    return game.moves[Math.min(plyIndex, game.moves.length) - 1].afterFen;
  }, [game, plyIndex]);

  const currentLastMove = useMemo(() => {
    if (plyIndex <= 0 || game.moves.length === 0) return null;
    const m = game.moves[Math.min(plyIndex, game.moves.length) - 1];
    return { from: m.from, to: m.to };
  }, [game, plyIndex]);

  // Compute displayed board position (supports Variation Explorer, Compare Played vs Best, and normal game ply)
  const { displayFen, displayLastMove } = useMemo(() => {
    if (variationState) {
      try {
        const sim = new Chess(variationState.baseFen);
        let last: { from: string; to: string } | null = null;
        for (let i = 0; i < variationState.stepIndex && i < variationState.pvUci.length; i++) {
          const uci = variationState.pvUci[i];
          const moved = sim.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
          });
          if (!moved) break;
          last = { from: moved.from, to: moved.to };
        }
        return { displayFen: sim.fen(), displayLastMove: last };
      } catch {
        return { displayFen: variationState.baseFen, displayLastMove: null };
      }
    }

    if (comparingBest && currentMoveObj) {
      return {
        displayFen: currentMoveObj.beforeFen,
        displayLastMove:
          plyIndex > 1 ? { from: game.moves[plyIndex - 2].from, to: game.moves[plyIndex - 2].to } : null,
      };
    }

    return { displayFen: currentFen, displayLastMove: currentLastMove };
  }, [variationState, comparingBest, currentMoveObj, plyIndex, game.moves, currentFen, currentLastMove]);

  // Compute multi-color verified visual arrows directly for displayFen
  const boardArrows = useMemo<BoardArrow[]>(() => {
    const out: BoardArrow[] = [];
    const seenKeys = new Set<string>();
    const pushUnique = (arrow: BoardArrow) => {
      const k = `${arrow.from}-${arrow.to}-${arrow.color}`;
      if (!seenKeys.has(k) && /^[a-h][1-8]$/.test(arrow.from) && /^[a-h][1-8]$/.test(arrow.to)) {
        seenKeys.add(k);
        out.push(arrow);
      }
    };

    // 1. Variation Explorer Mode: upcoming continuation steps with numbers
    if (variationState) {
      const remaining = variationState.pvUci.slice(variationState.stepIndex);
      const steps = verifyContinuationSteps(displayFen, remaining, 4);
      steps.forEach((st, idx) => {
        const color =
          idx === 0 ? 'green' : idx === 1 ? 'blue' : idx === 2 ? 'orange' : 'cyan';
        if (idx === 0 && !arrowOptions.showBestMove) return;
        if (idx > 0 && !arrowOptions.showContinuation) return;
        pushUnique({
          from: st.from,
          to: st.to,
          color,
          label: arrowOptions.showSequenceNumbers ? String(idx + 1) : undefined,
        });
      });
      return out;
    }

    // 2. Compare Played vs Best Mode (displayFen === currentMoveObj.beforeFen)
    if (comparingBest && currentMoveObj?.analysis) {
      const detail = currentMoveObj.analysis;
      if (arrowOptions.showBestMove) {
        const bestSteps = verifyContinuationSteps(displayFen, detail.bestContinuationUci, 3);
        bestSteps.forEach((st, idx) => {
          if (idx === 0) {
            pushUnique({
              from: st.from,
              to: st.to,
              color: 'green',
              label: arrowOptions.showSequenceNumbers ? '1' : undefined,
            });
          } else if (arrowOptions.showContinuation) {
            pushUnique({
              from: st.from,
              to: st.to,
              color: idx === 1 ? 'blue' : 'orange',
              label: arrowOptions.showSequenceNumbers ? String(idx + 1) : undefined,
            });
          }
        });
      }

      if (arrowOptions.showPlayedThreat && currentMoveObj.uci !== detail.bestMoveUci) {
        const playedColor =
          currentMoveObj.classification === 'blunder' ||
          currentMoveObj.classification === 'mistake' ||
          currentMoveObj.classification === 'missed_win' ||
          currentMoveObj.classification === 'inaccuracy'
            ? 'red'
            : 'cyan';
        pushUnique({
          from: currentMoveObj.from,
          to: currentMoveObj.to,
          color: playedColor,
          dashed: true,
        });
      }

      if (arrowOptions.showAlternatives && detail.alternativeMoveUci && detail.alternativeMoveUci.length >= 4) {
        const altSteps = verifyContinuationSteps(displayFen, [detail.alternativeMoveUci], 1);
        if (altSteps[0]) {
          pushUnique({ from: altSteps[0].from, to: altSteps[0].to, color: 'yellow' });
        }
      }
      return out;
    }

    // 3. Normal Game Analysis Position (displayFen === currentFen)
    if (currentMoveObj?.analysis) {
      const detail = currentMoveObj.analysis;
      const cls = currentMoveObj.classification;

      // Show refutation / punishment or brilliant tactical follow-up starting from currentFen
      if (detail.opponentReplyUci.length > 0) {
        const replySteps = verifyContinuationSteps(displayFen, detail.opponentReplyUci, 3);
        if (cls === 'blunder' || cls === 'mistake' || cls === 'missed_win') {
          if (arrowOptions.showPlayedThreat && replySteps[0]) {
            pushUnique({
              from: replySteps[0].from,
              to: replySteps[0].to,
              color: 'red',
              label: arrowOptions.showSequenceNumbers ? '1' : undefined,
            });
          }
          if (arrowOptions.showContinuation) {
            replySteps.slice(1).forEach((st, idx) => {
              pushUnique({
                from: st.from,
                to: st.to,
                color: idx === 0 ? 'orange' : 'blue',
                label: arrowOptions.showSequenceNumbers ? String(idx + 2) : undefined,
              });
            });
          }
        } else if (cls === 'brilliant' || cls === 'great' || cls === 'strong_tactical') {
          if (arrowOptions.showPlayedThreat && replySteps[0]) {
            pushUnique({
              from: replySteps[0].from,
              to: replySteps[0].to,
              color: 'blue',
              label: arrowOptions.showSequenceNumbers ? '1' : undefined,
            });
          }
          if (arrowOptions.showContinuation && replySteps[1]) {
            pushUnique({
              from: replySteps[1].from,
              to: replySteps[1].to,
              color: 'cyan',
              label: arrowOptions.showSequenceNumbers ? '2' : undefined,
            });
          }
          if (arrowOptions.showContinuation && replySteps[2]) {
            pushUnique({
              from: replySteps[2].from,
              to: replySteps[2].to,
              color: 'orange',
              label: arrowOptions.showSequenceNumbers ? '3' : undefined,
            });
          }
        }
      }
    }

    // If next move in game is analyzed (or live engine lines exist), overlay best / alt / continuation for currentFen
    if (nextMoveObj?.analysis) {
      const nextDetail = nextMoveObj.analysis;
      if (arrowOptions.showBestMove && nextDetail.bestContinuationUci.length > 0) {
        const bestSteps = verifyContinuationSteps(displayFen, nextDetail.bestContinuationUci, 3);
        if (bestSteps[0]) {
          const firstColor =
            nextMoveObj.classification === 'brilliant' && nextMoveObj.uci === nextDetail.bestMoveUci
              ? 'cyan'
              : 'green';
          pushUnique({
            from: bestSteps[0].from,
            to: bestSteps[0].to,
            color: firstColor,
            label: arrowOptions.showSequenceNumbers ? '1' : undefined,
          });
        }
        if (arrowOptions.showContinuation) {
          bestSteps.slice(1).forEach((st, idx) => {
            pushUnique({
              from: st.from,
              to: st.to,
              color: idx === 0 ? 'blue' : 'orange',
              label: arrowOptions.showSequenceNumbers ? String(idx + 2) : undefined,
            });
          });
        }
      }
      if (
        arrowOptions.showPlayedThreat &&
        (nextMoveObj.classification === 'blunder' ||
          nextMoveObj.classification === 'mistake' ||
          nextMoveObj.classification === 'missed_win') &&
        nextMoveObj.uci !== nextDetail.bestMoveUci
      ) {
        pushUnique({
          from: nextMoveObj.from,
          to: nextMoveObj.to,
          color: 'red',
          dashed: true,
        });
      }
      if (arrowOptions.showAlternatives && nextDetail.alternativeMoveUci) {
        const altSteps = verifyContinuationSteps(displayFen, [nextDetail.alternativeMoveUci], 1);
        if (altSteps[0]) {
          pushUnique({ from: altSteps[0].from, to: altSteps[0].to, color: 'yellow' });
        }
      }
    } else if (engineEnabled && engineLines.length > 0) {
      const pv1 = engineLines[0];
      const pv2 = engineLines[1];
      if (arrowOptions.showBestMove && pv1?.pvUci.length) {
        const liveSteps = verifyContinuationSteps(displayFen, pv1.pvUci, 3);
        if (liveSteps[0]) {
          pushUnique({
            from: liveSteps[0].from,
            to: liveSteps[0].to,
            color: 'green',
            label: arrowOptions.showSequenceNumbers && liveSteps.length > 1 ? '1' : undefined,
          });
        }
        if (arrowOptions.showContinuation) {
          liveSteps.slice(1).forEach((st, idx) => {
            pushUnique({
              from: st.from,
              to: st.to,
              color: idx === 0 ? 'blue' : 'orange',
              label: arrowOptions.showSequenceNumbers ? String(idx + 2) : undefined,
            });
          });
        }
      }
      if (arrowOptions.showAlternatives && pv2?.bestMoveUci) {
        const altSteps = verifyContinuationSteps(displayFen, [pv2.bestMoveUci], 1);
        if (altSteps[0]) {
          pushUnique({ from: altSteps[0].from, to: altSteps[0].to, color: 'yellow' });
        }
      }
    }

    return out;
  }, [
    variationState,
    comparingBest,
    currentMoveObj,
    nextMoveObj,
    displayFen,
    arrowOptions,
    engineEnabled,
    engineLines,
  ]);

  // Run Stockfish live position evaluation whenever displayFen changes
  useEffect(() => {
    if (!engineEnabled || analyzingGame) {
      return;
    }

    if (!liveEngineRef.current) {
      liveEngineRef.current = new StockfishEngine();
    }

    const abort = new AbortController();
    setEngineSearching(true);
    setEngineError(null);

    liveEngineRef.current
      .analyzePosition(
        displayFen,
        appSettings.stockfishDepth,
        appSettings.stockfishMultiPv,
        (lines) => {
          if (!abort.signal.aborted) {
            setEngineLines(lines);
          }
        },
        abort.signal
      )
      .then((finalLines) => {
        if (!abort.signal.aborted) {
          setEngineLines(finalLines);
          setEngineSearching(false);
        }
      })
      .catch((err) => {
        if (!abort.signal.aborted) {
          setEngineError(err instanceof Error ? err.message : 'Stockfish worker unavailable');
          setEngineSearching(false);
        }
      });

    return () => {
      abort.abort();
      liveEngineRef.current?.stop();
    };
  }, [displayFen, engineEnabled, analyzingGame, appSettings.stockfishDepth, appSettings.stockfishMultiPv]);

  useEffect(() => {
    return () => {
      liveEngineRef.current?.terminate();
      liveEngineRef.current = null;
    };
  }, []);

  const jumpToPly = (targetPly: number) => {
    setAutoPlaying(false);
    setVariationState(null);
    setComparingBest(false);
    setPlyIndex(Math.max(0, Math.min(game.moves.length, targetPly)));
  };

  const handleInteractiveMove = (move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
    if (variationState) {
      // Allow playing forward manually inside Variation Explorer
      const testChess = new Chess(displayFen);
      try {
        const moved = testChess.move(move);
        if (!moved) return;
        playLiveMoveSound({
          captured: moved.captured as 'p' | 'n' | 'b' | 'r' | 'q' | undefined,
          isCastleKingside: moved.flags.includes('k'),
          isCastleQueenside: moved.flags.includes('q'),
          promotion: moved.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
          isCheck: testChess.inCheck(),
          isCheckmate: testChess.isCheckmate(),
        });
        const newUci = `${moved.from}${moved.to}${moved.promotion || ''}`;
        const updatedUci = [...variationState.pvUci.slice(0, variationState.stepIndex), newUci];
        setVariationState({
          ...variationState,
          pvUci: updatedUci,
          pvSan: uciToSanList(variationState.baseFen, updatedUci),
          stepIndex: updatedUci.length,
        });
      } catch {
        // illegal
      }
      return;
    }

    const baseMoves = game.moves.slice(0, plyIndex).map((m) => ({
      from: m.from,
      to: m.to,
      promotion: m.promotion,
    }));
    const testChess = new Chess(currentFen);
    try {
      const moved = testChess.move(move);
      if (!moved) return;
      playLiveMoveSound({
        captured: moved.captured as 'p' | 'n' | 'b' | 'r' | 'q' | undefined,
        isCastleKingside: moved.flags.includes('k'),
        isCastleQueenside: moved.flags.includes('q'),
        promotion: moved.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
        isCheck: testChess.inCheck(),
        isCheckmate: testChess.isCheckmate(),
      });
      const nextGame = buildParsedGameFromMoves(
        [...baseMoves, move],
        game.initialFen,
        game.headers
      );
      onGameChange({ ...nextGame, id: game.id });
      setPlyIndex(nextGame.moves.length);
      setRedoStack([]);
      setComparingBest(false);
    } catch {
      // illegal move
    }
  };

  const handleUndo = () => {
    if (variationState) {
      if (variationState.stepIndex > 0) {
        setVariationState({ ...variationState, stepIndex: variationState.stepIndex - 1 });
      }
      return;
    }
    if (plyIndex <= 0) return;
    const removed = game.moves[plyIndex - 1];
    setRedoStack((prev) => [{ from: removed.from, to: removed.to, promotion: removed.promotion }, ...prev]);
    setPlyIndex(plyIndex - 1);
  };

  const handleRedo = () => {
    if (variationState) {
      if (variationState.stepIndex < variationState.pvUci.length) {
        setVariationState({ ...variationState, stepIndex: variationState.stepIndex + 1 });
      }
      return;
    }
    if (plyIndex < game.moves.length) {
      setPlyIndex(plyIndex + 1);
      return;
    }
    if (redoStack.length > 0) {
      const [next, ...rest] = redoStack;
      setRedoStack(rest);
      handleInteractiveMove(next);
    }
  };

  const handleResetGame = () => {
    setAutoPlaying(false);
    setVariationState(null);
    setComparingBest(false);
    const fresh = buildParsedGameFromMoves([], undefined, {
      White: 'White',
      Black: 'Black',
      Event: 'New Analysis Board',
    });
    onGameChange(fresh);
    setPlyIndex(0);
    setRedoStack([]);
  };

  const handleFullGameAnalysis = async () => {
    if (analyzingGame) {
      fullAbortRef.current?.abort();
      setAnalyzingGame(false);
      return;
    }
    if (game.moves.length === 0) return;

    setAutoPlaying(false);
    liveEngineRef.current?.stop();
    setAnalyzingGame(true);
    setFullProgress(0);

    const controller = new AbortController();
    fullAbortRef.current = controller;
    const worker = new StockfishEngine();

    try {
      const analyzed = await analyzeFullGameWithStockfish(
        worker,
        game.moves,
        game.initialFen,
        Math.min(12, appSettings.stockfishDepth),
        (ply, total, updatedMoves) => {
          setFullProgress(Math.round((ply / total) * 100));
          onGameChange({ ...game, moves: updatedMoves });
        },
        controller.signal
      );
      onGameChange({ ...game, moves: analyzed });
    } catch {
      // aborted
    } finally {
      worker.terminate();
      setAnalyzingGame(false);
    }
  };

  const handleExploreLine = (baseFen: string, pvUci: string[], title: string, stepIndex = 1) => {
    if (!pvUci || pvUci.length === 0) return;
    setAutoPlaying(false);
    setComparingBest(false);
    const pvSan = uciToSanList(baseFen, pvUci);
    setVariationState({
      baseFen,
      pvUci,
      pvSan,
      stepIndex: Math.min(Math.max(0, stepIndex), pvUci.length),
      title,
    });
  };

  const topLine = engineLines[0];
  const displayEvalCp = topLine?.cp ?? currentMoveObj?.evalCp;
  const displayEvalMate = topLine?.mate ?? currentMoveObj?.evalMate;
  const whitePct = evalToWhitePercent(displayEvalCp, displayEvalMate);

  const hasAnalyzedMoves = useMemo(
    () => game.moves.some((m) => Boolean(m.classification && m.analysis)),
    [game.moves]
  );

  const gameSummary = useMemo(
    () => (hasAnalyzedMoves ? computeGameAnalysisSummary(game) : null),
    [hasAnalyzedMoves, game]
  );

  const summaryCounters = useMemo(() => {
    const counts = { brilliantGreat: 0, best: 0, mistakes: 0, blunders: 0 };
    for (const m of game.moves) {
      if (m.classification === 'brilliant' || m.classification === 'great' || m.classification === 'strong_tactical') {
        counts.brilliantGreat++;
      } else if (m.classification === 'best' || m.classification === 'book' || m.classification === 'excellent') {
        counts.best++;
      } else if (m.classification === 'inaccuracy' || m.classification === 'mistake') {
        counts.mistakes++;
      } else if (m.classification === 'blunder' || m.classification === 'missed_win') {
        counts.blunders++;
      }
    }
    return counts;
  }, [game.moves]);

  const movePairs = useMemo(() => {
    const pairs: Array<{ moveNumber: number; white?: GameMove; black?: GameMove }> = [];
    for (let i = 0; i < game.moves.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: game.moves[i],
        black: game.moves[i + 1],
      });
    }
    return pairs;
  }, [game.moves]);

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedNotice(label);
    setTimeout(() => setCopiedNotice(null), 1800);
  };

  const handleDetectNovelty = async () => {
    if (noveltyLoading || game.moves.length < 4) return;
    setNoveltyLoading(true);
    try {
      const res = await detectOpeningNovelty(game, { lang });
      setNoveltyResult(res);
      if (res.found && res.noveltyPly) {
        onGameChange({
          ...game,
          noveltyPly: res.noveltyPly,
          noveltySan: res.noveltySan,
        });
        jumpToPly(res.noveltyPly);
      }
    } finally {
      setNoveltyLoading(false);
    }
  };

  const hoveredGraphMove =
    hoveredGraphPly && hoveredGraphPly > 0 ? game.moves[hoveredGraphPly - 1] : undefined;

  return (
    <div className="space-y-6 pb-10 min-w-0">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 min-w-0">
        {/* Left: Eval Bar, Chessboard, Variation Bar & Arrow Controls */}
        <div className="xl:col-span-6 min-w-0 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#12151C] p-3.5 sm:p-5 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-white break-words">{game.title}</h1>
                <p className="text-xs text-gray-400">
                  {game.eco} · {game.openingName}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <select
                  value={boardTheme}
                  onChange={(e) => setBoardTheme(e.target.value as BoardThemeId)}
                  aria-label={t.studio.boardTheme}
                  className="flex-1 sm:flex-initial min-w-0 rounded-lg bg-[#0B0D11] border border-white/12 px-2.5 py-1.5 text-xs text-gray-200"
                >
                  {Object.values(BOARD_THEMES).map((bt) => (
                    <option key={bt.id} value={bt.id}>
                      {lang === 'ar' ? bt.nameAr : bt.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={pieceTheme}
                  onChange={(e) => setPieceTheme(e.target.value as PieceThemeId)}
                  aria-label={t.studio.pieceDesign}
                  className="flex-1 sm:flex-initial min-w-0 rounded-lg bg-[#0B0D11] border border-white/12 px-2.5 py-1.5 text-xs text-gray-200"
                >
                  {Object.values(PIECE_THEMES).map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {lang === 'ar' ? pt.nameAr : pt.nameEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Active Mode Banner (Variation Explorer or Compare Played vs Best) */}
            {variationState && (
              <div className="rounded-xl bg-[#D4A853]/12 border border-[#D4A853]/35 px-3 py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#D4A853]">
                    <GitBranch className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {t.analyze.variationMode}: {variationState.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setVariationState((v) =>
                          v ? { ...v, stepIndex: Math.max(0, v.stepIndex - 1) } : null
                        )
                      }
                      disabled={variationState.stepIndex <= 0}
                      aria-label="Variation Back"
                      className="p-1 rounded bg-white/8 hover:bg-white/15 disabled:opacity-40 text-white cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setVariationState((v) =>
                          v ? { ...v, stepIndex: Math.min(v.pvUci.length, v.stepIndex + 1) } : null
                        )
                      }
                      disabled={variationState.stepIndex >= variationState.pvUci.length}
                      aria-label="Variation Forward"
                      className="p-1 rounded bg-white/8 hover:bg-white/15 disabled:opacity-40 text-white cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariationState(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B0D11] hover:bg-white/10 text-xs font-semibold text-white border border-white/12 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>{t.analyze.returnToGame}</span>
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1" dir="ltr">
                  {variationState.pvSan.map((san, idx) => (
                    <button
                      key={`${san}-${idx}`}
                      type="button"
                      onClick={() =>
                        setVariationState((v) => (v ? { ...v, stepIndex: idx + 1 } : null))
                      }
                      className={`px-2 py-0.5 rounded text-xs font-mono cursor-pointer ${
                        variationState.stepIndex === idx + 1
                          ? 'bg-[#D4A853] text-[#0B0D11] font-bold'
                          : 'bg-[#0B0D11] text-gray-200 hover:bg-white/10'
                      }`}
                    >
                      {san}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!variationState && comparingBest && currentMoveObj?.analysis && (
              <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/30 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-emerald-200 font-medium">
                  {lang === 'ar'
                    ? `مقارنة: الملعوب (${currentMoveObj.san}) مقابل الأفضل (${currentMoveObj.analysis.bestMoveSan})`
                    : `Comparing Played (${currentMoveObj.san}) vs Best (${currentMoveObj.analysis.bestMoveSan})`}
                </span>
                <button
                  type="button"
                  onClick={() => setComparingBest(false)}
                  className="px-2.5 py-1 rounded bg-[#0B0D11] text-gray-200 hover:bg-white/10 border border-white/12 font-semibold cursor-pointer"
                >
                  {t.actions.close}
                </button>
              </div>
            )}

            <div className="flex items-stretch gap-3">
              {/* Vertical Stockfish Evaluation Bar */}
              <div className="w-6 rounded-md bg-[#0A0C10] border border-white/12 overflow-hidden flex flex-col justify-between relative shrink-0">
                <div
                  className="w-full bg-[#F1F5F9] transition-all duration-300"
                  style={{
                    height: `${whitePct}%`,
                    marginTop: flipped ? 0 : 'auto',
                  }}
                />
                <span className="absolute inset-x-0 top-1 text-center text-[9px] font-mono font-bold text-gray-400">
                  {formatEval(displayEvalCp, displayEvalMate)}
                </span>
              </div>

              <div className="flex-1 min-w-0 max-w-[560px] mx-auto">
                <InteractiveChessboard
                  fen={displayFen}
                  boardTheme={boardTheme}
                  pieceTheme={pieceTheme}
                  flipped={flipped}
                  lastMove={displayLastMove}
                  arrows={boardArrows}
                  showArrowLabels={arrowOptions.showSequenceNumbers}
                  onMove={handleInteractiveMove}
                  promotionTitle={t.analyze.choosePromotion}
                />
              </div>
            </div>

            {/* Arrow Display Config & Color Legend */}
            <div className="rounded-xl bg-[#0B0D11] border border-white/8 px-3 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-gray-400">{t.analyze.arrowsTitle}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setArrowOptions((o) => ({ ...o, showBestMove: !o.showBestMove }))}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                      arrowOptions.showBestMove
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-white/4 border-white/8 text-gray-400'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                    <span>{t.analyze.arrowBest}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setArrowOptions((o) => ({ ...o, showPlayedThreat: !o.showPlayedThreat }))}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                      arrowOptions.showPlayedThreat
                        ? 'bg-red-500/15 border-red-500/35 text-red-300'
                        : 'bg-white/4 border-white/8 text-gray-400'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                    <span>{t.analyze.arrowThreat}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setArrowOptions((o) => ({ ...o, showAlternatives: !o.showAlternatives }))}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                      arrowOptions.showAlternatives
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        : 'bg-white/4 border-white/8 text-gray-400'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#EAB308]" />
                    <span>{t.analyze.arrowAlt}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setArrowOptions((o) => ({ ...o, showContinuation: !o.showContinuation }))}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                      arrowOptions.showContinuation
                        ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                        : 'bg-white/4 border-white/8 text-gray-400'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#3B82F6]" />
                    <span>{t.analyze.arrowSequence}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setArrowOptions((o) => ({ ...o, showSequenceNumbers: !o.showSequenceNumbers }))
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono font-semibold cursor-pointer border ${
                      arrowOptions.showSequenceNumbers
                        ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                        : 'bg-white/4 border-white/8 text-gray-400'
                    }`}
                  >
                    <span>#</span>
                    <span>{t.analyze.arrowNumbers}</span>
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-gray-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#06B6D4]" />
                  {lang === 'ar' ? 'فكرة عبقرية' : 'Brilliant Idea'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#3B82F6]" />
                  {lang === 'ar' ? 'رد الخصم / دفاع' : 'Opponent Reply'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#F97316]" />
                  {lang === 'ar' ? 'تكملة هجومية' : 'Attack Follow-up'}
                </span>
              </div>
            </div>

            {/* Board Navigation & Manipulation Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => jumpToPly(0)}
                  aria-label="Start"
                  className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-gray-200 cursor-pointer"
                >
                  <ChevronFirst className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToPly(plyIndex - 1)}
                  aria-label="Previous"
                  className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-gray-200 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVariationState(null);
                    setComparingBest(false);
                    if (plyIndex >= game.moves.length) {
                      setPlyIndex(0);
                    }
                    setAutoPlaying((p) => !p);
                  }}
                  aria-label={autoPlaying ? 'Pause Replay' : 'Auto Replay'}
                  className={`p-2 rounded-lg cursor-pointer ${
                    autoPlaying
                      ? 'bg-[#D4A853] text-[#0B0D11]'
                      : 'bg-white/8 hover:bg-white/14 text-white'
                  }`}
                >
                  {autoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => jumpToPly(plyIndex + 1)}
                  aria-label="Next"
                  className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-gray-200 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToPly(game.moves.length)}
                  aria-label="End"
                  className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-gray-200 cursor-pointer"
                >
                  <ChevronLast className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!variationState && plyIndex <= 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 disabled:opacity-40 text-xs text-gray-200 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>{t.actions.undo}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={
                    variationState
                      ? variationState.stepIndex >= variationState.pvUci.length
                      : plyIndex >= game.moves.length && redoStack.length === 0
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 disabled:opacity-40 text-xs text-gray-200 cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>{t.actions.redo}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-gray-200 cursor-pointer"
                >
                  <FlipVertical2 className="w-3.5 h-3.5" />
                  <span>{t.actions.flipBoard}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetGame}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-gray-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t.actions.reset}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Actions, Live Engine, Move Analysis Card, Eval Graph & Move Notation */}
        <div className="xl:col-span-6 min-w-0 space-y-4">
          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSendToStudio(game)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <Clapperboard className="w-4 h-4" />
              <span>{t.actions.openInStudio}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSaveGame(game);
                setCopiedNotice(lang === 'ar' ? 'تم الحفظ في مبارياتي' : 'Saved to My Games');
                setTimeout(() => setCopiedNotice(null), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-white whitespace-nowrap cursor-pointer"
            >
              <BookmarkPlus className="w-4 h-4 text-[#D4A853]" />
              <span>{t.actions.saveGame}</span>
            </button>

            <button
              type="button"
              onClick={() => copyText(displayFen, 'FEN copied')}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs font-medium text-gray-200 whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{t.actions.copyFen}</span>
            </button>

            <button
              type="button"
              onClick={() => copyText(game.pgn, 'PGN copied')}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs font-medium text-gray-200 whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{t.actions.copyPgn}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                downloadAnnotatedPgn(game, { lang }).catch(() => {});
                setCopiedNotice(lang === 'ar' ? 'تم تصدير PGN المُعلَّق' : 'Annotated PGN Exported');
                setTimeout(() => setCopiedNotice(null), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-semibold text-emerald-300 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'PGN مُعلَّق' : 'Annotated PGN'}</span>
            </button>

            <button
              type="button"
              disabled={noveltyLoading || game.moves.length < 4}
              onClick={handleDetectNovelty}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-semibold text-amber-300 whitespace-nowrap cursor-pointer disabled:opacity-45"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {noveltyLoading
                  ? lang === 'ar'
                    ? 'جاري الكشف...'
                    : 'Scanning...'
                  : lang === 'ar'
                  ? 'كشف النقلة الجديدة (TN)'
                  : 'Detect Novelty'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setObsOverlayOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 whitespace-nowrap cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'بث OBS' : 'OBS Overlay'}</span>
            </button>

            {copiedNotice && <span className="text-xs text-emerald-400 font-medium">{copiedNotice}</span>}
          </div>

          {noveltyResult && (
            <div className="rounded-xl border border-[#D4A853]/35 bg-[#D4A853]/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="font-bold text-[#D4A853]">
                  {noveltyResult.found
                    ? lang === 'ar'
                      ? '⚡ نقلة نظرية جديدة (Lichess Masters)'
                      : '⚡ Opening Novelty Detected (Lichess Masters)'
                    : lang === 'ar'
                    ? 'نتيجة فحص الافتتاحية'
                    : 'Opening Theory Scan'}
                </p>
                <p className="text-gray-200">
                  {lang === 'ar' ? noveltyResult.summaryAr : noveltyResult.summaryEn}
                </p>
              </div>
              {noveltyResult.found && noveltyResult.noveltyPly && (
                <button
                  type="button"
                  onClick={() => jumpToPly(noveltyResult.noveltyPly!)}
                  className="px-2.5 py-1 rounded-lg bg-[#D4A853] text-[#0B0D11] text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  {noveltyResult.noveltyMoveNumber}
                  {noveltyResult.noveltyColor === 'w' ? '.' : '...'} {noveltyResult.noveltySan}
                </button>
              )}
            </div>
          )}

          {/* Live Stockfish 19 Panel */}
          <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#34D399]" />
                <h2 className="text-sm font-bold text-white">{t.analyze.engineTitle}</h2>
                <span className="text-xs font-mono text-gray-400 tabular-nums">
                  {t.analyze.depth} {topLine?.depth ?? 0}/{appSettings.stockfishDepth}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEngineEnabled((e) => !e)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    engineEnabled
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-white/8 text-gray-300'
                  }`}
                >
                  {engineEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{engineEnabled ? t.analyze.engineRunning : t.analyze.enginePaused}</span>
                </button>

                <button
                  type="button"
                  onClick={handleFullGameAnalysis}
                  disabled={game.moves.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853]/15 hover:bg-[#D4A853]/25 border border-[#D4A853]/35 text-[#D4A853] text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  <span>
                    {analyzingGame
                      ? `${t.actions.stopAnalysis} (${fullProgress}%)`
                      : t.actions.analyzeFullGame}
                  </span>
                </button>
              </div>
            </div>

            {engineError ? (
              <p className="text-xs text-red-400">{engineError}</p>
            ) : (
              <div className="space-y-1.5" dir="ltr">
                {engineLines.length === 0 && engineSearching && (
                  <p className="text-xs text-gray-400 font-mono">Calculating Stockfish 19 lines...</p>
                )}
                {engineLines.map((line) => (
                  <button
                    key={line.multipv}
                    type="button"
                    onClick={() =>
                      line.pvUci.length > 0 &&
                      handleExploreLine(
                        displayFen,
                        line.pvUci,
                        `Stockfish #${line.multipv}: ${line.bestMoveSan}`,
                        1
                      )
                    }
                    className="w-full text-left flex items-center gap-3 rounded-lg bg-[#0B0D11] hover:bg-white/6 border border-white/6 px-3 py-2 text-xs font-mono cursor-pointer transition-colors"
                  >
                    <span
                      className={`w-14 font-bold tabular-nums shrink-0 ${
                        (line.mate !== undefined ? line.mate > 0 : (line.cp ?? 0) >= 0)
                          ? 'text-emerald-400'
                          : 'text-red-400'
                      }`}
                    >
                      {formatEval(line.cp, line.mate)}
                    </span>
                    <span className="text-gray-200 truncate">{line.pvSan.join(' ')}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Quick Summary Strip */}
            {hasAnalyzedMoves && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/8 text-center">
                <div className="p-2 rounded-lg bg-[#0B0D11]">
                  <p className="text-[11px] text-gray-400">
                    {lang === 'ar' ? 'عبقرية / رائعة' : 'Brilliant / Great'}
                  </p>
                  <p className="text-sm font-mono font-bold text-cyan-400 tabular-nums">
                    {summaryCounters.brilliantGreat}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-[#0B0D11]">
                  <p className="text-[11px] text-gray-400">{t.analyze.bestMoves}</p>
                  <p className="text-sm font-mono font-bold text-emerald-400 tabular-nums">
                    {summaryCounters.best}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-[#0B0D11]">
                  <p className="text-[11px] text-gray-400">{t.analyze.mistakes}</p>
                  <p className="text-sm font-mono font-bold text-orange-400 tabular-nums">
                    {summaryCounters.mistakes}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-[#0B0D11]">
                  <p className="text-[11px] text-gray-400">{t.analyze.blunders}</p>
                  <p className="text-sm font-mono font-bold text-red-400 tabular-nums">
                    {summaryCounters.blunders}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Detailed Move Analysis & Bilingual Explanation Panel */}
          <MoveAnalysisCard
            t={t}
            lang={lang}
            move={currentMoveObj}
            onExploreLine={handleExploreLine}
            comparingBest={comparingBest}
            onComparePlayedVsBest={() => {
              setVariationState(null);
              setComparingBest((v) => !v);
            }}
          />

          {/* Interactive Evaluation Timeline Graph */}
          {game.moves.some((m) => m.evalCp !== undefined || m.evalMate !== undefined) && (
            <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-gray-300">{t.analyze.evalGraph}</h3>
                {hoveredGraphMove ? (
                  <span className="text-[11px] font-mono text-gray-200 tabular-nums" dir="ltr">
                    {hoveredGraphMove.moveNumber}
                    {hoveredGraphMove.color === 'w' ? '.' : '...'} {hoveredGraphMove.san} (
                    {formatEval(hoveredGraphMove.evalCp, hoveredGraphMove.evalMate)})
                  </span>
                ) : (
                  <span className="text-[11px] text-gray-500">
                    {lang === 'ar' ? 'انقر على أي نقطة للانتقال للنقلة' : 'Click any point to jump to move'}
                  </span>
                )}
              </div>

              <div className="w-full h-28 bg-[#0B0D11] rounded-lg border border-white/6 p-2">
                <svg
                  viewBox={`0 0 ${Math.max(120, game.moves.length * 12)} 100`}
                  className="w-full h-full cursor-pointer"
                  preserveAspectRatio="none"
                  onClick={(e) => {
                    if (game.moves.length === 0) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const clickedIdx = Math.min(
                      game.moves.length,
                      Math.max(1, Math.round(relX * (game.moves.length - 1)) + 1)
                    );
                    jumpToPly(clickedIdx);
                  }}
                >
                  <defs>
                    <clipPath id="zigrax-white-half">
                      <rect x="0" y="0" width={Math.max(120, game.moves.length * 12)} height="50" />
                    </clipPath>
                    <clipPath id="zigrax-black-half">
                      <rect x="0" y="50" width={Math.max(120, game.moves.length * 12)} height="50" />
                    </clipPath>
                  </defs>

                  {/* Center Equal Line */}
                  <line
                    x1="0"
                    y1="50"
                    x2={Math.max(120, game.moves.length * 12)}
                    y2="50"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />

                  {/* White / Black Advantage Area Fills */}
                  {game.moves.length > 0 && (() => {
                    const pts = game.moves.map((m, idx) => {
                      const x = idx * 12 + 6;
                      const y = 100 - evalToWhitePercent(m.evalCp, m.evalMate);
                      return `${x},${y}`;
                    });
                    const firstX = 6;
                    const lastX = (game.moves.length - 1) * 12 + 6;
                    const areaPoints = `${firstX},50 ${pts.join(' ')} ${lastX},50`;
                    return (
                      <>
                        <polygon
                          points={areaPoints}
                          fill="rgba(241, 245, 249, 0.22)"
                          clipPath="url(#zigrax-white-half)"
                        />
                        <polygon
                          points={areaPoints}
                          fill="rgba(212, 168, 83, 0.16)"
                          clipPath="url(#zigrax-black-half)"
                        />
                        <polyline fill="none" stroke="#D4A853" strokeWidth="1.8" points={pts.join(' ')} />
                      </>
                    );
                  })()}

                  {/* Active Ply Marker */}
                  {plyIndex > 0 && (
                    <line
                      x1={(plyIndex - 1) * 12 + 6}
                      y1="0"
                      x2={(plyIndex - 1) * 12 + 6}
                      y2="100"
                      stroke="#34D399"
                      strokeWidth="1.5"
                    />
                  )}

                  {/* Clickable Move Classification Markers */}
                  {game.moves.map((m, idx) => {
                    const x = idx * 12 + 6;
                    const y = 100 - evalToWhitePercent(m.evalCp, m.evalMate);
                    const isSpecial =
                      m.classification === 'brilliant' ||
                      m.classification === 'great' ||
                      m.classification === 'blunder' ||
                      m.classification === 'mistake' ||
                      m.classification === 'missed_win' ||
                      m.analysis?.isCriticalMoment;
                    const color = getEvalMarkerColor(m);
                    return (
                      <circle
                        key={m.ply}
                        cx={x}
                        cy={y}
                        r={plyIndex === m.ply ? 3.2 : isSpecial ? 2.4 : 1.3}
                        fill={color}
                        stroke="#0B0D11"
                        strokeWidth="0.6"
                        onMouseEnter={() => setHoveredGraphPly(m.ply)}
                        onMouseLeave={() => setHoveredGraphPly(null)}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          jumpToPly(m.ply);
                        }}
                      />
                    );
                  })}
                </svg>
              </div>
            </div>
          )}

          {/* Move History Grid */}
          <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-gray-300">{t.analyze.moveHistory}</h3>
              <span className="text-xs font-mono text-gray-400 tabular-nums">
                {plyIndex} / {game.moves.length}
              </span>
            </div>

            <div className="max-h-[260px] overflow-y-auto overflow-x-hidden space-y-1 pr-1" dir="ltr">
              {movePairs.length === 0 ? (
                <p className="text-xs text-gray-500 py-4 text-center">
                  Drag or tap a piece on the board to start recording moves.
                </p>
              ) : (
                movePairs.map((pair) => (
                  <div
                    key={pair.moveNumber}
                    className="grid grid-cols-12 items-center text-xs font-mono rounded-lg hover:bg-white/4 px-2 py-1"
                  >
                    <span className="col-span-2 text-gray-500 tabular-nums">{pair.moveNumber}.</span>
                    {[pair.white, pair.black].map((m, idx) => {
                      if (!m) return <span key={idx} className="col-span-5" />;
                      const isActive = plyIndex === m.ply && !variationState;
                      const badge = m.classification ? CLASSIFICATION_META[m.classification] : null;
                      return (
                        <button
                          key={m.ply}
                          type="button"
                          onClick={() => jumpToPly(m.ply)}
                          className={`col-span-5 text-left px-2 py-1 rounded flex items-center justify-between cursor-pointer ${
                            isActive ? 'bg-[#D4A853]/20 text-[#D4A853] font-bold' : 'text-gray-200 hover:bg-white/6'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1">
                            <span>{m.san}</span>
                            {game.noveltyPly === m.ply && (
                              <span
                                className="px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-extrabold"
                                title={lang === 'ar' ? 'نقلة نظرية جديدة' : 'Theoretical Novelty'}
                              >
                                TN
                              </span>
                            )}
                          </span>
                          {badge && (
                            <span
                              className="text-[10px] font-bold px-1 rounded"
                              style={{ color: badge.color }}
                              title={lang === 'ar' ? badge.labelAr : badge.labelEn}
                            >
                              {badge.symbol}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full Game Analysis Summary Report */}
      {gameSummary && (
        <GameSummaryReport
          t={t}
          lang={lang}
          summary={gameSummary}
          whiteName={game.headers.White}
          blackName={game.headers.Black}
          onJumpToPly={jumpToPly}
        />
      )}

      {/* Clean OBS Live Broadcast Overlay Modal */}
      <ObsLiveOverlayModal
        open={obsOverlayOpen}
        onClose={() => setObsOverlayOpen(false)}
        lang={lang}
        game={game}
        initialPly={plyIndex}
        boardTheme={boardTheme}
        pieceTheme={pieceTheme}
        initialFlipped={flipped}
        liveEvalCp={displayEvalCp}
        liveEvalMate={displayEvalMate}
        arrows={boardArrows}
      />
    </div>
  );
};
