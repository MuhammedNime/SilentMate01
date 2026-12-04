import React, { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Check, Copy, Cpu, Eraser, RotateCcw, Swords } from 'lucide-react';
import { BOARD_THEMES } from '../data/themesAndTemplates';
import type { Translations } from '../i18n/translations';
import { isValidFen, parsePgnOrFen } from '../services/chessService';
import type { AppSettings, Language, ParsedGame } from '../types/chess';
import { PieceSvg } from './PieceSvg';

interface ChessToolsProps {
  t: Translations;
  lang: Language;
  appSettings: AppSettings;
  onOpenInAnalyzer: (game: ParsedGame) => void;
  onPlayFenAgainstBot?: (fen: string) => void;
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

export const ChessTools: React.FC<ChessToolsProps> = ({
  t,
  lang,
  appSettings,
  onOpenInAnalyzer,
  onPlayFenAgainstBot,
}) => {
  const [fen, setFen] = useState('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  const [selectedBrush, setSelectedBrush] = useState<{
    type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
    color: 'w' | 'b';
  } | 'erase'>({ type: 'q', color: 'w' });
  const [copied, setCopied] = useState(false);

  // PGN Formatter state
  const [rawPgn, setRawPgn] = useState('1. e4 e5 {King pawn} 2. Nf3 Nc6 3. Bb5 a6 1-0');
  const [formattedPgn, setFormattedPgn] = useState('');

  // Video Estimator state
  const [estPlies, setEstPlies] = useState(40);
  const [estMoveSec, setEstMoveSec] = useState(1.0);
  const [estFps, setEstFps] = useState<30 | 60>(30);
  const [estRes, setEstRes] = useState<'720p' | '1080p'>('1080p');

  const chessBoard = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);

  const fenValid = useMemo(() => isValidFen(fen), [fen]);
  const boardTheme = BOARD_THEMES[appSettings.defaultBoardTheme];

  const handleSquarePaint = (sq: string) => {
    const parts = fen.split(' ');
    const placement = parts[0] || '8/8/8/8/8/8/8/8';
    const rows = placement.split('/');
    if (rows.length !== 8) return;

    // Expand rows to 8x8 chars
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
      const letter =
        selectedBrush.color === 'w' ? selectedBrush.type.toUpperCase() : selectedBrush.type.toLowerCase();
      grid[rankIdx][fileIdx] = letter;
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
      parts.push(parts.length === 1 ? 'w' : parts.length === 2 ? '-' : parts.length === 3 ? '-' : parts.length === 4 ? '0' : '1');
    }
    setFen(parts.join(' '));
  };

  const setSideToMove = (side: 'w' | 'b') => {
    const parts = fen.split(' ');
    parts[1] = side;
    setFen(parts.join(' '));
  };

  const handleFormatPgn = () => {
    const res = parsePgnOrFen(rawPgn);
    if (res.error || !res.game) {
      setFormattedPgn(res.error || 'Invalid PGN');
    } else {
      setFormattedPgn(res.game.pgn);
    }
  };

  const estDuration = 4 + estPlies * estMoveSec;
  const estFrames = Math.round(estDuration * estFps);
  const estMb = ((estDuration * (estRes === '1080p' ? 5.1 : 2.9)) / 8).toFixed(1);

  return (
    <div className="space-y-8 pb-10">
      <h1 className="text-2xl font-bold text-white">{t.tools.title}</h1>

      {/* FEN Builder */}
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-white">{t.tools.fenBuilder}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.tools.startingPos}</span>
            </button>
            <button
              type="button"
              onClick={() => setFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-white cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>{t.tools.clearBoard}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
          {/* Interactive Board Grid */}
          <div className="lg:col-span-5 min-w-0 max-w-[380px] w-full mx-auto" dir="ltr">
            <div className="grid grid-cols-8 grid-rows-8 aspect-square rounded-lg overflow-hidden border border-white/15">
              {Array.from({ length: 8 }, (_, r) =>
                Array.from({ length: 8 }, (_, c) => {
                  const sq = `${String.fromCharCode(97 + c)}${8 - r}`;
                  const isLight = (r + c) % 2 === 0;
                  const cell = chessBoard?.get(sq as Square);
                  return (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => handleSquarePaint(sq)}
                      className="flex items-center justify-center p-[6%] cursor-pointer"
                      style={{
                        backgroundColor: isLight ? boardTheme.lightSquare : boardTheme.darkSquare,
                      }}
                    >
                      {cell && (
                        <PieceSvg
                          type={cell.type}
                          color={cell.color}
                          themeId={appSettings.defaultPieceTheme}
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Piece Palette & FEN String */}
          <div className="lg:col-span-7 min-w-0 space-y-4">
            <div className="grid grid-cols-6 sm:grid-cols-7 gap-2">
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
                    className={`aspect-square p-1.5 rounded-lg border cursor-pointer ${
                      active ? 'border-[#D4A853] bg-[#D4A853]/20' : 'border-white/10 bg-[#0B0D11]'
                    }`}
                  >
                    <PieceSvg
                      type={item.type}
                      color={item.color}
                      themeId={appSettings.defaultPieceTheme}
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
                <Eraser className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-300">{t.tools.sideToMove}:</span>
              <button
                type="button"
                onClick={() => setSideToMove('w')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  fen.split(' ')[1] !== 'b'
                    ? 'bg-[#D4A853] text-[#0B0D11]'
                    : 'bg-white/8 text-gray-300'
                }`}
              >
                {t.tools.whiteToMove}
              </button>
              <button
                type="button"
                onClick={() => setSideToMove('b')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  fen.split(' ')[1] === 'b'
                    ? 'bg-[#D4A853] text-[#0B0D11]'
                    : 'bg-white/8 text-gray-300'
                }`}
              >
                {t.tools.blackToMove}
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={fen}
                onChange={(e) => setFen(e.target.value)}
                dir="ltr"
                className="flex-1 rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2.5 text-xs font-mono text-white"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(fen).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{t.actions.copyFen}</span>
              </button>
            </div>

            {!fenValid.valid ? (
              <p className="text-xs text-red-400">{fenValid.error}</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const res = parsePgnOrFen(fen);
                    if (res.game) onOpenInAnalyzer(res.game);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                >
                  <Cpu className="w-4 h-4" />
                  <span>{t.actions.openInAnalyzer}</span>
                </button>
                {onPlayFenAgainstBot && (
                  <button
                    type="button"
                    onClick={() => onPlayFenAgainstBot(fen)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/16 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Swords className="w-4 h-4 text-[#D4A853]" />
                    <span>{t.nav.bots}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* PGN Cleaner + Video Estimator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-3">
          <h2 className="text-base font-bold text-white">{t.tools.pgnFormatter}</h2>
          <textarea
            rows={4}
            value={rawPgn}
            onChange={(e) => setRawPgn(e.target.value)}
            dir="ltr"
            className="w-full rounded-lg bg-[#0B0D11] border border-white/12 p-3 text-xs font-mono text-gray-200"
          />
          <button
            type="button"
            onClick={handleFormatPgn}
            className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
          >
            {lang === 'ar' ? 'تنسيق وفحص PGN' : 'Format & Validate PGN'}
          </button>
          {formattedPgn && (
            <pre
              dir="ltr"
              className="rounded-lg bg-[#0B0D11] border border-white/8 p-3 text-xs font-mono text-emerald-300 whitespace-pre-wrap max-h-40 overflow-y-auto"
            >
              {formattedPgn}
            </pre>
          )}
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-4">
          <h2 className="text-base font-bold text-white">{t.tools.videoEstimator}</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-gray-400 mb-1">
                {lang === 'ar' ? 'عدد النقلات (Plies)' : 'Total Plies'}
              </label>
              <input
                type="number"
                min={2}
                max={300}
                value={estPlies}
                onChange={(e) => setEstPlies(Math.max(1, Number(e.target.value)))}
                className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">{t.studio.moveDuration}</label>
              <input
                type="number"
                min={0.3}
                max={3}
                step={0.1}
                value={estMoveSec}
                onChange={(e) => setEstMoveSec(Math.max(0.3, Number(e.target.value)))}
                className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">{t.studio.frameRate}</label>
              <select
                value={estFps}
                onChange={(e) => setEstFps(Number(e.target.value) as 30 | 60)}
                className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 font-mono text-white"
              >
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-400 mb-1">{t.studio.resolution}</label>
              <select
                value={estRes}
                onChange={(e) => setEstRes(e.target.value as '720p' | '1080p')}
                className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 font-mono text-white"
              >
                <option value="720p">720p</option>
                <option value="1080p">1080p</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/8 text-center">
            <div className="p-3 rounded-lg bg-[#0B0D11]">
              <p className="text-[11px] text-gray-400">{t.studio.estimatedDuration}</p>
              <p className="text-base font-mono font-bold text-[#D4A853] tabular-nums">
                {estDuration.toFixed(1)}s
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#0B0D11]">
              <p className="text-[11px] text-gray-400">Frames</p>
              <p className="text-base font-mono font-bold text-white tabular-nums">{estFrames}</p>
            </div>
            <div className="p-3 rounded-lg bg-[#0B0D11]">
              <p className="text-[11px] text-gray-400">Est. MP4 Size</p>
              <p className="text-base font-mono font-bold text-emerald-400 tabular-nums">~{estMb} MB</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
