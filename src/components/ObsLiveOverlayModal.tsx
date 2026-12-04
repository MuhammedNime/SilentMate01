import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FlipVertical2,
  Monitor,
  Pause,
  Play,
  X,
} from 'lucide-react';
import { BOARD_THEMES } from '../data/themesAndTemplates';
import { evalToWhitePercent, formatEval } from '../services/chessService';
import type {
  BoardArrow,
  BoardThemeId,
  Language,
  ParsedGame,
  PieceThemeId,
} from '../types/chess';
import { InteractiveChessboard } from './InteractiveChessboard';

type OverlayBackdrop = 'obsidian' | 'greenscreen' | 'bluescreen';

interface ObsLiveOverlayModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  game: ParsedGame;
  initialPly?: number;
  boardTheme: BoardThemeId;
  pieceTheme: PieceThemeId;
  initialFlipped?: boolean;
  liveEvalCp?: number;
  liveEvalMate?: number;
  arrows?: BoardArrow[];
}

export const ObsLiveOverlayModal: React.FC<ObsLiveOverlayModalProps> = ({
  open,
  onClose,
  lang,
  game,
  initialPly,
  boardTheme,
  pieceTheme,
  initialFlipped = false,
  liveEvalCp,
  liveEvalMate,
  arrows,
}) => {
  const [ply, setPly] = useState<number>(initialPly ?? game.moves.length);
  const [flipped, setFlipped] = useState<boolean>(initialFlipped);
  const [backdrop, setBackdrop] = useState<OverlayBackdrop>('obsidian');
  const [cleanHud, setCleanHud] = useState<boolean>(false);
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [showEvalBar, setShowEvalBar] = useState<boolean>(true);
  const [showPlayersBar, setShowPlayersBar] = useState<boolean>(true);

  useEffect(() => {
    if (open) {
      setPly(initialPly ?? game.moves.length);
      setFlipped(initialFlipped);
      setAutoPlay(false);
    }
  }, [open, game.id, initialPly, initialFlipped, game.moves.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (cleanHud) setCleanHud(false);
        else onClose();
      } else if (e.key === 'ArrowRight') {
        setPly((p) => Math.min(game.moves.length, p + 1));
      } else if (e.key === 'ArrowLeft') {
        setPly((p) => Math.max(0, p - 1));
      } else if (e.key.toLowerCase() === 'h') {
        setCleanHud((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        setFlipped((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, cleanHud, onClose, game.moves.length]);

  useEffect(() => {
    if (!open || !autoPlay) return;
    if (ply >= game.moves.length) {
      setAutoPlay(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPly((p) => Math.min(game.moves.length, p + 1));
    }, 950);
    return () => window.clearTimeout(timer);
  }, [open, autoPlay, ply, game.moves.length]);

  const currentMove = ply > 0 ? game.moves[Math.min(ply, game.moves.length) - 1] : undefined;
  const fen = currentMove ? currentMove.afterFen : game.initialFen;
  const lastMove = currentMove ? { from: currentMove.from, to: currentMove.to } : null;

  const evalCp = currentMove?.evalCp ?? (ply === (initialPly ?? game.moves.length) ? liveEvalCp : undefined);
  const evalMate = currentMove?.evalMate ?? (ply === (initialPly ?? game.moves.length) ? liveEvalMate : undefined);
  const whitePct = evalToWhitePercent(evalCp, evalMate);

  const recentRibbonMoves = useMemo(() => {
    const start = Math.max(0, ply - 6);
    return game.moves.slice(start, ply);
  }, [game.moves, ply]);

  if (!open) return null;

  const backdropStyle: React.CSSProperties =
    backdrop === 'greenscreen'
      ? { backgroundColor: '#00FF00' }
      : backdrop === 'bluescreen'
      ? { backgroundColor: '#0047BB' }
      : { backgroundColor: '#0B0D11' };

  const themeSpec = BOARD_THEMES[boardTheme] || BOARD_THEMES.obsidian_gold;

  const topPlayer = flipped
    ? { name: game.headers.White || 'White', rating: game.headers.WhiteElo, isWhite: true }
    : { name: game.headers.Black || 'Black', rating: game.headers.BlackElo, isWhite: false };
  const bottomPlayer = flipped
    ? { name: game.headers.Black || 'Black', rating: game.headers.BlackElo, isWhite: false }
    : { name: game.headers.White || 'White', rating: game.headers.WhiteElo, isWhite: true };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 sm:p-6 select-none"
      style={backdropStyle}
    >
      {/* Top OBS Controls Bar (hidden when cleanHud is active, hover reveals peek button) */}
      {!cleanHud ? (
        <div className="w-full max-w-4xl mb-4 rounded-xl bg-[#12151C]/92 border border-white/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-2xl">
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            <Monitor className="w-4 h-4 text-[#D4A853]" />
            <span>{lang === 'ar' ? 'وضع بث OBS المباشر' : 'OBS Live Broadcast Overlay'}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {(
              [
                ['obsidian', lang === 'ar' ? 'داكن' : 'Obsidian'],
                ['greenscreen', lang === 'ar' ? 'كروما خضراء' : 'Chroma Green'],
                ['bluescreen', lang === 'ar' ? 'كروما زرقاء' : 'Chroma Blue'],
              ] as Array<[OverlayBackdrop, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setBackdrop(id)}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  backdrop === id
                    ? 'bg-[#D4A853] text-[#0B0D11]'
                    : 'bg-white/8 text-gray-200 hover:bg-white/15'
                }`}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowEvalBar((v) => !v)}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                showEvalBar ? 'bg-emerald-500/25 text-emerald-300' : 'bg-white/8 text-gray-400'
              }`}
            >
              Eval
            </button>
            <button
              type="button"
              onClick={() => setShowPlayersBar((v) => !v)}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                showPlayersBar ? 'bg-emerald-500/25 text-emerald-300' : 'bg-white/8 text-gray-400'
              }`}
            >
              {lang === 'ar' ? 'اللاعبون' : 'Players'}
            </button>
            <button
              type="button"
              onClick={() => setFlipped((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/15 text-gray-200 font-semibold cursor-pointer"
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCleanHud(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D4A853]/20 hover:bg-[#D4A853]/30 text-[#D4A853] font-bold cursor-pointer"
              title="Press H or Esc to toggle"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إخفاء الأزرار (H)' : 'Clean View (H)'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Overlay"
              className="p-1.5 rounded-md bg-red-500/20 hover:bg-red-500/35 text-red-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setCleanHud(false)}
          className="fixed top-3 end-3 opacity-15 hover:opacity-100 transition-opacity px-2.5 py-1.5 rounded-lg bg-black/75 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer z-50"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'إظهار التحكم (Esc)' : 'Show Controls (Esc)'}</span>
        </button>
      )}

      {/* Clean Broadcast Stage */}
      <div className="w-full max-w-[640px] flex flex-col gap-2.5">
        {showPlayersBar && (
          <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#0F1218]/92 border border-white/15 shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-3 h-3 rounded-sm border border-white/30 shrink-0 ${
                  topPlayer.isWhite ? 'bg-white' : 'bg-[#1F2430]'
                }`}
              />
              <span className="text-sm font-bold text-white truncate">{topPlayer.name}</span>
              {topPlayer.rating && (
                <span className="text-xs font-mono text-[#D4A853]">{topPlayer.rating}</span>
              )}
            </div>
            <span className="text-[11px] font-mono text-gray-400">
              {currentMove
                ? `${currentMove.moveNumber}${currentMove.color === 'w' ? '.' : '...'} ${currentMove.san}`
                : game.eco}
            </span>
          </div>
        )}

        <div className="flex items-stretch gap-3">
          {showEvalBar && (
            <div className="w-7 rounded-lg bg-[#0A0C10] border border-white/20 overflow-hidden flex flex-col relative shrink-0 shadow-xl">
              <div
                className="w-full bg-[#F8FAFC] transition-all duration-300"
                style={{
                  height: `${whitePct}%`,
                  marginTop: flipped ? 0 : 'auto',
                }}
              />
              <span className="absolute inset-x-0 top-1.5 text-center text-[10px] font-mono font-extrabold text-amber-300 drop-shadow">
                {formatEval(evalCp, evalMate)}
              </span>
            </div>
          )}

          <div
            className="flex-1 rounded-xl p-1.5 shadow-2xl"
            style={{ backgroundColor: themeSpec.frameColor }}
          >
            <InteractiveChessboard
              fen={fen}
              boardTheme={boardTheme}
              pieceTheme={pieceTheme}
              flipped={flipped}
              interactive={false}
              lastMove={lastMove}
              arrows={ply === (initialPly ?? game.moves.length) ? arrows : undefined}
              showArrowLabels
            />
          </div>
        </div>

        {showPlayersBar && (
          <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#0F1218]/92 border border-white/15 shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-3 h-3 rounded-sm border border-white/30 shrink-0 ${
                  bottomPlayer.isWhite ? 'bg-white' : 'bg-[#1F2430]'
                }`}
              />
              <span className="text-sm font-bold text-white truncate">{bottomPlayer.name}</span>
              {bottomPlayer.rating && (
                <span className="text-xs font-mono text-[#D4A853]">{bottomPlayer.rating}</span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-gray-300" dir="ltr">
              {recentRibbonMoves.map((rm) => (
                <span
                  key={rm.ply}
                  className={`px-1.5 py-0.5 rounded ${
                    rm.ply === ply ? 'bg-[#D4A853] text-[#0B0D11] font-bold' : 'bg-white/8'
                  }`}
                >
                  {rm.color === 'w' ? `${rm.moveNumber}.` : ''}
                  {rm.san}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Playback Transport (hidden in Clean View) */}
        {!cleanHud && (
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setAutoPlay(false);
                setPly(0);
              }}
              className="p-2 rounded-lg bg-[#12151C]/90 border border-white/15 text-gray-200 hover:text-white cursor-pointer"
            >
              <ChevronFirst className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoPlay(false);
                setPly((p) => Math.max(0, p - 1));
              }}
              className="p-2 rounded-lg bg-[#12151C]/90 border border-white/15 text-gray-200 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (ply >= game.moves.length) setPly(0);
                setAutoPlay((v) => !v);
              }}
              className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {autoPlay ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{ply} / {game.moves.length}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoPlay(false);
                setPly((p) => Math.min(game.moves.length, p + 1));
              }}
              className="p-2 rounded-lg bg-[#12151C]/90 border border-white/15 text-gray-200 hover:text-white cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoPlay(false);
                setPly(game.moves.length);
              }}
              className="p-2 rounded-lg bg-[#12151C]/90 border border-white/15 text-gray-200 hover:text-white cursor-pointer"
            >
              <ChevronLast className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
