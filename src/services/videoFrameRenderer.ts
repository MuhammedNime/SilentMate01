import { Chess } from 'chess.js';
import { BACKGROUNDS, BOARD_THEMES, VIDEO_TEMPLATES } from '../data/themesAndTemplates';
import type {
  AmbientEffectStyle,
  ArrowColor,
  BoardArrow,
  BoardFrameStyle,
  CaptionBgStyle,
  GameMove,
  MoveClassification,
  ParsedGame,
  PieceMotionStyle,
  SquareTextureStyle,
  StoryNarrationSegment,
  VideoMoveAnnotation,
  VideoSettings,
} from '../types/chess';
import { computeCapturedAndMaterial, evalToWhitePercent, formatEval, type MaterialSymbol } from './chessService';
import { computeGameAnalysisSummary } from './moveExplanationService';
import { drawChessPieceOnCanvas, type PieceColor, type PieceType } from './pieceRenderer';
import { findLocalPlayerPortrait } from './playerPortraitService';

export interface LoadedVideoAssets {
  bgImage: HTMLImageElement | null;
  logoImage: HTMLImageElement | null;
  whiteAvatar: HTMLImageElement | null;
  blackAvatar: HTMLImageElement | null;
}

export interface ChapterTimelineInfo {
  chapterIndex: number;
  id: string;
  title: string;
  chapterNote?: string;
  game: ParsedGame;
  annotations: Record<number, VideoMoveAnnotation>;
  clipStartIdx: number;
  clipEndIdx: number;
  initialBoardFen: string;
  startSec: number;
  endSec: number;
  whiteScoreBefore: number;
  blackScoreBefore: number;
  whiteScoreAfter: number;
  blackScoreAfter: number;
}

export interface TournamentStandingRow {
  key: string;
  name: string;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  games: number;
  lastDelta?: number;
}

export interface PostGameStandingsSlot {
  chapterIndex: number;
  totalChapters: number;
  startSec: number;
  endSec: number;
  game: ParsedGame;
  title: string;
  roundLabel?: string;
  result: string;
  whiteKey: string;
  blackKey: string;
  whiteDelta: number;
  blackDelta: number;
  whiteAccuracy?: number;
  blackAccuracy?: number;
  standingsSnapshot: TournamentStandingRow[];
  nextGameTitle?: string;
}

export interface ChapterTransitionSlot {
  chapterIndex: number;
  totalChapters: number;
  startSec: number;
  endSec: number;
  title: string;
  roundLabel?: string;
  chapterNote?: string;
  game: ParsedGame;
  whiteScoreBefore: number;
  blackScoreBefore: number;
  standingsSnapshot?: TournamentStandingRow[];
}

export interface HypotheticalStep {
  beforeFen: string;
  afterFen: string;
  from: string;
  to: string;
  piece: PieceType;
  color: PieceColor;
  promotion?: PieceType;
  captured?: boolean;
  san: string;
  startSec: number;
  glideEndSec: number;
  endSec: number;
}

export interface HypotheticalReplayPlan {
  anchorMode: 'before' | 'after';
  startSec: number;
  endSec: number;
  stepSec: number;
  steps: HypotheticalStep[];
}

export interface MoveTimingSlot {
  chapterIndex: number;
  plyIndex: number;
  ply: number;
  startSec: number;
  moveBeginSec: number;
  glideEndSec: number;
  landDoneSec: number;
  ghostStartSec?: number;
  ghostEndSec?: number;
  hypotheticalReplay?: HypotheticalReplayPlan;
  endSec: number;
  extraPauseSec: number;
  puzzleFreezeSec: number;
  isSlowMo?: boolean;
}

export interface StoryTimelineAnchor {
  segmentId: string;
  chapterIndex?: number;
  phase: StoryNarrationSegment['phase'];
  title: string;
  text: string;
  startPly: number;
  endPly: number;
  startSec: number;
  endSec: number;
  audioBase64?: string;
  audioDurationSec?: number;
}

export interface TimelineInfo {
  hookEnd: number;
  introEnd: number;
  movesEnd: number;
  outroCardEnd: number;
  endScreenStartSec?: number;
  totalDuration: number;
  effectiveMoveDuration: number;
  clipStartIdx: number;
  clipEndIdx: number;
  initialBoardFen: string;
  chapters: ChapterTimelineInfo[];
  chapterTransitions: ChapterTransitionSlot[];
  standingsCards: PostGameStandingsSlot[];
  finalStandings: TournamentStandingRow[];
  moveSlots: MoveTimingSlot[];
  storyAnchors: StoryTimelineAnchor[];
  finalWhiteScore: number;
  finalBlackScore: number;
}

export function validateHypotheticalMovesInput(
  baseFen: string,
  rawInput: string
): { validSans: string[]; invalidToken?: string; endFen: string } {
  const tokens = rawInput
    .replace(/,/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t && !/^\d+\.+$/.test(t) && t !== '...' && t !== '→');

  const validSans: string[] = [];
  try {
    const chess = new Chess(baseFen);
    for (const tok of tokens) {
      try {
        const res = chess.move(tok);
        if (res) {
          validSans.push(res.san);
        } else {
          return { validSans, invalidToken: tok, endFen: chess.fen() };
        }
      } catch {
        return { validSans, invalidToken: tok, endFen: chess.fen() };
      }
    }
    return { validSans, endFen: chess.fen() };
  } catch {
    return { validSans: [], invalidToken: tokens[0], endFen: baseFen };
  }
}

function buildHypotheticalReplayForMove(
  move: GameMove,
  ann: VideoMoveAnnotation | undefined,
  settings: VideoSettings
): { anchorMode: 'before' | 'after'; stepSec: number; steps: Omit<HypotheticalStep, 'startSec' | 'glideEndSec' | 'endSec'>[] } | null {
  const mode = ann?.hypotheticalMode || 'auto';
  if (mode === 'off') return null;

  const anchorMode: 'before' | 'after' =
    ann?.hypotheticalAnchor ?? settings.ghostAnchorDefault ?? 'before';
  const maxSteps = Math.max(
    1,
    Math.min(6, ann?.hypotheticalCount ?? settings.ghostMaxMoves ?? 2)
  );
  const stepSec = Math.max(
    0.55,
    Math.min(3.5, ann?.hypotheticalStepSec ?? settings.ghostStepSec ?? 1.15)
  );

  const customSans = Array.isArray(ann?.hypotheticalMovesSan)
    ? ann!.hypotheticalMovesSan.filter((s) => typeof s === 'string' && s.trim().length > 0)
    : [];

  if (mode === 'auto') {
    if (settings.ghostReplayEnabled === false) return null;
    const isAutoEligible =
      move.classification === 'blunder' ||
      move.classification === 'missed_win' ||
      move.classification === 'mistake' ||
      ann?.hypotheticalCount !== undefined ||
      customSans.length > 0;
    if (!isAutoEligible) return null;
    if (
      anchorMode === 'before' &&
      customSans.length === 0 &&
      move.analysis?.bestMoveUci &&
      move.analysis.bestMoveUci === move.uci &&
      ann?.hypotheticalCount === undefined
    ) {
      return null;
    }
  }

  const baseFen = anchorMode === 'before' ? move.beforeFen : move.afterFen;
  const steps: Omit<HypotheticalStep, 'startSec' | 'glideEndSec' | 'endSec'>[] = [];

  try {
    const chess = new Chess(baseFen);
    if (customSans.length > 0) {
      for (const san of customSans.slice(0, maxSteps)) {
        const beforeFen = chess.fen();
        const res = chess.move(san);
        if (!res) break;
        steps.push({
          beforeFen,
          afterFen: chess.fen(),
          from: res.from,
          to: res.to,
          piece: res.piece as PieceType,
          color: res.color as PieceColor,
          promotion: res.promotion as PieceType | undefined,
          captured: Boolean(res.captured),
          san: res.san,
        });
      }
    } else if (anchorMode === 'before') {
      const uciList =
        move.analysis?.bestContinuationUci && move.analysis.bestContinuationUci.length > 0
          ? move.analysis.bestContinuationUci
          : move.analysis?.bestMoveUci
          ? [move.analysis.bestMoveUci]
          : [];
      for (const uci of uciList.slice(0, maxSteps)) {
        if (!uci || uci.length < 4) break;
        const beforeFen = chess.fen();
        const promo = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
        const res = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: promo });
        if (!res) break;
        steps.push({
          beforeFen,
          afterFen: chess.fen(),
          from: res.from,
          to: res.to,
          piece: res.piece as PieceType,
          color: res.color as PieceColor,
          promotion: res.promotion as PieceType | undefined,
          captured: Boolean(res.captured),
          san: res.san,
        });
      }
    } else {
      const uciList =
        move.analysis?.opponentReplyUci && move.analysis.opponentReplyUci.length > 0
          ? move.analysis.opponentReplyUci
          : move.analysis?.alternativeContinuationUci || [];
      for (const uci of uciList.slice(0, maxSteps)) {
        if (!uci || uci.length < 4) break;
        const beforeFen = chess.fen();
        const promo = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
        const res = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: promo });
        if (!res) break;
        steps.push({
          beforeFen,
          afterFen: chess.fen(),
          from: res.from,
          to: res.to,
          piece: res.piece as PieceType,
          color: res.color as PieceColor,
          promotion: res.promotion as PieceType | undefined,
          captured: Boolean(res.captured),
          san: res.san,
        });
      }
    }
  } catch {
    return null;
  }

  if (steps.length === 0) return null;
  return { anchorMode, stepSec, steps };
}

function scoreFromResult(result?: string): { w: number; b: number } {
  if (result === '1-0') return { w: 1, b: 0 };
  if (result === '0-1') return { w: 0, b: 1 };
  if (result === '1/2-1/2' || result === '½-½') return { w: 0.5, b: 0.5 };
  return { w: 0, b: 0 };
}

function normalizeTournamentPlayerKey(rawName?: string): string {
  if (!rawName) return 'player';
  const cleaned = rawName
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(gm|im|fm|cm|nm|wgm|wim|wfm|wcm)\b/gi, ' ')
    .replace(/[.,\-_/]+/g, ' ')
    .toLowerCase()
    .trim();
  const tokens = cleaned.split(/\s+/).filter(Boolean).sort();
  return tokens.length > 0 ? tokens.join(' ') : 'player';
}

function formatTournamentPoints(pts: number): string {
  const rounded = Math.round(pts * 2) / 2;
  if (rounded === 0.5) return '½';
  if (rounded % 1 === 0.5) return `${Math.floor(rounded)}½`;
  return String(rounded);
}

let _cachedTlGame: ParsedGame | null = null;
let _cachedTlSettings: VideoSettings | null = null;
let _cachedTlMoveCount = -1;
let _cachedTlResult: TimelineInfo | null = null;

export function computeTimeline(game: ParsedGame, settings: VideoSettings): TimelineInfo {
  if (
    _cachedTlResult &&
    _cachedTlGame === game &&
    _cachedTlSettings === settings &&
    _cachedTlMoveCount === game.moves.length
  ) {
    return _cachedTlResult;
  }
  const effectiveMoveDuration = Math.max(
    0.28,
    settings.moveDurationSec / Math.max(0.25, settings.animationSpeed)
  );
  const glideFraction = Math.min(0.65, Math.max(0.25, 0.44 / Math.max(0.35, settings.animationSpeed)));
  const glideDuration = Math.min(1.1, Math.max(0.08, effectiveMoveDuration * glideFraction));

  const hookEnd = settings.viralHookEnabled
    ? Math.max(0.8, Math.min(3.0, settings.viralHookDurationSec ?? 1.8))
    : 0;

  const storySegments = Array.isArray(settings.storySegments) ? settings.storySegments : [];
  const introSeg = storySegments.find((s) => s.phase === 'intro' || s.startPly === 0);
  const outroSeg = storySegments.find((s) => s.phase === 'outro');
  const standingsSegs = storySegments.filter((s) => s.phase === 'standings');
  const moveStorySegs = storySegments.filter(
    (s) =>
      s.phase !== 'intro' &&
      s.phase !== 'outro' &&
      s.phase !== 'standings' &&
      s.startPly >= 1 &&
      s.endPly >= s.startPly
  );

  const baseIntroDur = Math.max(0, settings.introDurationSec);
  let effectiveIntroDur =
    settings.voiceoverEnabled && introSeg?.audioDurationSec
      ? Math.max(baseIntroDur, introSeg.audioDurationSec + 0.35)
      : introSeg && baseIntroDur <= 0 && introSeg.text.trim()
      ? 2.2
      : baseIntroDur;
  if (settings.voiceoverEnabled && settings.introAudioBase64 && settings.introAudioDurationSec) {
    effectiveIntroDur = Math.max(effectiveIntroDur, settings.introAudioDurationSec + 0.35);
  }
  const introEnd = hookEnd + effectiveIntroDur;

  const sourceItems =
    settings.playlist && settings.playlist.length > 0
      ? settings.playlist
      : [
          {
            id: game.id,
            title: game.title,
            game,
            moveAnnotations: settings.moveAnnotations,
            clipStartPly: settings.clipStartPly,
            clipEndPly: settings.clipEndPly,
          },
        ];

  const showStandings = sourceItems.length > 1 && settings.showTournamentStandings !== false;
  const rawChapterDur = settings.chapterDurationSec ?? (showStandings ? 1.0 : 2.2);
  const chapterCardDur = Math.max(0, Math.min(5.0, rawChapterDur));
  const postGameDur = showStandings
    ? Math.max(0.8, Math.min(6.0, settings.postGameResultDurationSec ?? 2.8))
    : 0;

  const moveSlots: MoveTimingSlot[] = [];
  const chapters: ChapterTimelineInfo[] = [];
  const chapterTransitions: ChapterTransitionSlot[] = [];
  const standingsCards: PostGameStandingsSlot[] = [];
  const storyAnchors: StoryTimelineAnchor[] = [];
  const standingsMap = new Map<string, TournamentStandingRow>();
  let latestStandingsSnapshot: TournamentStandingRow[] = [];

  if (introSeg && effectiveIntroDur > 0.05) {
    storyAnchors.push({
      segmentId: introSeg.id,
      phase: introSeg.phase,
      title: introSeg.title,
      text: introSeg.text,
      startPly: introSeg.startPly,
      endPly: introSeg.endPly,
      startSec: hookEnd,
      endSec: introEnd,
      audioBase64: introSeg.audioBase64,
      audioDurationSec: introSeg.audioDurationSec,
    });
  }

  let cursor = introEnd;
  let cumWhite = 0;
  let cumBlack = 0;

  for (let c = 0; c < sourceItems.length; c++) {
    const item = sourceItems[c];
    const chGame = item.game;
    const chMoves = chGame.moves;
    const chTotal = chMoves.length;
    const chAnnotations =
      item.moveAnnotations && Object.keys(item.moveAnnotations).length > 0
        ? item.moveAnnotations
        : c === 0 && (!settings.playlist || settings.playlist.length <= 1)
        ? settings.moveAnnotations || {}
        : {};

    const startPlyParam =
      item.clipStartPly ??
      (c === 0 && (!settings.playlist || settings.playlist.length <= 1) ? settings.clipStartPly : 1) ??
      1;
    const endPlyParam =
      item.clipEndPly ??
      (c === 0 && (!settings.playlist || settings.playlist.length <= 1) ? settings.clipEndPly : chTotal) ??
      chTotal;

    const chStartIdx = chTotal > 0 ? Math.max(0, Math.min(chTotal - 1, startPlyParam - 1)) : 0;
    const chEndIdx =
      chTotal > 0 ? Math.max(chStartIdx, Math.min(chTotal - 1, endPlyParam - 1)) : -1;
    const chInitFen =
      chTotal > 0 && chMoves[chStartIdx] ? chMoves[chStartIdx].beforeFen : chGame.initialFen;

    if (c > 0 && chapterCardDur > 0) {
      chapterTransitions.push({
        chapterIndex: c,
        totalChapters: sourceItems.length,
        startSec: cursor,
        endSec: cursor + chapterCardDur,
        title: item.title || chGame.title,
        roundLabel: item.roundLabel || chGame.headers.Round,
        chapterNote: item.chapterNote,
        game: chGame,
        whiteScoreBefore: cumWhite,
        blackScoreBefore: cumBlack,
        standingsSnapshot: latestStandingsSnapshot.map((r) => ({ ...r })),
      });
      cursor += chapterCardDur;
    }

    const chapterStartSec = cursor;
    const puzzleTargetPly =
      c === 0 && settings.puzzleMode
        ? settings.puzzlePly ?? (chEndIdx >= chStartIdx ? chMoves[chEndIdx]?.ply : undefined)
        : undefined;

    interface DraftMove {
      plyIndex: number;
      move: (typeof chMoves)[number];
      slotMoveDur: number;
      slotGlideDur: number;
      extraPauseSec: number;
      puzzleFreezeSec: number;
      hypotheticalDraft: ReturnType<typeof buildHypotheticalReplayForMove>;
      ghostDurationSec: number;
      isSlowMo: boolean;
    }

    const drafts: DraftMove[] = [];
    for (let i = chStartIdx; i <= chEndIdx; i++) {
      const move = chMoves[i];
      if (!move) continue;
      const ann = chAnnotations[move.ply];

      const isCriticalMove =
        move.isCheck ||
        move.isCheckmate ||
        Boolean(move.captured) ||
        move.classification === 'brilliant' ||
        move.classification === 'great' ||
        move.classification === 'blunder' ||
        move.classification === 'missed_win' ||
        Boolean(move.analysis?.isSacrifice) ||
        Boolean(move.analysis?.isCriticalMoment) ||
        Boolean(ann?.caption?.trim());

      // Tournament / Dynamic Tempo multiplier
      let slotMoveDur = effectiveMoveDuration;
      if (settings.tournamentPacingMode === 'fast_opening') {
        if (move.ply <= 14 && !isCriticalMove) {
          slotMoveDur = Math.max(0.24, effectiveMoveDuration * 0.52);
        } else if (isCriticalMove) {
          slotMoveDur = Math.max(0.32, effectiveMoveDuration * 1.38);
        }
      } else if (settings.dynamicTempoEnabled) {
        const isOpeningQuiet = move.ply <= 10 && !isCriticalMove;
        if (isOpeningQuiet) {
          const openMult = Math.max(0.45, Math.min(1.2, settings.tempoOpeningMult ?? 0.75));
          slotMoveDur = Math.max(0.28, effectiveMoveDuration * openMult);
        } else if (isCriticalMove) {
          const critMult = Math.max(1.0, Math.min(2.8, settings.tempoCriticalMult ?? 1.55));
          slotMoveDur = Math.max(0.32, effectiveMoveDuration * critMult);
        }
      }
      let slotGlideDur = Math.min(glideDuration, Math.max(0.08, slotMoveDur * glideFraction));

      // Dramatic Slow-Mo on critical turning points (or per-move override)
      const isCriticalSlowMoEligible =
        move.isCheckmate ||
        move.classification === 'brilliant' ||
        move.classification === 'blunder' ||
        Boolean(move.analysis?.isSacrifice);
      const isSlowMo =
        ann?.slowMo === true ||
        (settings.dramaticSlowMoEnabled !== false &&
          ann?.slowMo !== false &&
          isCriticalSlowMoEligible);
      if (isSlowMo) {
        const factor = Math.max(1.1, Math.min(2.4, settings.dramaticSlowMoFactor ?? 1.45));
        slotGlideDur = Math.min(1.85, Math.max(slotGlideDur * factor, 0.36));
        slotMoveDur = Math.max(slotMoveDur, slotGlideDur + 0.14);
      }

      let extraPauseSec = 0;

      if (ann?.pauseSec !== undefined) {
        extraPauseSec = Math.max(0, Math.min(4.5, ann.pauseSec));
      } else if (settings.autoCameraZoom) {
        if (move.isCheckmate) extraPauseSec = 0.85;
        else if (move.classification === 'brilliant' || move.classification === 'blunder') {
          extraPauseSec = 0.55;
        }
      }

      const hypotheticalDraft = buildHypotheticalReplayForMove(move, ann, settings);
      const ghostDurationSec = hypotheticalDraft
        ? hypotheticalDraft.steps.length * hypotheticalDraft.stepSec + 0.25
        : 0;

      const coveredByStoryAudio = moveStorySegs.some(
        (s) =>
          (s.chapterIndex ?? 0) === c &&
          Boolean(s.audioBase64) &&
          move.ply >= s.startPly &&
          move.ply <= s.endPly
      );
      if (c === 0 && settings.voiceoverEnabled && !coveredByStoryAudio && settings.voiceoverClips?.[move.ply]) {
        const clipDur = settings.voiceoverClipDurations?.[move.ply] ?? 1.9;
        const neededExtra = clipDur + 0.28 - (slotMoveDur + (ghostDurationSec > 0 ? 0.14 + ghostDurationSec : 0));
        extraPauseSec = Math.max(extraPauseSec, neededExtra, 0.25);
      }

      const puzzleFreezeSec =
        c === 0 && settings.puzzleMode && puzzleTargetPly === move.ply
          ? Math.max(1, Math.min(8, settings.puzzleCountdownSec ?? 3))
          : 0;

      drafts.push({
        plyIndex: i,
        move,
        slotMoveDur,
        slotGlideDur,
        extraPauseSec,
        puzzleFreezeSec,
        hypotheticalDraft,
        ghostDurationSec,
        isSlowMo,
      });
    }

    // Lock exact story segment audio durations onto matching chapter moves so audio & board stay synchronized across ALL tournament games
    const chapterStorySegs = moveStorySegs.filter((s) => (s.chapterIndex ?? 0) === c);
    if (drafts.length > 0 && chapterStorySegs.length > 0) {
      for (const seg of chapterStorySegs) {
        if (!settings.voiceoverEnabled || !seg.audioDurationSec || seg.audioDurationSec <= 0) continue;
        const matching = drafts.filter(
          (d) => d.move.ply >= seg.startPly && d.move.ply <= seg.endPly
        );
        if (matching.length === 0) continue;

        let activeSpanSec = 0;
        for (let k = 0; k < matching.length; k++) {
          const dm = matching[k];
          const bodySpan =
            dm.ghostDurationSec > 0
              ? dm.slotMoveDur + 0.14 + dm.ghostDurationSec
              : dm.slotMoveDur;
          const freeze = k === 0 ? 0 : dm.puzzleFreezeSec;
          activeSpanSec += freeze + bodySpan + dm.extraPauseSec;
        }
        const neededSpanSec = seg.audioDurationSec + 0.34;
        if (neededSpanSec > activeSpanSec) {
          const perMoveAdd = (neededSpanSec - activeSpanSec) / matching.length;
          for (const dm of matching) {
            dm.extraPauseSec += perMoveAdd;
          }
        }
      }
    }

    const chapterSlotsStartIdx = moveSlots.length;
    for (const dm of drafts) {
      const startSec = cursor;
      const moveBeginSec = startSec + dm.puzzleFreezeSec;
      const glideEndSec = moveBeginSec + dm.slotGlideDur;
      const landDoneSec = moveBeginSec + dm.slotMoveDur;
      const ghostStartSec = dm.ghostDurationSec > 0 ? landDoneSec + 0.14 : undefined;
      const ghostEndSec =
        ghostStartSec !== undefined ? ghostStartSec + dm.ghostDurationSec : undefined;

      let hypotheticalReplay: HypotheticalReplayPlan | undefined;
      if (dm.hypotheticalDraft && ghostStartSec !== undefined && ghostEndSec !== undefined) {
        const sDur = dm.hypotheticalDraft.stepSec;
        const sGlide = Math.min(0.65, Math.max(0.18, sDur * 0.56));
        const timedSteps: HypotheticalStep[] = dm.hypotheticalDraft.steps.map((rawStep, idx) => {
          const stStart = ghostStartSec + idx * sDur;
          return {
            ...rawStep,
            startSec: stStart,
            glideEndSec: stStart + sGlide,
            endSec: stStart + sDur,
          };
        });
        hypotheticalReplay = {
          anchorMode: dm.hypotheticalDraft.anchorMode,
          startSec: ghostStartSec,
          endSec: ghostEndSec,
          stepSec: sDur,
          steps: timedSteps,
        };
      }

      const endSec = (ghostEndSec ?? landDoneSec) + dm.extraPauseSec;

      moveSlots.push({
        chapterIndex: c,
        plyIndex: dm.plyIndex,
        ply: dm.move.ply,
        startSec,
        moveBeginSec,
        glideEndSec,
        landDoneSec,
        ghostStartSec,
        ghostEndSec,
        hypotheticalReplay,
        endSec,
        extraPauseSec: dm.extraPauseSec,
        puzzleFreezeSec: dm.puzzleFreezeSec,
        isSlowMo: dm.isSlowMo,
      });
      cursor = endSec;
    }

    if (chapterStorySegs.length > 0) {
      const chSlots = moveSlots.slice(chapterSlotsStartIdx);
      for (const seg of chapterStorySegs) {
        const segSlots = chSlots.filter((sl) => sl.ply >= seg.startPly && sl.ply <= seg.endPly);
        if (segSlots.length === 0) continue;
        const firstSlot = segSlots[0];
        const lastSlot = segSlots[segSlots.length - 1];
        storyAnchors.push({
          segmentId: seg.id,
          chapterIndex: c,
          phase: seg.phase,
          title: seg.title,
          text: seg.text,
          startPly: seg.startPly,
          endPly: seg.endPly,
          startSec: firstSlot.moveBeginSec,
          endSec: lastSlot.endSec,
          audioBase64: seg.audioBase64,
          audioDurationSec: seg.audioDurationSec,
        });
      }
    }

    const resPts = scoreFromResult(chGame.result);
    const whiteScoreAfter = cumWhite + resPts.w;
    const blackScoreAfter = cumBlack + resPts.b;

    const chWhiteName = (chGame.headers.White || 'White').trim();
    const chBlackName = (chGame.headers.Black || 'Black').trim();
    const whiteKey = normalizeTournamentPlayerKey(chWhiteName);
    const blackKey = normalizeTournamentPlayerKey(chBlackName);
    const isFinishedGame = chGame.result === '1-0' || chGame.result === '0-1' || chGame.result === '1/2-1/2' || chGame.result === '½-½';

    const wRow = standingsMap.get(whiteKey) || {
      key: whiteKey,
      name: chWhiteName,
      points: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      games: 0,
    };
    if (chWhiteName.length > wRow.name.length && !chWhiteName.includes(',')) {
      wRow.name = chWhiteName;
    }
    wRow.games += 1;
    if (isFinishedGame) {
      wRow.points += resPts.w;
      if (resPts.w === 1) wRow.wins += 1;
      else if (resPts.w === 0.5) wRow.draws += 1;
      else wRow.losses += 1;
    }
    standingsMap.set(whiteKey, wRow);

    if (blackKey !== whiteKey) {
      const bRow = standingsMap.get(blackKey) || {
        key: blackKey,
        name: chBlackName,
        points: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        games: 0,
      };
      if (chBlackName.length > bRow.name.length && !chBlackName.includes(',')) {
        bRow.name = chBlackName;
      }
      bRow.games += 1;
      if (isFinishedGame) {
        bRow.points += resPts.b;
        if (resPts.b === 1) bRow.wins += 1;
        else if (resPts.b === 0.5) bRow.draws += 1;
        else bRow.losses += 1;
      }
      standingsMap.set(blackKey, bRow);
    }

    latestStandingsSnapshot = Array.from(standingsMap.values())
      .map((row) => ({
        ...row,
        lastDelta:
          !isFinishedGame
            ? undefined
            : row.key === whiteKey
            ? resPts.w
            : row.key === blackKey
            ? resPts.b
            : undefined,
      }))
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (a.games !== b.games) return a.games - b.games;
        return a.name.localeCompare(b.name);
      });

    chapters.push({
      chapterIndex: c,
      id: item.id,
      title: item.title || chGame.title,
      chapterNote: item.chapterNote,
      game: chGame,
      annotations: chAnnotations,
      clipStartIdx: chStartIdx,
      clipEndIdx: chEndIdx,
      initialBoardFen: chInitFen,
      startSec: chapterStartSec,
      endSec: cursor,
      whiteScoreBefore: cumWhite,
      blackScoreBefore: cumBlack,
      whiteScoreAfter,
      blackScoreAfter,
    });

    const standingsSeg = standingsSegs.find((s) => (s.chapterIndex ?? 0) === c);
    const effectivePostGameDur =
      postGameDur > 0
        ? Math.max(
            postGameDur,
            settings.voiceoverEnabled && standingsSeg?.audioDurationSec
              ? standingsSeg.audioDurationSec + 0.35
              : 0
          )
        : 0;

    if (effectivePostGameDur > 0) {
      const chHasAnalyzed = chGame.moves.some((m) => Boolean(m.analysis));
      const chSummary = chHasAnalyzed ? computeGameAnalysisSummary(chGame) : null;
      const nextItem = sourceItems[c + 1];
      const stStartSec = cursor;
      const stEndSec = cursor + effectivePostGameDur;
      standingsCards.push({
        chapterIndex: c,
        totalChapters: sourceItems.length,
        startSec: stStartSec,
        endSec: stEndSec,
        game: chGame,
        title: item.title || chGame.title,
        roundLabel: item.roundLabel || chGame.headers.Round,
        result: chGame.result || '*',
        whiteKey,
        blackKey,
        whiteDelta: isFinishedGame ? resPts.w : 0,
        blackDelta: isFinishedGame ? resPts.b : 0,
        whiteAccuracy: chSummary?.white.accuracy,
        blackAccuracy: chSummary?.black.accuracy,
        standingsSnapshot: latestStandingsSnapshot.map((r) => ({ ...r })),
        nextGameTitle: nextItem ? nextItem.title || nextItem.game.title : undefined,
      });
      if (standingsSeg && standingsSeg.text.trim()) {
        storyAnchors.push({
          segmentId: standingsSeg.id,
          chapterIndex: c,
          phase: 'standings',
          title: standingsSeg.title,
          text: standingsSeg.text,
          startPly: standingsSeg.startPly,
          endPly: standingsSeg.endPly,
          startSec: stStartSec,
          endSec: stEndSec,
          audioBase64: standingsSeg.audioBase64,
          audioDurationSec: standingsSeg.audioDurationSec,
        });
      }
      cursor = stEndSec;
    }

    cumWhite = whiteScoreAfter;
    cumBlack = blackScoreAfter;
  }

  const firstCh = chapters[0];
  const movesEnd = cursor;
  const baseOutroDur = Math.max(0, settings.outroDurationSec);
  let effectiveOutroDur =
    settings.voiceoverEnabled && outroSeg?.audioDurationSec
      ? Math.max(baseOutroDur, outroSeg.audioDurationSec + 0.42)
      : outroSeg && baseOutroDur <= 0 && outroSeg.text.trim()
      ? 2.8
      : baseOutroDur;
  if (settings.voiceoverEnabled && settings.outroAudioBase64 && settings.outroAudioDurationSec) {
    effectiveOutroDur = Math.max(effectiveOutroDur, settings.outroAudioDurationSec + 0.42);
  }
  const outroCardEnd = movesEnd + effectiveOutroDur;
  const endScreenDur = settings.youtubeEndScreenEnabled
    ? Math.max(3.5, Math.min(14, settings.endScreenDurationSec ?? 6))
    : 0;
  const endScreenStartSec = endScreenDur > 0 ? outroCardEnd : undefined;
  const totalDuration = Math.max(1.5, outroCardEnd + endScreenDur);

  if (outroSeg && effectiveOutroDur > 0.05) {
    storyAnchors.push({
      segmentId: outroSeg.id,
      phase: outroSeg.phase,
      title: outroSeg.title,
      text: outroSeg.text,
      startPly: outroSeg.startPly,
      endPly: outroSeg.endPly,
      startSec: movesEnd,
      endSec: outroCardEnd,
      audioBase64: outroSeg.audioBase64,
      audioDurationSec: outroSeg.audioDurationSec,
    });
  }

  const result: TimelineInfo = {
    hookEnd,
    introEnd,
    movesEnd,
    outroCardEnd,
    endScreenStartSec,
    totalDuration,
    effectiveMoveDuration,
    clipStartIdx: firstCh?.clipStartIdx ?? 0,
    clipEndIdx: firstCh?.clipEndIdx ?? -1,
    initialBoardFen: firstCh?.initialBoardFen ?? game.initialFen,
    chapters,
    chapterTransitions,
    standingsCards,
    finalStandings: latestStandingsSnapshot.map((r) => ({ ...r, lastDelta: undefined })),
    moveSlots,
    storyAnchors,
    finalWhiteScore: cumWhite,
    finalBlackScore: cumBlack,
  };
  _cachedTlGame = game;
  _cachedTlSettings = settings;
  _cachedTlMoveCount = game.moves.length;
  _cachedTlResult = result;
  return result;
}

function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

function easePieceMotion(t: number, style: PieceMotionStyle = 'smooth'): number {
  const c = Math.max(0, Math.min(1, t));
  if (style === 'snappy') {
    return 1 - Math.pow(1 - c, 3.4);
  }
  if (style === 'elastic') {
    const base = easeInOutCubic(c);
    if (c >= 1 || c <= 0) return base;
    const bounce = Math.sin(c * Math.PI * 1.15) * (1 - c) * 0.09;
    return Math.min(1.03, base + bounce);
  }
  return easeInOutCubic(c);
}

function squareToGrid(sq: string, flipped: boolean): { col: number; row: number } {
  const file = sq.charCodeAt(0) - 97;
  const rank = 8 - parseInt(sq[1], 10);
  if (!flipped) return { col: file, row: rank };
  return { col: 7 - file, row: 7 - rank };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

const FEN_PIECES_CACHE = new Map<string, Map<string, { type: PieceType; color: PieceColor }>>();

function fenToPiecesMap(fen: string): Map<string, { type: PieceType; color: PieceColor }> {
  const cached = FEN_PIECES_CACHE.get(fen);
  if (cached) return cached;
  const map = new Map<string, { type: PieceType; color: PieceColor }>();
  const placement = (fen || '').split(' ')[0];
  const ranks = placement.split('/');
  if (ranks.length === 8) {
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of ranks[r]) {
        const digit = ch.charCodeAt(0) - 48;
        if (digit >= 1 && digit <= 8) {
          c += digit;
        } else {
          const low = ch.toLowerCase();
          if (low === 'p' || low === 'n' || low === 'b' || low === 'r' || low === 'q' || low === 'k') {
            const sq = `${String.fromCharCode(97 + c)}${8 - r}`;
            map.set(sq, { type: low, color: ch === low ? 'b' : 'w' });
          }
          c++;
        }
      }
    }
  } else {
    const chess = new Chess(fen);
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (cell) {
          const sq = `${String.fromCharCode(97 + c)}${8 - r}`;
          map.set(sq, { type: cell.type, color: cell.color });
        }
      }
    }
  }
  if (FEN_PIECES_CACHE.size > 180) FEN_PIECES_CACHE.clear();
  FEN_PIECES_CACHE.set(fen, map);
  return map;
}

const imageCache = new Map<string, HTMLImageElement>();

function loadImageCached(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  if (imageCache.has(src)) {
    return Promise.resolve(imageCache.get(src)!);
  }
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            if (settled) return;
            settled = true;
            resolve(null);
          }, 4500)
        : 0;

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      if (timer) window.clearTimeout(timer);
      if (result) {
        imageCache.set(src, result);
      }
      resolve(result);
    };

    img.crossOrigin = 'anonymous';
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function normalizeLogoUrl(src?: string): string | undefined {
  if (!src) return src;
  if (src.includes('silentmate_logo_1796292746838.jpg')) {
    return '/src/assets/images/silentmate_logo_transparent.png';
  }
  return src;
}

const LOGO_TRANSPARENT_CACHE = new WeakMap<HTMLImageElement, HTMLCanvasElement | HTMLImageElement>();

export function prepareTransparentLogoSource(
  img: HTMLImageElement
): HTMLCanvasElement | HTMLImageElement {
  const cached = LOGO_TRANSPARENT_CACHE.get(img);
  if (cached) return cached;
  if (typeof document === 'undefined' || !img.width || !img.height) {
    return img;
  }

  try {
    const w = img.width;
    const h = img.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const octx = canvas.getContext('2d', { willReadFrequently: true });
    if (!octx) return img;
    octx.drawImage(img, 0, 0);

    const imgData = octx.getImageData(0, 0, w, h);
    const data = imgData.data;

    const corners = [
      0,
      (w - 1) * 4,
      (h - 1) * w * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];

    // If logo already contains transparent corners, keep original untouched
    for (const idx of corners) {
      if (data[idx + 3] < 235) {
        LOGO_TRANSPARENT_CACHE.set(img, img);
        return img;
      }
    }

    // Detect uniform dark or light solid background from all 4 corners
    let minR = 255, minG = 255, minB = 255;
    let maxR = 0, maxG = 0, maxB = 0;
    let sumR = 0, sumG = 0, sumB = 0;
    for (const idx of corners) {
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      minR = Math.min(minR, r);
      minG = Math.min(minG, g);
      minB = Math.min(minB, b);
      maxR = Math.max(maxR, r);
      maxG = Math.max(maxG, g);
      maxB = Math.max(maxB, b);
      sumR += r;
      sumG += g;
      sumB += b;
    }

    const spread = Math.max(maxR - minR, maxG - minG, maxB - minB);
    const avgR = sumR / 4;
    const avgG = sumG / 4;
    const avgB = sumB / 4;
    const isDarkBg = Math.max(avgR, avgG, avgB) <= 72;
    const isLightBg = Math.min(avgR, avgG, avgB) >= 210;

    if (spread > 44 || (!isDarkBg && !isLightBg)) {
      LOGO_TRANSPARENT_CACHE.set(img, img);
      return img;
    }

    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const dr = data[i] - avgR;
        const dg = data[i + 1] - avgG;
        const db = data[i + 2] - avgB;
        const dist = Math.hypot(dr, dg, db);
        let alpha = data[i + 3];
        if (dist < 26) {
          alpha = 0;
        } else if (dist < 66) {
          alpha = Math.round(alpha * ((dist - 26) / 40));
        }
        data[i + 3] = alpha;
        if (alpha > 10) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX || maxY <= minY) {
      LOGO_TRANSPARENT_CACHE.set(img, img);
      return img;
    }

    octx.putImageData(imgData, 0, 0);
    const pad = 4;
    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
    const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);

    const trimmed = document.createElement('canvas');
    trimmed.width = cw;
    trimmed.height = ch;
    const tctx = trimmed.getContext('2d');
    if (tctx) {
      tctx.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
      LOGO_TRANSPARENT_CACHE.set(img, trimmed);
      return trimmed;
    }
    LOGO_TRANSPARENT_CACHE.set(img, canvas);
    return canvas;
  } catch {
    LOGO_TRANSPARENT_CACHE.set(img, img);
    return img;
  }
}

export async function preloadVideoAssets(settings: VideoSettings): Promise<LoadedVideoAssets> {
  const bg = BACKGROUNDS[settings.backgroundId];
  const bgUrl = settings.customBgDataUrl || bg?.imageUrl;
  const whiteUrl =
    settings.whiteAvatarUrl || findLocalPlayerPortrait(settings.whiteName)?.imageUrl;
  const blackUrl =
    settings.blackAvatarUrl || findLocalPlayerPortrait(settings.blackName)?.imageUrl;

  const extraUrls = new Set<string>();
  if (settings.playlist) {
    for (const ch of settings.playlist) {
      const w = findLocalPlayerPortrait(ch.game.headers.White)?.imageUrl;
      const b = findLocalPlayerPortrait(ch.game.headers.Black)?.imageUrl;
      if (w) extraUrls.add(w);
      if (b) extraUrls.add(b);
    }
  }

  const [bgImage, logoImage, whiteAvatar, blackAvatar] = await Promise.all([
    loadImageCached(bgUrl),
    loadImageCached(normalizeLogoUrl(settings.logoDataUrl)),
    loadImageCached(whiteUrl),
    loadImageCached(blackUrl),
    ...Array.from(extraUrls).map((u) => loadImageCached(u)),
  ]);
  return { bgImage, logoImage, whiteAvatar, blackAvatar };
}

function resolveAssets(assetsOrBg?: LoadedVideoAssets | HTMLImageElement | null): LoadedVideoAssets {
  if (!assetsOrBg) {
    return { bgImage: null, logoImage: null, whiteAvatar: null, blackAvatar: null };
  }
  if (typeof HTMLImageElement !== 'undefined' && assetsOrBg instanceof HTMLImageElement) {
    return { bgImage: assetsOrBg, logoImage: null, whiteAvatar: null, blackAvatar: null };
  }
  if ('bgImage' in assetsOrBg) {
    return assetsOrBg;
  }
  return { bgImage: null, logoImage: null, whiteAvatar: null, blackAvatar: null };
}

function getRookCastleSquares(color: 'w' | 'b', kingside: boolean): { from: string; to: string } {
  if (color === 'w') {
    return kingside ? { from: 'h1', to: 'f1' } : { from: 'a1', to: 'd1' };
  }
  return kingside ? { from: 'h8', to: 'f8' } : { from: 'a8', to: 'd8' };
}

function getEnPassantCapturedSquare(move: GameMove): string {
  const file = move.to[0];
  const rank = move.color === 'w' ? String(Number(move.to[1]) - 1) : String(Number(move.to[1]) + 1);
  return `${file}${rank}`;
}

export function getClassificationBadge(
  classification?: MoveClassification
): { label: string; symbol: string; color: string } | null {
  switch (classification) {
    case 'brilliant':
      return { label: '!! BRILLIANT', symbol: '!!', color: '#06B6D4' };
    case 'great':
      return { label: '! GREAT', symbol: '!', color: '#0EA5E9' };
    case 'strong_tactical':
      return { label: '⚡ TACTICAL', symbol: '⚡', color: '#D4A853' };
    case 'only_move':
      return { label: '! ONLY MOVE', symbol: '!', color: '#6366F1' };
    case 'forced':
      return { label: '□ FORCED', symbol: '□', color: '#8B5CF6' };
    case 'best':
      return { label: '★ BEST', symbol: '★', color: '#10B981' };
    case 'excellent':
      return { label: '✓ EXCELLENT', symbol: '✓', color: '#14B8A6' };
    case 'book':
      return { label: 'BOOK', symbol: 'Bk', color: '#78716C' };
    case 'good':
      return { label: 'GOOD', symbol: '○', color: '#64748B' };
    case 'inaccuracy':
      return { label: '?! INACCURACY', symbol: '?!', color: '#F59E0B' };
    case 'mistake':
      return { label: '? MISTAKE', symbol: '?', color: '#F97316' };
    case 'missed_win':
      return { label: '✕ MISSED WIN', symbol: '✕!', color: '#E11D48' };
    case 'blunder':
      return { label: '?? BLUNDER', symbol: '??', color: '#EF4444' };
    default:
      return null;
  }
}

const VIDEO_ARROW_COLORS: Record<ArrowColor, string> = {
  green: 'rgba(34, 197, 94, 0.92)',
  red: 'rgba(239, 68, 68, 0.92)',
  yellow: 'rgba(234, 179, 8, 0.92)',
  blue: 'rgba(59, 130, 246, 0.92)',
  cyan: 'rgba(6, 182, 212, 0.95)',
  orange: 'rgba(249, 115, 22, 0.92)',
};

const SQUARE_HIGHLIGHT_COLORS: Record<string, string> = {
  red: 'rgba(239, 68, 68, 0.45)',
  green: 'rgba(34, 197, 94, 0.42)',
  gold: 'rgba(212, 168, 83, 0.48)',
  blue: 'rgba(59, 130, 246, 0.42)',
  cyan: 'rgba(6, 182, 212, 0.45)',
};

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function drawCanvasBoardArrow(
  ctx: CanvasRenderingContext2D,
  arrow: BoardArrow,
  boardX: number,
  boardY: number,
  squareSize: number,
  flipped: boolean,
  alpha = 1
) {
  if (!/^[a-h][1-8]$/.test(arrow.from) || !/^[a-h][1-8]$/.test(arrow.to) || arrow.from === arrow.to) {
    return;
  }
  const g1 = squareToGrid(arrow.from, flipped);
  const g2 = squareToGrid(arrow.to, flipped);
  const x1 = boardX + (g1.col + 0.5) * squareSize;
  const y1 = boardY + (g1.row + 0.5) * squareSize;
  const x2 = boardX + (g2.col + 0.5) * squareSize;
  const y2 = boardY + (g2.row + 0.5) * squareSize;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const headLen = squareSize * 0.34;
  const headWidth = squareSize * 0.24;
  const lineW = squareSize * 0.13;

  const startX = x1 + ux * (squareSize * 0.18);
  const startY = y1 + uy * (squareSize * 0.18);
  const endTipX = x2 - ux * (squareSize * 0.12);
  const endTipY = y2 - uy * (squareSize * 0.12);
  const shaftEndX = endTipX - ux * (headLen * 0.85);
  const shaftEndY = endTipY - uy * (headLen * 0.85);

  const color = VIDEO_ARROW_COLORS[arrow.color] || VIDEO_ARROW_COLORS.green;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  if (arrow.dashed) {
    ctx.setLineDash([squareSize * 0.18, squareSize * 0.14]);
  }
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.setLineDash([]);
  const px = -uy;
  const py = ux;
  ctx.beginPath();
  ctx.moveTo(endTipX, endTipY);
  ctx.lineTo(endTipX - ux * headLen + px * headWidth, endTipY - uy * headLen + py * headWidth);
  ctx.lineTo(endTipX - ux * headLen - px * headWidth, endTipY - uy * headLen - py * headWidth);
  ctx.closePath();
  ctx.fill();

  if (arrow.label) {
    const mx = startX + (shaftEndX - startX) * 0.52;
    const my = startY + (shaftEndY - startY) * 0.52;
    const r = squareSize * 0.18;
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0B0D11';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, squareSize * 0.03);
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(squareSize * 0.2)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(arrow.label, mx, my + 0.5);
  }
  ctx.restore();
}

function drawOnBoardCornerBadge(
  ctx: CanvasRenderingContext2D,
  square: string,
  classification: MoveClassification,
  boardX: number,
  boardY: number,
  squareSize: number,
  flipped: boolean,
  popProgress: number
) {
  const badge = getClassificationBadge(classification);
  if (!badge || popProgress <= 0.05) return;

  const g = squareToGrid(square, flipped);
  const cx = boardX + (g.col + 0.82) * squareSize;
  const cy = boardY + (g.row + 0.18) * squareSize;

  const clamped = Math.min(1, popProgress);
  const bounce =
    clamped < 0.7 ? (clamped / 0.7) * 1.15 : 1.15 - ((clamped - 0.7) / 0.3) * 0.15;
  const radius = squareSize * 0.225 * bounce;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = squareSize * 0.12;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = badge.color;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = Math.max(1.5, squareSize * 0.035);
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(squareSize * (badge.symbol.length > 1 ? 0.21 : 0.25) * bounce)}px "JetBrains Mono", "Outfit", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge.symbol, cx, cy + 0.5);
  ctx.restore();
}

function buildAutoVideoArrowsForMove(move: GameMove): BoardArrow[] {
  const detail = move.analysis;
  if (!detail) return [];
  const list: BoardArrow[] = [];

  if (
    move.classification === 'blunder' ||
    move.classification === 'mistake' ||
    move.classification === 'missed_win'
  ) {
    if (detail.opponentReplyUci[0] && detail.opponentReplyUci[0].length >= 4) {
      list.push({
        from: detail.opponentReplyUci[0].slice(0, 2),
        to: detail.opponentReplyUci[0].slice(2, 4),
        color: 'red',
        label: '!',
      });
    }
    if (detail.bestMoveUci && detail.bestMoveUci.length >= 4 && detail.bestMoveUci !== move.uci) {
      list.push({
        from: detail.bestMoveUci.slice(0, 2),
        to: detail.bestMoveUci.slice(2, 4),
        color: 'green',
        dashed: true,
      });
    }
  } else if (
    move.classification === 'brilliant' ||
    move.classification === 'great' ||
    move.classification === 'strong_tactical'
  ) {
    const seq = detail.opponentReplyUci.slice(0, 3);
    seq.forEach((uci, idx) => {
      if (uci.length < 4) return;
      list.push({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        color: idx === 0 ? 'blue' : idx === 1 ? 'cyan' : 'orange',
        label: String(idx + 1),
      });
    });
  }
  return list;
}

interface TacticalMotifInfo {
  label: string;
  color: string;
  targets: string[];
}

const MOTIF_CACHE = new Map<string, TacticalMotifInfo | null>();

function getPieceTargetsFromSquare(
  boardMap: Map<string, { type: PieceType; color: PieceColor }>,
  fromSq: string,
  pieceType: PieceType,
  pieceColor: PieceColor
): string[] {
  const f0 = fromSq.charCodeAt(0) - 97;
  const r0 = parseInt(fromSq[1], 10) - 1;
  const targets: string[] = [];
  const pushIfEnemy = (f: number, r: number) => {
    if (f < 0 || f > 7 || r < 0 || r > 7) return false;
    const sq = String.fromCharCode(97 + f) + String(r + 1);
    const occ = boardMap.get(sq);
    if (!occ) return true; // empty square: ray continues
    if (occ.color !== pieceColor) targets.push(sq);
    return false; // blocked
  };

  if (pieceType === 'p') {
    const dir = pieceColor === 'w' ? 1 : -1;
    for (const df of [-1, 1]) {
      const f = f0 + df;
      const r = r0 + dir;
      if (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
        const sq = String.fromCharCode(97 + f) + String(r + 1);
        const occ = boardMap.get(sq);
        if (occ && occ.color !== pieceColor) targets.push(sq);
      }
    }
  } else if (pieceType === 'n') {
    const jumps = [
      [1, 2], [2, 1], [-1, 2], [-2, 1],
      [1, -2], [2, -1], [-1, -2], [-2, -1],
    ];
    for (const [df, dr] of jumps) pushIfEnemy(f0 + df, r0 + dr);
  } else if (pieceType === 'k') {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        pushIfEnemy(f0 + df, r0 + dr);
      }
    }
  } else {
    const dirs: Array<[number, number]> = [];
    if (pieceType === 'b' || pieceType === 'q') {
      dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    }
    if (pieceType === 'r' || pieceType === 'q') {
      dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    }
    for (const [df, dr] of dirs) {
      for (let step = 1; step <= 7; step++) {
        if (!pushIfEnemy(f0 + df * step, r0 + dr * step)) break;
      }
    }
  }
  return targets;
}

const PIECE_VAL: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

function detectTacticalMotifForMove(move: GameMove): TacticalMotifInfo | null {
  const key = `${move.ply}_${move.afterFen}`;
  if (MOTIF_CACHE.has(key)) return MOTIF_CACHE.get(key) || null;

  let result: TacticalMotifInfo | null = null;
  const boardAfter = fenToPiecesMap(move.afterFen);
  const movedType: PieceType = (move.promotion || move.piece) as PieceType;
  const enemyTargets = getPieceTargetsFromSquare(boardAfter, move.to, movedType, move.color);

  const valuableTargets = enemyTargets.filter((sq) => {
    const occ = boardAfter.get(sq);
    if (!occ) return false;
    return PIECE_VAL[occ.type] >= 3 || PIECE_VAL[occ.type] > PIECE_VAL[movedType];
  });

  if (valuableTargets.length >= 2) {
    result = {
      label: 'FORK',
      color: '#22D3EE',
      targets: valuableTargets.slice(0, 2),
    };
  } else if (move.analysis?.isSacrifice) {
    result = {
      label: 'SACRIFICE',
      color: '#F59E0B',
      targets: valuableTargets.slice(0, 1),
    };
  } else if (move.promotion) {
    result = {
      label: 'PROMOTION',
      color: '#A855F7',
      targets: valuableTargets.slice(0, 1),
    };
  } else if (move.isCheck && !move.isCheckmate && valuableTargets.length >= 1) {
    result = {
      label: 'CHECK!',
      color: '#F97316',
      targets: valuableTargets.slice(0, 1),
    };
  }

  if (MOTIF_CACHE.size > 400) MOTIF_CACHE.clear();
  MOTIF_CACHE.set(key, result);
  return result;
}

function drawBurstImpactEffects(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  squareSize: number,
  scale: number,
  progress: number,
  accentColor: string,
  seed: number,
  isCheckmate: boolean
) {
  if (progress <= 0 || progress >= 1) return;
  const easeOut = 1 - Math.pow(1 - progress, 2.5);
  const alpha = 1 - progress;

  ctx.save();
  // Primary expanding shockwave ring
  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = alpha * 0.85;
  ctx.lineWidth = Math.max(1.5, (isCheckmate ? 4.2 : 3.0) * scale * (1 - progress * 0.5));
  ctx.beginPath();
  ctx.arc(centerX, centerY, squareSize * (0.22 + easeOut * (isCheckmate ? 0.92 : 0.62)), 0, Math.PI * 2);
  ctx.stroke();

  // Secondary inner ring for climaxes
  if (isCheckmate || progress < 0.72) {
    ctx.globalAlpha = alpha * 0.45;
    ctx.lineWidth = Math.max(1, 1.8 * scale);
    ctx.beginPath();
    ctx.arc(centerX, centerY, squareSize * (0.12 + easeOut * 0.38), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Deterministic radial spark particles
  const count = isCheckmate ? 18 : 12;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + ((seed * 37 + i * 19) % 100) * 0.004;
    const speedMult = 0.68 + ((seed * 13 + i * 29) % 10) * 0.055;
    const dist = squareSize * (0.16 + easeOut * (isCheckmate ? 0.85 : 0.58) * speedMult);
    const px = centerX + Math.cos(angle) * dist;
    const py = centerY + Math.sin(angle) * dist;
    const r = Math.max(1.2, (isCheckmate ? 3.8 : 2.8) * scale * (1 - progress * 0.65));

    ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : accentColor;
    ctx.globalAlpha = alpha * (i % 2 === 0 ? 0.92 : 0.72);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCheckmateBoardOverlay(
  ctx: CanvasRenderingContext2D,
  boardX: number,
  boardY: number,
  boardSize: number,
  scale: number,
  resultText: string,
  timeSinceLand: number
) {
  const pop = Math.min(1, Math.max(0, timeSinceLand / 0.28));
  if (pop <= 0.02) return;
  const pulse = 1 + Math.sin(timeSinceLand * 7) * 0.025;
  const label = `CHECKMATE · ${resultText || '1-0'}`;

  ctx.save();
  ctx.font = `900 ${Math.round(14 * scale)}px "Outfit", sans-serif`;
  const pillW = Math.min(boardSize * 0.72, ctx.measureText(label).width + 36 * scale);
  const pillH = Math.round(30 * scale);
  const cx = boardX + boardSize / 2;
  const cy = boardY + Math.round(26 * scale);

  ctx.translate(cx, cy);
  ctx.scale(pop * pulse, pop * pulse);

  ctx.shadowColor = 'rgba(239, 68, 68, 0.7)';
  ctx.shadowBlur = 16 * scale;
  ctx.fillStyle = 'rgba(18, 12, 16, 0.92)';
  ctx.strokeStyle = '#EF4444';
  ctx.lineWidth = Math.max(1.5, 2 * scale);
  drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.stroke();

  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#FEE2E2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 1);
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(cand).width <= maxWidth) {
      cur = cand;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === 0 && text.trim()) lines.push(text.trim().slice(0, 48));
  return lines;
}

function getCaptionPalette(style: CaptionBgStyle, accent: string) {
  if (style === 'gold') {
    return {
      fill: 'rgba(32, 24, 10, 0.93)',
      stroke: 'rgba(212, 168, 83, 0.72)',
      titleColor: '#FBBF24',
      textColor: '#FEF3C7',
    };
  }
  if (style === 'crimson') {
    return {
      fill: 'rgba(40, 11, 16, 0.93)',
      stroke: 'rgba(248, 113, 113, 0.70)',
      titleColor: '#FCA5A5',
      textColor: '#FFF1F2',
    };
  }
  if (style === 'emerald') {
    return {
      fill: 'rgba(8, 28, 20, 0.93)',
      stroke: 'rgba(52, 211, 153, 0.68)',
      titleColor: '#6EE7B7',
      textColor: '#ECFDF5',
    };
  }
  if (style === 'neon') {
    return {
      fill: 'rgba(9, 14, 29, 0.94)',
      stroke: 'rgba(34, 211, 238, 0.80)',
      titleColor: '#22D3EE',
      textColor: '#E0F2FE',
    };
  }
  if (style === 'glass') {
    return {
      fill: 'rgba(20, 26, 38, 0.76)',
      stroke: 'rgba(255, 255, 255, 0.28)',
      titleColor: accent,
      textColor: '#F8FAFC',
    };
  }
  return {
    fill: 'rgba(13, 16, 23, 0.93)',
    stroke: 'rgba(255, 255, 255, 0.16)',
    titleColor: accent,
    textColor: '#F3F4F6',
  };
}

function drawCaptionCallout(
  ctx: CanvasRenderingContext2D,
  text: string,
  position: 'top' | 'bottom',
  style: CaptionBgStyle,
  boardX: number,
  boardY: number,
  boardSize: number,
  scale: number,
  accent: string,
  alpha: number
) {
  const trimmed = text.trim();
  if (!trimmed || alpha <= 0.02) return;

  const palette = getCaptionPalette(style, accent);
  const isRtl = hasArabicChars(trimmed);
  const fontSize = Math.round(16 * scale);
  const padX = Math.round(16 * scale);
  const padY = Math.round(10 * scale);
  const maxBoxW = boardSize * 0.92;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 ${fontSize}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  const lines = wrapTextLines(ctx, trimmed, maxBoxW - padX * 2, 2);
  let widest = 0;
  for (const l of lines) widest = Math.max(widest, ctx.measureText(l).width);
  const boxW = Math.min(maxBoxW, Math.max(boardSize * 0.42, widest + padX * 2));
  const lineH = fontSize * 1.38;
  const boxH = lines.length * lineH + padY * 1.6;
  const bx = boardX + (boardSize - boxW) / 2;
  const by =
    position === 'top'
      ? boardY + Math.round(14 * scale)
      : boardY + boardSize - boxH - Math.round(14 * scale);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 18 * scale;
  ctx.shadowOffsetY = 5 * scale;

  ctx.fillStyle = palette.fill;
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = Math.max(1.5, 1.8 * scale);
  drawRoundedRect(ctx, bx, by, boxW, boxH, 10 * scale);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();

  ctx.fillStyle = palette.textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const centerX = bx + boxW / 2;
  const startY = by + boxH / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, startY + idx * lineH);
  });
  ctx.restore();
}

function drawDedicatedCommentaryCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  titleTag: string,
  text: string,
  style: CaptionBgStyle,
  badge: { label: string; symbol: string; color: string } | null,
  accent: string,
  scale: number,
  alpha: number,
  countdownBadge?: string
) {
  if (h < 42 * scale || alpha <= 0.02) return;
  const isRtl = hasArabicChars(text) || hasArabicChars(titleTag);
  const palette = getCaptionPalette(style, accent);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = palette.fill;
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = Math.max(1.2, 1.5 * scale);
  drawRoundedRect(ctx, x, y, w, h, 10 * scale);
  ctx.fill();
  ctx.stroke();

  const pad = Math.round(14 * scale);
  // Header pill / tag
  ctx.font = `700 ${Math.round(11 * scale)}px "IBM Plex Sans Arabic", "JetBrains Mono", sans-serif`;
  ctx.fillStyle = palette.titleColor;
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(titleTag, isRtl ? x + w - pad : x + pad, y + Math.round(10 * scale));

  // Optional badge or countdown pill on opposite corner
  if (countdownBadge) {
    const pillW = Math.round(62 * scale);
    const pillH = Math.round(22 * scale);
    const px = isRtl ? x + pad : x + w - pad - pillW;
    const py = y + Math.round(8 * scale);
    ctx.fillStyle = '#D4A853';
    drawRoundedRect(ctx, px, py, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = '#0B0D11';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(11 * scale)}px "JetBrains Mono", sans-serif`;
    ctx.fillText(countdownBadge, px + pillW / 2, py + pillH / 2 + 0.5);
  } else if (badge) {
    ctx.fillStyle = badge.color;
    ctx.textAlign = isRtl ? 'left' : 'right';
    ctx.font = `700 ${Math.round(11 * scale)}px "JetBrains Mono", sans-serif`;
    ctx.fillText(badge.label, isRtl ? x + pad : x + w - pad, y + Math.round(10 * scale));
  }

  // Body lines
  const trimmed = text.trim();
  const bodyFontSize = Math.round((h > 110 * scale ? 14 : 13) * scale);
  ctx.font = `600 ${bodyFontSize}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = palette.textColor;
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.textBaseline = 'top';

  const maxTextW = Math.max(60, w - pad * 2);
  const maxLines = h > 125 * scale ? 4 : h > 95 * scale ? 3 : 2;
  const lines = wrapTextLines(ctx, trimmed, maxTextW, maxLines);
  const lineH = bodyFontSize * 1.38;
  const startY = y + Math.round(32 * scale);

  lines.forEach((ln, idx) => {
    ctx.fillText(ln, isRtl ? x + w - pad : x + pad, startY + idx * lineH);
  });
  ctx.restore();
}

function drawCustomLogo(
  ctx: CanvasRenderingContext2D,
  settings: VideoSettings,
  logoImg: HTMLImageElement | null,
  boardX: number,
  boardY: number,
  boardSize: number,
  width: number,
  height: number,
  timeSec: number,
  scale: number
) {
  const mode = settings.logoMode || 'floating';
  if (mode === 'off') return;
  const watermarkText = settings.channelWatermark?.trim() || '';
  if (!logoImg && !watermarkText) return;

  const opacity = Math.max(0.1, Math.min(1, settings.logoOpacity ?? 0.52));
  const maxSize = Math.max(28, Math.min(200, settings.logoSize ?? 80)) * scale;
  const logoSource = logoImg ? prepareTransparentLogoSource(logoImg) : null;

  let drawW = maxSize;
  let drawH = maxSize * 0.42;
  if (logoSource) {
    const ratio = logoSource.width / Math.max(1, logoSource.height);
    if (ratio >= 1) {
      drawW = maxSize;
      drawH = maxSize / ratio;
    } else {
      drawH = maxSize;
      drawW = maxSize * ratio;
    }
  } else {
    ctx.save();
    ctx.font = `800 ${Math.round(Math.max(13, maxSize * 0.24))}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
    const measured = ctx.measureText(watermarkText.slice(0, 24)).width + 24 * scale;
    ctx.restore();
    drawW = Math.min(boardSize * 0.65, measured);
    drawH = Math.max(28 * scale, maxSize * 0.38);
  }

  let lx = 0;
  let ly = 0;

  if (mode === 'floating') {
    const speed = Math.max(0.15, Math.min(2.6, settings.logoDriftSpeed ?? 0.9));
    const freq = 0.42 * speed;
    const pad = Math.round(18 * scale);
    const minX = pad;
    const maxX = Math.max(minX, width - drawW - pad);
    const minY = pad;
    const maxY = Math.max(minY, height - drawH - pad);
    const nx = 0.5 + 0.48 * Math.sin(timeSec * freq + 0.45);
    const ny = 0.5 + 0.48 * Math.cos(timeSec * freq * 0.73 + 1.15);
    lx = minX + (maxX - minX) * Math.max(0, Math.min(1, nx));
    ly = minY + (maxY - minY) * Math.max(0, Math.min(1, ny));
  } else if (mode === 'top_left') {
    lx = Math.round(24 * scale);
    ly = Math.round(24 * scale);
  } else if (mode === 'bottom_right') {
    lx = width - drawW - Math.round(24 * scale);
    ly = height - drawH - Math.round(22 * scale);
  } else {
    // top_right
    lx = width - drawW - Math.round(24 * scale);
    ly = Math.round(22 * scale);
  }

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 10 * scale;

  if (logoSource) {
    ctx.drawImage(logoSource, lx, ly, drawW, drawH);
  } else if (watermarkText) {
    const isRtl = hasArabicChars(watermarkText);
    ctx.fillStyle = 'rgba(11, 13, 17, 0.72)';
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.65)';
    ctx.lineWidth = Math.max(1, 1.4 * scale);
    drawRoundedRect(ctx, lx, ly, drawW, drawH, drawH / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.font = `800 ${Math.round(Math.max(13, maxSize * 0.22))}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(watermarkText.slice(0, 24), lx + drawW / 2, ly + drawH / 2 + 0.5);
  }
  ctx.restore();
}

const ATTACK_HEATMAP_CACHE = new Map<string, Array<{ sq: string; isKing: boolean }>>();

function drawXRayAttackHeatmap(
  ctx: CanvasRenderingContext2D,
  fen: string,
  defenderColor: 'w' | 'b',
  boardX: number,
  boardY: number,
  squareSize: number,
  flipped: boolean,
  timeSec: number
) {
  try {
    const cacheKey = `${fen}_${defenderColor}`;
    let attackedList = ATTACK_HEATMAP_CACHE.get(cacheKey);
    if (!attackedList) {
      attackedList = [];
      const chess = new Chess(fen);
      const board = chess.board();
      let kingFile = -1;
      let kingRank = -1;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = board[r][c];
          if (cell && cell.type === 'k' && cell.color === defenderColor) {
            kingFile = c;
            kingRank = 8 - r;
            break;
          }
        }
        if (kingFile >= 0) break;
      }
      if (kingFile >= 0) {
        const attackerColor = defenderColor === 'w' ? 'b' : 'w';
        for (let df = -1; df <= 1; df++) {
          for (let dr = -1; dr <= 1; dr++) {
            const f = kingFile + df;
            const rk = kingRank + dr;
            if (f < 0 || f > 7 || rk < 1 || rk > 8) continue;
            const sq = `${String.fromCharCode(97 + f)}${rk}` as Parameters<Chess['isAttacked']>[0];
            if (chess.isAttacked(sq, attackerColor)) {
              attackedList.push({ sq, isKing: df === 0 && dr === 0 });
            }
          }
        }
      }
      if (ATTACK_HEATMAP_CACHE.size > 400) {
        const firstKey = ATTACK_HEATMAP_CACHE.keys().next().value;
        if (firstKey) ATTACK_HEATMAP_CACHE.delete(firstKey);
      }
      ATTACK_HEATMAP_CACHE.set(cacheKey, attackedList);
    }

    if (attackedList.length === 0) return;
    const pulse = 0.28 + 0.1 * Math.sin(timeSec * 6.5);

    ctx.save();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.7)';
    ctx.lineWidth = Math.max(1, squareSize * 0.035);
    for (const item of attackedList) {
      const g = squareToGrid(item.sq, flipped);
      const sx = boardX + g.col * squareSize;
      const sy = boardY + g.row * squareSize;
      ctx.fillStyle = `rgba(239, 68, 68, ${item.isKing ? pulse + 0.16 : pulse})`;
      ctx.fillRect(sx, sy, squareSize, squareSize);
      ctx.strokeRect(sx + 1, sy + 1, squareSize - 2, squareSize - 2);
    }
    ctx.restore();
  } catch {
    // ignore malformed FEN
  }
}

function drawHeartbeatWidget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  bpm: number,
  accent: string,
  scale: number,
  timeSec: number
) {
  ctx.save();
  ctx.fillStyle = 'rgba(18, 21, 28, 0.9)';
  ctx.strokeStyle = bpm >= 130 ? 'rgba(239, 68, 68, 0.55)' : 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, x, y, w, h, 8 * scale);
  ctx.fill();
  ctx.stroke();

  const heartColor = bpm >= 135 ? '#EF4444' : bpm >= 105 ? '#F59E0B' : accent;
  const beatRate = (bpm / 60) * Math.PI * 2;
  const pulseSize = 1 + 0.22 * Math.max(0, Math.sin(timeSec * beatRate));

  const dotX = x + Math.round(16 * scale);
  const midY = y + h / 2;
  ctx.beginPath();
  ctx.arc(dotX, midY, Math.round(4.5 * scale * pulseSize), 0, Math.PI * 2);
  ctx.fillStyle = heartColor;
  ctx.fill();

  ctx.fillStyle = '#F9FAFB';
  ctx.font = `800 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(bpm)} BPM`, x + Math.round(28 * scale), midY + 0.5);

  // Live ECG waveform on right half
  const waveX = x + Math.round(104 * scale);
  const waveW = Math.max(40, w - Math.round(118 * scale));
  ctx.beginPath();
  const samples = 44;
  for (let i = 0; i <= samples; i++) {
    const frac = i / samples;
    const px = waveX + frac * waveW;
    const phase = (frac * 3.2 - timeSec * (bpm / 45)) % 1;
    const pNorm = phase < 0 ? phase + 1 : phase;
    let spike = 0;
    if (pNorm > 0.42 && pNorm < 0.48) spike = -0.35;
    else if (pNorm >= 0.48 && pNorm < 0.54) spike = 0.95;
    else if (pNorm >= 0.54 && pNorm < 0.6) spike = -0.55;
    else spike = Math.sin(frac * Math.PI * 6 + timeSec * 4) * 0.08;
    const amp = (h * 0.34) * Math.min(1.25, 0.5 + (bpm - 70) / 110);
    const py = midY - spike * amp;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = heartColor;
  ctx.lineWidth = Math.max(1.5, 1.8 * scale);
  ctx.stroke();
  ctx.restore();
}

function renderViralHookSlate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  hookEnd: number,
  hookText: string,
  totalChapters: number,
  accent: string,
  scale: number
) {
  const fadeOut = timeSec > hookEnd - 0.25 ? Math.max(0, (hookEnd - timeSec) / 0.25) : 1;
  const pop = Math.min(1, timeSec / 0.18);

  ctx.save();
  ctx.globalAlpha = fadeOut;
  ctx.fillStyle = 'rgba(7, 9, 14, 0.84)';
  ctx.fillRect(0, 0, width, height);

  // Subtle diagonal crimson/gold energy glow
  const glow = ctx.createRadialGradient(width / 2, height / 2, 20, width / 2, height / 2, width * 0.55);
  glow.addColorStop(0, 'rgba(239, 68, 68, 0.26)');
  glow.addColorStop(0.6, 'rgba(212, 168, 83, 0.12)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const badgeW = Math.round(Math.min(width * 0.72, 320 * scale));
  const badgeH = Math.round(30 * scale);
  const bx = (width - badgeW) / 2;
  const by = height * 0.31;
  ctx.fillStyle = '#EF4444';
  drawRoundedRect(ctx, bx, by, badgeW, badgeH, badgeH / 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(12.5 * scale)}px "JetBrains Mono", sans-serif`;
  const tag = totalChapters > 1 ? `${totalChapters}-GAME CHESS MARATHON` : 'WATCH UNTIL THE END!';
  ctx.fillText(tag, width / 2, by + badgeH / 2 + 0.5);

  // Bold Shock Headline
  const displayHook = (hookText.trim() || 'UNBELIEVABLE SACRIFICE!!').toUpperCase();
  const fontSize = Math.round((width > height ? 44 : 34) * scale * (0.9 + 0.1 * pop));
  ctx.font = `900 ${fontSize}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 18 * scale;
  const lines = wrapTextLines(ctx, displayHook, width * 0.8, 3);
  const lineH = fontSize * 1.22;
  const startY = height * 0.48 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((ln, idx) => {
    ctx.fillStyle = idx === 0 ? '#FFFFFF' : accent;
    ctx.fillText(ln, width / 2, startY + idx * lineH);
  });
  ctx.restore();
}

function renderChapterTransitionSlate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tr: ChapterTransitionSlot,
  timeSec: number,
  guessElo: boolean,
  accent: string,
  scale: number
) {
  const dur = Math.max(0.35, tr.endSec - tr.startSec);
  const local = timeSec - tr.startSec;
  const alpha =
    local < 0.2 ? local / 0.2 : local > dur - 0.2 ? (dur - local) / 0.2 : 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = 'rgba(8, 10, 15, 0.9)';
  ctx.fillRect(0, 0, width, height);

  const cardW = Math.min(width * 0.86, 640 * scale);
  const cardH = Math.round(230 * scale);
  const cx = (width - cardW) / 2;
  const cy = (height - cardH) / 2;

  ctx.fillStyle = 'rgba(16, 20, 28, 0.96)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1.8, 2.2 * scale);
  drawRoundedRect(ctx, cx, cy, cardW, cardH, 16 * scale);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = `800 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
  const roundBadge = tr.roundLabel && tr.roundLabel !== '?' ? ` · ROUND ${tr.roundLabel}` : '';
  ctx.fillText(
    `NEXT GAME · ${tr.chapterIndex + 1} / ${tr.totalChapters}${roundBadge}`,
    width / 2,
    cy + Math.round(34 * scale)
  );

  // Leader / Series Score Pill (player-accurate when available)
  const snap = tr.standingsSnapshot || [];
  let scoreText = `SERIES SCORE: ${tr.whiteScoreBefore} – ${tr.blackScoreBefore}`;
  if (snap.length === 2) {
    scoreText = `${snap[0].name.split(',')[0].slice(0, 16)} ${formatTournamentPoints(snap[0].points)} – ${formatTournamentPoints(snap[1].points)} ${snap[1].name.split(',')[0].slice(0, 16)}`;
  } else if (snap.length > 2) {
    const leader = snap[0];
    scoreText = `LEADER: ${leader.name.slice(0, 22)} (${formatTournamentPoints(leader.points)} PTS)`;
  }

  ctx.font = `700 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
  const scorePillW = Math.min(cardW - 36 * scale, Math.max(Math.round(230 * scale), ctx.measureText(scoreText).width + 32 * scale));
  const scorePillH = Math.round(30 * scale);
  ctx.fillStyle = 'rgba(212, 168, 83, 0.14)';
  ctx.strokeStyle = 'rgba(212, 168, 83, 0.45)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, (width - scorePillW) / 2, cy + Math.round(52 * scale), scorePillW, scorePillH, scorePillH / 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FDE68A';
  ctx.fillText(scoreText, width / 2, cy + Math.round(67 * scale));

  // Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(24 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
  ctx.fillText(tr.title.slice(0, 38), width / 2, cy + Math.round(118 * scale));

  // Players line
  const matchup = guessElo
    ? 'Player White (??? Elo)  vs  Player Black (??? Elo)'
    : `${tr.game.headers.White} (${tr.game.headers.WhiteElo})  vs  ${tr.game.headers.Black} (${tr.game.headers.BlackElo})`;
  ctx.fillStyle = '#D1D5DB';
  ctx.font = `600 ${Math.round(15 * scale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(matchup.slice(0, 52), width / 2, cy + Math.round(156 * scale));

  // Opening / Note
  ctx.fillStyle = '#9CA3AF';
  ctx.font = `500 ${Math.round(13 * scale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(
    `${tr.game.eco} · ${tr.chapterNote || tr.game.openingName}`.slice(0, 56),
    width / 2,
    cy + Math.round(190 * scale)
  );
  ctx.restore();
}

export function getCachedPlayerPortraitImg(name?: string): HTMLImageElement | null {
  if (!name) return null;
  const hit = findLocalPlayerPortrait(name);
  if (!hit?.imageUrl) return null;
  const cached = imageCache.get(hit.imageUrl);
  return cached && cached.complete && cached.naturalWidth > 0 ? cached : null;
}

function drawCircularPortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  r: number,
  borderColor: string,
  fallbackInitial?: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  if (img) {
    ctx.save();
    ctx.clip();
    ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  } else if (fallbackInitial) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#E5E7EB';
    ctx.font = `800 ${Math.max(9, Math.round(r * 0.9))}px "Outfit", sans-serif`;
    ctx.fillText(fallbackInitial.slice(0, 1).toUpperCase(), cx, cy + 0.5);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = Math.max(1.2, r * 0.11);
  ctx.stroke();
  ctx.restore();
}

function renderPostGameStandingsCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  card: PostGameStandingsSlot,
  settings: VideoSettings,
  timeSec: number,
  accent: string,
  scale: number,
  standingsNarrationText?: string
) {
  const dur = Math.max(0.5, card.endSec - card.startSec);
  const local = Math.max(0, timeSec - card.startSec);
  const progress = Math.min(1, local / dur);
  const fadeSpan = Math.min(0.24, dur * 0.18);
  const alpha =
    local < fadeSpan ? local / fadeSpan : local > dur - fadeSpan ? (dur - local) / fadeSpan : 1;

  const isVertical = settings.aspectRatio === '9:16';
  const rows = card.standingsSnapshot;
  const mode = settings.tournamentStandingsMode || 'auto';
  const useDuelLayout = mode === 'match_duel' || (mode === 'auto' && rows.length <= 2);
  const maxLeaderboardRows = isVertical ? 6 : 5;
  const shownRows = rows.slice(0, maxLeaderboardRows);

  const wName = settings.guessTheEloMode ? 'White Player' : (card.game.headers.White || 'White');
  const bName = settings.guessTheEloMode ? 'Black Player' : (card.game.headers.Black || 'Black');
  const outcomeText =
    card.result === '1-0'
      ? `${wName.slice(0, 22)} Wins`
      : card.result === '0-1'
      ? `${bName.slice(0, 22)} Wins`
      : card.result === '1/2-1/2' || card.result === '½-½'
      ? 'Game Drawn'
      : 'Game Complete';
  const resBadge =
    card.result === '1-0'
      ? '1 – 0'
      : card.result === '0-1'
      ? '0 – 1'
      : card.result === '1/2-1/2' || card.result === '½-½'
      ? '½ – ½'
      : card.result || '*';
  const resColor =
    card.result === '1-0'
      ? '#34D399'
      : card.result === '0-1'
      ? '#38BDF8'
      : card.result === '1/2-1/2' || card.result === '½-½'
      ? '#FBBF24'
      : accent;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = 'rgba(7, 9, 14, 0.84)';
  ctx.fillRect(0, 0, width, height);

  const cardW = Math.min(width * 0.9, (isVertical ? 560 : 680) * scale);
  const headerH = Math.round(138 * scale);
  const bodyH = useDuelLayout
    ? Math.round(138 * scale)
    : Math.round((46 + Math.max(1, shownRows.length) * 34) * scale);
  const footerH = Math.round(52 * scale);
  const cardH = Math.min(height * 0.88, headerH + bodyH + footerH);
  const cx = (width - cardW) / 2;
  const cy = (height - cardH) / 2;

  ctx.fillStyle = 'rgba(13, 17, 25, 0.96)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1.8, 2.2 * scale);
  drawRoundedRect(ctx, cx, cy, cardW, cardH, 16 * scale);
  ctx.fill();
  ctx.stroke();

  // Top gold/accent hairline
  ctx.fillStyle = resColor;
  drawRoundedRect(ctx, cx + 28 * scale, cy, cardW - 56 * scale, 4 * scale, 2 * scale);
  ctx.fill();

  // Eyebrow + Result badge
  const roundSuffix = card.roundLabel && card.roundLabel !== '?' ? ` · ROUND ${card.roundLabel}` : '';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = `800 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(
    `GAME ${card.chapterIndex + 1} / ${card.totalChapters} RESULT${roundSuffix}`,
    width / 2,
    cy + Math.round(28 * scale)
  );

  // Outcome Headline
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${Math.round((isVertical ? 23 : 26) * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
  ctx.fillText(outcomeText, width / 2, cy + Math.round(62 * scale));

  // Matchup + Result Pill + Optional Accuracy
  const pillW = Math.round(86 * scale);
  const pillH = Math.round(26 * scale);
  const pillX = (width - pillW) / 2;
  const pillY = cy + Math.round(84 * scale);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.strokeStyle = resColor;
  ctx.lineWidth = 1.4;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = resColor;
  ctx.font = `800 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(resBadge, width / 2, pillY + pillH / 2 + 0.5);

  const wDeltaLabel = card.whiteDelta > 0 ? `+${formatTournamentPoints(card.whiteDelta)}` : '';
  const bDeltaLabel = card.blackDelta > 0 ? `+${formatTournamentPoints(card.blackDelta)}` : '';
  ctx.font = `600 ${Math.round(12.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#E5E7EB';
  ctx.textAlign = 'right';
  ctx.fillText(
    `${wName.slice(0, 17)}${wDeltaLabel ? ` (${wDeltaLabel})` : ''}`,
    pillX - Math.round(12 * scale),
    pillY + pillH / 2
  );
  ctx.textAlign = 'left';
  ctx.fillText(
    `${bName.slice(0, 17)}${bDeltaLabel ? ` (${bDeltaLabel})` : ''}`,
    pillX + pillW + Math.round(12 * scale),
    pillY + pillH / 2
  );

  if (card.whiteAccuracy !== undefined && card.blackAccuracy !== undefined) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9CA3AF';
    ctx.font = `600 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `ACCURACY: ${card.whiteAccuracy}% vs ${card.blackAccuracy}% · ${card.game.moves.length} PLIES`,
      width / 2,
      cy + Math.round(124 * scale)
    );
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9CA3AF';
    ctx.font = `500 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `${card.game.eco} · ${card.game.openingName}`.slice(0, 50),
      width / 2,
      cy + Math.round(124 * scale)
    );
  }

  // Standings Panel
  const boxX = cx + Math.round(20 * scale);
  const boxW = cardW - Math.round(40 * scale);
  const boxY = cy + headerH;
  const boxH = Math.max(80 * scale, cardH - headerH - footerH - Math.round(6 * scale));

  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 12 * scale);
  ctx.fill();
  ctx.stroke();

  if (useDuelLayout && rows.length >= 2) {
    const p1 = rows[0];
    const p2 = rows[1];
    const tied = p1.points === p2.points;

    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      card.nextGameTitle ? 'LIVE MATCH STANDINGS' : 'FINAL MATCH STANDINGS',
      width / 2,
      boxY + Math.round(20 * scale)
    );

    const colOffset = boxW * 0.28;
    const scoreY = boxY + boxH * 0.58;
    const drawDuelSide = (row: TournamentStandingRow, sx: number, isLeader: boolean) => {
      const avImg = settings.guessTheEloMode ? null : getCachedPlayerPortraitImg(row.name);
      drawCircularPortrait(
        ctx,
        avImg,
        sx,
        scoreY - Math.round(42 * scale),
        Math.round(16 * scale),
        isLeader ? accent : 'rgba(255, 255, 255, 0.25)',
        row.name
      );

      ctx.textAlign = 'center';
      ctx.fillStyle = isLeader ? '#FDE68A' : '#F3F4F6';
      ctx.font = `800 ${Math.round(14.5 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
      ctx.fillText(`${isLeader && !tied ? '★ ' : ''}${row.name.slice(0, 18)}`, sx, scoreY - Math.round(16 * scale));

      ctx.fillStyle = isLeader ? accent : '#D1D5DB';
      ctx.font = `900 ${Math.round(30 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(formatTournamentPoints(row.points), sx, scoreY + Math.round(14 * scale));

      ctx.fillStyle = '#9CA3AF';
      ctx.font = `600 ${Math.round(10.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${row.wins}W · ${row.draws}D · ${row.losses}L`, sx, scoreY + Math.round(38 * scale));
    };

    drawDuelSide(p1, width / 2 - colOffset, !tied && p1.points > p2.points);
    drawDuelSide(p2, width / 2 + colOffset, !tied && p2.points > p1.points);

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.font = `800 ${Math.round(24 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText('–', width / 2, scoreY + Math.round(14 * scale));
  } else {
    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      card.nextGameTitle ? 'TOURNAMENT STANDINGS' : 'FINAL TOURNAMENT STANDINGS',
      boxX + Math.round(14 * scale),
      boxY + Math.round(20 * scale)
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9CA3AF';
    ctx.fillText('W-D-L   PTS', boxX + boxW - Math.round(14 * scale), boxY + Math.round(20 * scale));

    const rowStart = boxY + Math.round(36 * scale);
    const rowH = Math.min(34 * scale, (boxH - Math.round(42 * scale)) / Math.max(1, shownRows.length));
    shownRows.forEach((row, idx) => {
      const ry = rowStart + idx * rowH + rowH / 2;
      if (idx === 0) {
        ctx.fillStyle = 'rgba(212, 168, 83, 0.14)';
        drawRoundedRect(ctx, boxX + Math.round(8 * scale), ry - rowH * 0.42, boxW - Math.round(16 * scale), rowH * 0.84, 6 * scale);
        ctx.fill();
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = idx === 0 ? '#FDE68A' : idx === 1 ? '#E5E7EB' : '#9CA3AF';
      ctx.font = `800 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(`#${idx + 1}`, boxX + Math.round(14 * scale), ry);

      const rowAv = settings.guessTheEloMode ? null : getCachedPlayerPortraitImg(row.name);
      const avX = boxX + Math.round(52 * scale);
      drawCircularPortrait(
        ctx,
        rowAv,
        avX,
        ry,
        Math.round(10 * scale),
        idx === 0 ? accent : 'rgba(255, 255, 255, 0.22)',
        row.name
      );

      ctx.fillStyle = idx === 0 ? '#FFFFFF' : '#E5E7EB';
      ctx.font = `700 ${Math.round(13 * scale)}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
      const deltaBadge =
        row.lastDelta && row.lastDelta > 0
          ? ` (+${formatTournamentPoints(row.lastDelta)})`
          : '';
      ctx.fillText(`${row.name.slice(0, isVertical ? 16 : 22)}${deltaBadge}`, boxX + Math.round(70 * scale), ry);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#9CA3AF';
      ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${row.wins}-${row.draws}-${row.losses}`,
        boxX + boxW - Math.round(64 * scale),
        ry
      );
      ctx.fillStyle = idx === 0 ? accent : '#FFFFFF';
      ctx.font = `800 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(formatTournamentPoints(row.points), boxX + boxW - Math.round(14 * scale), ry);
    });
  }

  // Footer next game + progress bar
  const footY = cy + cardH - Math.round(28 * scale);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#D1D5DB';
  ctx.font = `700 ${Math.round(11.5 * scale)}px "IBM Plex Sans Arabic", "JetBrains Mono", sans-serif`;
  const footerLabel = card.nextGameTitle
    ? `CONTINUING → GAME ${card.chapterIndex + 2}: ${card.nextGameTitle.slice(0, 34)}`
    : `🏆 TOURNAMENT COMPLETE · ${rows[0]?.name ? `${rows[0].name.slice(0, 24)} LEADS` : 'FINAL RESULTS'}`;
  ctx.fillText(footerLabel, width / 2, footY);

  const pbW = cardW - Math.round(64 * scale);
  const pbH = Math.round(4 * scale);
  const pbX = (width - pbW) / 2;
  const pbY = cy + cardH - Math.round(12 * scale);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  drawRoundedRect(ctx, pbX, pbY, pbW, pbH, pbH / 2);
  ctx.fill();
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, pbX, pbY, Math.max(pbH, pbW * progress), pbH, pbH / 2);
  ctx.fill();

  // Optional narrated AI commentary caption below Standings Card
  if (standingsNarrationText && standingsNarrationText.trim()) {
    const capText = standingsNarrationText.trim().slice(0, 120);
    const capY = Math.min(height - Math.round(30 * scale), cy + cardH + Math.round(24 * scale));
    const capW = Math.min(width * 0.88, 660 * scale);
    const capH = Math.round(32 * scale);
    const capX = (width - capW) / 2;
    ctx.fillStyle = 'rgba(11, 13, 17, 0.9)';
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.45)';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, capX, capY - capH / 2, capW, capH, 10 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = hasArabicChars(capText) ? 'rtl' : 'ltr';
    ctx.fillStyle = '#FDE68A';
    ctx.font = `600 ${Math.round(11.5 * scale)}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(capText, width / 2, capY);
  }

  ctx.restore();
}

const BG_STAGE_CACHE = new Map<string, HTMLCanvasElement>();
const BOARD_FRAME_CACHE = new Map<string, { canvas: HTMLCanvasElement; margin: number }>();
const BOARD_GRID_CACHE = new Map<string, HTMLCanvasElement>();

export function getOrBuildBackgroundLayer(
  width: number,
  height: number,
  bgId: string,
  bg: (typeof BACKGROUNDS)[keyof typeof BACKGROUNDS],
  bgImage: HTMLImageElement | null,
  customBgDataUrl?: string
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const activeBgUrl = customBgDataUrl || bg.imageUrl || '';
  const imgReady = Boolean(bgImage && activeBgUrl && bgImage.complete && bgImage.naturalWidth > 0);
  const urlTag = customBgDataUrl
    ? `custom_${customBgDataUrl.length}_${customBgDataUrl.slice(-16)}`
    : bg.imageUrl || 'none';
  const key = `${width}x${height}_${bgId}_${urlTag}_${imgReady ? 'img' : 'grad'}`;
  const cached = BG_STAGE_CACHE.get(key);
  if (cached) return cached;

  if (BG_STAGE_CACHE.size >= 6) {
    const oldest = BG_STAGE_CACHE.keys().next().value;
    if (oldest) BG_STAGE_CACHE.delete(oldest);
  }

  const off = document.createElement('canvas');
  off.width = width;
  off.height = height;
  const octx = off.getContext('2d', { alpha: false });
  if (!octx) return null;

  const grad = octx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, bg.primaryColor);
  grad.addColorStop(1, bg.secondaryColor);
  octx.fillStyle = grad;
  octx.fillRect(0, 0, width, height);

  if (imgReady && bgImage) {
    const imgRatio = bgImage.width / bgImage.height;
    const canvasRatio = width / height;
    let drawW = width;
    let drawH = height;
    let drawX = 0;
    let drawY = 0;
    if (imgRatio > canvasRatio) {
      drawW = height * imgRatio;
      drawX = (width - drawW) / 2;
    } else {
      drawH = width / imgRatio;
      drawY = (height - drawH) / 2;
    }
    octx.globalAlpha = 0.52;
    octx.drawImage(bgImage, drawX, drawY, drawW, drawH);
    octx.globalAlpha = 1;
    const scrim = octx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      width * 0.1,
      width * 0.5,
      height * 0.5,
      width * 0.75
    );
    scrim.addColorStop(0, 'rgba(10, 12, 17, 0.45)');
    scrim.addColorStop(1, 'rgba(6, 8, 12, 0.88)');
    octx.fillStyle = scrim;
    octx.fillRect(0, 0, width, height);
  } else {
    const glow = octx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      20,
      width * 0.5,
      height * 0.45,
      Math.max(width, height) * 0.65
    );
    glow.addColorStop(0, bg.accentGlow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = glow;
    octx.fillRect(0, 0, width, height);

    // Distinct procedural backdrop motifs per BackgroundId
    if (bgId === 'cyber_grid') {
      octx.save();
      octx.strokeStyle = 'rgba(34, 211, 238, 0.11)';
      octx.lineWidth = 1;
      const step = Math.max(28, Math.round(Math.min(width, height) / 18));
      for (let gx = 0; gx <= width; gx += step) {
        octx.beginPath();
        octx.moveTo(gx, 0);
        octx.lineTo(gx, height);
        octx.stroke();
      }
      for (let gy = 0; gy <= height; gy += step) {
        octx.beginPath();
        octx.moveTo(0, gy);
        octx.lineTo(width, gy);
        octx.stroke();
      }
      const magentaGlow = octx.createRadialGradient(
        width * 0.85,
        height * 0.2,
        10,
        width * 0.85,
        height * 0.2,
        width * 0.5
      );
      magentaGlow.addColorStop(0, 'rgba(168, 85, 247, 0.20)');
      magentaGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      octx.fillStyle = magentaGlow;
      octx.fillRect(0, 0, width, height);
      octx.restore();
    } else if (bgId === 'carbon_fiber') {
      octx.save();
      octx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
      octx.lineWidth = 2;
      const diag = 16;
      for (let d = -height; d < width + height; d += diag) {
        octx.beginPath();
        octx.moveTo(d, 0);
        octx.lineTo(d + height, height);
        octx.stroke();
      }
      octx.restore();
    } else if (bgId === 'aurora_arena') {
      octx.save();
      const band1 = octx.createRadialGradient(width * 0.2, height * 0.25, 10, width * 0.2, height * 0.25, width * 0.65);
      band1.addColorStop(0, 'rgba(52, 211, 153, 0.22)');
      band1.addColorStop(1, 'rgba(0,0,0,0)');
      octx.fillStyle = band1;
      octx.fillRect(0, 0, width, height);

      const band2 = octx.createRadialGradient(width * 0.82, height * 0.78, 10, width * 0.82, height * 0.78, width * 0.55);
      band2.addColorStop(0, 'rgba(56, 189, 248, 0.20)');
      band2.addColorStop(1, 'rgba(0,0,0,0)');
      octx.fillStyle = band2;
      octx.fillRect(0, 0, width, height);
      octx.restore();
    } else if (bgId === 'nordic_ice') {
      octx.save();
      octx.fillStyle = 'rgba(186, 230, 253, 0.04)';
      octx.beginPath();
      octx.moveTo(0, 0);
      octx.lineTo(width * 0.48, 0);
      octx.lineTo(width * 0.16, height);
      octx.lineTo(0, height);
      octx.closePath();
      octx.fill();
      octx.restore();
    } else if (bgId === 'sunset_horizon') {
      octx.save();
      const sun = octx.createRadialGradient(width * 0.5, height * 0.95, 20, width * 0.5, height * 0.95, width * 0.72);
      sun.addColorStop(0, 'rgba(251, 146, 60, 0.28)');
      sun.addColorStop(0.5, 'rgba(225, 29, 72, 0.12)');
      sun.addColorStop(1, 'rgba(0,0,0,0)');
      octx.fillStyle = sun;
      octx.fillRect(0, 0, width, height);
      octx.restore();
    } else if (bgId === 'royal_velvet' || bgId === 'emerald_vault') {
      octx.save();
      octx.strokeStyle = bgId === 'royal_velvet' ? 'rgba(192, 132, 252, 0.09)' : 'rgba(52, 211, 153, 0.09)';
      octx.lineWidth = 1.5;
      octx.beginPath();
      octx.arc(width * 0.5, height * 0.5, Math.min(width, height) * 0.44, 0, Math.PI * 2);
      octx.stroke();
      octx.restore();
    }
  }

  if (BG_STAGE_CACHE.size > 24) BG_STAGE_CACHE.clear();
  BG_STAGE_CACHE.set(key, off);
  return off;
}

export function drawAmbientEffectOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  effect: AmbientEffectStyle,
  accent: string,
  scale: number
) {
  if (!effect || effect === 'none') return;
  ctx.save();
  if (effect === 'floating_embers') {
    for (let i = 0; i < 20; i++) {
      const seed = (i * 137.5) % 100;
      const speed = 0.045 + (i % 5) * 0.012;
      const yFrac = 1 - ((seed / 100 + timeSec * speed) % 1);
      const xFrac = ((i * 0.173 + 0.07) % 1) + Math.sin(timeSec * 0.9 + i) * 0.025;
      const px = xFrac * width;
      const py = yFrac * height;
      const r = (1.6 + (i % 3) * 0.9) * scale;
      const alpha = Math.sin(yFrac * Math.PI) * (0.28 + (i % 4) * 0.08);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : accent;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === 'starfield') {
    for (let i = 0; i < 28; i++) {
      const xFrac = ((i * 0.317 + timeSec * 0.008) % 1);
      const yFrac = ((i * 0.619 + 0.11) % 1);
      const twinkle = 0.15 + 0.32 * (0.5 + 0.5 * Math.sin(timeSec * 2.4 + i * 1.7));
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = i % 4 === 0 ? accent : '#E2E8F0';
      ctx.beginPath();
      ctx.arc(xFrac * width, yFrac * height, (1.1 + (i % 2) * 0.7) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === 'spotlight_sweep') {
    const cx = width * (0.5 + 0.32 * Math.sin(timeSec * 0.35));
    const cy = height * 0.18;
    const beam = ctx.createRadialGradient(cx, cy, 10, cx, cy + height * 0.3, Math.max(width, height) * 0.55);
    beam.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    beam.addColorStop(0.5, 'rgba(212, 168, 83, 0.035)');
    beam.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, width, height);
  } else if (effect === 'cinema_scanlines') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    const step = Math.max(3, Math.round(4 * scale));
    for (let sy = 0; sy < height; sy += step * 2) {
      ctx.fillRect(0, sy, width, Math.max(1, scale));
    }
  }
  ctx.restore();
}

export function drawBoardFrameVisual(
  ctx: CanvasRenderingContext2D,
  boardX: number,
  boardY: number,
  boardSize: number,
  effFramePad: number,
  cornerR: number,
  frameColor: string,
  accentColor: string,
  frameStyle: BoardFrameStyle,
  scale: number
) {
  ctx.save();
  for (let s = 3; s >= 1; s--) {
    const expand = s * 5 * scale;
    ctx.fillStyle = s === 3 ? 'rgba(0, 0, 0, 0.16)' : s === 2 ? 'rgba(0, 0, 0, 0.24)' : 'rgba(0, 0, 0, 0.34)';
    drawRoundedRect(
      ctx,
      boardX - effFramePad - expand * 0.5,
      boardY - effFramePad + expand * 0.45,
      boardSize + effFramePad * 2 + expand,
      boardSize + effFramePad * 2 + expand,
      cornerR + 4 + expand * 0.3
    );
    ctx.fill();
  }
  ctx.fillStyle = frameColor;
  drawRoundedRect(
    ctx,
    boardX - effFramePad,
    boardY - effFramePad,
    boardSize + effFramePad * 2,
    boardSize + effFramePad * 2,
    cornerR + 4
  );
  ctx.fill();
  ctx.restore();

  ctx.save();
  if (frameStyle === 'beveled_gold') {
    const gGrad = ctx.createLinearGradient(
      boardX - effFramePad,
      boardY - effFramePad,
      boardX + boardSize + effFramePad,
      boardY + boardSize + effFramePad
    );
    gGrad.addColorStop(0, '#FDE68A');
    gGrad.addColorStop(0.5, '#D4A853');
    gGrad.addColorStop(1, '#926B27');
    ctx.strokeStyle = gGrad;
    ctx.lineWidth = Math.max(2, 2.8 * scale);
  } else if (frameStyle === 'neon_glow') {
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 14 * scale;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(2, 2.4 * scale);
  } else if (frameStyle === 'double_inlay') {
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(1.2, 1.5 * scale);
  } else {
    ctx.strokeStyle = frameStyle === 'minimal_border' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
  }
  drawRoundedRect(
    ctx,
    boardX - effFramePad,
    boardY - effFramePad,
    boardSize + effFramePad * 2,
    boardSize + effFramePad * 2,
    cornerR + 4
  );
  ctx.stroke();

  if (frameStyle === 'double_inlay') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = Math.max(1, 1.1 * scale);
    drawRoundedRect(
      ctx,
      boardX - effFramePad * 0.45,
      boardY - effFramePad * 0.45,
      boardSize + effFramePad * 0.9,
      boardSize + effFramePad * 0.9,
      Math.max(2, cornerR + 1)
    );
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSquareSurfaceTexture(
  ctx: CanvasRenderingContext2D,
  boardX: number,
  boardY: number,
  boardSize: number,
  squareSize: number,
  texture: SquareTextureStyle,
  scale: number
) {
  if (texture === 'flat') return;
  ctx.save();
  if (texture === 'wood_grain') {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.055)';
    ctx.lineWidth = Math.max(1, 1.2 * scale);
    for (let i = 0; i < 16; i++) {
      const gy = boardY + ((i + 0.5) / 16) * boardSize;
      ctx.beginPath();
      ctx.moveTo(boardX, gy);
      ctx.bezierCurveTo(
        boardX + boardSize * 0.33,
        gy + ((i % 2 === 0 ? 1 : -1) * 5 * scale),
        boardX + boardSize * 0.66,
        gy - ((i % 2 === 0 ? 1 : -1) * 5 * scale),
        boardX + boardSize,
        gy
      );
      ctx.stroke();
    }
  } else if (texture === 'marble_vein') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
    ctx.lineWidth = Math.max(1, 1.3 * scale);
    for (let i = 0; i < 7; i++) {
      const startOffset = (i / 7) * boardSize;
      ctx.beginPath();
      ctx.moveTo(boardX + startOffset, boardY);
      ctx.quadraticCurveTo(
        boardX + boardSize * 0.5,
        boardY + startOffset * 0.65,
        boardX + boardSize,
        boardY + Math.min(boardSize, startOffset + boardSize * 0.35)
      );
      ctx.stroke();
    }
  } else if (texture === 'subtle_grid') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.075)';
    ctx.lineWidth = Math.max(0.8, 1 * scale);
    for (let idx = 1; idx < 8; idx++) {
      const lineX = boardX + idx * squareSize;
      const lineY = boardY + idx * squareSize;
      ctx.beginPath();
      ctx.moveTo(lineX, boardY);
      ctx.lineTo(lineX, boardY + boardSize);
      ctx.moveTo(boardX, lineY);
      ctx.lineTo(boardX + boardSize, lineY);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function getOrBuildBoardFrameLayer(
  boardSize: number,
  effFramePad: number,
  cornerR: number,
  frameColor: string,
  accentColor: string,
  frameStyle: BoardFrameStyle,
  scale: number
): { canvas: HTMLCanvasElement; margin: number } | null {
  if (typeof document === 'undefined') return null;
  const key = `${boardSize}_${effFramePad}_${cornerR}_${frameColor}_${accentColor}_${frameStyle}_${scale.toFixed(3)}`;
  const cached = BOARD_FRAME_CACHE.get(key);
  if (cached) return cached;

  if (BOARD_FRAME_CACHE.size >= 4) {
    const oldest = BOARD_FRAME_CACHE.keys().next().value;
    if (oldest) BOARD_FRAME_CACHE.delete(oldest);
  }

  const margin = Math.ceil(effFramePad + 22 * scale);
  const off = document.createElement('canvas');
  off.width = boardSize + margin * 2;
  off.height = boardSize + margin * 2;
  const octx = off.getContext('2d');
  if (!octx) return null;

  drawBoardFrameVisual(
    octx,
    margin,
    margin,
    boardSize,
    effFramePad,
    cornerR,
    frameColor,
    accentColor,
    frameStyle,
    scale
  );

  const entry = { canvas: off, margin };
  BOARD_FRAME_CACHE.set(key, entry);
  return entry;
}

function getOrBuildBoardGridLayer(
  boardSize: number,
  squareSize: number,
  boardTheme: (typeof BOARD_THEMES)[keyof typeof BOARD_THEMES],
  activeSqTexture: SquareTextureStyle,
  scale: number
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${boardSize}_${boardTheme.id}_${activeSqTexture}_${scale.toFixed(3)}`;
  const cached = BOARD_GRID_CACHE.get(key);
  if (cached) return cached;

  if (BOARD_GRID_CACHE.size >= 4) {
    const oldest = BOARD_GRID_CACHE.keys().next().value;
    if (oldest) BOARD_GRID_CACHE.delete(oldest);
  }

  const off = document.createElement('canvas');
  off.width = boardSize;
  off.height = boardSize;
  const octx = off.getContext('2d', { alpha: false });
  if (!octx) return null;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const isLight = (r + c) % 2 === 0;
      octx.fillStyle = isLight ? boardTheme.lightSquare : boardTheme.darkSquare;
      octx.fillRect(
        c * squareSize,
        r * squareSize,
        squareSize + 0.6,
        squareSize + 0.6
      );
    }
  }
  drawSquareSurfaceTexture(octx, 0, 0, boardSize, squareSize, activeSqTexture, scale);
  BOARD_GRID_CACHE.set(key, off);
  return off;
}

export function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  game: ParsedGame,
  settings: VideoSettings,
  assetsOrBg?: LoadedVideoAssets | HTMLImageElement | null
) {
  const assets = resolveAssets(assetsOrBg);
  const tpl = VIDEO_TEMPLATES.find((t) => t.id === settings.templateId) || VIDEO_TEMPLATES[0];
  const bg = BACKGROUNDS[settings.backgroundId] || BACKGROUNDS.obsidian_stage;
  const boardTheme = BOARD_THEMES[settings.boardTheme] || BOARD_THEMES.obsidian_gold;
  const timeline = computeTimeline(game, settings);
  const scale = Math.min(width, height) / 720;

  // 1. Background stage (blitted from offscreen cache for high-speed MP4 encoding)
  const bgCached = getOrBuildBackgroundLayer(
    width,
    height,
    settings.backgroundId,
    bg,
    assets.bgImage,
    settings.customBgDataUrl
  );
  if (bgCached) {
    ctx.drawImage(bgCached, 0, 0);
  } else {
    ctx.fillStyle = bg.primaryColor;
    ctx.fillRect(0, 0, width, height);
  }

  // Deterministic ambient stage effect (particles / spotlight / stars / scanlines)
  const activeAmbient: AmbientEffectStyle = settings.ambientEffect ?? tpl.ambientEffect ?? 'none';
  drawAmbientEffectOverlay(ctx, width, height, timeSec, activeAmbient, tpl.accentColor, scale);

  // Determine active timeline phase & chapter
  const inViralHook = timeline.hookEnd > 0 && timeSec < timeline.hookEnd;
  const inIntro = !inViralHook && timeSec < timeline.introEnd;
  const inEndScreen =
    timeline.endScreenStartSec !== undefined && timeSec >= timeline.endScreenStartSec;
  const inOutro = timeSec >= timeline.movesEnd && !inEndScreen;
  const activeTransition =
    !inViralHook && !inIntro && !inOutro && !inEndScreen
      ? timeline.chapterTransitions.find((tr) => timeSec >= tr.startSec && timeSec < tr.endSec) || null
      : null;
  const activeStandingsCard =
    !inViralHook && !inIntro && !inOutro && !inEndScreen && !activeTransition
      ? timeline.standingsCards.find((sc) => timeSec >= sc.startSec && timeSec < sc.endSec) || null
      : null;
  const inChapterBreak = Boolean(activeTransition || activeStandingsCard);

  let activeMoveIndex = -1;
  let activeSlot: MoveTimingSlot | null = null;
  let moveLocalT = 1;
  let slotElapsed = 0;
  let slotTotal = timeline.effectiveMoveDuration;
  let inPuzzleFreeze = false;
  let puzzleRemainingSec = 0;
  let inGhostReplay = false;
  let activeHypStep: HypotheticalStep | null = null;
  let activeHypStepIdx = -1;
  let hypStepLocalT = 0;

  if (!inViralHook && !inIntro && !inOutro && !inEndScreen && !inChapterBreak && timeline.moveSlots.length > 0) {
    for (let i = 0; i < timeline.moveSlots.length; i++) {
      const s = timeline.moveSlots[i];
      if (timeSec >= s.startSec && timeSec < s.endSec) {
        activeMoveIndex = s.plyIndex;
        activeSlot = s;
        break;
      }
    }
    if (activeSlot) {
      if (timeSec < activeSlot.moveBeginSec) {
        inPuzzleFreeze = true;
        puzzleRemainingSec = Math.max(1, Math.ceil(activeSlot.moveBeginSec - timeSec));
        moveLocalT = 0;
        slotElapsed = 0;
      } else {
        slotElapsed = timeSec - activeSlot.moveBeginSec;
        slotTotal = Math.max(0.1, activeSlot.endSec - activeSlot.moveBeginSec);
        const glideSpan = Math.max(0.08, activeSlot.glideEndSec - activeSlot.moveBeginSec);
        moveLocalT = Math.min(1, slotElapsed / glideSpan);
        if (
          activeSlot.hypotheticalReplay &&
          timeSec >= activeSlot.hypotheticalReplay.startSec &&
          timeSec < activeSlot.hypotheticalReplay.endSec
        ) {
          inGhostReplay = true;
          const steps = activeSlot.hypotheticalReplay.steps;
          let foundIdx = steps.length - 1;
          for (let k = 0; k < steps.length; k++) {
            if (timeSec < steps[k].endSec) {
              foundIdx = k;
              break;
            }
          }
          activeHypStepIdx = Math.max(0, foundIdx);
          activeHypStep = steps[activeHypStepIdx] || null;
          if (activeHypStep) {
            const stGlide = Math.max(0.12, activeHypStep.glideEndSec - activeHypStep.startSec);
            hypStepLocalT = Math.max(0, Math.min(1, (timeSec - activeHypStep.startSec) / stGlide));
          }
        }
      }
    }
  } else if ((inOutro || inEndScreen) && timeline.moveSlots.length > 0) {
    const lastSlot = timeline.moveSlots[timeline.moveSlots.length - 1];
    activeMoveIndex = lastSlot.plyIndex;
    activeSlot = lastSlot;
    moveLocalT = 1;
  }

  const activeChapterIdx = activeTransition
    ? activeTransition.chapterIndex
    : activeStandingsCard
    ? activeStandingsCard.chapterIndex
    : activeSlot
    ? activeSlot.chapterIndex
    : inOutro && timeline.chapters.length > 0
    ? timeline.chapters.length - 1
    : 0;
  const activeChapter = timeline.chapters[activeChapterIdx] || timeline.chapters[0];
  const activeGame = activeChapter?.game || game;
  const chapterClipStart = activeChapter?.clipStartIdx ?? 0;
  const chapterInitFen = activeChapter?.initialBoardFen || activeGame.initialFen;
  const chapterAnnotations = activeChapter?.annotations || settings.moveAnnotations || {};

  const easedT = easePieceMotion(moveLocalT, settings.pieceMotionStyle ?? tpl.pieceMotionStyle ?? 'smooth');
  const activeMove = !inChapterBreak && activeMoveIndex >= 0 ? activeGame.moves[activeMoveIndex] : null;
  const prevClipMove =
    !inChapterBreak && activeMoveIndex > chapterClipStart ? activeGame.moves[activeMoveIndex - 1] : null;

  // Displayed telemetry hides upcoming puzzle solution until puzzle freeze ends
  const visibleMove = inPuzzleFreeze ? prevClipMove : activeMove;
  const visibleMoveIndex = inPuzzleFreeze
    ? prevClipMove
      ? activeMoveIndex - 1
      : -1
    : activeMoveIndex;

  const activeAnn: VideoMoveAnnotation | undefined = visibleMove
    ? chapterAnnotations[visibleMove.ply]
    : undefined;

  const chapterEndFen =
    activeChapter && activeChapter.clipEndIdx >= 0
      ? activeGame.moves[activeChapter.clipEndIdx]?.afterFen ||
        activeGame.moves[activeGame.moves.length - 1]?.afterFen ||
        chapterInitFen
      : chapterInitFen;

  const currentBoardFen =
    inViralHook || inIntro || activeTransition
      ? chapterInitFen
      : activeStandingsCard
      ? chapterEndFen
      : inPuzzleFreeze
      ? activeMove?.beforeFen || chapterInitFen
      : activeMove
      ? moveLocalT >= 1
        ? activeMove.afterFen
        : activeMove.beforeFen
      : chapterInitFen;

  const currentEvalCp =
    visibleMove?.evalCp ?? (visibleMoveIndex > 0 ? activeGame.moves[visibleMoveIndex - 1]?.evalCp : 20);
  const currentEvalMate = visibleMove?.evalMate;
  const whitePct = evalToWhitePercent(currentEvalCp, currentEvalMate);

  // Compute Heartbeat BPM from eval swing & drama
  const prevEvalCp =
    visibleMoveIndex > 0 ? activeGame.moves[visibleMoveIndex - 1]?.evalCp ?? 20 : 20;
  const evalSwingCp =
    currentEvalCp !== undefined && prevEvalCp !== undefined ? Math.abs(currentEvalCp - prevEvalCp) : 0;
  const dynamicBpm = Math.max(
    72,
    Math.min(
      184,
      74 +
        Math.min(52, evalSwingCp * 0.12) +
        (visibleMove?.isCheck ? 24 : 0) +
        (visibleMove?.isCheckmate ? 44 : 0) +
        (visibleMove?.classification === 'brilliant' || visibleMove?.classification === 'blunder' ? 28 : 0)
    )
  );

  // Compute White/Black clocks up to visibleMoveIndex
  let whiteClock = '';
  let blackClock = '';
  if (settings.showClocks !== false && visibleMoveIndex >= 0) {
    for (let k = visibleMoveIndex; k >= 0; k--) {
      const m = activeGame.moves[k];
      if (!m?.clockText) continue;
      if (m.color === 'w' && !whiteClock) whiteClock = m.clockText;
      if (m.color === 'b' && !blackClock) blackClock = m.clockText;
      if (whiteClock && blackClock) break;
    }
  }

  // Compute captured pieces + material advantage for HUD
  const material =
    settings.showCapturedMaterial !== false ? computeCapturedAndMaterial(currentBoardFen) : null;

  // 2. Layout Geometry (16:9, 9:16, 1:1)
  const isVertical = settings.aspectRatio === '9:16';
  const isSquare = settings.aspectRatio === '1:1';

  let boardSize = 0;
  let boardX = 0;
  let boardY = 0;

  if (isVertical) {
    boardSize = Math.round(width * 0.84);
    boardX = Math.round((width - boardSize) / 2);
    boardY = Math.round((height - boardSize) * 0.36);
  } else if (isSquare) {
    boardSize = Math.round(height * 0.6);
    boardX = Math.round((width - boardSize) / 2);
    boardY = Math.round(height * 0.14);
  } else {
    boardSize = Math.round(height * 0.78);
    const leftMargin = Math.round(width * 0.052);
    boardX = settings.showEvalBar ? leftMargin + Math.round(28 * scale) : leftMargin;
    boardY = Math.round((height - boardSize) / 2);
  }

  const squareSize = boardSize / 8;
  const framePad = Math.round(10 * scale);
  const cornerR = Math.round(tpl.boardCornerRadius * scale);

  // Determine impact FX shake & board zoom (disabled during puzzle freeze!)
  const effectiveBadge: MoveClassification | undefined =
    !inPuzzleFreeze && visibleMove
      ? activeAnn?.badge === 'none'
        ? undefined
        : activeAnn?.badge ?? visibleMove.classification
      : undefined;

  const triggerImpact =
    !inPuzzleFreeze &&
    Boolean(activeMove) &&
    (activeAnn?.impactFx === true ||
      (activeAnn?.impactFx !== false &&
        settings.autoImpactFx !== false &&
        (activeMove!.isCheckmate ||
          effectiveBadge === 'brilliant' ||
          effectiveBadge === 'blunder')));

  let shakeX = 0;
  let shakeY = 0;
  const shakeScale = Math.max(0, Math.min(2.0, settings.cameraShakeIntensity ?? 1.0));
  if (
    shakeScale > 0.01 &&
    triggerImpact &&
    activeSlot &&
    !inViralHook &&
    !inIntro &&
    !inOutro &&
    !inChapterBreak &&
    !inPuzzleFreeze
  ) {
    const glideDur = activeSlot.glideEndSec - activeSlot.moveBeginSec;
    const landTime = activeSlot.moveBeginSec + glideDur * 0.92;
    const timeSinceLand = timeSec - landTime;
    if (timeSinceLand >= 0 && timeSinceLand < 0.34) {
      const decay = 1 - timeSinceLand / 0.34;
      const amp = (activeMove?.isCheckmate ? 6.5 : 4.2) * scale * decay * shakeScale;
      shakeX = Math.sin(timeSinceLand * 58) * amp;
      shakeY = Math.cos(timeSinceLand * 47) * amp * 0.75;
    }
  }

  // Brand mark & clean header chrome (omitted in Clean Focus Mode)
  const isMultiGame = timeline.chapters.length > 1;
  if (!settings.cleanFocusMode) {
    ctx.save();
    ctx.font = `700 ${Math.round(15 * scale)}px "Outfit", sans-serif`;
    ctx.fillStyle = 'rgba(243, 244, 246, 0.72)';
    ctx.textAlign = 'left';
    ctx.fillText('SilentMate', Math.round(28 * scale), Math.round(30 * scale));
    ctx.font = `500 ${Math.round(12 * scale)}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = 'rgba(212, 168, 83, 0.85)';
    const headerSub = isMultiGame
      ? `GAME ${activeChapterIdx + 1}/${timeline.chapters.length} · ${settings.tournamentName}`.slice(0, 42)
      : settings.tournamentName.slice(0, 34);
    ctx.fillText(headerSub, Math.round(122 * scale), Math.round(30 * scale));

    if (settings.channelWatermark && settings.channelWatermark.trim() && settings.logoMode !== 'floating') {
      const wm = settings.channelWatermark.trim().slice(0, 32);
      ctx.textAlign = 'right';
      ctx.direction = hasArabicChars(wm) ? 'rtl' : 'ltr';
      ctx.font = `700 ${Math.round(14 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.fillText(wm, width - Math.round(28 * scale), Math.round(30 * scale));
    }

    // Persistent Live Tournament Scoreboard Pill HUD
    if (
      isMultiGame &&
      settings.showLiveTournamentHud !== false &&
      !inViralHook &&
      !inIntro &&
      !inOutro &&
      !inEndScreen &&
      !inChapterBreak
    ) {
      const prevSnapshot =
        activeChapterIdx > 0 ? timeline.standingsCards[activeChapterIdx - 1]?.standingsSnapshot : undefined;
      let hudText = `LIVE TOURNAMENT · GAME ${activeChapterIdx + 1}/${timeline.chapters.length}`;
      if (prevSnapshot && prevSnapshot.length >= 2) {
        const p1 = prevSnapshot[0];
        const p2 = prevSnapshot[1];
        if (prevSnapshot.length === 2 || settings.tournamentStandingsMode === 'match_duel') {
          hudText = `★ ${p1.name.split(',')[0].slice(0, 12)} ${formatTournamentPoints(p1.points)} – ${formatTournamentPoints(p2.points)} ${p2.name.split(',')[0].slice(0, 12)} · R${activeChapterIdx + 1}`;
        } else {
          hudText = `🏆 ${p1.name.split(',')[0].slice(0, 14)} ${formatTournamentPoints(p1.points)} pts · #2 ${p2.name.split(',')[0].slice(0, 11)} ${formatTournamentPoints(p2.points)}`;
        }
      }
      ctx.direction = 'ltr';
      ctx.font = `700 ${Math.round(11 * scale)}px "JetBrains Mono", "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(hudText).width;
      const hudW = Math.min(width * 0.78, tw + Math.round(26 * scale));
      const hudH = Math.round(22 * scale);
      const hudX = (width - hudW) / 2;
      const hudY = (isVertical ? Math.round(52 * scale) : Math.round(30 * scale)) - hudH / 2;

      ctx.fillStyle = 'rgba(13, 17, 25, 0.86)';
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.55)';
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, hudX, hudY, hudW, hudH, hudH / 2);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(hudText, width / 2, hudY + hudH / 2 + 0.5, hudW - Math.round(14 * scale));
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.22)';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.strokeRect(
      Math.round(8 * scale),
      Math.round(8 * scale),
      width - Math.round(16 * scale),
      height - Math.round(16 * scale)
    );
    ctx.restore();
  }

  // 3. Draw Board Outer Frame (with configurable frame styles for visual uniqueness)
  const renderBoardX = boardX + shakeX;
  const renderBoardY = boardY + shakeY;
  const activeFrameStyle: BoardFrameStyle = settings.boardFrameStyle ?? tpl.boardFrameStyle ?? 'classic';
  const effFramePad = activeFrameStyle === 'minimal_border' ? Math.round(5 * scale) : framePad;

  const frameCached = getOrBuildBoardFrameLayer(
    boardSize,
    effFramePad,
    cornerR,
    boardTheme.frameColor,
    tpl.accentColor,
    activeFrameStyle,
    scale
  );
  if (frameCached) {
    ctx.drawImage(
      frameCached.canvas,
      renderBoardX - frameCached.margin,
      renderBoardY - frameCached.margin
    );
  } else {
    drawBoardFrameVisual(
      ctx,
      renderBoardX,
      renderBoardY,
      boardSize,
      effFramePad,
      cornerR,
      boardTheme.frameColor,
      tpl.accentColor,
      activeFrameStyle,
      scale
    );
  }

  // Compute Zoom Scale & Clamped Pan inside Chessboard Viewport
  let desiredZoom = activeAnn?.zoomScale ?? 1;
  if (
    !inPuzzleFreeze &&
    !inGhostReplay &&
    activeAnn?.zoomScale === undefined &&
    settings.autoCameraZoom &&
    visibleMove &&
    (visibleMove.isCheckmate || effectiveBadge === 'brilliant' || effectiveBadge === 'blunder')
  ) {
    desiredZoom = 1.3;
  }
  const zoomEnabled =
    !inViralHook &&
    !inIntro &&
    !inOutro &&
    !inChapterBreak &&
    !inPuzzleFreeze &&
    !inGhostReplay &&
    desiredZoom > 1.02 &&
    activeMove;
  let zoomNow = 1;
  let zoomPanX = 0;
  let zoomPanY = 0;

  if (zoomEnabled && activeMove) {
    const slotFrac = slotTotal > 0 ? slotElapsed / slotTotal : 1;
    const rampIn = easeInOutCubic(Math.min(1, slotFrac / 0.28));
    const rampOut = slotFrac > 0.85 ? easeInOutCubic((1 - slotFrac) / 0.15) : 1;
    const zoomEnv = Math.min(rampIn, rampOut);
    zoomNow = 1 + (desiredZoom - 1) * zoomEnv;

    const targetSq =
      activeAnn?.zoomTarget && /^[a-h][1-8]$/.test(activeAnn.zoomTarget)
        ? activeAnn.zoomTarget
        : activeMove.to;
    const tg = squareToGrid(targetSq, settings.boardFlipped);
    const bxMid = renderBoardX + boardSize / 2;
    const byMid = renderBoardY + boardSize / 2;
    const tx = renderBoardX + (tg.col + 0.5) * squareSize;
    const ty = renderBoardY + (tg.row + 0.5) * squareSize;
    const maxShift = (boardSize * (zoomNow - 1)) / 2;
    zoomPanX = Math.max(-maxShift, Math.min(maxShift, (bxMid - tx) * zoomNow));
    zoomPanY = Math.max(-maxShift, Math.min(maxShift, (byMid - ty) * zoomNow));
  }

  // 4. Clip inner chessboard and apply optional zoom transform
  ctx.save();
  drawRoundedRect(ctx, renderBoardX, renderBoardY, boardSize, boardSize, Math.max(2, cornerR - 2));
  ctx.clip();

  if (zoomNow > 1.005) {
    const bxMid = renderBoardX + boardSize / 2;
    const byMid = renderBoardY + boardSize / 2;
    ctx.translate(bxMid + zoomPanX, byMid + zoomPanY);
    ctx.scale(zoomNow, zoomNow);
    ctx.translate(-bxMid, -byMid);
  }

  const activeSqTexture: SquareTextureStyle = settings.squareTexture ?? tpl.squareTexture ?? 'flat';
  const gridCached = getOrBuildBoardGridLayer(
    boardSize,
    squareSize,
    boardTheme,
    activeSqTexture,
    scale
  );
  if (gridCached) {
    ctx.drawImage(gridCached, renderBoardX, renderBoardY);
  } else {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        ctx.fillStyle = isLight ? boardTheme.lightSquare : boardTheme.darkSquare;
        ctx.fillRect(
          renderBoardX + c * squareSize,
          renderBoardY + r * squareSize,
          squareSize + 0.6,
          squareSize + 0.6
        );
      }
    }
    drawSquareSurfaceTexture(ctx, renderBoardX, renderBoardY, boardSize, squareSize, activeSqTexture, scale);
  }

  // Last move highlight
  if (visibleMove && !inViralHook && !inIntro && !inChapterBreak) {
    const fromGrid = squareToGrid(visibleMove.from, settings.boardFlipped);
    const toGrid = squareToGrid(visibleMove.to, settings.boardFlipped);
    ctx.fillStyle = boardTheme.highlightFrom;
    ctx.fillRect(
      renderBoardX + fromGrid.col * squareSize,
      renderBoardY + fromGrid.row * squareSize,
      squareSize,
      squareSize
    );
    ctx.fillStyle = boardTheme.highlightTo;
    ctx.fillRect(
      renderBoardX + toGrid.col * squareSize,
      renderBoardY + toGrid.row * squareSize,
      squareSize,
      squareSize
    );
  }

  // Custom Square Highlights
  if (activeAnn?.highlights?.length && !inViralHook && !inIntro && !inChapterBreak && !inPuzzleFreeze) {
    for (const hl of activeAnn.highlights) {
      if (!/^[a-h][1-8]$/.test(hl.square)) continue;
      const hg = squareToGrid(hl.square, settings.boardFlipped);
      ctx.fillStyle = SQUARE_HIGHLIGHT_COLORS[hl.color] || SQUARE_HIGHLIGHT_COLORS.gold;
      ctx.fillRect(
        renderBoardX + hg.col * squareSize,
        renderBoardY + hg.row * squareSize,
        squareSize,
        squareSize
      );
    }
  }

  // Viral X-Ray King Attack Heatmap
  if (settings.showAttackHeatmap && !inViralHook && !inIntro && !inChapterBreak) {
    const targetKingColor: 'w' | 'b' =
      visibleMove && (visibleMove.isCheck || visibleMove.isCheckmate || visibleMove.analysis?.isSacrifice)
        ? visibleMove.color === 'w'
          ? 'b'
          : 'w'
        : visibleMove?.color || 'b';
    drawXRayAttackHeatmap(
      ctx,
      currentBoardFen,
      targetKingColor,
      renderBoardX,
      renderBoardY,
      squareSize,
      settings.boardFlipped,
      timeSec
    );
  }

  // Coordinates
  if (settings.showCoordinates) {
    ctx.font = `600 ${Math.round(10 * scale)}px "JetBrains Mono", monospace`;
    for (let i = 0; i < 8; i++) {
      const fileLabel = String.fromCharCode(97 + (settings.boardFlipped ? 7 - i : i));
      const rankLabel = String(settings.boardFlipped ? i + 1 : 8 - i);
      const isBottomLight = (7 + i) % 2 === 0;
      ctx.fillStyle = isBottomLight ? boardTheme.coordLight : boardTheme.coordDark;
      ctx.textAlign = 'right';
      ctx.fillText(
        fileLabel,
        renderBoardX + (i + 1) * squareSize - 4 * scale,
        renderBoardY + boardSize - 4 * scale
      );

      const isLeftLight = i % 2 === 0;
      ctx.fillStyle = isLeftLight ? boardTheme.coordLight : boardTheme.coordDark;
      ctx.textAlign = 'left';
      ctx.fillText(rankLabel, renderBoardX + 4 * scale, renderBoardY + i * squareSize + 12 * scale);
    }
  }

  // 5. Check / Checkmate King danger halo
  const piecesBefore = activeMove
    ? fenToPiecesMap(activeMove.beforeFen)
    : fenToPiecesMap(chapterInitFen);
  const piecesAfter = activeMove ? fenToPiecesMap(activeMove.afterFen) : piecesBefore;

  if (
    !inViralHook &&
    !inIntro &&
    !inChapterBreak &&
    !inPuzzleFreeze &&
    activeMove &&
    (activeMove.isCheck || activeMove.isCheckmate) &&
    moveLocalT > 0.7
  ) {
    const targetColor: PieceColor = activeMove.color === 'w' ? 'b' : 'w';
    let kingSq: string | null = null;
    for (const [sq, p] of piecesAfter.entries()) {
      if (p.type === 'k' && p.color === targetColor) {
        kingSq = sq;
        break;
      }
    }
    if (kingSq) {
      const kg = squareToGrid(kingSq, settings.boardFlipped);
      const cx = renderBoardX + (kg.col + 0.5) * squareSize;
      const cy = renderBoardY + (kg.row + 0.5) * squareSize;
      const pulse = activeMove.isCheckmate ? 0.85 + 0.15 * Math.sin(timeSec * 8) : 0.85;
      const rg = ctx.createRadialGradient(cx, cy, squareSize * 0.08, cx, cy, squareSize * 0.6 * pulse);
      rg.addColorStop(0, 'rgba(239, 68, 68, 0.92)');
      rg.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(
        renderBoardX + kg.col * squareSize,
        renderBoardY + kg.row * squareSize,
        squareSize,
        squareSize
      );
    }
  }

  // 6. Render Pieces with Smooth Animation Interpolation (or Full Multi-Move Hypothetical Line Replay!)
  if (inGhostReplay && activeSlot?.hypotheticalReplay && activeHypStep) {
    const hypPieces = fenToPiecesMap(activeHypStep.beforeFen);
    const he = easeInOutCubic(hypStepLocalT);

    // Highlight current hypothetical move origin & destination
    const hfG = squareToGrid(activeHypStep.from, settings.boardFlipped);
    const htG = squareToGrid(activeHypStep.to, settings.boardFlipped);
    ctx.save();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
    ctx.fillRect(
      renderBoardX + hfG.col * squareSize,
      renderBoardY + hfG.row * squareSize,
      squareSize,
      squareSize
    );
    ctx.fillStyle = 'rgba(6, 182, 212, 0.34)';
    ctx.fillRect(
      renderBoardX + htG.col * squareSize,
      renderBoardY + htG.row * squareSize,
      squareSize,
      squareSize
    );
    ctx.restore();

    for (const [sq, p] of hypPieces.entries()) {
      if (sq === activeHypStep.from) continue;
      if (sq === activeHypStep.to) {
        const g = squareToGrid(sq, settings.boardFlipped);
        const fade = Math.max(0, 1 - he * 1.45);
        if (fade > 0.02) {
          drawChessPieceOnCanvas(
            ctx,
            p.type,
            p.color,
            renderBoardX + g.col * squareSize,
            renderBoardY + g.row * squareSize,
            squareSize,
            settings.pieceTheme,
            fade
          );
        }
        continue;
      }
      const g = squareToGrid(sq, settings.boardFlipped);
      drawChessPieceOnCanvas(
        ctx,
        p.type,
        p.color,
        renderBoardX + g.col * squareSize,
        renderBoardY + g.row * squareSize,
        squareSize,
        settings.pieceTheme,
        0.92
      );
    }

    const hx = renderBoardX + (hfG.col + (htG.col - hfG.col) * he) * squareSize;
    const hy = renderBoardY + (hfG.row + (htG.row - hfG.row) * he) * squareSize;
    ctx.save();
    ctx.shadowColor = '#10B981';
    ctx.shadowBlur = 16 * scale;
    const drawHypType: PieceType =
      activeHypStep.promotion && he > 0.85 ? activeHypStep.promotion : activeHypStep.piece;
    drawChessPieceOnCanvas(
      ctx,
      drawHypType,
      activeHypStep.color,
      hx,
      hy,
      squareSize,
      settings.pieceTheme,
      1
    );
    ctx.restore();

    // Draw numbered dashed arrows for the whole hypothetical variation
    const steps = activeSlot.hypotheticalReplay.steps;
    for (let k = 0; k < steps.length; k++) {
      const st = steps[k];
      const isCurrent = k === activeHypStepIdx;
      const isPast = k < activeHypStepIdx;
      drawCanvasBoardArrow(
        ctx,
        {
          from: st.from,
          to: st.to,
          color: isCurrent ? 'green' : isPast ? 'cyan' : 'blue',
          dashed: !isCurrent,
          label: steps.length > 1 ? String(k + 1) : '✓',
        },
        renderBoardX,
        renderBoardY,
        squareSize,
        settings.boardFlipped,
        isCurrent ? 0.96 : isPast ? 0.42 : 0.62
      );
    }

    // Subtle emerald tactical border & top badge inside clipped board
    ctx.save();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.78)';
    ctx.lineWidth = Math.max(3, 4 * scale);
    ctx.strokeRect(renderBoardX + 1.5, renderBoardY + 1.5, boardSize - 3, boardSize - 3);

    const pillText = `WHAT IF · ${activeHypStepIdx + 1}/${steps.length} · ${activeHypStep.san}`;
    ctx.font = `800 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    const pillW = Math.min(boardSize * 0.8, ctx.measureText(pillText).width + 24 * scale);
    const pillH = Math.round(24 * scale);
    const px = renderBoardX + (boardSize - pillW) / 2;
    const py = renderBoardY + Math.round(8 * scale);
    ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 1.2;
    drawRoundedRect(ctx, px, py, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ECFDF5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, px + pillW / 2, py + pillH / 2 + 0.5);
    ctx.restore();
  } else if (inViralHook || inIntro || inChapterBreak || inPuzzleFreeze || !activeMove || moveLocalT >= 1) {
    const map =
      inViralHook || inIntro || inChapterBreak || inPuzzleFreeze
        ? fenToPiecesMap(currentBoardFen)
        : activeMove
        ? piecesAfter
        : piecesBefore;
    for (const [sq, p] of map.entries()) {
      const g = squareToGrid(sq, settings.boardFlipped);
      drawChessPieceOnCanvas(
        ctx,
        p.type,
        p.color,
        renderBoardX + g.col * squareSize,
        renderBoardY + g.row * squareSize,
        squareSize,
        settings.pieceTheme,
        1
      );
    }
  } else {
    const castleRook =
      activeMove.isCastleKingside || activeMove.isCastleQueenside
        ? getRookCastleSquares(activeMove.color, activeMove.isCastleKingside)
        : null;
    const epSq = activeMove.isEnPassant ? getEnPassantCapturedSquare(activeMove) : null;

    for (const [sq, p] of piecesBefore.entries()) {
      if (sq === activeMove.from) continue;
      if (castleRook && sq === castleRook.from) continue;
      if (sq === activeMove.to || (epSq && sq === epSq)) {
        const g = squareToGrid(sq, settings.boardFlipped);
        const fade = Math.max(0, 1 - easedT * 1.45);
        if (fade > 0.02) {
          drawChessPieceOnCanvas(
            ctx,
            p.type,
            p.color,
            renderBoardX + g.col * squareSize,
            renderBoardY + g.row * squareSize,
            squareSize,
            settings.pieceTheme,
            fade
          );
        }
        continue;
      }
      const g = squareToGrid(sq, settings.boardFlipped);
      drawChessPieceOnCanvas(
        ctx,
        p.type,
        p.color,
        renderBoardX + g.col * squareSize,
        renderBoardY + g.row * squareSize,
        squareSize,
        settings.pieceTheme,
        1
      );
    }

    if (castleRook) {
      const rf = squareToGrid(castleRook.from, settings.boardFlipped);
      const rt = squareToGrid(castleRook.to, settings.boardFlipped);
      const rx = renderBoardX + (rf.col + (rt.col - rf.col) * easedT) * squareSize;
      const ry = renderBoardY + (rf.row + (rt.row - rf.row) * easedT) * squareSize;
      drawChessPieceOnCanvas(ctx, 'r', activeMove.color, rx, ry, squareSize, settings.pieceTheme, 1);
    }

    const fromG = squareToGrid(activeMove.from, settings.boardFlipped);
    const toG = squareToGrid(activeMove.to, settings.boardFlipped);
    const mx = renderBoardX + (fromG.col + (toG.col - fromG.col) * easedT) * squareSize;
    const my = renderBoardY + (fromG.row + (toG.row - fromG.row) * easedT) * squareSize;

    // Dramatic Slow-Mo pre-impact threat sightline
    if (activeSlot?.isSlowMo && moveLocalT < 0.92) {
      ctx.save();
      ctx.strokeStyle =
        effectiveBadge === 'blunder'
          ? 'rgba(248, 113, 113, 0.52)'
          : 'rgba(56, 189, 248, 0.48)';
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.setLineDash([squareSize * 0.14, squareSize * 0.12]);
      ctx.beginPath();
      ctx.moveTo(
        renderBoardX + (fromG.col + 0.5) * squareSize,
        renderBoardY + (fromG.row + 0.5) * squareSize
      );
      ctx.lineTo(
        renderBoardX + (toG.col + 0.5) * squareSize,
        renderBoardY + (toG.row + 0.5) * squareSize
      );
      ctx.stroke();
      ctx.restore();
    }

    const drawPieceType: PieceType =
      activeMove.promotion && easedT > 0.85 ? activeMove.promotion : activeMove.piece;
    const arc = Math.sin(Math.min(1, Math.max(0, easedT)) * Math.PI);

    // 1. Optional Motion Ghost Trail for long sliding/leaping moves
    const travelSquares = Math.hypot(toG.col - fromG.col, toG.row - fromG.row);
    if (settings.pieceMotionTrail !== false && travelSquares > 1.15 && easedT > 0.08) {
      const trailIntensity = Math.max(0.15, Math.min(1.0, settings.pieceTrailIntensity ?? 0.65));
      const trailSteps = [0.18, 0.11, 0.05];
      trailSteps.forEach((lag, idx) => {
        const te = Math.max(0, easedT - lag);
        if (te <= 0.01) return;
        const tx = renderBoardX + (fromG.col + (toG.col - fromG.col) * te) * squareSize;
        const ty = renderBoardY + (fromG.row + (toG.row - fromG.row) * te) * squareSize;
        const tAlpha = (0.12 + idx * 0.09) * trailIntensity * (1 - easedT * 0.45);
        if (tAlpha > 0.02) {
          drawChessPieceOnCanvas(
            ctx,
            activeMove.piece,
            activeMove.color,
            tx,
            ty,
            squareSize,
            settings.pieceTheme,
            tAlpha
          );
        }
      });
    }

    // 2. Dynamic 3D Lift & Drifting Soft Drop Shadow
    const useLiftShadow = settings.pieceShadowAndLift !== false;
    const lift = useLiftShadow ? 1 + arc * 0.13 : 1 + arc * 0.04;
    const offset = (squareSize * (lift - 1)) / 2;
    const floatYOffset = useLiftShadow ? -arc * squareSize * 0.09 : 0;

    if (useLiftShadow && arc > 0.04) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${0.34 - arc * 0.12})`;
      ctx.beginPath();
      ctx.ellipse(
        mx + squareSize * 0.5,
        my + squareSize * (0.84 + arc * 0.08),
        squareSize * (0.31 + arc * 0.06),
        squareSize * (0.11 + arc * 0.03),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    drawChessPieceOnCanvas(
      ctx,
      drawPieceType,
      activeMove.color,
      mx - offset,
      my - offset + floatYOffset,
      squareSize * lift,
      settings.pieceTheme,
      1
    );
  }

  // Post-land Shockwave Ring & Deterministic Impact Particles
  if (
    settings.impactParticlesEnabled !== false &&
    activeSlot &&
    activeMove &&
    !inViralHook &&
    !inIntro &&
    !inOutro &&
    !inChapterBreak &&
    !inPuzzleFreeze &&
    !inGhostReplay &&
    (activeMove.captured || triggerImpact || activeMove.isCheckmate || activeMove.promotion)
  ) {
    const glideDur = activeSlot.glideEndSec - activeSlot.moveBeginSec;
    const landTime = activeSlot.moveBeginSec + glideDur * 0.9;
    const burstSpan = activeMove.isCheckmate ? 0.62 : 0.44;
    const elapsedBurst = timeSec - landTime;
    if (elapsedBurst >= 0 && elapsedBurst < burstSpan) {
      const tg = squareToGrid(activeMove.to, settings.boardFlipped);
      const burstColor =
        effectiveBadge === 'blunder'
          ? '#F87171'
          : effectiveBadge === 'brilliant' || activeMove.isCheckmate
          ? '#22D3EE'
          : tpl.accentColor;
      drawBurstImpactEffects(
        ctx,
        renderBoardX + (tg.col + 0.5) * squareSize,
        renderBoardY + (tg.row + 0.5) * squareSize,
        squareSize,
        scale,
        elapsedBurst / burstSpan,
        burstColor,
        activeMove.ply,
        activeMove.isCheckmate
      );
    }
  }

  // Spotlight Focus Dimming around active square
  if (activeAnn?.spotlight && visibleMove && !inViralHook && !inIntro && !inChapterBreak && !inOutro && !inPuzzleFreeze) {
    const focusSq =
      activeAnn.zoomTarget && /^[a-h][1-8]$/.test(activeAnn.zoomTarget)
        ? activeAnn.zoomTarget
        : visibleMove.to;
    const fg = squareToGrid(focusSq, settings.boardFlipped);
    const fx = renderBoardX + (fg.col + 0.5) * squareSize;
    const fy = renderBoardY + (fg.row + 0.5) * squareSize;
    ctx.save();
    const spot = ctx.createRadialGradient(fx, fy, squareSize * 0.75, fx, fy, squareSize * 2.8);
    spot.addColorStop(0, 'rgba(0, 0, 0, 0)');
    spot.addColorStop(1, 'rgba(4, 6, 10, 0.58)');
    ctx.fillStyle = spot;
    ctx.fillRect(renderBoardX, renderBoardY, boardSize, boardSize);
    ctx.restore();
  }

  // Tactical Video Arrows (Manual + Optional Auto Engine Arrows + Smart Tactical Motif Callouts)
  let detectedMotif: TacticalMotifInfo | null = null;
  if (!inPuzzleFreeze && !inGhostReplay && visibleMove && !inViralHook && !inIntro && !inChapterBreak && moveLocalT >= 0.72) {
    const arrowAlpha = Math.min(1, (moveLocalT - 0.72) / 0.25);
    const combinedArrows: BoardArrow[] = [];
    if (settings.autoEngineArrows !== false) {
      combinedArrows.push(...buildAutoVideoArrowsForMove(visibleMove));
    }
    if (settings.tacticalMotifCallouts !== false) {
      detectedMotif = detectTacticalMotifForMove(visibleMove);
      if (detectedMotif && detectedMotif.targets.length > 0) {
        detectedMotif.targets.forEach((targetSq) => {
          const alreadyDrawn = combinedArrows.some(
            (a) => a.from === visibleMove.to && a.to === targetSq
          );
          if (!alreadyDrawn) {
            combinedArrows.push({
              from: visibleMove.to,
              to: targetSq,
              color: detectedMotif!.label === 'FORK' ? 'cyan' : 'orange',
              dashed: true,
            });
          }
        });
      }
    }
    if (activeAnn?.arrows?.length) {
      combinedArrows.push(...activeAnn.arrows);
    }
    for (const arr of combinedArrows) {
      drawCanvasBoardArrow(
        ctx,
        arr,
        renderBoardX,
        renderBoardY,
        squareSize,
        settings.boardFlipped,
        arrowAlpha
      );
    }
  }

  // On-Board Circular Corner Badge (!! / ! / ?? / ? / ★ / ⚡)
  if (
    !inPuzzleFreeze &&
    settings.showBoardBadges !== false &&
    visibleMove &&
    effectiveBadge &&
    !inViralHook &&
    !inIntro &&
    !inChapterBreak &&
    moveLocalT >= 0.76
  ) {
    const popProgress = Math.min(1, (moveLocalT - 0.76) / 0.22);
    drawOnBoardCornerBadge(
      ctx,
      visibleMove.to,
      effectiveBadge,
      renderBoardX,
      renderBoardY,
      squareSize,
      settings.boardFlipped,
      popProgress
    );
  }

  // Smart Tactical Motif Floating Pill (FORK / SACRIFICE / PROMOTION)
  if (
    !inPuzzleFreeze &&
    !inGhostReplay &&
    settings.tacticalMotifCallouts !== false &&
    detectedMotif &&
    visibleMove &&
    !inViralHook &&
    !inIntro &&
    !inChapterBreak &&
    moveLocalT >= 0.8
  ) {
    const mPop = Math.min(1, (moveLocalT - 0.8) / 0.18);
    const tg = squareToGrid(visibleMove.to, settings.boardFlipped);
    const pillText = detectedMotif.label;
    ctx.save();
    ctx.globalAlpha = mPop;
    ctx.font = `800 ${Math.round(9.5 * scale)}px "JetBrains Mono", "Outfit", sans-serif`;
    const pw = ctx.measureText(pillText).width + 12 * scale;
    const ph = Math.round(16 * scale);
    const px = Math.max(
      renderBoardX + 4,
      Math.min(renderBoardX + boardSize - pw - 4, renderBoardX + (tg.col + 0.5) * squareSize - pw / 2)
    );
    const py =
      tg.row === 0
        ? renderBoardY + (tg.row + 0.92) * squareSize
        : renderBoardY + tg.row * squareSize - ph * 0.55;
    ctx.fillStyle = 'rgba(11, 13, 17, 0.92)';
    ctx.strokeStyle = detectedMotif.color;
    ctx.lineWidth = 1.2;
    drawRoundedRect(ctx, px, py, pw, ph, ph / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = detectedMotif.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, px + pw / 2, py + ph / 2 + 0.5);
    ctx.restore();
  }

  // Checkmate Cinematic Banner inside board
  if (
    settings.checkmateBannerEnabled !== false &&
    activeMove?.isCheckmate &&
    activeSlot &&
    !inPuzzleFreeze &&
    !inGhostReplay &&
    !inViralHook &&
    !inIntro &&
    !inChapterBreak &&
    moveLocalT >= 0.88
  ) {
    const glideDur = activeSlot.glideEndSec - activeSlot.moveBeginSec;
    const landTime = activeSlot.moveBeginSec + glideDur * 0.9;
    drawCheckmateBoardOverlay(
      ctx,
      renderBoardX,
      renderBoardY,
      boardSize,
      scale,
      activeGame.result || '1-0',
      Math.max(0.05, timeSec - landTime)
    );
  }

  ctx.restore(); // End board clip & zoom transform

  const activeStoryAnchor = timeline.storyAnchors.find(
    (a) => timeSec >= a.startSec - 0.001 && timeSec < a.endSec
  );

  // Determine commentary text for Dedicated Panel vs Optional Board Overlay
  const placement = settings.captionPlacement || 'panel';
  let commentaryTitle = 'SILENTMATE COMMENTARY';
  let commentaryBody = '';
  let commentaryStyle: CaptionBgStyle = settings.captionBgStyle || tpl.captionBgStyle || 'dark';
  let countdownPill: string | undefined;

  if (inGhostReplay && activeSlot?.hypotheticalReplay) {
    const hPlan = activeSlot.hypotheticalReplay;
    const seqText = hPlan.steps.map((s) => s.san).join(' → ');
    commentaryTitle =
      hPlan.anchorMode === 'before'
        ? `WHAT IF · BETTER LINE (${activeHypStepIdx + 1}/${hPlan.steps.length})`
        : `WHAT IF · FOLLOW-UP (${activeHypStepIdx + 1}/${hPlan.steps.length})`;
    commentaryBody = seqText;
    commentaryStyle = 'emerald';
  } else if (inPuzzleFreeze && activeMove) {
    const toMoveSide = activeMove.color === 'w' ? 'White to move' : 'Black to move';
    commentaryTitle = `PUZZLE HOOK · ${toMoveSide.toUpperCase()}`;
    commentaryBody =
      settings.puzzlePrompt?.trim() ||
      `Can you spot the critical continuation here? Solution in ${puzzleRemainingSec}...`;
    commentaryStyle = 'gold';
    countdownPill = `${puzzleRemainingSec}s`;
  } else if (activeAnn?.caption?.trim() && visibleMove && !inViralHook && !inIntro && !inOutro && !inEndScreen && !inChapterBreak) {
    commentaryTitle = `${visibleMove.moveNumber}${visibleMove.color === 'w' ? '.' : '...'} ${visibleMove.san}`;
    commentaryBody = activeAnn.caption.trim();
  } else if (
    activeStoryAnchor &&
    activeStoryAnchor.phase !== 'intro' &&
    activeStoryAnchor.phase !== 'outro' &&
    activeStoryAnchor.text.trim() &&
    !inViralHook &&
    !inIntro &&
    !inOutro &&
    !inEndScreen &&
    !inChapterBreak
  ) {
    commentaryTitle = activeStoryAnchor.title.trim() || commentaryTitle;
    commentaryBody = activeStoryAnchor.text.trim();
    if (activeStoryAnchor.phase === 'tactic') {
      commentaryStyle = 'gold';
    }
  } else if (
    settings.showOpeningToast !== false &&
    visibleMove &&
    visibleMove.ply <= 8 &&
    !inViralHook &&
    !inIntro &&
    !inOutro &&
    !inEndScreen &&
    !inChapterBreak &&
    activeGame.openingName
  ) {
    commentaryTitle = `OPENING · ${activeGame.eco}`;
    commentaryBody = activeGame.openingName;
  } else if (settings.guessTheEloMode && !inViralHook && !inIntro && !inOutro && !inEndScreen && !inChapterBreak) {
    commentaryTitle = 'GUESS THE ELO!';
    commentaryBody = `Options: ${settings.guessTheEloChoices || '800 · 1500 · 2400'} — Revealed at the end!`;
    commentaryStyle = 'gold';
  }

  // Optional On-Board Overlay (only when user explicitly picks overlay mode)
  if (placement === 'overlay' && commentaryBody && !inViralHook && !inIntro && !inOutro && !inEndScreen && !inChapterBreak) {
    const capAlpha = inPuzzleFreeze || inGhostReplay ? 1 : Math.min(1, slotElapsed / 0.2);
    drawCaptionCallout(
      ctx,
      commentaryBody,
      activeAnn?.captionPosition || 'bottom',
      commentaryStyle,
      boardX,
      boardY,
      boardSize,
      scale,
      tpl.accentColor,
      capAlpha
    );
  }

  // 7. Evaluation Bar
  if (settings.showEvalBar) {
    if (isVertical || isSquare) {
      const barH = Math.round(10 * scale);
      const barY = boardY - framePad - barH - Math.round(8 * scale);
      ctx.save();
      drawRoundedRect(ctx, boardX, barY, boardSize, barH, barH / 2);
      ctx.fillStyle = '#1E2430';
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = '#F3F4F6';
      ctx.fillRect(boardX, barY, (boardSize * whitePct) / 100, barH);
      ctx.restore();
    } else {
      const barW = Math.round(18 * scale);
      const barX = boardX - framePad - barW - Math.round(10 * scale);
      ctx.save();
      drawRoundedRect(ctx, barX, boardY, barW, boardSize, 4 * scale);
      ctx.fillStyle = '#181C26';
      ctx.fill();
      ctx.clip();
      const whiteH = (boardSize * whitePct) / 100;
      const whiteTop = settings.boardFlipped ? boardY : boardY + boardSize - whiteH;
      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(barX, whiteTop, barW, whiteH);
      ctx.restore();

      ctx.save();
      ctx.font = `600 ${Math.round(10 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#D1D5DB';
      ctx.textAlign = 'center';
      ctx.fillText(formatEval(currentEvalCp, currentEvalMate), barX + barW / 2, boardY - 12 * scale);
      ctx.restore();
    }
  }

  // 8. Player Cards & Telemetry Panels (Multi-game + Guess-the-Elo aware)
  const rawWhiteName = isMultiGame ? activeGame.headers.White : settings.whiteName;
  const rawBlackName = isMultiGame ? activeGame.headers.Black : settings.blackName;
  const rawWhiteRating = isMultiGame ? activeGame.headers.WhiteElo : settings.whiteRating;
  const rawBlackRating = isMultiGame ? activeGame.headers.BlackElo : settings.blackRating;

  const maskElo = Boolean(settings.guessTheEloMode) && !inOutro;
  const dispWhiteName = maskElo ? 'White Player' : rawWhiteName;
  const dispBlackName = maskElo ? 'Black Player' : rawBlackName;
  const dispWhiteRating = maskElo ? '???' : rawWhiteRating;
  const dispBlackRating = maskElo ? '???' : rawBlackRating;

  const chapterWhiteUrl = isMultiGame
    ? findLocalPlayerPortrait(rawWhiteName)?.imageUrl
    : undefined;
  const chapterBlackUrl = isMultiGame
    ? findLocalPlayerPortrait(rawBlackName)?.imageUrl
    : undefined;
  const resolvedWhiteAvatar =
    (chapterWhiteUrl ? imageCache.get(chapterWhiteUrl) || null : null) ||
    (isMultiGame && rawWhiteName !== settings.whiteName ? null : assets.whiteAvatar);
  const resolvedBlackAvatar =
    (chapterBlackUrl ? imageCache.get(chapterBlackUrl) || null : null) ||
    (isMultiGame && rawBlackName !== settings.blackName ? null : assets.blackAvatar);

  const topPlayer = settings.boardFlipped
    ? {
        name: dispWhiteName,
        rating: dispWhiteRating,
        isWhite: true,
        avatar: maskElo ? null : resolvedWhiteAvatar,
        clock: whiteClock,
        captured: material?.capturedByWhite || [],
        matAdv: material?.whiteAdv || 0,
      }
    : {
        name: dispBlackName,
        rating: dispBlackRating,
        isWhite: false,
        avatar: maskElo ? null : resolvedBlackAvatar,
        clock: blackClock,
        captured: material?.capturedByBlack || [],
        matAdv: material?.blackAdv || 0,
      };
  const bottomPlayer = settings.boardFlipped
    ? {
        name: dispBlackName,
        rating: dispBlackRating,
        isWhite: false,
        avatar: maskElo ? null : resolvedBlackAvatar,
        clock: blackClock,
        captured: material?.capturedByBlack || [],
        matAdv: material?.blackAdv || 0,
      }
    : {
        name: dispWhiteName,
        rating: dispWhiteRating,
        isWhite: true,
        avatar: maskElo ? null : resolvedWhiteAvatar,
        clock: whiteClock,
        captured: material?.capturedByWhite || [],
        matAdv: material?.whiteAdv || 0,
      };

  const badgeObj = effectiveBadge ? getClassificationBadge(effectiveBadge) : null;
  const displayHeadline = isMultiGame ? activeChapter?.title || activeGame.title : settings.videoTitle;

  if (isVertical || isSquare) {
    const cardW = boardSize;
    const cardH = Math.round((isVertical ? 48 : 42) * scale);
    const topY =
      boardY - framePad - cardH - (settings.showEvalBar ? Math.round(24 * scale) : Math.round(12 * scale));
    drawPlayerCard(
      ctx,
      boardX,
      topY,
      cardW,
      cardH,
      topPlayer.name,
      topPlayer.rating,
      topPlayer.isWhite,
      scale,
      tpl.accentColor,
      topPlayer.avatar,
      topPlayer.clock,
      topPlayer.captured,
      topPlayer.matAdv
    );

    const botY = boardY + boardSize + framePad + Math.round(12 * scale);
    drawPlayerCard(
      ctx,
      boardX,
      botY,
      cardW,
      cardH,
      bottomPlayer.name,
      bottomPlayer.rating,
      bottomPlayer.isWhite,
      scale,
      tpl.accentColor,
      bottomPlayer.avatar,
      bottomPlayer.clock,
      bottomPlayer.captured,
      bottomPlayer.matAdv
    );

    if (isVertical) {
      ctx.save();
      ctx.font = `700 ${Math.round(23 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
      ctx.fillStyle = '#F9FAFB';
      ctx.textAlign = 'center';
      ctx.fillText(displayHeadline.slice(0, 32), width / 2, Math.round(82 * scale));
      ctx.font = `500 ${Math.round(13.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = tpl.accentColor;
      const subLine = isMultiGame
        ? `Game ${activeChapterIdx + 1}/${timeline.chapters.length} · ${activeGame.openingName}`
        : activeGame.openingName;
      ctx.fillText(subLine.slice(0, 42), width / 2, Math.round(110 * scale));
      ctx.restore();
    }

    let nextY = botY + cardH + Math.round(10 * scale);
    if (settings.showWinPercentMeter) {
      const wpH = Math.round(24 * scale);
      drawWinPercentMeter(
        ctx,
        boardX,
        nextY,
        boardSize,
        wpH,
        whitePct,
        currentEvalCp,
        currentEvalMate,
        scale,
        tpl.accentColor
      );
      nextY += wpH + Math.round(8 * scale);
    }
    if (settings.showHeartbeatMeter && isVertical) {
      const hbH = Math.round(32 * scale);
      drawHeartbeatWidget(ctx, boardX, nextY, boardSize, hbH, dynamicBpm, tpl.accentColor, scale, timeSec);
      nextY += hbH + Math.round(10 * scale);
    }

    if (settings.showMoveBanner && !isSquare) {
      const banH = Math.round(52 * scale);
      drawMoveBanner(
        ctx,
        boardX,
        nextY,
        boardSize,
        banH,
        visibleMove,
        effectiveBadge,
        activeGame.moves.length,
        scale,
        tpl.accentColor
      );
      nextY += banH + Math.round(10 * scale);
    }

    // Dedicated Commentary Card cleanly OUTSIDE chessboard bottom
    const wantCommentVert =
      placement === 'panel' && commentaryBody && !inViralHook && !inIntro && !inOutro && !inEndScreen && !inChapterBreak;
    const wantEvalVert =
      Boolean(settings.showLiveEvalGraph) &&
      activeGame.moves.some((m) => m.evalCp !== undefined || m.evalMate !== undefined) &&
      !inViralHook &&
      !inIntro &&
      !inEndScreen;

    if (wantCommentVert) {
      const availH = height - nextY - Math.round(16 * scale);
      const maxCommH = wantEvalVert && availH > 130 * scale ? Math.round(availH * 0.52) : Math.round(isVertical ? 132 * scale : 94 * scale);
      const commH = Math.min(maxCommH, availH);
      if (commH >= 48 * scale) {
        drawDedicatedCommentaryCard(
          ctx,
          boardX,
          nextY,
          boardSize,
          commH,
          commentaryTitle,
          commentaryBody,
          commentaryStyle,
          badgeObj,
          tpl.accentColor,
          scale,
          inPuzzleFreeze || inGhostReplay ? 1 : Math.min(1, slotElapsed / 0.2),
          countdownPill
        );
        nextY += commH + Math.round(8 * scale);
      }
    }

    if (wantEvalVert) {
      const availEvH = Math.min(Math.round(84 * scale), height - nextY - Math.round(14 * scale));
      if (availEvH >= 44 * scale) {
        ctx.save();
        ctx.fillStyle = 'rgba(18, 21, 28, 0.88)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.lineWidth = 1;
        drawRoundedRect(ctx, boardX, nextY, boardSize, availEvH, 8 * scale);
        ctx.fill();
        ctx.stroke();
        drawMiniEvalGraph(
          ctx,
          boardX + 12 * scale,
          nextY + 20 * scale,
          boardSize - 24 * scale,
          availEvH - 28 * scale,
          activeGame.moves,
          visibleMoveIndex,
          tpl.accentColor,
          scale
        );
        ctx.restore();
      }
    }
  } else {
    // 16:9 WIDESCREEN RIGHT STUDIO COLUMN
    const panelX = boardX + boardSize + framePad + Math.round(32 * scale);
    const panelW = width - panelX - Math.round(38 * scale);

    ctx.save();
    ctx.font = `700 ${Math.round(25 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
    ctx.fillStyle = '#F9FAFB';
    ctx.textAlign = hasArabicChars(displayHeadline) ? 'right' : 'left';
    ctx.direction = hasArabicChars(displayHeadline) ? 'rtl' : 'ltr';
    ctx.fillText(
      displayHeadline.slice(0, 28),
      hasArabicChars(displayHeadline) ? panelX + panelW : panelX,
      boardY + Math.round(24 * scale)
    );
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = `500 ${Math.round(13.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = tpl.accentColor;
    const subTxt = isMultiGame
      ? `Game ${activeChapterIdx + 1}/${timeline.chapters.length} · ${activeGame.eco} · ${activeGame.openingName}`
      : `${activeGame.eco} · ${activeGame.openingName}`;
    ctx.fillText(subTxt.slice(0, 46), panelX, boardY + Math.round(48 * scale));
    ctx.restore();

    const cardH = Math.round(54 * scale);
    drawPlayerCard(
      ctx,
      panelX,
      boardY + Math.round(64 * scale),
      panelW,
      cardH,
      topPlayer.name,
      topPlayer.rating,
      topPlayer.isWhite,
      scale,
      tpl.accentColor,
      topPlayer.avatar,
      topPlayer.clock,
      topPlayer.captured,
      topPlayer.matAdv
    );
    drawPlayerCard(
      ctx,
      panelX,
      boardY + Math.round(126 * scale),
      panelW,
      cardH,
      bottomPlayer.name,
      bottomPlayer.rating,
      bottomPlayer.isWhite,
      scale,
      tpl.accentColor,
      bottomPlayer.avatar,
      bottomPlayer.clock,
      bottomPlayer.captured,
      bottomPlayer.matAdv
    );

    let cursorY = boardY + Math.round(190 * scale);
    if (settings.showWinPercentMeter) {
      const wpH = Math.round(25 * scale);
      drawWinPercentMeter(
        ctx,
        panelX,
        cursorY,
        panelW,
        wpH,
        whitePct,
        currentEvalCp,
        currentEvalMate,
        scale,
        tpl.accentColor
      );
      cursorY += wpH + Math.round(8 * scale);
    }

    if (settings.showMoveBanner) {
      const banH = Math.round(58 * scale);
      drawMoveBanner(
        ctx,
        panelX,
        cursorY,
        panelW,
        banH,
        visibleMove,
        effectiveBadge,
        activeGame.moves.length,
        scale,
        tpl.accentColor
      );
      cursorY += banH + Math.round(8 * scale);
    }

    if (settings.showHeartbeatMeter) {
      const hbH = Math.round(32 * scale);
      drawHeartbeatWidget(ctx, panelX, cursorY, panelW, hbH, dynamicBpm, tpl.accentColor, scale, timeSec);
      cursorY += hbH + Math.round(8 * scale);
    }

    const panelBottom = boardY + boardSize;
    const remainingH = panelBottom - cursorY;

    // Dedicated Commentary & Puzzle Zone in empty right space!
    const hasCommentaryToShow =
      placement === 'panel' &&
      !inViralHook &&
      !inIntro &&
      !inOutro &&
      !inEndScreen &&
      !inChapterBreak &&
      commentaryBody.length > 0;

    if (hasCommentaryToShow && remainingH > 68 * scale) {
      const commH =
        settings.cleanFocusMode || remainingH < 175 * scale
          ? remainingH
          : Math.round(Math.min(128 * scale, remainingH * 0.46));
      drawDedicatedCommentaryCard(
        ctx,
        panelX,
        cursorY,
        panelW,
        commH,
        commentaryTitle,
        commentaryBody,
        commentaryStyle,
        badgeObj,
        tpl.accentColor,
        scale,
        inPuzzleFreeze || inGhostReplay ? 1 : Math.min(1, slotElapsed / 0.2),
        countdownPill
      );
      cursorY += commH + Math.round(10 * scale);
    }

    const telemetryH = panelBottom - cursorY;
    const hasEvals = activeGame.moves.some((m) => m.evalCp !== undefined || m.evalMate !== undefined);
    const shouldShowEvalGraph =
      settings.showLiveEvalGraph !== undefined
        ? settings.showLiveEvalGraph
        : tpl.layoutStyle === 'analysis' || tpl.layoutStyle === 'editorial' || tpl.layoutStyle === 'masterclass';

    if (!settings.cleanFocusMode && telemetryH > 70 * scale) {
      ctx.save();
      ctx.fillStyle = 'rgba(18, 21, 28, 0.85)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, panelX, cursorY, panelW, telemetryH, 8 * scale);
      ctx.fill();
      ctx.stroke();

      if (shouldShowEvalGraph && hasEvals) {
        drawMiniEvalGraph(
          ctx,
          panelX + 14 * scale,
          cursorY + 26 * scale,
          panelW - 28 * scale,
          telemetryH - 38 * scale,
          activeGame.moves,
          visibleMoveIndex,
          tpl.accentColor,
          scale
        );
      } else {
        drawMoveTicker(
          ctx,
          panelX + 16 * scale,
          cursorY + 26 * scale,
          panelW - 32 * scale,
          telemetryH - 36 * scale,
          activeGame.moves,
          visibleMoveIndex,
          tpl.accentColor,
          scale
        );
      }
      ctx.restore();
    } else if (settings.cleanFocusMode && !hasCommentaryToShow && telemetryH > 72 * scale) {
      ctx.save();
      ctx.fillStyle = 'rgba(16, 20, 28, 0.65)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      drawRoundedRect(ctx, panelX, cursorY, panelW, telemetryH, 8 * scale);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(156, 163, 175, 0.65)';
      ctx.font = `600 ${Math.round(13 * scale)}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(settings.tournamentName.slice(0, 36), panelX + panelW / 2, cursorY + telemetryH / 2);
      ctx.restore();
    }
  }

  // Optional Recent-Moves History Ribbon (gives widescreen/square videos a distinct broadcast trail)
  if (
    settings.showMoveHistoryRibbon &&
    !settings.cleanFocusMode &&
    !inViralHook &&
    !inIntro &&
    !inOutro &&
    !inEndScreen &&
    !inChapterBreak &&
    visibleMoveIndex >= 0
  ) {
    const ribMoves = activeGame.moves.slice(Math.max(0, visibleMoveIndex - 4), visibleMoveIndex + 1);
    if (ribMoves.length > 0 && !isVertical) {
      const ribH = Math.round(28 * scale);
      const ribY = boardY + boardSize + effFramePad + Math.round(12 * scale);
      if (ribY + ribH < height - 10 * scale) {
        const ribText = ribMoves
          .map((m) => `${m.moveNumber}${m.color === 'w' ? '.' : '..'}${m.san}`)
          .join('   ·   ');
        ctx.save();
        ctx.fillStyle = 'rgba(14, 17, 24, 0.86)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.lineWidth = 1;
        drawRoundedRect(ctx, boardX, ribY, boardSize, ribH, ribH / 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = `600 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#E5E7EB';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ribText, boardX + boardSize / 2, ribY + ribH / 2 + 0.5);
        ctx.restore();
      }
    }
  }

  // 9. Retention Progress Bar & Climax Milestone Markers along bottom
  const retentionStyle = settings.retentionBarStyle ?? 'markers';
  if (!settings.cleanFocusMode && retentionStyle !== 'off') {
    ctx.save();
    const prog = Math.min(1, Math.max(0, timeSec / timeline.totalDuration));
    const barH = retentionStyle === 'markers' ? Math.round(6 * scale) : Math.round(4 * scale);
    const barY = height - barH;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(0, barY, width, barH);

    if (retentionStyle === 'markers') {
      const grad = ctx.createLinearGradient(0, 0, Math.max(1, width * prog), 0);
      grad.addColorStop(0, tpl.accentColor);
      grad.addColorStop(1, '#FDE68A');
      ctx.fillStyle = grad;
      ctx.fillRect(0, barY, width * prog, barH);

      // Draw glowing milestone markers for brilliant, blunder, checkmate, and chapters
      for (const sl of timeline.moveSlots) {
        const mv = timeline.chapters[sl.chapterIndex]?.game.moves[sl.plyIndex];
        if (!mv) continue;
        const isMarker =
          mv.isCheckmate ||
          mv.classification === 'brilliant' ||
          mv.classification === 'blunder' ||
          Boolean(mv.analysis?.isSacrifice);
        if (!isMarker) continue;
        const mxPos = Math.round((sl.moveBeginSec / timeline.totalDuration) * width);
        const passed = timeSec >= sl.moveBeginSec;
        const dotColor = mv.isCheckmate
          ? '#FACC15'
          : mv.classification === 'blunder'
          ? '#F87171'
          : '#22D3EE';
        ctx.fillStyle = dotColor;
        ctx.globalAlpha = passed ? 1 : 0.65;
        ctx.beginPath();
        ctx.arc(mxPos, barY + barH / 2, Math.max(2.5, barH * 0.72), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const tr of timeline.chapterTransitions) {
        const txPos = Math.round((tr.startSec / timeline.totalDuration) * width);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(txPos - 1, barY - Math.round(2 * scale), 2, barH + Math.round(2 * scale));
      }
      for (const sc of timeline.standingsCards) {
        const sxPos = Math.round((sc.startSec / timeline.totalDuration) * width);
        ctx.fillStyle = '#FDE68A';
        ctx.fillRect(sxPos - 1, barY - Math.round(2 * scale), 2, barH + Math.round(2 * scale));
      }
    } else {
      ctx.fillStyle = tpl.accentColor;
      ctx.fillRect(0, barY, width * prog, barH);
    }
    ctx.restore();
  }

  // 10A. Viral 3-Second Hook Slate
  if (inViralHook) {
    renderViralHookSlate(
      ctx,
      width,
      height,
      timeSec,
      timeline.hookEnd,
      settings.viralHookText || '',
      timeline.chapters.length,
      tpl.accentColor,
      scale
    );
  }

  // 10B. Intro Overlay Slate (4 distinct intro layouts + synced AI intro narration card)
  if (inIntro && timeline.introEnd > timeline.hookEnd) {
    const introSpan = timeline.introEnd - timeline.hookEnd;
    const introLocal = timeSec - timeline.hookEnd;
    const introAlpha =
      introLocal < 0.35
        ? introLocal / 0.35
        : introLocal > introSpan - 0.45
        ? (introSpan - introLocal) / 0.45
        : 1;
    const activeIntroStyle = settings.introStyle ?? tpl.introStyle ?? 'classic';
    const introWhite = settings.guessTheEloMode ? 'White (???)' : `${rawWhiteName} (${rawWhiteRating})`;
    const introBlack = settings.guessTheEloMode ? 'Black (???)' : `${rawBlackName} (${rawBlackRating})`;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, introAlpha));
    ctx.fillStyle = activeIntroStyle === 'minimal_card' ? 'rgba(8, 10, 15, 0.78)' : 'rgba(8, 10, 15, 0.88)';
    ctx.fillRect(0, 0, width, height);

    if (activeIntroStyle === 'vs_poster') {
      // High-CTR Versus Poster with glowing side banners & center VS badge
      const panelW = Math.min(width * 0.88, 760 * scale);
      const panelH = Math.round(280 * scale);
      const px = (width - panelW) / 2;
      const py = height * 0.22;

      ctx.fillStyle = 'rgba(15, 19, 28, 0.94)';
      ctx.strokeStyle = tpl.accentColor;
      ctx.lineWidth = Math.max(1.8, 2.2 * scale);
      drawRoundedRect(ctx, px, py, panelW, panelH, 16 * scale);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = tpl.accentColor;
      ctx.font = `700 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(settings.tournamentName.toUpperCase().slice(0, 42), width / 2, py + Math.round(32 * scale));

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${Math.round((isVertical ? 28 : 34) * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
      ctx.fillText(settings.videoTitle.slice(0, 32), width / 2, py + Math.round(74 * scale));

      const r = Math.round(34 * scale);
      const avY = py + Math.round(154 * scale);
      const leftCx = width / 2 - panelW * 0.25;
      const rightCx = width / 2 + panelW * 0.25;
      const drawVsAv = (img: HTMLImageElement | null, cx: number, isW: boolean) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, avY, r, 0, Math.PI * 2);
        ctx.fillStyle = isW ? '#F3F4F6' : '#1F2937';
        ctx.fill();
        ctx.clip();
        if (img) ctx.drawImage(img, cx - r, avY - r, r * 2, r * 2);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(cx, avY, r, 0, Math.PI * 2);
        ctx.strokeStyle = isW ? '#FFFFFF' : tpl.accentColor;
        ctx.lineWidth = 2.5 * scale;
        ctx.stroke();
      };
      drawVsAv(assets.whiteAvatar, leftCx, true);
      drawVsAv(assets.blackAvatar, rightCx, false);

      ctx.fillStyle = tpl.accentColor;
      ctx.font = `900 ${Math.round(28 * scale)}px "Outfit", sans-serif`;
      ctx.fillText('VS', width / 2, avY + Math.round(8 * scale));

      ctx.fillStyle = '#F3F4F6';
      ctx.font = `700 ${Math.round(14.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(introWhite.slice(0, 22), leftCx, avY + Math.round(56 * scale));
      ctx.fillText(introBlack.slice(0, 22), rightCx, avY + Math.round(56 * scale));

      ctx.fillStyle = 'rgba(209, 213, 219, 0.8)';
      ctx.font = `500 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${activeGame.eco} · ${activeGame.openingName}`.slice(0, 54), width / 2, py + panelH - Math.round(24 * scale));
    } else if (activeIntroStyle === 'minimal_card') {
      const cardW = Math.min(width * 0.84, 640 * scale);
      const cardH = Math.round(210 * scale);
      const cx = (width - cardW) / 2;
      const cy = height * 0.28;
      ctx.fillStyle = 'rgba(17, 21, 29, 0.94)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.2 * scale;
      drawRoundedRect(ctx, cx, cy, cardW, cardH, 12 * scale);
      ctx.fill();
      ctx.stroke();

      // Accent top bar
      ctx.fillStyle = tpl.accentColor;
      drawRoundedRect(ctx, cx + 24 * scale, cy, cardW - 48 * scale, 4 * scale, 2 * scale);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = tpl.accentColor;
      ctx.font = `600 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(settings.tournamentName.slice(0, 44), width / 2, cy + Math.round(38 * scale));

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round((isVertical ? 28 : 34) * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
      ctx.fillText(settings.videoTitle.slice(0, 32), width / 2, cy + Math.round(88 * scale));

      ctx.fillStyle = '#D1D5DB';
      ctx.font = `600 ${Math.round(16 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${introWhite}  —  ${introBlack}`.slice(0, 48), width / 2, cy + Math.round(138 * scale));

      ctx.fillStyle = '#9CA3AF';
      ctx.font = `500 ${Math.round(12.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${activeGame.eco} · ${activeGame.openingName}`.slice(0, 52), width / 2, cy + Math.round(174 * scale));
    } else if (activeIntroStyle === 'breaking_news') {
      const pillW = Math.round(240 * scale);
      const pillH = Math.round(32 * scale);
      ctx.fillStyle = '#EF4444';
      drawRoundedRect(ctx, (width - pillW) / 2, height * 0.24, pillW, pillH, pillH / 2);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(isMultiGame ? `CHESS MARATHON · ${timeline.chapters.length} GAMES` : 'FEATURED CHESS MATCH', width / 2, height * 0.24 + Math.round(20 * scale));

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${Math.round((isVertical ? 32 : 42) * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
      ctx.fillText(settings.videoTitle.slice(0, 30), width / 2, height * 0.37);

      ctx.fillStyle = tpl.accentColor;
      ctx.font = `700 ${Math.round(20 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${introWhite}  vs  ${introBlack}`.slice(0, 48), width / 2, height * 0.46);

      ctx.fillStyle = '#D1D5DB';
      ctx.font = `500 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${activeGame.eco} · ${activeGame.openingName}`.slice(0, 52), width / 2, height * 0.53);
    } else {
      // Classic intro slate
      ctx.textAlign = 'center';
      ctx.fillStyle = tpl.accentColor;
      ctx.font = `600 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        isMultiGame
          ? `${settings.tournamentName.toUpperCase()} · ${timeline.chapters.length} GAMES`
          : settings.tournamentName.toUpperCase(),
        width / 2,
        height * 0.28
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(40 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
      ctx.fillText(settings.videoTitle.slice(0, 34), width / 2, height * 0.37);

      if (!settings.guessTheEloMode && (assets.whiteAvatar || assets.blackAvatar)) {
        const r = Math.round(30 * scale);
        const yAv = height * 0.49;
        const drawIntroAv = (img: HTMLImageElement | null, cx: number, isW: boolean) => {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, yAv, r, 0, Math.PI * 2);
          ctx.fillStyle = isW ? '#F3F4F6' : '#1F2937';
          ctx.fill();
          ctx.clip();
          if (img) ctx.drawImage(img, cx - r, yAv - r, r * 2, r * 2);
          ctx.restore();
          ctx.beginPath();
          ctx.arc(cx, yAv, r, 0, Math.PI * 2);
          ctx.strokeStyle = tpl.accentColor;
          ctx.lineWidth = 2 * scale;
          ctx.stroke();
        };
        drawIntroAv(assets.whiteAvatar, width / 2 - 170 * scale, true);
        drawIntroAv(assets.blackAvatar, width / 2 + 170 * scale, false);
      }

      ctx.fillStyle = '#D1D5DB';
      ctx.font = `600 ${Math.round(20 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(
        isMultiGame
          ? `Game 1 / ${timeline.chapters.length}: ${introWhite}  vs  ${introBlack}`
          : `${introWhite}  vs  ${introBlack}`,
        width / 2,
        height * (!settings.guessTheEloMode && (assets.whiteAvatar || assets.blackAvatar) ? 0.59 : 0.49)
      );

      ctx.fillStyle = 'rgba(212, 168, 83, 0.9)';
      ctx.font = `500 ${Math.round(15 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(
        `${activeGame.eco} · ${activeGame.openingName}`,
        width / 2,
        height * (!settings.guessTheEloMode && (assets.whiteAvatar || assets.blackAvatar) ? 0.65 : 0.56)
      );
    }
    ctx.restore();

    if (activeStoryAnchor?.phase === 'intro' && activeStoryAnchor.text.trim()) {
      const capW = Math.min(width * 0.88, 660 * scale);
      const capH = Math.round(112 * scale);
      const capX = (width - capW) / 2;
      const capY = height - capH - Math.round(32 * scale);
      drawDedicatedCommentaryCard(
        ctx,
        capX,
        capY,
        capW,
        capH,
        activeStoryAnchor.title.trim() || 'INTRO',
        activeStoryAnchor.text.trim(),
        commentaryStyle,
        null,
        tpl.accentColor,
        scale,
        Math.max(0, Math.min(1, introAlpha))
      );
    }
  }

  // 10C. Multi-Game Chapter Transition Slate
  if (activeTransition) {
    renderChapterTransitionSlate(
      ctx,
      width,
      height,
      activeTransition,
      timeSec,
      Boolean(settings.guessTheEloMode),
      tpl.accentColor,
      scale
    );
  }

  // 10D. Post-Game Result & Live Tournament Standings Card
  if (activeStandingsCard) {
    renderPostGameStandingsCard(
      ctx,
      width,
      height,
      activeStandingsCard,
      settings,
      timeSec,
      tpl.accentColor,
      scale,
      activeStoryAnchor?.phase === 'standings' ? activeStoryAnchor.text : undefined
    );
  }

  // 11. Outro Result Card (with Guess-the-Elo Reveal + Series Score + YouTube Subscribe CTA)
  if (inOutro && timeline.outroCardEnd > timeline.movesEnd) {
    const outroElapsed = timeSec - timeline.movesEnd;
    const fadeIn = Math.min(1, outroElapsed / 0.45);
    const hasAnalyzed =
      settings.showOutroSummary !== false && activeGame.moves.some((m) => Boolean(m.analysis));
    const summary = hasAnalyzed ? computeGameAnalysisSummary(activeGame) : null;
    const showSubCta = settings.youtubeSubscribePrompt !== false;

    ctx.save();
    ctx.globalAlpha = fadeIn;
    const cardW = Math.min(width * 0.86, 610 * scale);
    const cardH = Math.round(
      ((summary || settings.guessTheEloMode ? 174 : 130) + (showSubCta ? 38 : 0)) * scale
    );
    const cx = (width - cardW) / 2;
    const cy = height - cardH - Math.round(34 * scale);

    if (activeStoryAnchor?.phase === 'outro' && activeStoryAnchor.text.trim()) {
      const capH = Math.round(108 * scale);
      const capY = Math.max(Math.round(18 * scale), cy - capH - Math.round(14 * scale));
      drawDedicatedCommentaryCard(
        ctx,
        cx,
        capY,
        cardW,
        capH,
        activeStoryAnchor.title.trim() || 'OUTRO',
        activeStoryAnchor.text.trim(),
        commentaryStyle,
        null,
        tpl.accentColor,
        scale,
        fadeIn
      );
    }

    ctx.fillStyle = 'rgba(11, 13, 17, 0.94)';
    ctx.strokeStyle = tpl.accentColor;
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 12 * scale);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = tpl.accentColor;
    ctx.font = `800 ${Math.round(24 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
    let multiOutroLabel = `Tournament Complete · ${timeline.chapters.length} Games`;
    if (isMultiGame && timeline.finalStandings.length === 2) {
      const [p1, p2] = timeline.finalStandings;
      multiOutroLabel = `${p1.name.split(',')[0].slice(0, 14)} ${formatTournamentPoints(p1.points)} – ${formatTournamentPoints(p2.points)} ${p2.name.split(',')[0].slice(0, 14)}`;
    } else if (isMultiGame && timeline.finalStandings.length > 0) {
      const champ = timeline.finalStandings[0];
      multiOutroLabel = `🏆 ${champ.name.slice(0, 20)} Leads (${formatTournamentPoints(champ.points)} pts)`;
    }
    const resultLabel = isMultiGame
      ? multiOutroLabel
      : activeGame.result === '1-0'
      ? `${rawWhiteName} Wins (1–0)`
      : activeGame.result === '0-1'
      ? `${rawBlackName} Wins (0–1)`
      : activeGame.result === '1/2-1/2'
      ? 'Draw (½–½)'
      : 'Game Complete';
    ctx.fillText(resultLabel, width / 2, cy + Math.round(44 * scale));

    if (settings.guessTheEloMode) {
      ctx.fillStyle = '#FDE68A';
      ctx.font = `800 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `ELO REVEALED: ${rawWhiteName} (${rawWhiteRating}) vs ${rawBlackName} (${rawBlackRating})`,
        width / 2,
        cy + Math.round(86 * scale)
      );
      if (summary) {
        ctx.fillStyle = '#9CA3AF';
        ctx.font = `500 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `Accuracy: ${summary.white.accuracy}% vs ${summary.black.accuracy}% · ${timeline.moveSlots.length} Plies`,
          width / 2,
          cy + Math.round(126 * scale)
        );
      }
    } else if (summary) {
      ctx.fillStyle = '#E5E7EB';
      ctx.font = `700 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `Accuracy: ${summary.white.accuracy}%  vs  ${summary.black.accuracy}%`,
        width / 2,
        cy + Math.round(88 * scale)
      );
      const totalBr = summary.white.brilliant + summary.black.brilliant;
      const totalBl = summary.white.blunder + summary.black.blunder;
      ctx.fillStyle = '#9CA3AF';
      ctx.font = `500 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `!! Brilliant: ${totalBr}  ·  ?? Blunders: ${totalBl}  ·  ${
          isMultiGame ? `${timeline.chapters.length} Games · ` : ''
        }${timeline.moveSlots.length} Plies`,
        width / 2,
        cy + Math.round(124 * scale)
      );
    } else {
      ctx.fillStyle = '#9CA3AF';
      ctx.font = `500 ${Math.round(14 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(
        `${settings.channelWatermark || 'SilentMate Studio'} · ${
          isMultiGame ? `${timeline.chapters.length} Games · ` : ''
        }${timeline.moveSlots.length} Plies`,
        width / 2,
        cy + Math.round(88 * scale)
      );
    }

    if (showSubCta) {
      const subText = (
        settings.youtubeSubscribeText?.trim() || 'SUBSCRIBE FOR MORE CHESS MASTERCLASSES'
      ).slice(0, 48);
      const pillW = Math.min(cardW - 36 * scale, Math.round(420 * scale));
      const pillH = Math.round(30 * scale);
      const px = (width - pillW) / 2;
      const py = cy + cardH - pillH - Math.round(14 * scale);
      const pulse = 0.96 + 0.04 * Math.sin(outroElapsed * 5.2);
      ctx.save();
      ctx.translate(width / 2, py + pillH / 2);
      ctx.scale(pulse, pulse);
      ctx.translate(-width / 2, -(py + pillH / 2));
      ctx.fillStyle = '#DC2626';
      drawRoundedRect(ctx, px, py, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.direction = hasArabicChars(subText) ? 'rtl' : 'ltr';
      ctx.font = `800 ${Math.round(11.5 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`▶  ${subText}`, width / 2, py + pillH / 2 + 0.5);
      ctx.restore();
    }
    ctx.restore();
  }

  // 11B. Dedicated YouTube End Screen Slate (2 Watch-Next Video Slots + Subscribe Avatar + Match Highlights)
  if (inEndScreen && timeline.endScreenStartSec !== undefined) {
    renderYoutubeEndScreenSlate(
      ctx,
      width,
      height,
      timeSec,
      timeline.endScreenStartSec,
      activeGame,
      settings,
      assets.logoImage,
      tpl.accentColor,
      scale
    );
  }

  // 12. Burn-in Kinetic Word-by-Word Subtitles (synced across audio story segments or custom captions)
  if (settings.burnInCaptionsEnabled && !inViralHook && !inEndScreen && !inChapterBreak) {
    let kineticText = '';
    let kineticProgress = 0.5;

    if (activeStoryAnchor && activeStoryAnchor.text.trim()) {
      kineticText = activeStoryAnchor.text.trim();
      const spokenSpan = Math.max(
        0.5,
        activeStoryAnchor.audioDurationSec || activeStoryAnchor.endSec - activeStoryAnchor.startSec
      );
      kineticProgress = Math.max(
        0,
        Math.min(1, (timeSec - activeStoryAnchor.startSec) / spokenSpan)
      );
    } else if (activeAnn?.caption?.trim() && visibleMove && activeSlot) {
      kineticText = activeAnn.caption.trim();
      const span = Math.max(0.4, activeSlot.endSec - activeSlot.startSec);
      kineticProgress = Math.max(0, Math.min(1, (timeSec - activeSlot.startSec) / span));
    } else if (
      settings.burnInCaptionSource === 'include_engine' &&
      visibleMove?.analysis &&
      activeSlot
    ) {
      kineticText = (
        visibleMove.analysis.tacticalIdeaEn ||
        visibleMove.analysis.explanationEn ||
        ''
      ).trim();
      const span = Math.max(0.4, activeSlot.endSec - activeSlot.startSec);
      kineticProgress = Math.max(0, Math.min(1, (timeSec - activeSlot.startSec) / span));
    }

    if (kineticText) {
      drawBurnInKineticSubtitle(
        ctx,
        width,
        height,
        kineticText,
        kineticProgress,
        settings.burnInCaptionStyle || 'karaoke_gold',
        settings.burnInCaptionPosition || 'bottom',
        settings.burnInCaptionSize || 'md',
        tpl.accentColor,
        scale
      );
    }
  }

  // Custom Transparent Logo (floating smoothly across the entire video frame or pinned)
  if (!inViralHook && !inChapterBreak && !inEndScreen) {
    drawCustomLogo(
      ctx,
      settings,
      assets.logoImage,
      renderBoardX,
      renderBoardY,
      boardSize,
      width,
      height,
      timeSec,
      scale
    );
  }
}

const CAPTURED_UNICODE: Record<MaterialSymbol, string> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

function drawPlayerCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  name: string,
  rating: string,
  isWhite: boolean,
  scale: number,
  accent: string,
  avatar?: HTMLImageElement | null,
  clockText?: string,
  captured?: MaterialSymbol[],
  matAdv?: number
) {
  ctx.save();
  ctx.fillStyle = 'rgba(18, 21, 28, 0.88)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, x, y, w, h, 8 * scale);
  ctx.fill();
  ctx.stroke();

  const avSize = Math.round(Math.min(h - 14 * scale, 32 * scale));
  const avX = x + Math.round(12 * scale);
  const avY = y + (h - avSize) / 2;

  if (avatar) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatar, avX, avY, avSize, avSize);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
    ctx.strokeStyle = isWhite ? '#F3F4F6' : accent;
    ctx.lineWidth = Math.max(1.2, 1.5 * scale);
    ctx.stroke();
  } else {
    ctx.fillStyle = isWhite ? '#F3F4F6' : '#1F2937';
    ctx.strokeStyle = isWhite ? '#FFFFFF' : '#6B7280';
    drawRoundedRect(ctx, avX, avY, avSize, avSize, 6 * scale);
    ctx.fill();
    ctx.stroke();
  }

  const textStartX = avX + avSize + Math.round(11 * scale);
  const hasMaterialLine = Boolean((captured && captured.length > 0) || (matAdv && matAdv > 0));

  ctx.fillStyle = '#F9FAFB';
  ctx.font = `600 ${Math.round(14.5 * scale)}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const nameY = hasMaterialLine ? y + h * 0.36 : y + h * 0.5;
  ctx.fillText(name.slice(0, 20), textStartX, nameY);

  if (hasMaterialLine) {
    const capStr = (captured || [])
      .slice(0, 8)
      .map((c) => CAPTURED_UNICODE[c])
      .join('');
    const advStr = matAdv && matAdv > 0 ? ` +${matAdv}` : '';
    ctx.fillStyle = '#9CA3AF';
    ctx.font = `600 ${Math.round(11 * scale)}px "JetBrains Mono", sans-serif`;
    ctx.fillText(`${capStr}${advStr}`, textStartX, y + h * 0.72);
  }

  // Right side: Rating + optional Clock badge
  if (clockText) {
    const clkW = Math.round(62 * scale);
    const clkH = Math.round(22 * scale);
    const clkX = x + w - clkW - Math.round(12 * scale);
    const clkY = y + (h - clkH) / 2;
    ctx.fillStyle = 'rgba(11, 13, 17, 0.9)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    drawRoundedRect(ctx, clkX, clkY, clkW, clkH, 5 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F3F4F6';
    ctx.font = `700 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(clockText, clkX + clkW / 2, clkY + clkH / 2 + 0.5);

    ctx.fillStyle = accent;
    ctx.font = `600 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(rating, clkX - Math.round(8 * scale), y + h * 0.5);
  } else {
    ctx.fillStyle = accent;
    ctx.font = `600 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(rating, x + w - Math.round(14 * scale), y + h * 0.5);
  }
  ctx.restore();
}

function drawMoveBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  move: GameMove | null,
  overrideBadge: MoveClassification | undefined,
  totalPlies: number,
  scale: number,
  accent: string
) {
  ctx.save();
  ctx.fillStyle = 'rgba(24, 28, 38, 0.92)';
  ctx.strokeStyle = 'rgba(212, 168, 83, 0.32)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, x, y, w, h, 8 * scale);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (!move) {
    ctx.fillStyle = '#9CA3AF';
    ctx.font = `500 ${Math.round(14 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('Starting Position', x + 16 * scale, y + h / 2);
  } else {
    const moveLabel = `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(20 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(moveLabel, x + 16 * scale, y + h / 2);

    const badge = getClassificationBadge(overrideBadge);
    if (badge) {
      ctx.fillStyle = badge.color;
      ctx.font = `700 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(badge.label, x + w - 14 * scale, y + h / 2 - 9 * scale);
    }

    ctx.fillStyle = accent;
    ctx.font = `500 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(`Ply ${move.ply}/${totalPlies}`, x + w - 14 * scale, y + h / 2 + (badge ? 10 * scale : 0));
  }
  ctx.restore();
}

function drawWinPercentMeter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  whitePct: number,
  evalCp: number | undefined,
  evalMate: number | undefined,
  scale: number,
  accent: string
) {
  const clampedW = Math.max(2, Math.min(98, whitePct));
  const blackPct = 100 - clampedW;
  ctx.save();
  ctx.fillStyle = '#141822';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, x + 1, y + 1, w - 2, h - 2, (h - 2) / 2);
  ctx.clip();
  const splitX = x + ((w - 2) * clampedW) / 100;
  ctx.fillStyle = '#F3F4F6';
  ctx.fillRect(x, y, splitX - x, h);
  ctx.fillStyle = '#1E2433';
  ctx.fillRect(splitX, y, x + w - splitX, h);
  ctx.restore();

  ctx.font = `800 ${Math.round(10.5 * scale)}px "JetBrains Mono", monospace`;
  ctx.textBaseline = 'middle';
  const midY = y + h / 2 + 0.5;

  if (clampedW >= 18) {
    ctx.fillStyle = '#0B0D11';
    ctx.textAlign = 'left';
    ctx.fillText(`W ${Math.round(clampedW)}%`, x + Math.round(10 * scale), midY);
  }
  if (blackPct >= 18) {
    ctx.fillStyle = '#F3F4F6';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(blackPct)}% B`, x + w - Math.round(10 * scale), midY);
  }

  const evalStr = formatEval(evalCp, evalMate);
  const pillW = Math.round(52 * scale);
  const pillH = h - 4;
  const px = x + w / 2 - pillW / 2;
  ctx.fillStyle = '#0B0D11';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.1;
  drawRoundedRect(ctx, px, y + 2, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.fillText(evalStr, x + w / 2, midY);
  ctx.restore();
}

function drawMiniEvalGraph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  moves: GameMove[],
  activeIndex: number,
  accent: string,
  scale: number
) {
  ctx.save();
  ctx.fillStyle = '#9CA3AF';
  ctx.font = `600 ${Math.round(10.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('Live Advantage Curve', x, y - 6 * scale);

  const curMove = activeIndex >= 0 ? moves[activeIndex] : undefined;
  const curEvalStr = curMove ? formatEval(curMove.evalCp, curMove.evalMate) : '0.0';
  ctx.fillStyle = accent;
  ctx.font = `700 ${Math.round(10.5 * scale)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'right';
  ctx.fillText(curEvalStr, x + w, y - 6 * scale);

  const midY = y + h / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, midY);
  ctx.lineTo(x + w, midY);
  ctx.stroke();

  if (moves.length > 0 && activeIndex >= 0) {
    let lastPx = x;
    let lastPy = midY;
    ctx.beginPath();
    ctx.moveTo(x, midY);
    for (let i = 0; i <= activeIndex; i++) {
      const m = moves[i];
      const pct = evalToWhitePercent(m.evalCp, m.evalMate);
      const px = x + ((i + 1) / Math.max(1, moves.length)) * w;
      const py = y + h - (pct / 100) * h;
      ctx.lineTo(px, py);
      lastPx = px;
      lastPy = py;
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2 * scale;
    ctx.stroke();

    // Soft shaded area under curve to baseline
    ctx.lineTo(lastPx, midY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(212, 168, 83, 0.16)';
    ctx.fill();

    // Glowing playhead cursor dot
    ctx.beginPath();
    ctx.arc(lastPx, lastPy, Math.max(3, 3.8 * scale), 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8 * scale;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = accent;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBurnInKineticSubtitle(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  progress: number,
  style: 'karaoke_gold' | 'pop_box' | 'minimal_sub',
  position: 'bottom' | 'top' | 'middle',
  size: 'sm' | 'md' | 'lg',
  accent: string,
  scale: number
) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const isRtl = hasArabicChars(text);
  const sizeBase = size === 'lg' ? 23 : size === 'sm' ? 16 : 19;
  const fontSize = Math.round(sizeBase * scale);
  const maxWidth = width * 0.86;

  // Show a rolling window of up to 14 words around active word so subtitles never cover half the screen
  const activeWordGlobalIdx = Math.min(
    words.length - 1,
    Math.max(0, Math.floor(Math.max(0, Math.min(0.999, progress)) * words.length))
  );
  const windowSize = 14;
  const winStart = Math.floor(activeWordGlobalIdx / windowSize) * windowSize;
  const visibleWords = words.slice(winStart, winStart + windowSize);
  const localActiveIdx = activeWordGlobalIdx - winStart;

  ctx.save();
  ctx.font = `800 ${fontSize}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
  ctx.textBaseline = 'middle';

  // Wrap visibleWords into up to 2 balanced lines
  const lines: Array<{ words: Array<{ text: string; active: boolean; past: boolean; w: number }> }> = [
    { words: [] },
  ];
  const spaceW = ctx.measureText(' ').width * 1.15;
  let curLineW = 0;

  for (let i = 0; i < visibleWords.length; i++) {
    const wordText = visibleWords[i];
    const wordW = ctx.measureText(wordText).width;
    const item = {
      text: wordText,
      active: i === localActiveIdx,
      past: i < localActiveIdx,
      w: wordW,
    };
    const currentLine = lines[lines.length - 1];
    if (currentLine.words.length > 0 && curLineW + spaceW + wordW > maxWidth && lines.length < 2) {
      lines.push({ words: [item] });
      curLineW = wordW;
    } else {
      curLineW += (currentLine.words.length > 0 ? spaceW : 0) + wordW;
      currentLine.words.push(item);
    }
  }

  const lineH = fontSize * 1.38;
  const padX = Math.round(20 * scale);
  const padY = Math.round(11 * scale);
  const lineWidths = lines.map(
    (ln) => ln.words.reduce((acc, wd) => acc + wd.w, 0) + Math.max(0, ln.words.length - 1) * spaceW
  );
  const widestLine = Math.max(...lineWidths, 80 * scale);
  const boxW = Math.min(width * 0.92, widestLine + padX * 2);
  const boxH = lines.length * lineH + padY * 1.6;
  const bx = (width - boxW) / 2;
  const by =
    position === 'top'
      ? Math.round(48 * scale)
      : position === 'middle'
      ? Math.round(height * 0.48 - boxH / 2)
      : height - boxH - Math.round(28 * scale);

  if (style !== 'minimal_sub') {
    ctx.fillStyle = style === 'pop_box' ? 'rgba(11, 13, 17, 0.90)' : 'rgba(8, 10, 15, 0.78)';
    ctx.strokeStyle = style === 'pop_box' ? accent : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = style === 'pop_box' ? Math.max(1.8, 2 * scale) : 1;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 16 * scale;
    drawRoundedRect(ctx, bx, by, boxW, boxH, 12 * scale);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.stroke();
  }

  ctx.direction = isRtl ? 'rtl' : 'ltr';
  const startCenterY = by + boxH / 2 - ((lines.length - 1) * lineH) / 2;

  lines.forEach((ln, lIdx) => {
    const lw = lineWidths[lIdx];
    const lineY = startCenterY + lIdx * lineH;
    // Place words sequentially in reading order (RTL starts on right, LTR starts on left)
    let cursor = isRtl ? width / 2 + lw / 2 : width / 2 - lw / 2;

    for (const wd of ln.words) {
      const wordCenterX = isRtl ? cursor - wd.w / 2 : cursor + wd.w / 2;
      if (wd.active && style === 'pop_box') {
        ctx.fillStyle = accent;
        drawRoundedRect(
          ctx,
          wordCenterX - wd.w / 2 - 5 * scale,
          lineY - fontSize * 0.62,
          wd.w + 10 * scale,
          fontSize * 1.24,
          6 * scale
        );
        ctx.fill();
      }
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
      ctx.shadowBlur = style === 'minimal_sub' ? 10 * scale : 4 * scale;
      ctx.fillStyle = wd.active
        ? style === 'pop_box'
          ? '#0B0D11'
          : '#FACC15'
        : wd.past
        ? '#FFFFFF'
        : 'rgba(243, 244, 246, 0.72)';
      ctx.fillText(wd.text, wordCenterX, lineY);
      cursor = isRtl ? cursor - wd.w - spaceW : cursor + wd.w + spaceW;
    }
  });
  ctx.restore();
}

function renderYoutubeEndScreenSlate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  startSec: number,
  game: ParsedGame,
  settings: VideoSettings,
  logoImage: HTMLImageElement | null,
  accent: string,
  scale: number
) {
  const elapsed = Math.max(0, timeSec - startSec);
  const fade = Math.min(1, elapsed / 0.4);
  const isVertical = settings.aspectRatio === '9:16';
  const summary = game.moves.some((m) => Boolean(m.analysis))
    ? computeGameAnalysisSummary(game)
    : null;

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = 'rgba(7, 9, 14, 0.94)';
  ctx.fillRect(0, 0, width, height);

  // Header Match Highlights Strip
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = `800 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText('MATCH RECAP & NEXT EPISODE', width / 2, Math.round(44 * scale));

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round((isVertical ? 24 : 30) * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
  ctx.fillText(settings.videoTitle.slice(0, 34), width / 2, Math.round(78 * scale));

  if (summary) {
    const bestTxt = summary.bestMoveOfGame
      ? `!! Best Move: ${summary.bestMoveOfGame.moveNumber}${summary.bestMoveOfGame.color === 'w' ? '.' : '..'}${summary.bestMoveOfGame.san}`
      : `Accuracy: ${summary.white.accuracy}% vs ${summary.black.accuracy}%`;
    const blTxt = summary.biggestMistake
      ? `?? Turning Point: ${summary.biggestMistake.moveNumber}${summary.biggestMistake.color === 'w' ? '.' : '..'}${summary.biggestMistake.san}`
      : `Result: ${game.result}`;
    ctx.fillStyle = '#E5E7EB';
    ctx.font = `600 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(`${bestTxt}   ·   ${blTxt}`, width / 2, Math.round(112 * scale));
  }

  // Two 16:9 YouTube End Screen "Watch Next" Video Cards
  const leftLabel = (settings.endScreenLeftLabel?.trim() || 'NEXT BRILLIANT GAME').slice(0, 32);
  const rightLabel = (settings.endScreenRightLabel?.trim() || 'BEST CHESS TRAPS').slice(0, 32);
  const boxW = isVertical ? width * 0.78 : width * 0.34;
  const boxH = Math.round((boxW * 9) / 16);

  const drawVideoSlot = (bx: number, by: number, titleText: string, tag: string) => {
    ctx.save();
    ctx.fillStyle = 'rgba(18, 22, 32, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.setLineDash([8 * scale, 6 * scale]);
    drawRoundedRect(ctx, bx, by, boxW, boxH, 12 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Play circle inside placeholder frame
    const pr = Math.round(22 * scale);
    const pcx = bx + boxW / 2;
    const pcy = by + boxH * 0.44;
    ctx.fillStyle = 'rgba(212, 168, 83, 0.2)';
    ctx.beginPath();
    ctx.arc(pcx, pcy, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(pcx - 6 * scale, pcy - 9 * scale);
    ctx.lineTo(pcx + 10 * scale, pcy);
    ctx.lineTo(pcx - 6 * scale, pcy + 9 * scale);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#9CA3AF';
    ctx.font = `700 ${Math.round(10 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(tag, pcx, by + Math.round(20 * scale));

    ctx.fillStyle = '#F9FAFB';
    ctx.direction = hasArabicChars(titleText) ? 'rtl' : 'ltr';
    ctx.font = `700 ${Math.round(13.5 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
    ctx.fillText(titleText, pcx, by + boxH - Math.round(22 * scale));
    ctx.restore();
  };

  if (isVertical) {
    const startY = Math.round(height * 0.2);
    drawVideoSlot((width - boxW) / 2, startY, leftLabel, 'WATCH NEXT #1');
    drawVideoSlot((width - boxW) / 2, startY + boxH + Math.round(22 * scale), rightLabel, 'WATCH NEXT #2');
  } else {
    const ySlot = Math.round(height * 0.28);
    drawVideoSlot(width * 0.08, ySlot, leftLabel, 'WATCH NEXT');
    drawVideoSlot(width - width * 0.08 - boxW, ySlot, rightLabel, 'PLAYLIST');
  }

  // Center / Bottom Channel Avatar + Subscribe Circle Placeholder
  const subCircleY = isVertical ? height - Math.round(150 * scale) : height - Math.round(120 * scale);
  const avR = Math.round(36 * scale);
  const logoSrc = logoImage ? prepareTransparentLogoSource(logoImage) : null;

  ctx.save();
  ctx.beginPath();
  ctx.arc(width / 2, subCircleY, avR, 0, Math.PI * 2);
  ctx.fillStyle = '#12151C';
  ctx.fill();
  ctx.clip();
  if (logoSrc) {
    ctx.drawImage(logoSrc, width / 2 - avR * 0.78, subCircleY - avR * 0.78, avR * 1.56, avR * 1.56);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(width / 2, subCircleY, avR, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4 * scale;
  ctx.stroke();

  const subText = (
    settings.youtubeSubscribeText?.trim() || settings.channelWatermark?.trim() || 'SUBSCRIBE NOW'
  ).slice(0, 36);
  const pillW = Math.min(width * 0.72, Math.round(260 * scale));
  const pillH = Math.round(30 * scale);
  const px = (width - pillW) / 2;
  const py = subCircleY + avR + Math.round(14 * scale);
  const pulse = 0.96 + 0.04 * Math.sin(elapsed * 5.2);

  ctx.save();
  ctx.translate(width / 2, py + pillH / 2);
  ctx.scale(pulse, pulse);
  ctx.translate(-width / 2, -(py + pillH / 2));
  ctx.fillStyle = '#DC2626';
  drawRoundedRect(ctx, px, py, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.direction = hasArabicChars(subText) ? 'rtl' : 'ltr';
  ctx.font = `800 ${Math.round(12 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`▶  ${subText}`, width / 2, py + pillH / 2 + 0.5);
  ctx.restore();

  ctx.restore();
}

function drawMoveTicker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  moves: GameMove[],
  activeIndex: number,
  accent: string,
  scale: number
) {
  ctx.save();
  ctx.fillStyle = '#9CA3AF';
  ctx.font = `600 ${Math.round(11 * scale)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('Move Sequence', x, y - 6 * scale);

  const start = Math.max(0, activeIndex - 9);
  const slice = moves.slice(start, start + 14);
  const cols = 2;
  const colW = w / cols;
  const rowH = Math.min(22 * scale, h / 7);

  for (let i = 0; i < slice.length; i++) {
    const m = slice[i];
    const globalIdx = start + i;
    const row = Math.floor(i / cols);
    const col = i % cols;
    const tx = x + col * colW;
    const ty = y + 16 * scale + row * rowH;
    const isCurrent = globalIdx === activeIndex;

    ctx.fillStyle = isCurrent ? accent : '#D1D5DB';
    ctx.font = `${isCurrent ? 700 : 500} ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(`${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}`, tx, ty);
  }
  ctx.restore();
}
