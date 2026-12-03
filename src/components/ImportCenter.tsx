import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clapperboard,
  Cpu,
  Database,
  FileText,
  Flame,
  Layers,
  Link as LinkIcon,
  Search,
  Upload,
  User,
} from 'lucide-react';
import { CURATED_GAMES } from '../data/masterGames';
import { VIRAL_TRAPS, buildPlaylistFromTraps } from '../data/viralTraps';
import type { Translations } from '../i18n/translations';
import { isValidFen, parsePgnOrFen, splitMultiplePgns } from '../services/chessService';
import type { AppSettings, Language, ParsedGame } from '../types/chess';
import { InteractiveChessboard } from './InteractiveChessboard';

interface ImportCenterProps {
  t: Translations;
  lang: Language;
  appSettings: AppSettings;
  onLoadIntoStudio: (game: ParsedGame) => void;
  onLoadPlaylistIntoStudio: (games: ParsedGame[], seriesTitle?: string) => void;
  onLoadIntoAnalyzer: (game: ParsedGame) => void;
}

type ImportMode = 'pgn' | 'file' | 'fen' | 'url' | 'profile' | 'database' | 'traps';

interface RemoteProfileGame {
  id: string;
  white: string;
  whiteRating: string;
  black: string;
  blackRating: string;
  result: string;
  date: string;
  opening: string;
  speed: string;
  url: string;
  pgn: string;
}

export const ImportCenter: React.FC<ImportCenterProps> = ({
  t,
  lang,
  appSettings,
  onLoadIntoStudio,
  onLoadPlaylistIntoStudio,
  onLoadIntoAnalyzer,
}) => {
  const [mode, setMode] = useState<ImportMode>('pgn');
  const [pgnText, setPgnText] = useState(CURATED_GAMES[0].pgn);
  const [fenText, setFenText] = useState('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
  const [urlText, setUrlText] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [profilePlatform, setProfilePlatform] = useState<'lichess' | 'chesscom'>('lichess');
  const [profileUser, setProfileUser] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileGames, setProfileGames] = useState<RemoteProfileGame[]>([]);
  const [multiGames, setMultiGames] = useState<ParsedGame[]>([]);
  const [dbQuery, setDbQuery] = useState('');
  const [selectedTraps, setSelectedTraps] = useState<string[]>(['legals_trap', 'stafford_gambit', 'englund_gambit']);

  const pgnValidation = useMemo(() => parsePgnOrFen(pgnText), [pgnText]);
  const pastedMultiGames = useMemo(() => {
    const chunks = splitMultiplePgns(pgnText);
    if (chunks.length <= 1) return [];
    const list: ParsedGame[] = [];
    for (const ch of chunks.slice(0, 20)) {
      const r = parsePgnOrFen(ch);
      if (r.game) list.push(r.game);
    }
    return list;
  }, [pgnText]);
  const fenValidation = useMemo(() => isValidFen(fenText), [fenText]);

  const handleProfileImport = async () => {
    if (!profileUser.trim()) return;
    setProfileLoading(true);
    setProfileError(null);
    try {
      const res = await fetch('/api/import-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: profilePlatform,
          username: profileUser.trim(),
          max: 12,
        }),
      });
      const rawText = await res.text();
      let data: { games?: RemoteProfileGame[]; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { games?: RemoteProfileGame[]; error?: string };
      } catch {
        throw new Error('Server returned an unexpected response while fetching profile games.');
      }
      if (!res.ok) {
        throw new Error(data.error || 'Could not fetch player games');
      }
      setProfileGames(data.games || []);
      if ((data.games || []).length === 0) {
        setProfileError(
          lang === 'ar'
            ? 'لم يتم العثور على مباريات عامة لهذا الحساب.'
            : 'No public games found for this player.'
        );
      }
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to fetch player games');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleFile = async (file: File) => {
    const content = await file.text();
    const chunks = splitMultiplePgns(content);
    const parsedList: ParsedGame[] = [];
    for (const chunk of chunks.slice(0, 40)) {
      const res = parsePgnOrFen(chunk);
      if (res.game) parsedList.push(res.game);
    }
    if (parsedList.length > 1) {
      setMultiGames(parsedList);
    } else {
      setMultiGames([]);
    }
    if (parsedList[0]) {
      setPgnText(parsedList[0].pgn);
      setMode('pgn');
    }
  };

  const handleUrlImport = async () => {
    if (!urlText.trim()) return;
    setUrlLoading(true);
    setUrlError(null);
    try {
      const res = await fetch('/api/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlText.trim() }),
      });
      const rawText = await res.text();
      let data: { pgn?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { pgn?: string; error?: string };
      } catch {
        throw new Error('Server returned an unexpected response while importing URL.');
      }
      if (!res.ok || !data.pgn) {
        throw new Error(data.error || 'Could not import game from URL');
      }
      setPgnText(data.pgn);
      setMode('pgn');
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Failed to fetch URL');
    } finally {
      setUrlLoading(false);
    }
  };

  const filteredDb = useMemo(() => {
    const q = dbQuery.trim().toLowerCase();
    if (!q) return CURATED_GAMES;
    return CURATED_GAMES.filter(
      (g) =>
        g.titleEn.toLowerCase().includes(q) ||
        g.titleAr.includes(q) ||
        g.pgn.toLowerCase().includes(q)
    );
  }, [dbQuery]);

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold text-white">{t.importCenter.title}</h1>
        <p className="text-sm text-gray-400 mt-1">{t.importCenter.subtitle}</p>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['pgn', t.importCenter.pastePgn, FileText],
            ['file', t.importCenter.uploadFile, Upload],
            ['fen', t.importCenter.pasteFen, CheckCircle2],
            ['url', t.importCenter.importUrl, LinkIcon],
            ['profile', t.importCenter.importProfile, User],
            ['database', t.importCenter.database, Database],
            ['traps', t.studio.viralTrapsTab, Flame],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === id
                ? 'bg-[#D4A853] text-[#0B0D11]'
                : 'bg-[#12151C] border border-white/10 text-gray-300 hover:text-white'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* PGN Paste */}
      {mode === 'pgn' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-4">
            <textarea
              rows={12}
              value={pgnText}
              onChange={(e) => setPgnText(e.target.value)}
              placeholder={t.importCenter.pgnPlaceholder}
              dir="ltr"
              className="w-full rounded-xl bg-[#0B0D11] border border-white/12 p-4 text-xs font-mono text-gray-100 focus:border-[#D4A853] focus:outline-none"
            />
            {pgnValidation.error && (
              <p className="text-xs text-red-400">{pgnValidation.error}</p>
            )}
            {pgnValidation.game && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0B0D11] border border-emerald-500/30 p-3.5">
                <div>
                  <p className="text-xs font-semibold text-emerald-400">{t.importCenter.validGameReady}</p>
                  <p className="text-sm font-bold text-white mt-0.5">{pgnValidation.game.title}</p>
                  <p className="text-xs text-gray-400 font-mono">
                    {pgnValidation.game.eco} · {pgnValidation.game.openingName} ·{' '}
                    {pgnValidation.game.totalPlies} plies · {pgnValidation.game.result}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {pastedMultiGames.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onLoadPlaylistIntoStudio(
                          pastedMultiGames,
                          `Chess Compilation (${pastedMultiGames.length} Games)`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#0B0D11] text-xs font-bold cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Make 1 Video ({pastedMultiGames.length} Games)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onLoadIntoStudio(pgnValidation.game!)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    <span>{t.actions.openInStudio}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadIntoAnalyzer(pgnValidation.game!)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/16 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>{t.actions.openInAnalyzer}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#12151C] p-5 flex flex-col justify-center">
            {pgnValidation.game ? (
              <div className="max-w-[380px] mx-auto w-full space-y-3">
                <InteractiveChessboard
                  fen={
                    pgnValidation.game.moves.length > 0
                      ? pgnValidation.game.moves[pgnValidation.game.moves.length - 1].afterFen
                      : pgnValidation.game.initialFen
                  }
                  boardTheme={appSettings.defaultBoardTheme}
                  pieceTheme={appSettings.defaultPieceTheme}
                  interactive={false}
                />
                <p className="text-xs text-center text-gray-400 font-mono">
                  {pgnValidation.game.headers.Event} ({pgnValidation.game.headers.Date})
                </p>
              </div>
            ) : (
              <p className="text-xs text-gray-500 text-center">Enter valid PGN to preview final board state.</p>
            )}
          </div>
        </div>
      )}

      {/* File Upload */}
      {mode === 'file' && (
        <div className="rounded-2xl border border-dashed border-white/20 bg-[#12151C] p-10 text-center space-y-4">
          <Upload className="w-10 h-10 text-[#D4A853] mx-auto" />
          <p className="text-sm font-medium text-gray-200">{t.importCenter.dropHint}</p>
          <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer">
            <span>{t.importCenter.uploadFile}</span>
            <input
              type="file"
              accept=".pgn,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
          </label>

          {multiGames.length > 1 && (
            <div className="text-start pt-6 space-y-3 max-w-2xl mx-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#D4A853]">{t.importCenter.multiGameFound}</p>
                <button
                  type="button"
                  onClick={() =>
                    onLoadPlaylistIntoStudio(
                      multiGames.slice(0, 12),
                      `Match Compilation (${Math.min(12, multiGames.length)} Games)`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#0B0D11] text-xs font-bold cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Merge All ({Math.min(12, multiGames.length)} Games) Into 1 Video</span>
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {multiGames.map((g, idx) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#0B0D11] border border-white/10"
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">
                        {idx + 1}. {g.title}
                      </p>
                      <p className="text-[11px] text-gray-400 font-mono">
                        {g.headers.Event} · {g.totalPlies} plies · {g.result}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLoadIntoStudio(g)}
                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0D11] text-xs font-bold cursor-pointer"
                    >
                      {t.actions.openInStudio}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* FEN Input */}
      {mode === 'fen' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-4">
            <label className="block text-xs font-semibold text-gray-300">{t.importCenter.pasteFen}</label>
            <input
              type="text"
              value={fenText}
              onChange={(e) => setFenText(e.target.value)}
              placeholder={t.importCenter.fenPlaceholder}
              dir="ltr"
              className="w-full rounded-xl bg-[#0B0D11] border border-white/12 px-4 py-3 text-xs font-mono text-gray-100 focus:border-[#D4A853] focus:outline-none"
            />
            {!fenValidation.valid ? (
              <p className="text-xs text-red-400">{fenValidation.error}</p>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const res = parsePgnOrFen(fenText);
                    if (res.game) onLoadIntoAnalyzer(res.game);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                >
                  <Cpu className="w-4 h-4" />
                  <span>{t.actions.openInAnalyzer}</span>
                </button>
              </div>
            )}
          </div>
          <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#12151C] p-5 flex justify-center">
            <div className="max-w-[340px] w-full">
              <InteractiveChessboard
                fen={fenValidation.valid ? fenText : '8/8/8/8/8/8/8/8 w - - 0 1'}
                boardTheme={appSettings.defaultBoardTheme}
                pieceTheme={appSettings.defaultPieceTheme}
                interactive={false}
              />
            </div>
          </div>
        </div>
      )}

      {/* URL Importer */}
      {mode === 'url' && (
        <div className="rounded-2xl border border-white/10 bg-[#12151C] p-6 max-w-2xl space-y-4">
          <p className="text-xs text-gray-300">
            {lang === 'ar'
              ? 'أدخل رابط مباراة عامة من Lichess أو Chess.com لاستيراد سجل النقلات مباشرة.'
              : 'Enter a public Lichess or Chess.com game URL to fetch and parse the full PGN.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={urlText}
              onChange={(e) => setUrlText(e.target.value)}
              placeholder={t.importCenter.urlPlaceholder}
              dir="ltr"
              className="flex-1 rounded-lg bg-[#0B0D11] border border-white/12 px-4 py-2.5 text-xs font-mono text-white focus:border-[#D4A853] focus:outline-none"
            />
            <button
              type="button"
              disabled={urlLoading}
              onClick={handleUrlImport}
              className="px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {urlLoading ? '...' : t.actions.fetchUrl}
            </button>
          </div>
          {urlError && <p className="text-xs text-red-400">{urlError}</p>}
        </div>
      )}

      {/* Player Profile Sync (Lichess & Chess.com) */}
      {mode === 'profile' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#12151C] p-6 max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['lichess', 'Lichess.org'],
                  ['chesscom', 'Chess.com'],
                ] as const
              ).map(([plat, label]) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setProfilePlatform(plat)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    profilePlatform === plat
                      ? 'bg-[#D4A853] text-[#0B0D11]'
                      : 'bg-[#0B0D11] border border-white/10 text-gray-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={profileUser}
                onChange={(e) => setProfileUser(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleProfileImport();
                }}
                placeholder={t.importCenter.profilePlaceholder}
                dir="ltr"
                className="flex-1 rounded-lg bg-[#0B0D11] border border-white/12 px-4 py-2.5 text-xs font-mono text-white focus:border-[#D4A853] focus:outline-none"
              />
              <button
                type="button"
                disabled={profileLoading}
                onClick={handleProfileImport}
                className="px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {profileLoading ? '...' : t.importCenter.fetchProfileBtn}
              </button>
            </div>
            {profileError && <p className="text-xs text-red-400">{profileError}</p>}
          </div>

          {profileGames.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#12151C] border border-[#D4A853]/30 p-3.5">
                <p className="text-xs text-gray-200 font-semibold">
                  {profileGames.length} games loaded for <span className="text-[#D4A853]">{profileUser}</span>
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const parsedAll = profileGames
                      .slice(0, 8)
                      .map((rg) => parsePgnOrFen(rg.pgn).game)
                      .filter((g): g is ParsedGame => Boolean(g));
                    if (parsedAll.length > 0) {
                      onLoadPlaylistIntoStudio(
                        parsedAll,
                        `${profileUser}'s Best ${parsedAll.length} Games`
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Make Compilation Video (Up to 8 Games)</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {profileGames.map((rg) => (
                  <div
                    key={rg.id}
                    className="rounded-xl border border-white/10 bg-[#12151C] p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#D4A853] mb-1">
                        <span>{rg.speed.toUpperCase()}</span>
                        <span>{rg.result} · {rg.date}</span>
                      </div>
                      <p className="text-xs font-bold text-white">
                        {rg.white} ({rg.whiteRating}) vs {rg.black} ({rg.blackRating})
                      </p>
                      <p className="text-[11px] text-gray-400 mt-1 line-clamp-1">{rg.opening}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parsePgnOrFen(rg.pgn);
                          if (parsed.game) onLoadIntoStudio(parsed.game);
                        }}
                        className="flex-1 py-2 px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                      >
                        {t.actions.openInStudio}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parsePgnOrFen(rg.pgn);
                          if (parsed.game) onLoadIntoAnalyzer(parsed.game);
                        }}
                        className="py-2 px-3 rounded-lg bg-white/8 hover:bg-white/14 text-white text-xs font-medium cursor-pointer"
                      >
                        {t.nav.analyze}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Master Game Database */}
      {mode === 'database' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-gray-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              type="text"
              value={dbQuery}
              onChange={(e) => setDbQuery(e.target.value)}
              placeholder={t.libraries.searchPlaceholder}
              className="w-full rounded-lg bg-[#12151C] border border-white/12 ps-10 pe-4 py-2.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDb.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-white/10 bg-[#12151C] p-4 flex flex-col justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-bold text-white">
                    {lang === 'ar' ? entry.titleAr : entry.titleEn}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    {lang === 'ar' ? entry.subtitleAr : entry.subtitleEn}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parsePgnOrFen(entry.pgn);
                      if (parsed.game) onLoadIntoStudio(parsed.game);
                    }}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    {t.actions.openInStudio}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parsePgnOrFen(entry.pgn);
                      if (parsed.game) onLoadIntoAnalyzer(parsed.game);
                    }}
                    className="py-2 px-3 rounded-lg bg-white/8 hover:bg-white/14 text-white text-xs font-medium cursor-pointer"
                  >
                    {t.nav.analyze}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Viral Traps Factory */}
      {mode === 'traps' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#12151C] border border-[#D4A853]/35 p-4">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#D4A853]" />
                <span>Viral Chess Traps Factory (10 Legendary Traps)</span>
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Select multiple traps to build a fast-paced Shorts or compilation video in 1 click.
              </p>
            </div>
            <button
              type="button"
              disabled={selectedTraps.length === 0}
              onClick={() => {
                const pack = buildPlaylistFromTraps(selectedTraps);
                onLoadPlaylistIntoStudio(
                  pack.items.map((it) => it.game),
                  `Top ${pack.items.length} Chess Opening Traps!`
                );
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Layers className="w-4 h-4" />
              <span>Create Compilation ({selectedTraps.length} Traps)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {VIRAL_TRAPS.map((tr) => {
              const checked = selectedTraps.includes(tr.id);
              return (
                <div
                  key={tr.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                    checked ? 'border-[#D4A853] bg-[#181C26]' : 'border-white/10 bg-[#12151C]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/8 text-[#D4A853]">
                        {tr.difficulty} · {tr.pliesCount} plies
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedTraps((prev) => [...prev, tr.id]);
                            } else {
                              setSelectedTraps((prev) => prev.filter((x) => x !== tr.id));
                            }
                          }}
                          className="accent-[#D4A853]"
                        />
                        <span>Select</span>
                      </label>
                    </div>
                    <p className="text-sm font-bold text-white">{tr.title}</p>
                    <p className="text-xs text-gray-400 mt-1">{tr.tagline}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = parsePgnOrFen(tr.pgn);
                        if (parsed.game) onLoadIntoStudio(parsed.game);
                      }}
                      className="flex-1 py-2 px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                    >
                      {t.actions.openInStudio}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = parsePgnOrFen(tr.pgn);
                        if (parsed.game) onLoadIntoAnalyzer(parsed.game);
                      }}
                      className="py-2 px-3 rounded-lg bg-white/8 hover:bg-white/14 text-white text-xs font-medium cursor-pointer"
                    >
                      {t.nav.analyze}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
