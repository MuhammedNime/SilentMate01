import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Clapperboard,
  Cloud,
  Cpu,
  Database,
  FileText,
  Flame,
  Layers,
  Link as LinkIcon,
  LogIn,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  User,
} from 'lucide-react';
import { CURATED_GAMES } from '../data/masterGames';
import { VIRAL_TRAPS, buildPlaylistFromTraps } from '../data/viralTraps';
import type { Translations } from '../i18n/translations';
import {
  DEFAULT_GM_WATCHLIST,
  QUICK_SMART_REQUESTS,
  fetchBroadcastRoundGames,
  fetchBroadcastTournamentGames,
  fetchLiveBroadcasts,
  fetchRecentFinishedMatches,
  runSmartChessSearch,
  syncWatchlistPlayers,
} from '../services/chessDiscoveryService';
import { isValidFen, parsePgnOrFen, splitMultiplePgns } from '../services/chessService';
import { buildTournamentRoundRecap } from '../services/tournamentRecapService';
import type {
  AppSettings,
  DiscoveredGameResult,
  Language,
  LiveBroadcastTournament,
  ParsedGame,
  PlayerWatchlistItem,
  SyncedPlayerProfile,
} from '../types/chess';
import { InteractiveChessboard } from './InteractiveChessboard';

interface ImportCenterProps {
  t: Translations;
  lang: Language;
  appSettings: AppSettings;
  cloudUser?: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL?: string | null;
  } | null;
  watchlist?: PlayerWatchlistItem[];
  playerProfiles?: SyncedPlayerProfile[];
  savedGameIds?: Set<string>;
  cloudSyncing?: boolean;
  onSignInGoogle?: () => Promise<void>;
  onSyncWatchlistAndLive?: () => Promise<{
    profiles: Array<Omit<SyncedPlayerProfile, 'id'> & { id?: string }>;
    games: DiscoveredGameResult[];
  }>;
  onAddWatchlist?: (platform: 'lichess' | 'chesscom', username: string) => Promise<void>;
  onRemoveWatchlist?: (watchId: string) => Promise<void>;
  onSaveDiscoveredGame?: (item: DiscoveredGameResult) => Promise<void>;
  onOneClickRecapGame?: (game: ParsedGame) => void;
  onLoadIntoStudio: (game: ParsedGame) => void;
  onLoadPlaylistIntoStudio: (
    games: ParsedGame[],
    seriesTitle?: string,
    options?: { climaxOnly?: boolean; pacingMode?: 'full' | 'climax' | 'fast_opening' }
  ) => void;
  onSendGamesToBatchQueue?: (games: ParsedGame[], seriesTitle?: string) => void;
  onLoadIntoAnalyzer: (game: ParsedGame) => void;
}

type ImportMode = 'smart' | 'pgn' | 'file' | 'fen' | 'url' | 'profile' | 'database' | 'traps';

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

function resolveApiUrl(path: string): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const base = typeof configured === 'string' ? configured.trim().replace(/\/+$/, '') : '';
  return base ? `${base}${path}` : path;
}

export const ImportCenter: React.FC<ImportCenterProps> = ({
  t,
  lang,
  appSettings,
  cloudUser,
  watchlist = [],
  playerProfiles = [],
  savedGameIds,
  cloudSyncing = false,
  onSignInGoogle,
  onSyncWatchlistAndLive,
  onAddWatchlist,
  onRemoveWatchlist,
  onSaveDiscoveredGame,
  onOneClickRecapGame,
  onLoadIntoStudio,
  onLoadPlaylistIntoStudio,
  onSendGamesToBatchQueue,
  onLoadIntoAnalyzer,
}) => {
  const [mode, setMode] = useState<ImportMode>('smart');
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

  // Smart Discovery & Live Sync State
  const [smartQuery, setSmartQuery] = useState('');
  const [eraFilter, setEraFilter] = useState<'all' | 'modern' | 'classic'>('all');
  const [minEloFilter, setMinEloFilter] = useState<number>(0);
  const [maxPliesFilter, setMaxPliesFilter] = useState<number>(0);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'broadcasts' | 'masters' | 'players'>('all');
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartError, setSmartError] = useState<string | null>(null);
  const [discoveredGames, setDiscoveredGames] = useState<DiscoveredGameResult[]>([]);
  const [detectedHint, setDetectedHint] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<'relevance' | 'drama'>('relevance');

  const [broadcasts, setBroadcasts] = useState<LiveBroadcastTournament[]>([]);
  const [broadcastsLoading, setBroadcastsLoading] = useState(false);
  const [activeRoundId, setActiveRoundId] = useState<string | null>(null);
  const [recapLoadingRoundId, setRecapLoadingRoundId] = useState<string | null>(null);
  const [activeRoundMeta, setActiveRoundMeta] = useState<{ tourName: string; roundName: string } | null>(null);

  const [newWatchPlatform, setNewWatchPlatform] = useState<'lichess' | 'chesscom'>('lichess');
  const [newWatchUser, setNewWatchUser] = useState('');
  const [watchSyncing, setWatchSyncing] = useState(false);
  const [localProfiles, setLocalProfiles] = useState<SyncedPlayerProfile[]>([]);
  const [localSavedSet, setLocalSavedSet] = useState<Set<string>>(() => new Set());
  const [selectedDiscoveredIds, setSelectedDiscoveredIds] = useState<Set<string>>(() => new Set());
  const resultsSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelectedDiscoveredIds(new Set());
  }, [discoveredGames]);

  const scrollToResultsOnMobile = () => {
    setTimeout(() => {
      resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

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

  const effectiveProfiles = playerProfiles.length > 0 ? playerProfiles : localProfiles;

  const sortedDiscoveredGames = useMemo(() => {
    if (sortMode === 'drama') {
      return [...discoveredGames].sort(
        (a, b) => (b.dramaScore || 0) - (a.dramaScore || 0) || b.avgElo - a.avgElo
      );
    }
    return discoveredGames;
  }, [discoveredGames, sortMode]);

  // Load initial live broadcasts & featured GM matches when entering Smart tab
  useEffect(() => {
    if (mode !== 'smart') return;
    if (broadcasts.length === 0 && !broadcastsLoading) {
      setBroadcastsLoading(true);
      fetchLiveBroadcasts()
        .then((tours) => setBroadcasts(tours))
        .catch(() => {})
        .finally(() => setBroadcastsLoading(false));
    }
    if (discoveredGames.length === 0 && !smartLoading && !smartQuery.trim()) {
      setSmartLoading(true);
      fetchRecentFinishedMatches({
        watchlist:
          watchlist.length > 0
            ? watchlist.map((w) => ({ platform: w.platform, username: w.username }))
            : DEFAULT_GM_WATCHLIST.map((d) => ({ platform: d.platform, username: d.username })),
        minElo: 2500,
        lang,
      })
        .then((games) => {
          if (games.length > 0) {
            setDiscoveredGames(games);
            setDetectedHint(
              lang === 'ar'
                ? 'أحدث مباريات البطولات العالمية والأساتذة'
                : 'Latest SuperGM Broadcasts & Tracked Stars'
            );
          }
        })
        .catch(() => {})
        .finally(() => setSmartLoading(false));
    }
  }, [mode, broadcasts.length, broadcastsLoading]);

  const handleSmartSearch = async (override?: {
    query?: string;
    era?: 'all' | 'modern' | 'classic';
    minElo?: number;
  }) => {
    const queryToUse = override?.query !== undefined ? override.query : smartQuery;
    const eraToUse = override?.era !== undefined ? override.era : eraFilter;
    const minEloToUse = override?.minElo !== undefined ? override.minElo : minEloFilter;
    if (override?.query !== undefined) setSmartQuery(override.query);
    if (override?.era !== undefined) setEraFilter(override.era);
    if (override?.minElo !== undefined) setMinEloFilter(override.minElo);

    setSmartLoading(true);
    setSmartError(null);
    setDetectedHint(null);
    try {
      const res = await runSmartChessSearch(
        {
          query: queryToUse,
          era: eraToUse,
          minElo: minEloToUse,
          maxPlies: maxPliesFilter,
          sourceFilter,
        },
        watchlist
      );
      setDiscoveredGames(res.games);
      const hints = [
        ...(res.detectedPlayers || []),
        ...(res.detectedOpening ? [res.detectedOpening] : []),
      ];
      if (hints.length > 0) {
        setDetectedHint(hints.join(' · '));
      }
      if (res.games.length === 0) {
        setSmartError(
          lang === 'ar'
            ? 'لم نجد مباريات مطابقة تماماً لهذه الشروط. جرّب تخفيف فلتر التصنيف أو كتابة اسم اللاعب.'
            : 'No games matched these exact filters. Try lowering the min ELO or broadening your query.'
        );
      } else {
        scrollToResultsOnMobile();
      }
    } catch (err) {
      setSmartError(err instanceof Error ? err.message : 'Smart search failed.');
    } finally {
      setSmartLoading(false);
    }
  };

  const handleLoadBroadcastRound = async (
    roundId: string,
    tourName: string,
    roundName = ''
  ) => {
    setActiveRoundId(roundId);
    setActiveRoundMeta({ tourName, roundName });
    setSmartLoading(true);
    setSmartError(null);
    try {
      const games = await fetchBroadcastRoundGames(roundId, tourName);
      setDiscoveredGames(games);
      setDetectedHint(`${tourName}${roundName ? ` · ${roundName}` : ''} (${games.length})`);
      if (games.length > 0) {
        scrollToResultsOnMobile();
      } else {
        setSmartError(
          lang === 'ar'
            ? 'لم تبدأ النقلات في هذه الجولة بعد أو لم تُسجَّل مبارياتها حتى الآن.'
            : 'No moves recorded in this round yet.'
        );
      }
    } catch (err) {
      setSmartError(err instanceof Error ? err.message : 'Could not fetch round PGNs.');
    } finally {
      setSmartLoading(false);
    }
  };

  const handleLoadBroadcastTournament = async (tourId: string, tourName: string) => {
    setActiveRoundId(tourId);
    setActiveRoundMeta({ tourName, roundName: '' });
    setSmartLoading(true);
    setSmartError(null);
    try {
      const games = await fetchBroadcastTournamentGames(tourId, tourName, 80);
      setDiscoveredGames(games);
      setDetectedHint(`${tourName} (${games.length})`);
      if (games.length > 0) {
        scrollToResultsOnMobile();
      } else {
        setSmartError(
          lang === 'ar'
            ? 'لا توجد مباريات متاحة في هذه البطولة بعد.'
            : 'No games available in this tournament yet.'
        );
      }
    } catch (err) {
      setSmartError(err instanceof Error ? err.message : 'Could not fetch broadcast games.');
    } finally {
      setSmartLoading(false);
    }
  };

  const handleGenerateTournamentRoundRecap = async (
    roundId: string,
    tourName: string,
    roundName: string
  ) => {
    setRecapLoadingRoundId(roundId);
    setSmartError(null);
    try {
      const games = await fetchBroadcastRoundGames(roundId, tourName);
      const recap = buildTournamentRoundRecap(games, tourName, roundName, lang, 4);
      if (!recap) {
        setSmartError(
          lang === 'ar'
            ? 'لا توجد مباريات منتهية كافية في هذه الجولة لإنشاء ملخص بعد.'
            : 'Not enough finished games in this round yet to build a recap.'
        );
        return;
      }
      onLoadPlaylistIntoStudio(recap.playlistGames, recap.summaryHeadline);
    } catch (err) {
      setSmartError(err instanceof Error ? err.message : 'Could not build tournament round recap.');
    } finally {
      setRecapLoadingRoundId(null);
    }
  };

  const handleSyncWatchlistNow = async () => {
    setWatchSyncing(true);
    setSmartError(null);
    try {
      if (onSyncWatchlistAndLive) {
        const synced = await onSyncWatchlistAndLive();
        if (synced.games.length > 0) {
          setDiscoveredGames(synced.games);
        }
        if (!cloudUser && synced.profiles.length > 0) {
          setLocalProfiles(
            synced.profiles.map((p, idx) => ({
              ...p,
              id: p.id || `loc_${idx}`,
            }))
          );
        }
      } else {
        const accounts =
          watchlist.length > 0
            ? watchlist.map((w) => ({ platform: w.platform, username: w.username }))
            : DEFAULT_GM_WATCHLIST.map((d) => ({ platform: d.platform, username: d.username }));
        const synced = await syncWatchlistPlayers(accounts, 4);
        setLocalProfiles(
          synced.profiles.map((p, idx) => ({
            ...p,
            id: p.id || `loc_${idx}`,
          }))
        );
        if (synced.games.length > 0) setDiscoveredGames(synced.games);
      }
    } catch (err) {
      setSmartError(err instanceof Error ? err.message : 'Watchlist sync failed.');
    } finally {
      setWatchSyncing(false);
    }
  };

  const handleAddWatchlistAccount = async () => {
    const clean = newWatchUser.trim();
    if (!clean) return;
    setWatchSyncing(true);
    setSmartError(null);
    try {
      if (onAddWatchlist) {
        await onAddWatchlist(newWatchPlatform, clean);
      }
      const synced = await syncWatchlistPlayers([{ platform: newWatchPlatform, username: clean }], 5);
      if (synced.profiles.length > 0) {
        setLocalProfiles((prev) => [
          ...synced.profiles.map((p, i) => ({ ...p, id: p.id || `add_${i}` })),
          ...prev,
        ]);
      }
      if (synced.games.length > 0) {
        setDiscoveredGames(synced.games);
      }
      setNewWatchUser('');
    } catch (err) {
      setSmartError(err instanceof Error ? err.message : 'Could not add player.');
    } finally {
      setWatchSyncing(false);
    }
  };

  const handleSaveDiscovered = async (item: DiscoveredGameResult) => {
    if (onSaveDiscoveredGame) {
      await onSaveDiscoveredGame(item);
    }
    setLocalSavedSet((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });
  };

  const handleProfileImport = async () => {
    const cleanUser = profileUser.trim();
    if (!cleanUser) return;
    setProfileLoading(true);
    setProfileError(null);
    try {
      let importedGames: RemoteProfileGame[] = [];
      let serverFailed = false;
      try {
        const res = await fetch(resolveApiUrl('/api/import-profile'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform: profilePlatform,
            username: cleanUser,
            max: 12,
          }),
          signal: AbortSignal.timeout(12000),
        });
        const rawText = await res.text();
        const data = JSON.parse(rawText) as { games?: RemoteProfileGame[]; error?: string };
        if (res.ok) {
          importedGames = data.games || [];
        } else {
          serverFailed = true;
        }
      } catch {
        serverFailed = true;
      }

      if (serverFailed || importedGames.length === 0) {
        const direct = await syncWatchlistPlayers(
          [{ platform: profilePlatform, username: cleanUser }],
          12
        );
        if (direct.games.length > 0) {
          importedGames = direct.games.map((g) => ({
            id: g.id,
            white: g.white,
            black: g.black,
            whiteRating: g.whiteElo > 0 ? String(g.whiteElo) : '?',
            blackRating: g.blackElo > 0 ? String(g.blackElo) : '?',
            result: g.result,
            date: g.date,
            opening: g.opening,
            speed: g.tags[0] || profilePlatform,
            url: g.url || '',
            pgn: g.pgn,
          }));
        }
      }

      setProfileGames(importedGames);
      if (importedGames.length === 0) {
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
      const res = await fetch(resolveApiUrl('/api/import-url'), {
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

  const smartTabLabel =
    lang === 'ar' ? 'البحث الذكي والتزامن' : 'Smart Discovery & Live Sync';

  return (
    <div className="space-y-6 pb-10 min-w-0">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-white">{t.importCenter.title}</h1>
        <p className="text-xs sm:text-sm text-gray-400 mt-1">{t.importCenter.subtitle}</p>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {(
          [
            ['smart', smartTabLabel, Sparkles],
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
            className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === id
                ? 'bg-[#D4A853] text-[#0B0D11]'
                : 'bg-[#12151C] border border-white/10 text-gray-300 hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Smart Discovery, Live Tournaments & Cloud Watchlist Sync */}
      {mode === 'smart' && (
        <div className="space-y-6">
          {/* Cloud Status & Instant Sync Strip */}
          <div className="rounded-2xl border border-[#D4A853]/30 bg-[#12151C] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-[#D4A853]/15 text-[#D4A853]">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">
                  {cloudUser
                    ? lang === 'ar'
                      ? `متصل بقاعدة البيانات السحابية (${cloudUser.displayName || cloudUser.email})`
                      : `Connected to Cloud DB (${cloudUser.displayName || cloudUser.email})`
                    : lang === 'ar'
                    ? 'سجّل الدخول لحفظ المباريات والتصنيفات وقائمة الأساتذة سحابياً'
                    : 'Sign in with Google to save games, live ELO ratings & watchlist across devices'}
                </p>
                <p className="text-[11px] text-gray-400">
                  {lang === 'ar'
                    ? `${watchlist.length || DEFAULT_GM_WATCHLIST.length} حساب متابَع · ${effectiveProfiles.length} تصنيف محدث`
                    : `${watchlist.length || DEFAULT_GM_WATCHLIST.length} tracked accounts · ${effectiveProfiles.length} synced rating profiles`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={watchSyncing || cloudSyncing}
                onClick={handleSyncWatchlistNow}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${watchSyncing || cloudSyncing ? 'animate-spin' : ''}`} />
                <span>
                  {lang === 'ar' ? 'مزامنة الأساتذة والبطولات الآن' : 'Sync Live GMs & Ratings'}
                </span>
              </button>
              {!cloudUser && onSignInGoogle && (
                <button
                  type="button"
                  onClick={() => onSignInGoogle()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'دخول Google' : 'Sign in Google'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Natural Language Smart Request & Filters */}
          <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 sm:p-5 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D4A853]" />
                <span>
                  {lang === 'ar'
                    ? 'اطلب أي مباراة فوراً (بحث ذكي بالعربية أو الإنجليزية)'
                    : 'Instant Smart Game Finder (Modern & Classic)'}
                </span>
              </h2>
              {detectedHint && (
                <span className="text-[11px] font-mono text-[#D4A853]">{detectedHint}</span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
                <input
                  type="text"
                  value={smartQuery}
                  onChange={(e) => setSmartQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSmartSearch();
                  }}
                  placeholder={
                    lang === 'ar'
                      ? 'مثال: أحدث مباريات كارلسن، أو تضحيات تال، أو صقلي ناجدورف...'
                      : 'e.g. Magnus Carlsen latest, Tal sacrifices, Sicilian Najdorf +2600...'
                  }
                  className="w-full rounded-xl bg-[#0B0D11] border border-white/12 ps-10 pe-4 py-2.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={smartLoading}
                onClick={() => handleSmartSearch()}
                className="px-5 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {smartLoading
                  ? lang === 'ar'
                    ? 'جاري الجلب...'
                    : 'Searching...'
                  : lang === 'ar'
                  ? 'جلب المباريات فوراً'
                  : 'Find Games Now'}
              </button>
            </div>

            {/* Filters Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <select
                value={eraFilter}
                onChange={(e) => setEraFilter(e.target.value as 'all' | 'modern' | 'classic')}
                className="rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-gray-200"
              >
                <option value="all">{lang === 'ar' ? 'الحقبة: الكل' : 'Era: All'}</option>
                <option value="modern">{lang === 'ar' ? 'حديثة (2015+)' : 'Modern (2015+)'}</option>
                <option value="classic">{lang === 'ar' ? 'كلاسيكية (<2015)' : 'Classic (<2015)'}</option>
              </select>

              <select
                value={minEloFilter}
                onChange={(e) => setMinEloFilter(Number(e.target.value))}
                className="rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-gray-200"
              >
                <option value={0}>{lang === 'ar' ? 'التصنيف: الكل' : 'Min ELO: Any'}</option>
                <option value={2400}>2400+ IM/GM</option>
                <option value={2600}>2600+ Top GM</option>
                <option value={2700}>2700+ SuperGM</option>
              </select>

              <select
                value={maxPliesFilter}
                onChange={(e) => setMaxPliesFilter(Number(e.target.value))}
                className="rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-gray-200"
              >
                <option value={0}>{lang === 'ar' ? 'الطول: أي طول' : 'Length: Any'}</option>
                <option value={50}>{lang === 'ar' ? 'سريعة (<= 25 نقلة)' : 'Short (<=25 moves)'}</option>
                <option value={80}>{lang === 'ar' ? 'متوسطة (<= 40 نقلة)' : 'Medium (<=40 moves)'}</option>
              </select>

              <select
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(e.target.value as 'all' | 'broadcasts' | 'masters' | 'players')
                }
                className="rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-gray-200"
              >
                <option value="all">{lang === 'ar' ? 'المصدر: الكل' : 'Source: All'}</option>
                <option value="broadcasts">{lang === 'ar' ? 'البطولات المباشرة' : 'Live Broadcasts'}</option>
                <option value="players">{lang === 'ar' ? 'حسابات الأساتذة' : 'Tracked Players'}</option>
                <option value="masters">{lang === 'ar' ? 'أرشيف الأساتذة OTB' : 'Masters OTB'}</option>
              </select>
            </div>

            {/* Quick Smart Request Buttons */}
            <div className="flex flex-wrap gap-2">
              {QUICK_SMART_REQUESTS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() =>
                    handleSmartSearch({
                      query: chip.query,
                      era: chip.era || 'all',
                      minElo: chip.minElo || 0,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#0B0D11] hover:bg-white/10 border border-white/10 text-[11px] font-medium text-gray-200 cursor-pointer transition-colors"
                >
                  {lang === 'ar' ? chip.labelAr : chip.labelEn}
                </button>
              ))}
            </div>

            {smartError && <p className="text-xs text-amber-300">{smartError}</p>}
          </div>

          {/* Live Official Broadcast Tournaments & Tracked GMs Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
            {/* Official Broadcasts */}
            <div className="lg:col-span-6 min-w-0 rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white flex items-center gap-2">
                  <Radio className="w-4 h-4 text-rose-400" />
                  <span>
                    {lang === 'ar'
                      ? 'البطولات الرسمية الجارية والحديثة'
                      : 'Official Live & Recent Broadcasts'}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setBroadcastsLoading(true);
                    fetchLiveBroadcasts()
                      .then(setBroadcasts)
                      .catch(() => {})
                      .finally(() => setBroadcastsLoading(false));
                  }}
                  className="text-[11px] text-[#D4A853] hover:underline cursor-pointer"
                >
                  {broadcastsLoading ? '...' : lang === 'ar' ? 'تحديث' : 'Refresh'}
                </button>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pe-1">
                {broadcasts.slice(0, 8).map((tour) => {
                  const liveRounds = tour.rounds.filter((r) => r.ongoing);
                  const finishedRounds = tour.rounds.filter((r) => r.finished && !r.ongoing);
                  const playedOrLive = [...liveRounds, ...[...finishedRounds].reverse()];
                  const hasOnlyUpcoming = playedOrLive.length === 0 && tour.rounds.length > 0;
                  const visibleRounds = (playedOrLive.length > 0 ? playedOrLive : tour.rounds).slice(0, 5);
                  const targetRound =
                    tour.rounds.find((r) => r.id === activeRoundId) ||
                    [...tour.rounds].reverse().find((r) => r.finished) ||
                    tour.rounds.find((r) => r.ongoing) ||
                    tour.rounds[0];

                  return (
                    <div
                      key={tour.id}
                      className="rounded-xl bg-[#0B0D11] border border-white/8 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{tour.name}</p>
                          {tour.description && (
                            <p className="text-[10px] text-gray-400 truncate mt-0.5">
                              {tour.description}
                            </p>
                          )}
                        </div>
                        {tour.ongoing && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold shrink-0">
                            LIVE
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap gap-1.5">
                          {visibleRounds.length > 0 ? (
                            <>
                              {visibleRounds.map((r) => {
                                const isActive = activeRoundId === r.id;
                                const isLiveRound = Boolean(r.ongoing);
                                return (
                                  <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => handleLoadBroadcastRound(r.id, tour.name, r.name)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                                      isActive
                                        ? 'bg-[#D4A853] text-[#0B0D11]'
                                        : isLiveRound
                                        ? 'bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200'
                                        : 'bg-white/8 hover:bg-white/15 text-gray-200'
                                    }`}
                                  >
                                    {isLiveRound && (
                                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                                    )}
                                    <span>{r.name}</span>
                                    {hasOnlyUpcoming && (
                                      <span className="text-[9px] text-gray-400">
                                        {lang === 'ar' ? '· قادم' : '· Soon'}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                              {playedOrLive.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleLoadBroadcastTournament(tour.id, tour.name)}
                                  className={`px-2.5 py-1 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                                    activeRoundId === tour.id
                                      ? 'bg-[#D4A853] text-[#0B0D11]'
                                      : 'bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300'
                                  }`}
                                >
                                  {lang === 'ar' ? 'كل الجولات' : 'All Games'}
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleLoadBroadcastTournament(tour.id, tour.name)}
                              className="px-2.5 py-1 rounded text-[10px] font-semibold cursor-pointer bg-white/8 hover:bg-white/15 text-gray-200"
                            >
                              {lang === 'ar' ? 'جلب مباريات البطولة' : 'Load Tournament'}
                            </button>
                          )}
                        </div>
                        {targetRound && !hasOnlyUpcoming && (() => {
                          const busy = recapLoadingRoundId === targetRound.id;
                          return (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleGenerateTournamentRoundRecap(
                                  targetRound.id,
                                  tour.name,
                                  targetRound.name
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>
                                {busy
                                  ? '...'
                                  : lang === 'ar'
                                  ? 'ملخص الجولة'
                                  : 'Round Recap'}
                              </span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
                {broadcasts.length === 0 && !broadcastsLoading && (
                  <p className="text-xs text-gray-500 py-4 text-center">
                    {lang === 'ar'
                      ? 'اضغط تحديث لتحميل البطولات المباشرة من Lichess.'
                      : 'Click Refresh to load live tournaments from Lichess Broadcasts.'}
                  </p>
                )}
              </div>
            </div>

            {/* Tracked GM Watchlist & Live Ratings */}
            <div className="lg:col-span-6 min-w-0 rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-3">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#D4A853]" />
                <span>
                  {lang === 'ar'
                    ? 'قائمة متابعة اللاعبين وتصنيفاتهم الحية'
                    : 'Tracked Watchlist & Live Ratings'}
                </span>
              </h3>

              <div className="flex flex-wrap sm:flex-nowrap gap-2 min-w-0">
                <select
                  value={newWatchPlatform}
                  onChange={(e) => setNewWatchPlatform(e.target.value as 'lichess' | 'chesscom')}
                  className="rounded-lg bg-[#0B0D11] border border-white/12 px-2.5 py-2 text-xs text-white shrink-0"
                >
                  <option value="lichess">Lichess</option>
                  <option value="chesscom">Chess.com</option>
                </select>
                <input
                  type="text"
                  value={newWatchUser}
                  onChange={(e) => setNewWatchUser(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddWatchlistAccount();
                  }}
                  placeholder={lang === 'ar' ? 'اسم المستخدم (مثل DrNykterstein)' : 'Username (e.g. Hikaru)'}
                  dir="ltr"
                  className="flex-1 min-w-[120px] rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={watchSyncing}
                  onClick={handleAddWatchlistAccount}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'متابعة' : 'Track'}</span>
                </button>
              </div>

              {/* Synced Ratings Badges */}
              <div className="space-y-1.5 max-h-52 overflow-y-auto pe-1">
                {effectiveProfiles.length > 0 ? (
                  effectiveProfiles.map((prof) => {
                    const watchDoc = watchlist.find(
                      (w) =>
                        w.platform === prof.platform &&
                        w.username.toLowerCase() === (prof.username || '').toLowerCase()
                    );
                    return (
                      <div
                        key={prof.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#0B0D11] border border-white/8 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {prof.title ? `${prof.title} ` : ''}
                            {prof.name}{' '}
                            <span className="text-[10px] font-mono text-gray-400">
                              ({prof.platform})
                            </span>
                          </p>
                          <p className="text-[10px] font-mono text-[#D4A853] mt-0.5">
                            {prof.blitzRating > 0 ? `Blitz ${prof.blitzRating}` : ''}{' '}
                            {prof.rapidRating > 0 ? `· Rapid ${prof.rapidRating}` : ''}{' '}
                            {prof.bulletRating > 0 ? `· Bullet ${prof.bulletRating}` : ''}{' '}
                            {prof.fideRating > 0 ? `· FIDE ${prof.fideRating}` : ''}
                          </p>
                        </div>
                        {watchDoc && onRemoveWatchlist && (
                          <button
                            type="button"
                            onClick={() => onRemoveWatchlist(watchDoc.id)}
                            className="p-1.5 rounded text-gray-500 hover:text-red-400 cursor-pointer"
                            aria-label="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {DEFAULT_GM_WATCHLIST.slice(0, 4).map((seed) => (
                      <button
                        key={`${seed.platform}_${seed.username}`}
                        type="button"
                        onClick={() => handleSyncWatchlistNow()}
                        className="text-start rounded-xl bg-[#0B0D11] hover:bg-white/5 border border-white/8 p-2.5 cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-white truncate">{seed.displayName}</p>
                        <p className="text-[10px] font-mono text-gray-400">
                          {seed.platform} · @{seed.username}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Discovered Games Results */}
          {sortedDiscoveredGames.length > 0 && (() => {
            const targetDiscovered =
              selectedDiscoveredIds.size > 0
                ? sortedDiscoveredGames.filter((dg) => selectedDiscoveredIds.has(dg.id))
                : sortedDiscoveredGames;
            const buildParsedSelection = (maxItems: number): ParsedGame[] =>
              targetDiscovered
                .slice(0, maxItems)
                .map((dg) => parsePgnOrFen(dg.pgn).game)
                .filter((g): g is ParsedGame => Boolean(g));
            const tournamentTitle =
              activeRoundMeta?.tourName ||
              detectedHint ||
              (lang === 'ar' ? `تحليل البطولة (${targetDiscovered.length} مباريات)` : `Tournament (${targetDiscovered.length} Games)`);

            return (
            <div ref={resultsSectionRef} className="space-y-3 scroll-mt-4">
              <div className="rounded-xl bg-[#12151C] border border-[#D4A853]/30 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-bold text-white">
                      {lang === 'ar'
                        ? `تم العثور على ${sortedDiscoveredGames.length} مباراة`
                        : `${sortedDiscoveredGames.length} Games Discovered`}
                      {selectedDiscoveredIds.size > 0 && (
                        <span className="ms-1.5 text-[#D4A853]">
                          ({lang === 'ar' ? `محدد: ${selectedDiscoveredIds.size}` : `${selectedDiscoveredIds.size} selected`})
                        </span>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setSortMode((prev) => (prev === 'drama' ? 'relevance' : 'drama'))
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        sortMode === 'drama'
                          ? 'bg-orange-500/20 border-orange-500/40 text-orange-300'
                          : 'bg-[#0B0D11] border-white/12 text-gray-300'
                      }`}
                    >
                      <Flame className="w-3 h-3" />
                      <span>
                        {lang === 'ar'
                          ? sortMode === 'drama'
                            ? 'مرتبة حسب الإثارة 🔥'
                            : 'ترتيب حسب الإثارة'
                          : sortMode === 'drama'
                          ? 'Sorted by Drama 🔥'
                          : 'Sort by Drama'}
                      </span>
                    </button>
                  </div>

                  {/* Quick multi-select controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedDiscoveredIds(
                          new Set(sortedDiscoveredGames.slice(0, 24).map((g) => g.id))
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-[#0B0D11] hover:bg-white/10 border border-white/12 text-[10px] font-semibold text-gray-200 cursor-pointer"
                    >
                      {lang === 'ar' ? 'تحديد الكل (حتى 24)' : 'Select All (up to 24)'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedDiscoveredIds(
                          new Set(
                            sortedDiscoveredGames
                              .filter((g) => g.result === '1-0' || g.result === '0-1')
                              .slice(0, 24)
                              .map((g) => g.id)
                          )
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-[#0B0D11] hover:bg-white/10 border border-white/12 text-[10px] font-semibold text-emerald-300 cursor-pointer"
                    >
                      {lang === 'ar' ? 'الحاسمة فقط (1-0 / 0-1)' : 'Decisive Only'}
                    </button>
                    {selectedDiscoveredIds.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedDiscoveredIds(new Set())}
                        className="px-2 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-[10px] font-semibold text-red-300 cursor-pointer"
                      >
                        {lang === 'ar' ? 'إلغاء التحديد' : 'Clear'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Rich Multi-Game Tournament Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/8">
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = buildParsedSelection(24);
                      if (parsed.length > 0) {
                        onLoadPlaylistIntoStudio(parsed, tournamentTitle, {
                          climaxOnly: true,
                          pacingMode: 'climax',
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar'
                        ? `فيديو البطولة الكامل · ذروة كل مباراة + الترتيب (${Math.min(24, targetDiscovered.length)})`
                        : `Full Tournament · Climax + Standings (${Math.min(24, targetDiscovered.length)})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const parsed = buildParsedSelection(16);
                      if (parsed.length > 0) {
                        onLoadPlaylistIntoStudio(parsed, tournamentTitle, {
                          climaxOnly: false,
                          pacingMode: 'fast_opening',
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/16 border border-white/15 text-white text-xs font-bold cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#D4A853]" />
                    <span>
                      {lang === 'ar'
                        ? `جميع النقلات + الترتيب (${Math.min(16, targetDiscovered.length)})`
                        : `All Moves + Standings (${Math.min(16, targetDiscovered.length)})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const recap = buildTournamentRoundRecap(
                        targetDiscovered,
                        activeRoundMeta?.tourName || detectedHint || 'Chess Highlights',
                        activeRoundMeta?.roundName || '',
                        lang,
                        4
                      );
                      if (recap) {
                        onLoadPlaylistIntoStudio(recap.playlistGames, recap.summaryHeadline, {
                          climaxOnly: false,
                          pacingMode: 'fast_opening',
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar'
                        ? 'ملخص أبرز 4 مباريات درامية'
                        : 'Top 4 Drama Recap'}
                    </span>
                  </button>

                  {onSendGamesToBatchQueue && (
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = buildParsedSelection(16);
                        if (parsed.length > 0) {
                          onSendGamesToBatchQueue(parsed, tournamentTitle);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 text-xs font-bold cursor-pointer"
                    >
                      <Clapperboard className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar'
                          ? `إرسال لطابور الفيديوهات المنفصلة (${Math.min(16, targetDiscovered.length)})`
                          : `Send to Separate Video Queue (${Math.min(16, targetDiscovered.length)})`}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {sortedDiscoveredGames.map((item) => {
                  const isSaved = savedGameIds?.has(item.id) || localSavedSet.has(item.id);
                  const isChecked = selectedDiscoveredIds.has(item.id);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                        isChecked
                          ? 'border-[#D4A853] bg-[#D4A853]/8'
                          : 'border-white/10 bg-[#12151C]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                setSelectedDiscoveredIds((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(item.id);
                                  else next.delete(item.id);
                                  return next;
                                });
                              }}
                              aria-label={item.title}
                              className="w-3.5 h-3.5 accent-[#D4A853] cursor-pointer"
                            />
                            <span className="px-2 py-0.5 rounded bg-white/8 text-[#D4A853]">
                              {item.source.replace('_', ' ')} · {item.year}
                            </span>
                            {typeof item.dramaScore === 'number' && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-300 font-bold">
                                <Flame className="w-2.5 h-2.5" />
                                <span>{item.dramaScore}</span>
                              </span>
                            )}
                          </div>
                          <span className="text-gray-300">
                            {item.result} · {item.totalPlies} plies
                          </span>
                        </div>
                        <p className="text-xs font-bold text-white leading-snug">
                          {item.white} {item.whiteElo > 0 ? `(${item.whiteElo})` : ''} vs{' '}
                          {item.black} {item.blackElo > 0 ? `(${item.blackElo})` : ''}
                        </p>
                        <p className="text-[11px] text-gray-400 line-clamp-1">
                          {item.eco} · {item.opening}
                        </p>
                        <p className="text-[10px] text-gray-500 line-clamp-1">{item.event}</p>
                        {item.dramaBadges && item.dramaBadges.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {item.dramaBadges.slice(0, 2).map((badge) => (
                              <span
                                key={badge}
                                className="px-1.5 py-0.5 rounded bg-white/6 text-[10px] text-[#D4A853]"
                              >
                                {badge}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 pt-2 border-t border-white/8">
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = parsePgnOrFen(item.pgn);
                            if (parsed.game) onLoadIntoStudio(parsed.game);
                          }}
                          className="flex-1 py-2 px-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                        >
                          {t.actions.openInStudio}
                        </button>
                        {onOneClickRecapGame && (
                          <button
                            type="button"
                            onClick={() => {
                              const parsed = parsePgnOrFen(item.pgn);
                              if (parsed.game) onOneClickRecapGame(parsed.game);
                            }}
                            title={lang === 'ar' ? 'إنتاج فوري بضغطة واحدة' : '1-Click Match Recap'}
                            className="p-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 cursor-pointer"
                          >
                            <Sparkles className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = parsePgnOrFen(item.pgn);
                            if (parsed.game) onLoadIntoAnalyzer(parsed.game);
                          }}
                          className="py-2 px-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-white text-xs font-medium cursor-pointer"
                        >
                          {t.nav.analyze}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveDiscovered(item)}
                          title={lang === 'ar' ? 'حفظ في قاعدة البيانات' : 'Save to Database'}
                          className={`p-2 rounded-lg border cursor-pointer ${
                            isSaved
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                              : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
                          }`}
                        >
                          {isSaved ? (
                            <BookmarkCheck className="w-4 h-4" />
                          ) : (
                            <BookmarkPlus className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            );
          })()}
        </div>
      )}

      {/* PGN Paste */}
      {mode === 'pgn' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
          <div className="lg:col-span-7 min-w-0 rounded-2xl border border-white/10 bg-[#12151C] p-4 sm:p-5 space-y-4">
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

          <div className="lg:col-span-5 min-w-0 rounded-2xl border border-white/10 bg-[#12151C] p-4 sm:p-5 flex flex-col justify-center">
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
                    className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-[#0B0D11] border border-white/10"
                  >
                    <div className="min-w-0">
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
          <div className="lg:col-span-7 min-w-0 rounded-2xl border border-white/10 bg-[#12151C] p-4 sm:p-5 space-y-4">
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
          <div className="lg:col-span-5 min-w-0 rounded-2xl border border-white/10 bg-[#12151C] p-4 sm:p-5 flex justify-center">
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
