import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  ArrowLeftRight,
  Bookmark,
  Bot,
  Check,
  Clapperboard,
  Clock,
  Cpu,
  Crown,
  Eraser,
  Flag,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  StepForward,
  Swords,
  Undo2,
  X,
} from 'lucide-react';
import { CHESS_BOTS, OPENING_PRESETS, TIME_CONTROLS } from '../data/chessBots';
import { BOARD_THEMES } from '../data/themesAndTemplates';
import type { Translations } from '../i18n/translations';
import { triggerHaptic } from '../services/androidNativeService';
import { playLiveMoveSound } from '../services/audioMixerService';
import { chooseBotMove, getPositionEvaluationAndHint } from '../services/botEngineService';
import {
  buildParsedGameFromMoves,
  computeCapturedAndMaterial,
  evalToWhitePercent,
  formatEval,
  isValidFen,
} from '../services/chessService';
import { findLocalPlayerPortrait } from '../services/playerPortraitService';
import { StockfishEngine } from '../services/stockfishService';
import type {
  AppSettings,
  BoardArrow,
  BoardThemeId,
  BotProfile,
  BotTier,
  Language,
  ParsedGame,
  TimeControlSpec,
} from '../types/chess';
import { InteractiveChessboard } from './InteractiveChessboard';
import { PieceSvg } from './PieceSvg';

const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface PlayBotsArenaProps {
  t: Translations;
  lang: Language;
  appSettings: AppSettings;
  activeGame: ParsedGame;
  initialCustomFen?: string | null;
  onClearInitialCustomFen?: () => void;
  onSendToStudio: (game: ParsedGame) => void;
  onSendToAnalyzer: (game: ParsedGame) => void;
  onSaveGame: (game: ParsedGame) => Promise<void>;
}

interface MoveRecord {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  color: 'w' | 'b';
  captured?: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastleKingside: boolean;
  isCastleQueenside: boolean;
}

const PALETTE: Array<{ type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' }> = [
  { type: 'k', color: 'w' },
  { type: 'q', color: 'w' },
  { type: 'r', color: 'w' },
  { type: 'b', color: 'w' },
  { type: 'n', color: 'w' },
  { type: 'p', color: 'w' },
  { type: 'k', color: 'b' },
  { type: 'q', color: 'b' },
  { type: 'r', color: 'b' },
  { type: 'b', color: 'b' },
  { type: 'n', color: 'b' },
  { type: 'p', color: 'b' },
];

function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = Math.ceil(safe / 1000);
  if (safe > 0 && safe < 10000) {
    return `0:0${(safe / 1000).toFixed(1)}`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const PlayBotsArena: React.FC<PlayBotsArenaProps> = ({
  t,
  lang,
  appSettings,
  activeGame,
  initialCustomFen,
  onClearInitialCustomFen,
  onSendToStudio,
  onSendToAnalyzer,
  onSaveGame,
}) => {
  // Arena mode & participant setup
  const [arenaMode, setArenaMode] = useState<'human_vs_bot' | 'bot_vs_bot'>('human_vs_bot');
  const [humanSidePref, setHumanSidePref] = useState<'w' | 'b' | 'random'>('w');
  const [humanColor, setHumanColor] = useState<'w' | 'b'>('w');

  const [opponentBot, setOpponentBot] = useState<BotProfile>(
    () => CHESS_BOTS.find((b) => b.id === 'elena_1500') || CHESS_BOTS[6]
  );
  const [whiteBot, setWhiteBot] = useState<BotProfile>(
    () => CHESS_BOTS.find((b) => b.id === 'tal_style_2420') || CHESS_BOTS[14]
  );
  const [blackBot, setBlackBot] = useState<BotProfile>(
    () => CHESS_BOTS.find((b) => b.id === 'karpov_style_2280') || CHESS_BOTS[13]
  );
  const [botPickSlot, setBotPickSlot] = useState<'white' | 'black'>('white');
  const [tierFilter, setTierFilter] = useState<'all' | BotTier>('all');

  // Position & opening setup
  const [startFen, setStartFen] = useState<string>(STANDARD_FEN);
  const [startLabelEn, setStartLabelEn] = useState<string>('Standard Game');
  const [startLabelAr, setStartLabelAr] = useState<string>('الوضعية القياسية');
  const [startEco, setStartEco] = useState<string>('A00');
  const [designerOpen, setDesignerOpen] = useState<boolean>(false);
  const [designerTab, setDesignerTab] = useState<'presets' | 'custom'>('presets');
  const [customFenInput, setCustomFenInput] = useState<string>(STANDARD_FEN);
  const [customSanInput, setCustomSanInput] = useState<string>('');
  const [customSanError, setCustomSanError] = useState<string | null>(null);
  const [selectedBrush, setSelectedBrush] = useState<
    { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' } | 'erase'
  >({ type: 'q', color: 'w' });

  // Time control & board preferences
  const [timeControl, setTimeControl] = useState<TimeControlSpec>(TIME_CONTROLS[0]);
  const [whiteTimeMs, setWhiteTimeMs] = useState<number>(0);
  const [blackTimeMs, setBlackTimeMs] = useState<number>(0);
  const [boardFlipped, setBoardFlipped] = useState<boolean>(false);
  const [boardThemeOverride, setBoardThemeOverride] = useState<BoardThemeId | null>(null);
  const [showEvalBar, setShowEvalBar] = useState<boolean>(true);
  const [evalCp, setEvalCp] = useState<number | undefined>(0);
  const [evalMate, setEvalMate] = useState<number | undefined>(undefined);

  // Bot vs Bot controls
  const [bvbRunning, setBvbRunning] = useState<boolean>(false);
  const [bvbDelayMs, setBvbDelayMs] = useState<number>(850);

  // Live game state
  const [currentFen, setCurrentFen] = useState<string>(STANDARD_FEN);
  const [movesHistory, setMovesHistory] = useState<MoveRecord[]>([]);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hintLoading, setHintLoading] = useState<boolean>(false);
  const [botThinking, setBotThinking] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [gameOverState, setGameOverState] = useState<{
    result: '1-0' | '0-1' | '1/2-1/2';
    reasonEn: string;
    reasonAr: string;
  } | null>(null);

  const engineRef = useRef<StockfishEngine | null>(null);
  const sessionIdRef = useRef<number>(1);
  const botAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const activeBoardTheme = boardThemeOverride || appSettings.defaultBoardTheme;
  const activePieceTheme = appSettings.defaultPieceTheme;

  // Ensure Stockfish engine instance
  const getEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new StockfishEngine();
    }
    return engineRef.current;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      botAbortRef.current?.abort();
      engineRef.current?.terminate();
      engineRef.current = null;
    };
  }, []);

  // Derive active side-to-move from live FEN
  const liveChess = useMemo(() => {
    try {
      return new Chess(currentFen);
    } catch {
      return new Chess(STANDARD_FEN);
    }
  }, [currentFen]);

  const activeTurn = liveChess.turn(); // 'w' | 'b'

  // Determine White & Black participants
  const whiteParticipant = useMemo(() => {
    if (arenaMode === 'bot_vs_bot') {
      return {
        isBot: true,
        bot: whiteBot,
        name: lang === 'ar' ? whiteBot.nameAr : whiteBot.nameEn,
        elo: String(whiteBot.elo),
        title: whiteBot.title,
        monogram: whiteBot.monogram,
        accent: whiteBot.accentColor,
        avatarUrl: whiteBot.portraitLookup
          ? findLocalPlayerPortrait(whiteBot.portraitLookup)?.imageUrl
          : undefined,
      };
    }
    if (humanColor === 'w') {
      return {
        isBot: false,
        bot: null,
        name: lang === 'ar' ? 'أنت' : 'You',
        elo: lang === 'ar' ? 'لاعب' : 'Player',
        title: '',
        monogram: 'YOU',
        accent: '#D4A853',
        avatarUrl: undefined,
      };
    }
    return {
      isBot: true,
      bot: opponentBot,
      name: lang === 'ar' ? opponentBot.nameAr : opponentBot.nameEn,
      elo: String(opponentBot.elo),
      title: opponentBot.title,
      monogram: opponentBot.monogram,
      accent: opponentBot.accentColor,
      avatarUrl: opponentBot.portraitLookup
        ? findLocalPlayerPortrait(opponentBot.portraitLookup)?.imageUrl
        : undefined,
    };
  }, [arenaMode, whiteBot, humanColor, opponentBot, lang]);

  const blackParticipant = useMemo(() => {
    if (arenaMode === 'bot_vs_bot') {
      return {
        isBot: true,
        bot: blackBot,
        name: lang === 'ar' ? blackBot.nameAr : blackBot.nameEn,
        elo: String(blackBot.elo),
        title: blackBot.title,
        monogram: blackBot.monogram,
        accent: blackBot.accentColor,
        avatarUrl: blackBot.portraitLookup
          ? findLocalPlayerPortrait(blackBot.portraitLookup)?.imageUrl
          : undefined,
      };
    }
    if (humanColor === 'b') {
      return {
        isBot: false,
        bot: null,
        name: lang === 'ar' ? 'أنت' : 'You',
        elo: lang === 'ar' ? 'لاعب' : 'Player',
        title: '',
        monogram: 'YOU',
        accent: '#D4A853',
        avatarUrl: undefined,
      };
    }
    return {
      isBot: true,
      bot: opponentBot,
      name: lang === 'ar' ? opponentBot.nameAr : opponentBot.nameEn,
      elo: String(opponentBot.elo),
      title: opponentBot.title,
      monogram: opponentBot.monogram,
      accent: opponentBot.accentColor,
      avatarUrl: opponentBot.portraitLookup
        ? findLocalPlayerPortrait(opponentBot.portraitLookup)?.imageUrl
        : undefined,
    };
  }, [arenaMode, blackBot, humanColor, opponentBot, lang]);

  const startFreshMatch = useCallback(
    (opts?: {
      fen?: string;
      mode?: 'human_vs_bot' | 'bot_vs_bot';
      sidePref?: 'w' | 'b' | 'random';
      tc?: TimeControlSpec;
      labelEn?: string;
      labelAr?: string;
      eco?: string;
      autoStartBvb?: boolean;
    }) => {
      sessionIdRef.current += 1;
      botAbortRef.current?.abort();
      botAbortRef.current = null;
      setBotThinking(false);
      setHintArrow(null);
      setViewPly(null);
      setGameOverState(null);
      setSavedNotice(false);

      const nextFen = opts?.fen || startFen;
      const nextMode = opts?.mode || arenaMode;
      const nextPref = opts?.sidePref || humanSidePref;
      const nextTc = opts?.tc || timeControl;

      let resolvedColor: 'w' | 'b' = humanColor;
      if (nextMode === 'human_vs_bot') {
        resolvedColor =
          nextPref === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : nextPref;
        setHumanColor(resolvedColor);
        setBoardFlipped(resolvedColor === 'b');
      }

      if (opts?.fen) setStartFen(opts.fen);
      if (opts?.labelEn) setStartLabelEn(opts.labelEn);
      if (opts?.labelAr) setStartLabelAr(opts.labelAr);
      if (opts?.eco) setStartEco(opts.eco);

      setCurrentFen(nextFen);
      setMovesHistory([]);
      setEvalCp(0);
      setEvalMate(undefined);

      const baseMs = nextTc.baseSec * 1000;
      setWhiteTimeMs(baseMs);
      setBlackTimeMs(baseMs);
      setBvbRunning(nextMode === 'bot_vs_bot' ? Boolean(opts?.autoStartBvb) : false);
    },
    [startFen, arenaMode, humanSidePref, timeControl, humanColor]
  );

  // Handle incoming FEN launched from ChessTools
  useEffect(() => {
    if (initialCustomFen && isValidFen(initialCustomFen).valid) {
      startFreshMatch({
        fen: initialCustomFen,
        labelEn: 'Custom Tools Position',
        labelAr: 'موقف مصمم من الأدوات',
        eco: 'FEN',
      });
      onClearInitialCustomFen?.();
    }
  }, [initialCustomFen, onClearInitialCustomFen, startFreshMatch]);

  // Evaluate natural chess.js end conditions
  const evaluateGameEnd = useCallback(
    (chess: Chess): { result: '1-0' | '0-1' | '1/2-1/2'; reasonEn: string; reasonAr: string } | null => {
      if (!chess.isGameOver()) return null;
      if (chess.isCheckmate()) {
        const winner = chess.turn() === 'b' ? '1-0' : '0-1';
        return {
          result: winner,
          reasonEn: winner === '1-0' ? 'Checkmate · White Wins' : 'Checkmate · Black Wins',
          reasonAr: winner === '1-0' ? 'كش مات · فوز الأبيض' : 'كش مات · فوز الأسود',
        };
      }
      if (chess.isStalemate()) {
        return { result: '1/2-1/2', reasonEn: 'Draw by Stalemate', reasonAr: 'تعادل (خنق الملك)' };
      }
      if (chess.isThreefoldRepetition()) {
        return {
          result: '1/2-1/2',
          reasonEn: 'Draw by Threefold Repetition',
          reasonAr: 'تعادل بتكرار الوضعية ثلاث مرات',
        };
      }
      if (chess.isInsufficientMaterial()) {
        return {
          result: '1/2-1/2',
          reasonEn: 'Draw · Insufficient Material',
          reasonAr: 'تعادل · قطع غير كافية للربح',
        };
      }
      return { result: '1/2-1/2', reasonEn: 'Draw by 50-Move Rule', reasonAr: 'تعادل بقاعدة 50 نقلة' };
    },
    []
  );

  // Execute a legal move on the live board
  const commitMove = useCallback(
    (moveInput: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
      const chess = new Chess(currentFen);
      try {
        const fenBefore = chess.fen();
        const moved = chess.move(moveInput);
        if (!moved) return false;
        const fenAfter = chess.fen();
        const isCheck = chess.inCheck();
        const isCheckmate = chess.isCheckmate();

        const rec: MoveRecord = {
          from: moved.from,
          to: moved.to,
          promotion: moved.promotion as MoveRecord['promotion'],
          san: moved.san,
          uci: `${moved.from}${moved.to}${moved.promotion || ''}`,
          fenBefore,
          fenAfter,
          color: moved.color,
          captured: Boolean(moved.captured),
          isCheck,
          isCheckmate,
          isCastleKingside: moved.flags.includes('k'),
          isCastleQueenside: moved.flags.includes('q'),
        };

        // Add increment to side who just moved
        if (timeControl.baseSec > 0 && timeControl.incrementSec > 0) {
          const incMs = timeControl.incrementSec * 1000;
          if (moved.color === 'w') setWhiteTimeMs((t) => t + incMs);
          else setBlackTimeMs((t) => t + incMs);
        }

        setHintArrow(null);
        setViewPly(null);
        setMovesHistory((prev) => [...prev, rec]);
        setCurrentFen(fenAfter);

        playLiveMoveSound(
          {
            captured: moved.captured as 'p' | undefined,
            isCheck,
            isCheckmate,
            isCastleKingside: rec.isCastleKingside,
            isCastleQueenside: rec.isCastleQueenside,
            promotion: rec.promotion,
          },
          0.65
        );

        triggerHaptic(
          isCheckmate ? 'success' : isCheck ? 'check' : moved.captured ? 'capture' : 'move'
        ).catch(() => {});

        const ended = evaluateGameEnd(chess);
        if (ended) {
          setGameOverState(ended);
          setBvbRunning(false);
        }
        return true;
      } catch {
        return false;
      }
    },
    [currentFen, timeControl, evaluateGameEnd]
  );

  // Trigger a single Bot move for the current turn
  const executeBotTurn = useCallback(
    async (delayBeforePlayMs = 420) => {
      const sessionAtStart = sessionIdRef.current;
      const turnColor = new Chess(currentFen).turn();
      const activeBot =
        arenaMode === 'bot_vs_bot'
          ? turnColor === 'w'
            ? whiteBot
            : blackBot
          : opponentBot;

      botAbortRef.current?.abort();
      const controller = new AbortController();
      botAbortRef.current = controller;
      setBotThinking(true);

      try {
        const startedAt = Date.now();
        const choice = await chooseBotMove(
          getEngine(),
          currentFen,
          activeBot,
          movesHistory.length,
          controller.signal
        );
        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          sessionIdRef.current !== sessionAtStart ||
          !choice
        ) {
          return;
        }

        const elapsed = Date.now() - startedAt;
        const remainingWait = Math.max(0, delayBeforePlayMs - elapsed);
        if (remainingWait > 0) {
          await new Promise<void>((res) => setTimeout(res, remainingWait));
        }

        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          sessionIdRef.current !== sessionAtStart
        ) {
          return;
        }

        if (choice.evalCp !== undefined || choice.evalMate !== undefined) {
          setEvalCp(choice.evalCp);
          setEvalMate(choice.evalMate);
        }

        commitMove({
          from: choice.from,
          to: choice.to,
          promotion: choice.promotion,
        });
      } catch {
        // Ignore aborted search cleanly
      } finally {
        if (isMountedRef.current && sessionIdRef.current === sessionAtStart) {
          setBotThinking(false);
        }
      }
    },
    [currentFen, arenaMode, whiteBot, blackBot, opponentBot, movesHistory.length, getEngine, commitMove]
  );

  // Auto-run Bot turns (both Human vs Bot and running Bot vs Bot)
  useEffect(() => {
    if (gameOverState || botThinking) return;

    const isBotTurn =
      arenaMode === 'bot_vs_bot'
        ? bvbRunning
        : activeTurn !== humanColor;

    if (!isBotTurn) return;

    const delay = arenaMode === 'bot_vs_bot' ? bvbDelayMs : 460;
    const timer = window.setTimeout(() => {
      executeBotTurn(delay);
    }, 60);

    return () => window.clearTimeout(timer);
  }, [
    arenaMode,
    bvbRunning,
    bvbDelayMs,
    activeTurn,
    humanColor,
    gameOverState,
    botThinking,
    executeBotTurn,
  ]);

  // Live Chess Clock Ticker
  useEffect(() => {
    if (gameOverState || timeControl.baseSec <= 0) return;
    const shouldTick =
      arenaMode === 'bot_vs_bot'
        ? bvbRunning
        : movesHistory.length > 0;
    if (!shouldTick) return;

    let lastTick = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const delta = now - lastTick;
      lastTick = now;

      if (activeTurn === 'w') {
        setWhiteTimeMs((prev) => {
          const next = Math.max(0, prev - delta);
          if (next === 0) {
            setGameOverState({
              result: '0-1',
              reasonEn: 'Time Out · Black Wins on Time',
              reasonAr: 'انتهى الوقت · فوز الأسود بالزمن',
            });
            setBvbRunning(false);
            botAbortRef.current?.abort();
          }
          return next;
        });
      } else {
        setBlackTimeMs((prev) => {
          const next = Math.max(0, prev - delta);
          if (next === 0) {
            setGameOverState({
              result: '1-0',
              reasonEn: 'Time Out · White Wins on Time',
              reasonAr: 'انتهى الوقت · فوز الأبيض بالزمن',
            });
            setBvbRunning(false);
            botAbortRef.current?.abort();
          }
          return next;
        });
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [gameOverState, timeControl.baseSec, arenaMode, bvbRunning, movesHistory.length, activeTurn]);

  // Undo (takes back to Human's previous turn in Human vs Bot, or 1 ply in paused Bot vs Bot)
  const handleUndo = () => {
    if (movesHistory.length === 0) return;
    sessionIdRef.current += 1;
    botAbortRef.current?.abort();
    setBotThinking(false);
    setGameOverState(null);
    setBvbRunning(false);
    setHintArrow(null);
    setViewPly(null);

    let removeCount = 1;
    if (arenaMode === 'human_vs_bot') {
      const lastMove = movesHistory[movesHistory.length - 1];
      if (lastMove.color !== humanColor && movesHistory.length >= 2) {
        removeCount = 2;
      } else if (lastMove.color !== humanColor && movesHistory.length === 1) {
        return; // Bot played move 1 from start, cannot undo to non-existent human move
      }
    }

    const nextHistory = movesHistory.slice(0, movesHistory.length - removeCount);
    const nextFen =
      nextHistory.length > 0 ? nextHistory[nextHistory.length - 1].fenAfter : startFen;
    setMovesHistory(nextHistory);
    setCurrentFen(nextFen);
  };

  // Hint for Human Player
  const handleRequestHint = async () => {
    if (hintLoading || gameOverState) return;
    setHintLoading(true);
    try {
      const targetFen = viewPly !== null && viewPly > 0 ? movesHistory[viewPly - 1].fenAfter : currentFen;
      const res = await getPositionEvaluationAndHint(getEngine(), targetFen, 12);
      if (res.evalCp !== undefined || res.evalMate !== undefined) {
        setEvalCp(res.evalCp);
        setEvalMate(res.evalMate);
      }
      if (res.bestUci && res.bestUci.length >= 4) {
        setHintArrow({
          from: res.bestUci.slice(0, 2),
          to: res.bestUci.slice(2, 4),
          color: 'green',
          label: res.bestSan || 'Best',
        });
      }
    } finally {
      setHintLoading(false);
    }
  };

  // Resign
  const handleResign = () => {
    if (gameOverState) return;
    botAbortRef.current?.abort();
    setBotThinking(false);
    setBvbRunning(false);
    const result: '1-0' | '0-1' = humanColor === 'w' ? '0-1' : '1-0';
    setGameOverState({
      result,
      reasonEn: result === '1-0' ? 'Black Resigned · White Wins' : 'White Resigned · Black Wins',
      reasonAr: result === '1-0' ? 'استسلام الأسود · فوز الأبيض' : 'استسلام الأبيض · فوز الأسود',
    });
  };

  // Export current Arena game into ParsedGame for Video Studio / Analyzer / Library
  const buildExportGame = useCallback((): ParsedGame => {
    const result = gameOverState?.result || '*';
    const openingDisplay =
      startFen !== STANDARD_FEN
        ? lang === 'ar'
          ? startLabelAr
          : startLabelEn
        : undefined;
    return buildParsedGameFromMoves(
      movesHistory.map((m) => ({
        from: m.from,
        to: m.to,
        promotion: m.promotion,
      })),
      startFen,
      {
        Event:
          arenaMode === 'bot_vs_bot'
            ? `SilentMate Bot Battle (${whiteParticipant.elo} vs ${blackParticipant.elo})`
            : `SilentMate Arena vs ${opponentBot.nameEn} (${opponentBot.elo})`,
        Site: 'SilentMate Bots Arena',
        White: whiteParticipant.name,
        Black: blackParticipant.name,
        WhiteElo: whiteParticipant.elo,
        BlackElo: blackParticipant.elo,
        Result: result,
        ...(openingDisplay ? { Opening: openingDisplay, ECO: startEco } : {}),
      }
    );
  }, [
    gameOverState,
    movesHistory,
    startFen,
    startLabelEn,
    startLabelAr,
    startEco,
    lang,
    arenaMode,
    whiteParticipant,
    blackParticipant,
    opponentBot.nameEn,
    opponentBot.elo,
  ]);

  // Designer: paint custom board piece
  const handleDesignerPaint = (sq: string) => {
    const parts = customFenInput.split(' ');
    const placement = parts[0] || '8/8/8/8/8/8/8/8';
    const rows = placement.split('/');
    if (rows.length !== 8) return;

    const grid: string[][] = rows.map((row) => {
      const arr: string[] = [];
      for (const ch of row) {
        if (/\d/.test(ch)) {
          for (let i = 0; i < Number(ch); i++) arr.push('');
        } else {
          arr.push(ch);
        }
      }
      while (arr.length < 8) arr.push('');
      return arr.slice(0, 8);
    });

    const fileIdx = sq.charCodeAt(0) - 97;
    const rankIdx = 8 - parseInt(sq[1], 10);
    if (selectedBrush === 'erase') {
      grid[rankIdx][fileIdx] = '';
    } else {
      grid[rankIdx][fileIdx] =
        selectedBrush.color === 'w'
          ? selectedBrush.type.toUpperCase()
          : selectedBrush.type.toLowerCase();
    }

    const nextPlacement = grid
      .map((r) => {
        let out = '';
        let empty = 0;
        for (const cell of r) {
          if (!cell) empty++;
          else {
            if (empty > 0) {
              out += String(empty);
              empty = 0;
            }
            out += cell;
          }
        }
        if (empty > 0) out += String(empty);
        return out;
      })
      .join('/');

    parts[0] = nextPlacement;
    while (parts.length < 6) {
      parts.push(
        parts.length === 1 ? 'w' : parts.length === 2 ? '-' : parts.length === 3 ? '-' : parts.length === 4 ? '0' : '1'
      );
    }
    setCustomFenInput(parts.join(' '));
  };

  const applyCustomDesignerPosition = () => {
    setCustomSanError(null);
    if (customSanInput.trim()) {
      // Allow building from a SAN/PGN move sequence starting either from customFenInput or standard position
      try {
        const baseChess = isValidFen(customFenInput).valid
          ? new Chess(customFenInput)
          : new Chess();
        const tokens = customSanInput
          .replace(/\{[^}]*\}/g, ' ')
          .replace(/\d+\.+/g, ' ')
          .trim()
          .split(/\s+/)
          .filter((tok) => tok && !['1-0', '0-1', '1/2-1/2', '*'].includes(tok));

        for (const tok of tokens) {
          const mv = baseChess.move(tok);
          if (!mv) {
            setCustomSanError(
              lang === 'ar' ? `نقلة غير صالحة: ${tok}` : `Invalid SAN move: ${tok}`
            );
            return;
          }
        }
        const resultingFen = baseChess.fen();
        setDesignerOpen(false);
        startFreshMatch({
          fen: resultingFen,
          labelEn: `Custom Opening (${tokens.slice(0, 6).join(' ')})`,
          labelAr: `افتتاح مخصص (${tokens.slice(0, 6).join(' ')})`,
          eco: 'CUS',
        });
        return;
      } catch {
        setCustomSanError(lang === 'ar' ? 'تعذر قراءة النقلات المدخلة.' : 'Could not parse SAN moves.');
        return;
      }
    }

    const valid = isValidFen(customFenInput);
    if (!valid.valid) return;
    setDesignerOpen(false);
    startFreshMatch({
      fen: customFenInput.trim(),
      labelEn: 'Custom Board Setup',
      labelAr: 'موقف مصمم يدوياً',
      eco: 'FEN',
    });
  };

  const designerBoard = useMemo(() => {
    try {
      return new Chess(customFenInput);
    } catch {
      return null;
    }
  }, [customFenInput]);
  const customFenCheck = useMemo(() => isValidFen(customFenInput), [customFenInput]);

  // Displayed board state (supports inspecting move history without modifying live game)
  const displayedFen =
    viewPly !== null
      ? viewPly === 0
        ? startFen
        : movesHistory[viewPly - 1]?.fenAfter || currentFen
      : currentFen;
  const displayedMove =
    viewPly !== null
      ? viewPly === 0
        ? null
        : movesHistory[viewPly - 1]
      : movesHistory[movesHistory.length - 1] || null;

  const isViewingHistory = viewPly !== null && viewPly !== movesHistory.length;
  const isHumanTurn =
    arenaMode === 'human_vs_bot' &&
    activeTurn === humanColor &&
    !botThinking &&
    !gameOverState &&
    !isViewingHistory;

  const capturedInfo = useMemo(() => computeCapturedAndMaterial(displayedFen), [displayedFen]);
  const evalWhitePercent = useMemo(() => evalToWhitePercent(evalCp, evalMate), [evalCp, evalMate]);
  const evalLabel = useMemo(() => formatEval(evalCp, evalMate), [evalCp, evalMate]);

  const topParticipant = boardFlipped ? whiteParticipant : blackParticipant;
  const bottomParticipant = boardFlipped ? blackParticipant : whiteParticipant;
  const topColor: 'w' | 'b' = boardFlipped ? 'w' : 'b';
  const bottomColor: 'w' | 'b' = boardFlipped ? 'b' : 'w';

  const filteredBots = useMemo(
    () => (tierFilter === 'all' ? CHESS_BOTS : CHESS_BOTS.filter((b) => b.tier === tierFilter)),
    [tierFilter]
  );

  const designerTheme = BOARD_THEMES[activeBoardTheme];

  const renderPlayerCard = (
    participant: typeof whiteParticipant,
    side: 'w' | 'b',
    clockMs: number,
    isActiveTurn: boolean
  ) => {
    const captured = side === 'w' ? capturedInfo.capturedByWhite : capturedInfo.capturedByBlack;
    const adv = side === 'w' ? capturedInfo.whiteAdv : capturedInfo.blackAdv;
    const isThinkingHere = participant.isBot && botThinking && isActiveTurn && !gameOverState;

    return (
      <div
        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
          isActiveTurn && !gameOverState
            ? 'bg-[#171C27] border-[#D4A853]/45'
            : 'bg-[#12151C] border-white/8'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {participant.avatarUrl ? (
            <img
              src={participant.avatarUrl}
              alt={participant.name}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div
              className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-xs text-[#0B0D11] shrink-0"
              style={{ backgroundColor: participant.accent }}
            >
              {participant.monogram}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-white truncate">
                {participant.name}
              </span>
              <span className="text-xs font-mono tabular-nums text-gray-400">
                {participant.title ? `${participant.title} · ` : ''}
                {participant.elo}
              </span>
              {isThinkingHere && (
                <span className="text-xs text-[#D4A853] font-medium">
                  {t.bots.thinking}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 mt-0.5 min-h-[16px]" dir="ltr">
              {captured.slice(0, 8).map((sym, idx) => (
                <span key={`${sym}_${idx}`} className="w-3.5 h-3.5 inline-block opacity-85">
                  <PieceSvg
                    type={sym}
                    color={side === 'w' ? 'b' : 'w'}
                    themeId={activePieceTheme}
                  />
                </span>
              ))}
              {adv > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-emerald-400 font-semibold ms-1">
                  +{adv}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {timeControl.baseSec > 0 ? (
            <div
              dir="ltr"
              className={`px-3 py-1.5 rounded-lg font-mono tabular-nums text-sm font-bold border ${
                isActiveTurn && !gameOverState
                  ? 'bg-[#D4A853] text-[#0B0D11] border-[#D4A853]'
                  : 'bg-[#0B0D11] text-gray-300 border-white/10'
              }`}
            >
              {formatClock(clockMs)}
            </div>
          ) : (
            <span className="text-xs text-gray-500 font-mono">
              {side === 'w' ? (lang === 'ar' ? 'أبيض' : 'White') : lang === 'ar' ? 'أسود' : 'Black'}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-10 min-w-0">
      {/* Header & Mode Switch */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2.5">
            <Swords className="w-5 h-5 sm:w-6 sm:h-6 text-[#D4A853] shrink-0" />
            <span className="truncate">{t.bots.title}</span>
          </h1>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">{t.bots.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Mode Control */}
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#12151C] border border-white/10 max-w-full">
            <button
              type="button"
              onClick={() => {
                setArenaMode('human_vs_bot');
                startFreshMatch({ mode: 'human_vs_bot' });
              }}
              className={`px-2.5 sm:px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                arenaMode === 'human_vs_bot'
                  ? 'bg-[#D4A853] text-[#0B0D11]'
                  : 'text-gray-300 hover:text-white'
              }`}
            >
              {t.bots.humanVsBot}
            </button>
            <button
              type="button"
              onClick={() => {
                setArenaMode('bot_vs_bot');
                startFreshMatch({ mode: 'bot_vs_bot', autoStartBvb: false });
              }}
              className={`px-2.5 sm:px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                arenaMode === 'bot_vs_bot'
                  ? 'bg-[#D4A853] text-[#0B0D11]'
                  : 'text-gray-300 hover:text-white'
              }`}
            >
              {t.bots.botVsBot}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCustomFenInput(startFen);
              setDesignerOpen(true);
            }}
            className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2.5 rounded-lg bg-[#171B24] hover:bg-[#1E2430] border border-white/12 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#D4A853]" />
            <span>{t.bots.positionDesignerBtn}</span>
          </button>
        </div>
      </div>

      {/* Main Arena Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* Left: Board + Clocks + Controls */}
        <div className="lg:col-span-7 min-w-0 space-y-3">
          {/* Active Setup Info Line */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400 px-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span className="font-semibold text-gray-200">
                {lang === 'ar' ? startLabelAr : startLabelEn}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{startEco}</span>
              <span aria-hidden="true">·</span>
              <span>{lang === 'ar' ? timeControl.labelAr : timeControl.labelEn}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowEvalBar((v) => !v)}
                className="px-2.5 py-1 rounded-md bg-[#12151C] border border-white/10 hover:border-white/25 text-xs text-gray-300 cursor-pointer"
              >
                {showEvalBar ? t.bots.hideEval : t.bots.showEval}
              </button>
              <button
                type="button"
                onClick={() => setBoardFlipped((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#12151C] border border-white/10 hover:border-white/25 text-xs text-gray-300 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>{t.actions.flipBoard}</span>
              </button>
            </div>
          </div>

          {/* Top Player Card */}
          {renderPlayerCard(
            topParticipant,
            topColor,
            topColor === 'w' ? whiteTimeMs : blackTimeMs,
            activeTurn === topColor
          )}

          {/* Eval Bar + Interactive Chessboard */}
          <div className="flex items-stretch gap-2.5 max-w-[540px] mx-auto w-full">
            {showEvalBar && (
              <div
                dir="ltr"
                title={`Stockfish Eval: ${evalLabel}`}
                className="w-6 rounded-lg overflow-hidden border border-white/12 bg-[#161922] flex flex-col justify-between relative shrink-0"
              >
                <div
                  className="bg-[#181B24] transition-all duration-300 w-full"
                  style={{ height: `${100 - evalWhitePercent}%` }}
                />
                <div
                  className="bg-[#ECECEC] transition-all duration-300 w-full"
                  style={{ height: `${evalWhitePercent}%` }}
                />
                <span
                  className={`absolute inset-x-0 text-center font-mono tabular-nums text-[9px] font-bold pointer-events-none ${
                    evalWhitePercent >= 50 ? 'bottom-1.5 text-[#111]' : 'top-1.5 text-gray-200'
                  }`}
                >
                  {evalLabel}
                </span>
              </div>
            )}

            <div className="flex-1 min-w-0">
              <InteractiveChessboard
                fen={displayedFen}
                boardTheme={activeBoardTheme}
                pieceTheme={activePieceTheme}
                flipped={boardFlipped}
                interactive={isHumanTurn}
                lastMove={displayedMove ? { from: displayedMove.from, to: displayedMove.to } : null}
                arrows={hintArrow ? [hintArrow] : undefined}
                showCoordinates
                promotionTitle={t.analyze.choosePromotion}
                onMove={(mv) => commitMove(mv)}
              />
            </div>
          </div>

          {/* Bottom Player Card */}
          {renderPlayerCard(
            bottomParticipant,
            bottomColor,
            bottomColor === 'w' ? whiteTimeMs : blackTimeMs,
            activeTurn === bottomColor
          )}

          {/* Match Controls Toolbar */}
          <div className="rounded-xl border border-white/10 bg-[#12151C] p-3 flex flex-wrap items-center justify-between gap-2.5">
            {arenaMode === 'human_vs_bot' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startFreshMatch()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.bots.newMatch}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={movesHistory.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>{t.actions.undo}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRequestHint}
                    disabled={hintLoading || Boolean(gameOverState)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 border border-emerald-500/30 text-xs font-medium text-emerald-300 cursor-pointer"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>{hintLoading ? '...' : t.bots.hint}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {!gameOverState && (
                    <button
                      type="button"
                      onClick={handleResign}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/12 hover:bg-red-500/22 border border-red-500/25 text-xs font-medium text-red-300 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>{t.bots.resign}</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (gameOverState) {
                        startFreshMatch({ mode: 'bot_vs_bot', autoStartBvb: true });
                      } else {
                        setBvbRunning((v) => !v);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    {bvbRunning ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>{t.bots.pauseBattle}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>{movesHistory.length === 0 ? t.bots.startBattle : t.bots.resumeBattle}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!bvbRunning && !botThinking && !gameOverState) {
                        executeBotTurn(150);
                      }
                    }}
                    disabled={bvbRunning || botThinking || Boolean(gameOverState)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                  >
                    <StepForward className="w-3.5 h-3.5" />
                    <span>{t.bots.stepMove}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => startFreshMatch({ mode: 'bot_vs_bot', autoStartBvb: false })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.actions.reset}</span>
                  </button>
                </div>

                {/* Speed Control */}
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-gray-400">{t.bots.speed}:</span>
                  {[
                    { label: '0.4s', ms: 400 },
                    { label: '0.9s', ms: 850 },
                    { label: '1.8s', ms: 1800 },
                  ].map((opt) => (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => setBvbDelayMs(opt.ms)}
                      className={`px-2 py-1 rounded font-mono text-[11px] cursor-pointer ${
                        bvbDelayMs === opt.ms
                          ? 'bg-[#D4A853] text-[#0B0D11] font-bold'
                          : 'bg-[#0B0D11] text-gray-300 border border-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Match Over & SilentMate Pipeline Export Strip */}
          {(gameOverState || movesHistory.length > 0) && (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                gameOverState
                  ? 'bg-[#171B24] border-[#D4A853]/45'
                  : 'bg-[#12151C] border-white/8'
              }`}
            >
              {gameOverState && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Crown className="w-5 h-5 text-[#D4A853]" />
                    <div>
                      <p className="text-sm font-bold text-white">
                        {lang === 'ar' ? gameOverState.reasonAr : gameOverState.reasonEn}
                      </p>
                      <p className="text-xs text-gray-400 font-mono tabular-nums">
                        {whiteParticipant.name} vs {blackParticipant.name} · {gameOverState.result}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => startFreshMatch({ autoStartBvb: arenaMode === 'bot_vs_bot' })}
                    className="px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    {t.bots.rematch}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSendToStudio(buildExportGame())}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                >
                  <Clapperboard className="w-3.5 h-3.5" />
                  <span>{t.bots.turnIntoVideo}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSendToAnalyzer(buildExportGame())}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-semibold text-white cursor-pointer"
                >
                  <Cpu className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>{t.actions.openInAnalyzer}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await onSaveGame(buildExportGame());
                    setSavedNotice(true);
                    setTimeout(() => setSavedNotice(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-gray-200 cursor-pointer"
                >
                  {savedNotice ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5 text-[#D4A853]" />
                  )}
                  <span>{savedNotice ? (lang === 'ar' ? 'تم الحفظ' : 'Saved') : t.actions.saveGame}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Match Options, Bot Roster & Move List */}
        <div className="lg:col-span-5 min-w-0 space-y-4">
          {/* Quick Match Options Card */}
          <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-4">
            {arenaMode === 'human_vs_bot' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1.5">
                    {t.bots.playAs}
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0D11] border border-white/8">
                    {(
                      [
                        ['w', lang === 'ar' ? 'أبيض' : 'White'],
                        ['random', lang === 'ar' ? 'عشوائي' : 'Rand'],
                        ['b', lang === 'ar' ? 'أسود' : 'Black'],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setHumanSidePref(val);
                          startFreshMatch({ sidePref: val });
                        }}
                        className={`py-1.5 rounded text-xs font-semibold cursor-pointer ${
                          humanSidePref === val
                            ? 'bg-[#D4A853] text-[#0B0D11]'
                            : 'text-gray-300 hover:text-white'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1.5 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{t.bots.timeControl}</span>
                  </label>
                  <select
                    value={timeControl.id}
                    onChange={(e) => {
                      const tc = TIME_CONTROLS.find((x) => x.id === e.target.value) || TIME_CONTROLS[0];
                      setTimeControl(tc);
                      startFreshMatch({ tc });
                    }}
                    className="w-full rounded-lg bg-[#0B0D11] border border-white/10 px-3 py-2 text-xs font-medium text-white"
                  >
                    {TIME_CONTROLS.map((tc) => (
                      <option key={tc.id} value={tc.id}>
                        {lang === 'ar' ? tc.labelAr : tc.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0D11] border border-white/8 flex-1">
                    <button
                      type="button"
                      onClick={() => setBotPickSlot('white')}
                      className={`py-1.5 px-2 rounded text-xs font-semibold truncate cursor-pointer ${
                        botPickSlot === 'white'
                          ? 'bg-[#ECECEC] text-[#0B0D11]'
                          : 'text-gray-300'
                      }`}
                    >
                      {lang === 'ar' ? `أبيض: ${whiteBot.nameAr}` : `W: ${whiteBot.nameEn}`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBotPickSlot('black')}
                      className={`py-1.5 px-2 rounded text-xs font-semibold truncate cursor-pointer ${
                        botPickSlot === 'black'
                          ? 'bg-[#3A4152] text-white'
                          : 'text-gray-300'
                      }`}
                    >
                      {lang === 'ar' ? `أسود: ${blackBot.nameAr}` : `B: ${blackBot.nameEn}`}
                    </button>
                  </div>

                  <button
                    type="button"
                    title={lang === 'ar' ? 'تبديل' : 'Swap Bots'}
                    onClick={() => {
                      setWhiteBot(blackBot);
                      setBlackBot(whiteBot);
                      startFreshMatch({ mode: 'bot_vs_bot', autoStartBvb: false });
                    }}
                    className="p-2 rounded-lg bg-white/8 hover:bg-white/14 text-gray-200 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    title={lang === 'ar' ? 'مواجهة عشوائية' : 'Random Battle'}
                    onClick={() => {
                      const a = CHESS_BOTS[Math.floor(Math.random() * CHESS_BOTS.length)];
                      const b = CHESS_BOTS[Math.floor(Math.random() * CHESS_BOTS.length)];
                      setWhiteBot(a);
                      setBlackBot(b);
                      startFreshMatch({ mode: 'bot_vs_bot', autoStartBvb: false });
                    }}
                    className="p-2 rounded-lg bg-white/8 hover:bg-white/14 text-[#D4A853] cursor-pointer"
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Tier Filter Tabs */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Bot className="w-4 h-4 text-[#D4A853]" />
                  <span>{t.bots.chooseBot} ({CHESS_BOTS.length})</span>
                </h2>
                <select
                  value={activeBoardTheme}
                  onChange={(e) => setBoardThemeOverride(e.target.value as BoardThemeId)}
                  aria-label={t.studio.boardTheme}
                  className="rounded-md bg-[#0B0D11] border border-white/10 px-2 py-1 text-[11px] text-gray-300"
                >
                  {Object.values(BOARD_THEMES).map((th) => (
                    <option key={th.id} value={th.id}>
                      {lang === 'ar' ? th.nameAr : th.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ['all', lang === 'ar' ? 'الكل' : 'All'],
                    ['beginner', '250–700'],
                    ['casual', '850–1200'],
                    ['club', '1350–1800'],
                    ['master', '1950–2420'],
                    ['grandmaster', '2600–3100'],
                  ] as const
                ).map(([tier, label]) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setTierFilter(tier)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium font-mono cursor-pointer ${
                      tierFilter === tier
                        ? 'bg-[#D4A853] text-[#0B0D11] font-bold'
                        : 'bg-[#0B0D11] text-gray-400 hover:text-white border border-white/8'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Scrollable Bot Roster */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2 max-h-[320px] overflow-y-auto pe-1">
                {filteredBots.map((bot) => {
                  const isSelected =
                    arenaMode === 'human_vs_bot'
                      ? opponentBot.id === bot.id
                      : botPickSlot === 'white'
                      ? whiteBot.id === bot.id
                      : blackBot.id === bot.id;

                  const portrait = bot.portraitLookup
                    ? findLocalPlayerPortrait(bot.portraitLookup)?.imageUrl
                    : undefined;

                  return (
                    <button
                      key={bot.id}
                      type="button"
                      onClick={() => {
                        if (arenaMode === 'human_vs_bot') {
                          setOpponentBot(bot);
                          startFreshMatch({ mode: 'human_vs_bot' });
                        } else if (botPickSlot === 'white') {
                          setWhiteBot(bot);
                          startFreshMatch({ mode: 'bot_vs_bot', autoStartBvb: false });
                        } else {
                          setBlackBot(bot);
                          startFreshMatch({ mode: 'bot_vs_bot', autoStartBvb: false });
                        }
                      }}
                      className={`text-start p-2.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 ${
                        isSelected
                          ? 'bg-[#D4A853]/14 border-[#D4A853]'
                          : 'bg-[#0B0D11] border-white/8 hover:border-white/25'
                      }`}
                    >
                      {portrait ? (
                        <img
                          src={portrait}
                          alt={bot.nameEn}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/15"
                        />
                      ) : (
                        <div
                          className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-[11px] text-[#0B0D11] shrink-0"
                          style={{ backgroundColor: bot.accentColor }}
                        >
                          {bot.monogram}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-white truncate">
                            {lang === 'ar' ? bot.nameAr : bot.nameEn}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-[#D4A853] font-semibold shrink-0">
                            {bot.elo}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-400 line-clamp-2 mt-0.5 leading-snug">
                          {lang === 'ar' ? bot.taglineAr : bot.taglineEn}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Live Move Notation Card */}
          <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white">{t.analyze.moveHistory}</h3>
              <span className="text-xs font-mono tabular-nums text-gray-400">
                {movesHistory.length} {lang === 'ar' ? 'نقلة' : 'plies'}
              </span>
            </div>

            {movesHistory.length === 0 ? (
              <p className="text-xs text-gray-500 py-3">
                {arenaMode === 'bot_vs_bot'
                  ? t.bots.bvbEmptyHint
                  : t.bots.hvbEmptyHint}
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto grid grid-cols-2 gap-1 text-xs font-mono" dir="ltr">
                {movesHistory.map((mv, idx) => {
                  const isActiveView =
                    (viewPly !== null && viewPly === idx + 1) ||
                    (viewPly === null && idx === movesHistory.length - 1);
                  return (
                    <button
                      key={`${mv.uci}_${idx}`}
                      type="button"
                      onClick={() =>
                        setViewPly(idx === movesHistory.length - 1 ? null : idx + 1)
                      }
                      className={`px-2.5 py-1.5 rounded text-start flex items-center gap-2 cursor-pointer ${
                        isActiveView
                          ? 'bg-[#D4A853]/20 text-[#D4A853] font-bold'
                          : 'bg-[#0B0D11] text-gray-300 hover:bg-white/8'
                      }`}
                    >
                      <span className="text-gray-500 w-6 tabular-nums">
                        {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.` : ''}
                      </span>
                      <span>{mv.san}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {isViewingHistory && (
              <button
                type="button"
                onClick={() => setViewPly(null)}
                className="w-full py-1.5 rounded-lg bg-[#D4A853]/15 text-[#D4A853] text-xs font-semibold cursor-pointer"
              >
                {t.bots.returnToLive}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Starting Position & Custom Board Designer Modal */}
      {designerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-2xl border border-white/15 bg-[#12151C] p-5 sm:p-6 space-y-5 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">{t.bots.designerTitle}</h2>
                <p className="text-xs text-gray-400 mt-0.5">{t.bots.designerSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setDesignerOpen(false)}
                className="p-2 rounded-lg bg-white/8 hover:bg-white/15 text-gray-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-white/10 w-fit">
              <button
                type="button"
                onClick={() => setDesignerTab('presets')}
                className={`px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer ${
                  designerTab === 'presets'
                    ? 'bg-[#D4A853] text-[#0B0D11]'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                {t.bots.presetsTab} ({OPENING_PRESETS.length})
              </button>
              <button
                type="button"
                onClick={() => setDesignerTab('custom')}
                className={`px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer ${
                  designerTab === 'custom'
                    ? 'bg-[#D4A853] text-[#0B0D11]'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                {t.bots.customDesignerTab}
              </button>
            </div>

            {designerTab === 'presets' ? (
              <div className="space-y-4">
                {activeGame.moves.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const lastActiveFen =
                        activeGame.moves[activeGame.moves.length - 1]?.afterFen ||
                        activeGame.initialFen;
                      setDesignerOpen(false);
                      startFreshMatch({
                        fen: lastActiveFen,
                        labelEn: `From: ${activeGame.title}`,
                        labelAr: `من مباراة: ${activeGame.title}`,
                        eco: activeGame.eco,
                      });
                    }}
                    className="w-full text-start p-3.5 rounded-xl border border-[#D4A853]/40 bg-[#D4A853]/10 hover:bg-[#D4A853]/16 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#D4A853] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t.bots.useCurrentLoadedGame}</span>
                      </p>
                      <p className="text-xs text-gray-300 mt-0.5">{activeGame.title}</p>
                    </div>
                    <span className="text-xs font-semibold text-white">{t.actions.confirm}</span>
                  </button>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[55vh] overflow-y-auto pe-1">
                  {OPENING_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setDesignerOpen(false);
                        startFreshMatch({
                          fen: preset.fen,
                          labelEn: preset.nameEn,
                          labelAr: preset.nameAr,
                          eco: preset.eco,
                        });
                      }}
                      className="text-start p-3.5 rounded-xl border border-white/10 bg-[#0B0D11] hover:border-[#D4A853] transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          {lang === 'ar' ? preset.nameAr : preset.nameEn}
                        </span>
                        <span className="text-[11px] font-mono text-[#D4A853]">{preset.eco}</span>
                      </div>
                      <p className="text-[11px] text-gray-400 leading-relaxed">
                        {lang === 'ar' ? preset.descAr : preset.descEn}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
                {/* Interactive Paint Board */}
                <div className="lg:col-span-5 min-w-0 max-w-[340px] w-full mx-auto" dir="ltr">
                  <div className="grid grid-cols-8 grid-rows-8 aspect-square rounded-lg overflow-hidden border border-white/15">
                    {Array.from({ length: 8 }, (_, r) =>
                      Array.from({ length: 8 }, (_, c) => {
                        const sq = `${String.fromCharCode(97 + c)}${8 - r}`;
                        const isLight = (r + c) % 2 === 0;
                        const cell = designerBoard?.get(sq as Square);
                        return (
                          <button
                            key={sq}
                            type="button"
                            onClick={() => handleDesignerPaint(sq)}
                            className="flex items-center justify-center p-[6%] cursor-pointer"
                            style={{
                              backgroundColor: isLight
                                ? designerTheme.lightSquare
                                : designerTheme.darkSquare,
                            }}
                          >
                            {cell && (
                              <PieceSvg
                                type={cell.type}
                                color={cell.color}
                                themeId={activePieceTheme}
                              />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Palette + FEN + SAN Moves */}
                <div className="lg:col-span-7 min-w-0 space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomFenInput(STANDARD_FEN)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t.tools.startingPos}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomFenInput('4k3/8/8/8/8/8/8/4K3 w - - 0 1')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-white cursor-pointer"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>{t.tools.clearBoard}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1.5">
                    {PALETTE.map((item, idx) => {
                      const active =
                        selectedBrush !== 'erase' &&
                        selectedBrush.type === item.type &&
                        selectedBrush.color === item.color;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedBrush(item)}
                          className={`aspect-square p-1 rounded-lg border cursor-pointer ${
                            active
                              ? 'border-[#D4A853] bg-[#D4A853]/20'
                              : 'border-white/10 bg-[#0B0D11]'
                          }`}
                        >
                          <PieceSvg
                            type={item.type}
                            color={item.color}
                            themeId={activePieceTheme}
                          />
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setSelectedBrush('erase')}
                      aria-label="Eraser"
                      className={`aspect-square flex items-center justify-center rounded-lg border cursor-pointer ${
                        selectedBrush === 'erase'
                          ? 'border-red-400 bg-red-500/20 text-red-300'
                          : 'border-white/10 bg-[#0B0D11] text-gray-400'
                      }`}
                    >
                      <Eraser className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Side to Move */}
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-gray-300">{t.tools.sideToMove}:</span>
                    <button
                      type="button"
                      onClick={() => {
                        const parts = customFenInput.split(' ');
                        parts[1] = 'w';
                        setCustomFenInput(parts.join(' '));
                      }}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        customFenInput.split(' ')[1] !== 'b'
                          ? 'bg-[#D4A853] text-[#0B0D11]'
                          : 'bg-white/8 text-gray-300'
                      }`}
                    >
                      {t.tools.whiteToMove}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const parts = customFenInput.split(' ');
                        parts[1] = 'b';
                        setCustomFenInput(parts.join(' '));
                      }}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        customFenInput.split(' ')[1] === 'b'
                          ? 'bg-[#D4A853] text-[#0B0D11]'
                          : 'bg-white/8 text-gray-300'
                      }`}
                    >
                      {t.tools.blackToMove}
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">FEN</label>
                    <input
                      type="text"
                      value={customFenInput}
                      onChange={(e) => setCustomFenInput(e.target.value)}
                      dir="ltr"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs font-mono text-white"
                    />
                    {!customFenCheck.valid && (
                      <p className="text-xs text-red-400 mt-1">{customFenCheck.error}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">
                      {t.bots.customOpeningMovesLabel}
                    </label>
                    <input
                      type="text"
                      value={customSanInput}
                      onChange={(e) => setCustomSanInput(e.target.value)}
                      placeholder="1. e4 c5 2. Nf3 d6 3. d4 cxd4"
                      dir="ltr"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs font-mono text-white"
                    />
                    {customSanError && (
                      <p className="text-xs text-red-400 mt-1">{customSanError}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setDesignerOpen(false)}
                      className="px-4 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-gray-200 cursor-pointer"
                    >
                      {t.actions.cancel}
                    </button>
                    <button
                      type="button"
                      disabled={!customFenCheck.valid && !customSanInput.trim()}
                      onClick={applyCustomDesignerPosition}
                      className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-40 text-[#0B0D11] text-xs font-bold cursor-pointer"
                    >
                      {t.bots.applyAndPlay}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
