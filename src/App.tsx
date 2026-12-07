import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Clapperboard,
  Cpu,
  FileUp,
  Film,
  Flame,
  FolderKanban,
  Globe,
  Home,
  LayoutGrid,
  LayoutTemplate,
  Menu,
  RefreshCw,
  Settings,
  Sparkles,
  Swords,
  Wrench,
  X,
} from 'lucide-react';
import { HomeDashboard } from './components/HomeDashboard';
import { VideoStudio } from './components/VideoStudio';
import { GameAnalyzer } from './components/GameAnalyzer';
import { PlayBotsArena } from './components/PlayBotsArena';
import { ImportCenter } from './components/ImportCenter';
import { TemplatesGallery } from './components/TemplatesGallery';
import { VideoLibrary } from './components/VideoLibrary';
import { GamesLibrary } from './components/GamesLibrary';
import { ChessTools } from './components/ChessTools';
import { SettingsView } from './components/SettingsView';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { CURATED_GAMES } from './data/masterGames';
import { createSettingsFromTemplate } from './data/themesAndTemplates';
import { TRANSLATIONS } from './i18n/translations';
import {
  exitNativeApp,
  initAndroidShell,
  isNativeAndroid,
  registerAndroidBackButton,
  setGlobalHapticsEnabled,
  setRuntimeApiBaseUrl,
  triggerHaptic,
} from './services/androidNativeService';
import { parsePgnOrFen } from './services/chessService';
import { pickShortsHighlightByDuration } from './services/matchDramaService';
import { findLocalPlayerPortrait } from './services/playerPortraitService';
import {
  DEFAULT_APP_SETTINGS,
  clearAllStudioData,
  deleteProject,
  deleteSavedGame,
  getAllProjects,
  getAllSavedGames,
  loadAppSettings,
  renameProject,
  saveAppSettings,
  saveGameToLibrary,
  saveProject,
} from './services/storageService';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  DEFAULT_GM_WATCHLIST,
  fetchRecentFinishedMatches,
  syncWatchlistPlayers,
} from './services/chessDiscoveryService';
import {
  detectNewMatchAlerts,
  dispatchOsMatchNotification,
  getNotificationPermissionState,
  loadStoredAlerts,
  registerBackgroundRadarLifecycle,
  registerNativeNotificationTapHandler,
  requestMatchNotificationPermission,
  saveStoredAlerts,
  syncBackgroundRadarSchedule,
} from './services/matchRadarService';
import {
  deleteCloudGame,
  deleteWatchlistItem,
  ensureUserProfile,
  saveDiscoveredGameToCloud,
  saveGameToCloud,
  subscribeCloudGames,
  subscribePlayerProfiles,
  subscribeWatchlist,
  updateUserSyncSettings,
  upsertPlayerProfile,
  upsertWatchlistItem,
} from './services/cloudDbService';
import type {
  AppSettings,
  DiscoveredGameResult,
  MatchAlertItem,
  NavSection,
  ParsedGame,
  PlayerWatchlistItem,
  SavedGame,
  SyncedPlayerProfile,
  VideoProject,
  VideoSettings,
  VideoTemplateId,
} from './types/chess';

const INITIAL_PARSED = parsePgnOrFen(CURATED_GAMES[0].pgn).game!;

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected application error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D11] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-red-500/30 bg-[#12151C] p-6 space-y-4 text-center">
            <h2 className="text-lg font-bold text-red-400">Something went wrong</h2>
            <p className="text-xs text-gray-300 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 rounded-lg bg-[#D4A853] text-[#0B0D11] text-xs font-bold cursor-pointer"
            >
              Reload Studio View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [nav, setNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [activeGame, setActiveGame] = useState<ParsedGame>(INITIAL_PARSED);
  const [videoSettings, setVideoSettings] = useState<VideoSettings>(() =>
    createSettingsFromTemplate('cinematic_chess', {
      videoTitle: INITIAL_PARSED.title,
      whiteName: INITIAL_PARSED.headers.White,
      blackName: INITIAL_PARSED.headers.Black,
      whiteRating: INITIAL_PARSED.headers.WhiteElo,
      blackRating: INITIAL_PARSED.headers.BlackElo,
      tournamentName: INITIAL_PARSED.headers.Event,
      whiteAvatarUrl: findLocalPlayerPortrait(INITIAL_PARSED.headers.White)?.imageUrl,
      blackAvatarUrl: findLocalPlayerPortrait(INITIAL_PARSED.headers.Black)?.imageUrl,
    })
  );

  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [savedGames, setSavedGames] = useState<SavedGame[]>([]);
  const [cloudGames, setCloudGames] = useState<SavedGame[]>([]);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [watchlist, setWatchlist] = useState<PlayerWatchlistItem[]>([]);
  const [playerProfiles, setPlayerProfiles] = useState<SyncedPlayerProfile[]>([]);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const [previewProject, setPreviewProject] = useState<VideoProject | null>(null);
  const [botCustomStartFen, setBotCustomStartFen] = useState<string | null>(null);
  const [navHistory, setNavHistory] = useState<NavSection[]>([]);
  const [exitToast, setExitToast] = useState(false);
  const [authToast, setAuthToast] = useState<string | null>(null);
  const lastBackPressRef = useRef<number>(0);
  const bootSyncedUidRef = useRef<string | null>(null);

  // Match Radar & Notifications state
  const [recentFinishedGames, setRecentFinishedGames] = useState<DiscoveredGameResult[]>([]);
  const [radarAlerts, setRadarAlerts] = useState<MatchAlertItem[]>(() => loadStoredAlerts());
  const [radarBellOpen, setRadarBellOpen] = useState(false);
  const [activeBannerAlert, setActiveBannerAlert] = useState<MatchAlertItem | null>(null);
  const [radarLoading, setRadarLoading] = useState(false);
  const [autoRecapSignal, setAutoRecapSignal] = useState(0);
  const [batchQueueSeed, setBatchQueueSeed] = useState<{
    id: number;
    games: ParsedGame[];
    title?: string;
  } | null>(null);
  const [notifPermission, setNotifPermission] = useState<'granted' | 'denied' | 'prompt' | 'unsupported'>('prompt');

  const latestAppSettingsRef = useRef(appSettings);
  latestAppSettingsRef.current = appSettings;
  const latestWatchlistRef = useRef(watchlist);
  latestWatchlistRef.current = watchlist;
  const latestRadarAlertsRef = useRef(radarAlerts);
  latestRadarAlertsRef.current = radarAlerts;
  const bootRadarScannedRef = useRef(false);
  const nativeNotifAskedRef = useRef(false);

  const lang = appSettings.language;
  const t = TRANSLATIONS[lang];

  // Hydrate IndexedDB & initialize native Android shell on boot
  useEffect(() => {
    initAndroidShell().catch(() => {});
    loadAppSettings()
      .then((loaded) => {
        setRuntimeApiBaseUrl(loaded.cloudServerUrl);
        setAppSettings(loaded);
        setVideoSettings((prev) => ({
          ...prev,
          ...(loaded.defaultChannelWatermark?.trim()
            ? { channelWatermark: loaded.defaultChannelWatermark.trim() }
            : {}),
          ...(loaded.defaultYoutubeSubscribePrompt !== undefined
            ? { youtubeSubscribePrompt: loaded.defaultYoutubeSubscribePrompt }
            : {}),
          ...(loaded.defaultYoutubeSubscribeText?.trim()
            ? { youtubeSubscribeText: loaded.defaultYoutubeSubscribeText.trim() }
            : {}),
          ...(loaded.defaultShowMoveHistoryRibbon !== undefined
            ? { showMoveHistoryRibbon: loaded.defaultShowMoveHistoryRibbon }
            : {}),
        }));
      })
      .finally(() => setSettingsLoaded(true));
    getAllProjects().then((list) => setProjects(list));
    getAllSavedGames().then((list) => setSavedGames(list));
  }, []);

  // Firebase Auth listener + real-time Firestore subscriptions
  useEffect(() => {
    let unsubGames: (() => void) | null = null;
    let unsubWatch: (() => void) | null = null;
    let unsubProfiles: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubGames?.();
      unsubWatch?.();
      unsubProfiles?.();
      unsubGames = null;
      unsubWatch = null;
      unsubProfiles = null;

      setCloudUser(user);
      if (!user) {
        setCloudGames([]);
        setWatchlist([]);
        setPlayerProfiles([]);
        bootSyncedUidRef.current = null;
        return;
      }

      try {
        await ensureUserProfile(user, appSettings.autoCloudSyncOnBoot !== false);
        unsubGames = subscribeCloudGames(
          user.uid,
          (items) => setCloudGames(items),
          (err) => console.error('Cloud games sync error:', err.message)
        );
        unsubWatch = subscribeWatchlist(
          user.uid,
          (items) => setWatchlist(items),
          (err) => console.error('Cloud watchlist sync error:', err.message)
        );
        unsubProfiles = subscribePlayerProfiles(
          user.uid,
          (items) => setPlayerProfiles(items),
          (err) => console.error('Cloud player profiles sync error:', err.message)
        );
      } catch (err) {
        console.error('Failed to initialize Firebase user session:', err);
      }
    });

    return () => {
      unsubAuth();
      unsubGames?.();
      unsubWatch?.();
      unsubProfiles?.();
    };
  }, []);

  // Sync haptics preference globally
  useEffect(() => {
    setGlobalHapticsEnabled(appSettings.hapticsEnabled !== false);
  }, [appSettings.hapticsEnabled]);

  // Sync HTML lang & RTL direction
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Native Android hardware Back button handling
  useEffect(() => {
    return registerAndroidBackButton(() => {
      if (previewProject) {
        setPreviewProject(null);
        return;
      }
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }
      if (navHistory.length > 0) {
        const previous = navHistory[navHistory.length - 1];
        setNavHistory((prev) => prev.slice(0, -1));
        setNav(previous);
        return;
      }
      if (nav !== 'dashboard') {
        setNav('dashboard');
        return;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        exitNativeApp();
      } else {
        lastBackPressRef.current = now;
        setExitToast(true);
        triggerHaptic('tap').catch(() => {});
        setTimeout(() => setExitToast(false), 2000);
      }
    });
  }, [previewProject, mobileMenuOpen, navHistory, nav]);

  const handleUpdateAppSettings = (next: AppSettings) => {
    if (next.cloudServerUrl !== appSettings.cloudServerUrl) {
      setRuntimeApiBaseUrl(next.cloudServerUrl);
    }
    setAppSettings(next);
    saveAppSettings(next).catch(() => {});
    if (cloudUser && next.autoCloudSyncOnBoot !== appSettings.autoCloudSyncOnBoot) {
      updateUserSyncSettings(cloudUser.uid, {
        autoSyncOnBoot: next.autoCloudSyncOnBoot !== false,
      }).catch(() => {});
    }
  };

  const mergedSavedGames = React.useMemo(() => {
    const map = new Map<string, SavedGame>();
    for (const local of savedGames) {
      map.set(local.id, local);
    }
    for (const cloud of cloudGames) {
      map.set(cloud.id, { ...cloud, syncedToCloud: true });
    }
    return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [savedGames, cloudGames]);

  const savedGameIdSet = React.useMemo(
    () => new Set(mergedSavedGames.map((g) => g.id)),
    [mergedSavedGames]
  );

  const handleSyncWatchlistAndLive = async (limitSaveCount = 6) => {
    setCloudSyncing(true);
    try {
      const targetAccounts =
        watchlist.length > 0
          ? watchlist.map((w) => ({
              platform: w.platform,
              username: w.username,
              displayName: w.displayName,
            }))
          : DEFAULT_GM_WATCHLIST.slice(0, 5);

      const synced = await syncWatchlistPlayers(
        targetAccounts.map((a) => ({ platform: a.platform, username: a.username })),
        3
      );

      if (cloudUser) {
        await Promise.allSettled(
          synced.profiles.map((prof) => upsertPlayerProfile(cloudUser.uid, prof))
        );
        if (watchlist.length === 0) {
          await Promise.allSettled(
            targetAccounts.map((acc) => {
              const matched = synced.profiles.find(
                (p) =>
                  p.platform === acc.platform &&
                  (p.username || '').toLowerCase() === acc.username.toLowerCase()
              );
              const bestRating = Math.max(
                matched?.blitzRating || 0,
                matched?.rapidRating || 0,
                matched?.fideRating || 0
              );
              return upsertWatchlistItem(cloudUser.uid, {
                platform: acc.platform,
                username: acc.username,
                displayName: matched?.name || acc.displayName,
                latestRating: bestRating,
                avatarUrl: matched?.avatarUrl,
                autoSync: true,
                markSyncedNow: true,
              });
            })
          );
        } else {
          await Promise.allSettled(
            watchlist.map((w) => {
              const matched = synced.profiles.find(
                (p) =>
                  p.platform === w.platform &&
                  (p.username || '').toLowerCase() === w.username.toLowerCase()
              );
              if (!matched) return Promise.resolve();
              const bestRating = Math.max(
                matched.blitzRating || 0,
                matched.rapidRating || 0,
                matched.fideRating || 0
              );
              return upsertWatchlistItem(cloudUser.uid, {
                platform: w.platform,
                username: w.username,
                displayName: matched.name || w.displayName,
                latestRating: bestRating,
                avatarUrl: matched.avatarUrl,
                autoSync: w.autoSync,
                markSyncedNow: true,
              });
            })
          );
        }

        // Save top newest games to cloud & local IndexedDB
        const newGames = synced.games.filter((g) => !savedGameIdSet.has(g.id)).slice(0, limitSaveCount);
        for (const dg of newGames) {
          const saved = await saveDiscoveredGameToCloud(cloudUser.uid, dg);
          if (saved) {
            await saveGameToLibrary(saved);
          }
        }
        if (newGames.length > 0) {
          setSavedGames(await getAllSavedGames());
        }
        await updateUserSyncSettings(cloudUser.uid, { markSyncedNow: true });
      }
      return synced;
    } finally {
      setCloudSyncing(false);
    }
  };

  // Automatic cloud sync once per signed-in session if enabled
  useEffect(() => {
    if (!settingsLoaded || !cloudUser) return;
    if (appSettings.autoCloudSyncOnBoot === false) return;
    if (bootSyncedUidRef.current === cloudUser.uid) return;
    bootSyncedUidRef.current = cloudUser.uid;
    handleSyncWatchlistAndLive(4).catch(() => {});
  }, [settingsLoaded, cloudUser, appSettings.autoCloudSyncOnBoot]);

  const applyGameToStudio = (game: ParsedGame, templateId?: VideoTemplateId) => {
    const isDifferentGame = game.id !== activeGame.id;
    setActiveGame(game);
    const base = templateId
      ? createSettingsFromTemplate(templateId)
      : { ...videoSettings };
    const whiteMatched = findLocalPlayerPortrait(game.headers.White)?.imageUrl;
    const blackMatched = findLocalPlayerPortrait(game.headers.Black)?.imageUrl;
    setVideoSettings({
      ...base,
      videoTitle: game.title,
      whiteName: game.headers.White,
      blackName: game.headers.Black,
      whiteRating: game.headers.WhiteElo,
      blackRating: game.headers.BlackElo,
      tournamentName: game.headers.Event,
      whiteAvatarUrl:
        isDifferentGame || !base.whiteAvatarUrl ? whiteMatched : base.whiteAvatarUrl,
      blackAvatarUrl:
        isDifferentGame || !base.blackAvatarUrl ? blackMatched : base.blackAvatarUrl,
      playlist: undefined,
      moveAnnotations: isDifferentGame ? {} : base.moveAnnotations,
      ...(appSettings.defaultChannelWatermark?.trim()
        ? { channelWatermark: appSettings.defaultChannelWatermark.trim() }
        : {}),
      ...(appSettings.defaultYoutubeSubscribePrompt !== undefined
        ? { youtubeSubscribePrompt: appSettings.defaultYoutubeSubscribePrompt }
        : {}),
      ...(appSettings.defaultYoutubeSubscribeText?.trim()
        ? { youtubeSubscribeText: appSettings.defaultYoutubeSubscribeText.trim() }
        : {}),
      ...(appSettings.defaultShowMoveHistoryRibbon !== undefined
        ? { showMoveHistoryRibbon: appSettings.defaultShowMoveHistoryRibbon }
        : {}),
    });
    setNav('studio');
  };

  const markAlertSeen = (alertId?: string) => {
    if (!alertId) return;
    setRadarAlerts((prev) => {
      const next = prev.map((a) => (a.id === alertId ? { ...a, seen: true } : a));
      saveStoredAlerts(next);
      return next;
    });
  };

  const markAllAlertsSeen = () => {
    setRadarAlerts((prev) => {
      const next = prev.map((a) => ({ ...a, seen: true }));
      saveStoredAlerts(next);
      return next;
    });
  };

  const handleLaunch1ClickRecap = (
    discovered: DiscoveredGameResult,
    opts?: { alertId?: string }
  ) => {
    const parsed = parsePgnOrFen(discovered.pgn);
    if (!parsed.game) return;
    applyGameToStudio(parsed.game);
    setAutoRecapSignal((s) => s + 1);
    markAlertSeen(opts?.alertId || `alert_${discovered.id}`);
    setActiveBannerAlert(null);
    setRadarBellOpen(false);
  };

  const handleEnableNotifications = async () => {
    const granted = await requestMatchNotificationPermission();
    const state = await getNotificationPermissionState();
    setNotifPermission(state);
    if (granted) {
      if (appSettings.matchAlertsEnabled === false) {
        handleUpdateAppSettings({ ...appSettings, matchAlertsEnabled: true });
      }
      syncBackgroundRadarSchedule(true, appSettings.language).catch(() => {});
      const topUnread = latestRadarAlertsRef.current.find((a) => !a.seen) || latestRadarAlertsRef.current[0];
      if (topUnread) {
        await dispatchOsMatchNotification(topUnread, appSettings.language, (tappedAlert) => {
          handleLaunch1ClickRecap(tappedAlert.game, { alertId: tappedAlert.id });
        });
      } else {
        runMatchRadarScan({ suppressFirstRunOsPopups: false }).catch(() => {});
      }
    }
  };

  const runMatchRadarScan = async (opts?: { suppressFirstRunOsPopups?: boolean }) => {
    if (radarLoading) return;
    setRadarLoading(true);
    try {
      const curSettings = latestAppSettingsRef.current;
      const curLang = curSettings.language;
      const curWatchlist = latestWatchlistRef.current;
      const watchAccounts =
        curWatchlist.length > 0
          ? curWatchlist.map((w) => ({ platform: w.platform, username: w.username }))
          : DEFAULT_GM_WATCHLIST.map((d) => ({
              platform: d.platform,
              username: d.username,
            }));

      const finished = await fetchRecentFinishedMatches({
        watchlist: watchAccounts,
        minElo: curSettings.matchAlertsMinElo ?? 2550,
        lang: curLang,
      });

      if (finished.length > 0) {
        setRecentFinishedGames(finished);
      }

      const detected = detectNewMatchAlerts(
        finished,
        curSettings,
        latestRadarAlertsRef.current,
        curLang,
        { suppressFirstRunOsPopups: opts?.suppressFirstRunOsPopups }
      );

      setRadarAlerts(detected.mergedAlerts);

      for (const a of detected.shouldNotifyOs) {
        await dispatchOsMatchNotification(a, curLang, (tappedAlert) => {
          handleLaunch1ClickRecap(tappedAlert.game, { alertId: tappedAlert.id });
        });
      }

      if (curSettings.matchAlertsEnabled !== false) {
        if (detected.newAlerts.length > 0) {
          setActiveBannerAlert(detected.newAlerts[0]);
        } else if (opts?.suppressFirstRunOsPopups === false) {
          const unreadTop = detected.mergedAlerts.find((a) => !a.seen);
          if (unreadTop) setActiveBannerAlert(unreadTop);
        }
      }
    } catch {
      // Ignore offline/network errors cleanly
    } finally {
      setRadarLoading(false);
    }
  };

  // Match Radar initial scan + notification permission check + background polling + resume catch-up
  useEffect(() => {
    if (!settingsLoaded) return;

    getNotificationPermissionState()
      .then(async (perm) => {
        setNotifPermission(perm);
        if (
          isNativeAndroid() &&
          perm === 'prompt' &&
          !nativeNotifAskedRef.current &&
          appSettings.matchAlertsEnabled !== false
        ) {
          nativeNotifAskedRef.current = true;
          await requestMatchNotificationPermission();
          const nextPerm = await getNotificationPermissionState();
          setNotifPermission(nextPerm);
        }
      })
      .catch(() => {});

    if (!bootRadarScannedRef.current) {
      bootRadarScannedRef.current = true;
      runMatchRadarScan({ suppressFirstRunOsPopups: false }).catch(() => {});
    }
    const bgEnabled =
      appSettings.matchAlertsEnabled !== false &&
      appSettings.backgroundRadarSyncEnabled !== false;
    syncBackgroundRadarSchedule(bgEnabled, appSettings.language).catch(() => {});

    if (appSettings.matchAlertsEnabled === false) return;
    const intervalMs = Math.max(1, appSettings.matchRadarIntervalMin ?? 2) * 60_000;
    const timer = setInterval(() => {
      runMatchRadarScan({ suppressFirstRunOsPopups: false }).catch(() => {});
    }, intervalMs);

    const stopLifecycle =
      appSettings.backgroundRadarSyncEnabled !== false
        ? registerBackgroundRadarLifecycle(() => {
            getNotificationPermissionState().then(setNotifPermission).catch(() => {});
            runMatchRadarScan({ suppressFirstRunOsPopups: false }).catch(() => {});
          })
        : () => {};

    return () => {
      clearInterval(timer);
      stopLifecycle();
    };
  }, [
    settingsLoaded,
    appSettings.matchAlertsEnabled,
    appSettings.matchRadarIntervalMin,
    appSettings.backgroundRadarSyncEnabled,
    appSettings.language,
  ]);

  // Native Android notification tap listener -> jump directly into 1-Click Recap
  useEffect(() => {
    return registerNativeNotificationTapHandler((alertId) => {
      const found = latestRadarAlertsRef.current.find((a) => a.id === alertId);
      if (found) {
        handleLaunch1ClickRecap(found.game, { alertId: found.id });
      }
    });
  }, []);

  const applyPlaylistToStudio = (
    games: ParsedGame[],
    seriesTitle?: string,
    options?: { climaxOnly?: boolean; pacingMode?: 'full' | 'climax' | 'fast_opening' }
  ) => {
    if (games.length === 0) return;
    const primary = games[0];
    const climaxOnly = Boolean(options?.climaxOnly);
    const resolvedPacing =
      options?.pacingMode || (climaxOnly ? 'climax' : games.length > 2 ? 'fast_opening' : 'full');

    setActiveGame(primary);
    setVideoSettings({
      ...videoSettings,
      videoTitle:
        seriesTitle ||
        (games.length > 1 ? `${primary.headers.White} Series (${games.length} Games)` : primary.title),
      whiteName: primary.headers.White,
      blackName: primary.headers.Black,
      whiteRating: primary.headers.WhiteElo,
      blackRating: primary.headers.BlackElo,
      tournamentName: primary.headers.Event,
      whiteAvatarUrl: findLocalPlayerPortrait(primary.headers.White)?.imageUrl,
      blackAvatarUrl: findLocalPlayerPortrait(primary.headers.Black)?.imageUrl,
      showTournamentStandings: true,
      postGameResultDurationSec: videoSettings.postGameResultDurationSec ?? 2.8,
      tournamentStandingsMode: videoSettings.tournamentStandingsMode ?? 'auto',
      tournamentPacingMode: resolvedPacing,
      chapterDurationSec: games.length > 1 ? 1.0 : videoSettings.chapterDurationSec,
      captionPlacement: 'panel',
      playlist: games.map((g, idx) => {
        const clip = climaxOnly
          ? pickShortsHighlightByDuration(g, 30, videoSettings.moveDurationSec)
          : null;
        const roundVal = g.headers.Round && g.headers.Round !== '?' ? g.headers.Round : undefined;
        return {
          id: `${g.id}_${idx}`,
          title: g.title,
          roundLabel: roundVal,
          game: g,
          clipStartPly: clip ? clip.startPly : undefined,
          clipEndPly: clip ? clip.endPly : undefined,
          chapterNote: `${g.headers.Event}${roundVal ? ` · R${roundVal}` : ''} · ${g.result}`,
        };
      }),
      moveAnnotations: {},
      ...(appSettings.defaultChannelWatermark?.trim()
        ? { channelWatermark: appSettings.defaultChannelWatermark.trim() }
        : {}),
      ...(appSettings.defaultYoutubeSubscribePrompt !== undefined
        ? { youtubeSubscribePrompt: appSettings.defaultYoutubeSubscribePrompt }
        : {}),
      ...(appSettings.defaultYoutubeSubscribeText?.trim()
        ? { youtubeSubscribeText: appSettings.defaultYoutubeSubscribeText.trim() }
        : {}),
    });
    setNav('studio');
  };

  const handleSendGamesToBatchQueue = (games: ParsedGame[], seriesTitle?: string) => {
    if (games.length === 0) return;
    setActiveGame(games[0]);
    setBatchQueueSeed({ id: Date.now(), games, title: seriesTitle });
    setNav('studio');
  };

  const handleProjectSaved = async (project: VideoProject) => {
    await saveProject(project);
    const list = await getAllProjects();
    setProjects(list);
  };

  const handleSaveGame = async (game: ParsedGame) => {
    const wElo = parseInt(game.headers.WhiteElo, 10) || undefined;
    const bElo = parseInt(game.headers.BlackElo, 10) || undefined;
    const avgElo =
      wElo && bElo ? Math.round((wElo + bElo) / 2) : wElo || bElo || undefined;
    const yearMatch = (game.headers.Date || '').match(/(\d{4})/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : undefined;
    const era = year !== undefined ? (year >= 2015 ? 'modern' : 'classic') : undefined;

    const entry: SavedGame = {
      id: game.id,
      title: game.title,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      game,
      tags: [game.eco, game.result],
      whiteElo: wElo,
      blackElo: bElo,
      avgElo,
      year,
      era,
      source: 'manual',
      syncedToCloud: Boolean(cloudUser),
    };
    await saveGameToLibrary(entry);
    if (cloudUser) {
      await saveGameToCloud(cloudUser.uid, game, {
        source: 'manual',
        era,
        tags: entry.tags,
      }).catch(() => {});
    }
    const list = await getAllSavedGames();
    setSavedGames(list);
  };

  const handleSaveDiscoveredGame = async (item: DiscoveredGameResult) => {
    const parsed = parsePgnOrFen(item.pgn);
    if (!parsed.game) return;
    const game: ParsedGame = {
      ...parsed.game,
      id: item.id,
      title: item.title || parsed.game.title,
    };
    const entry: SavedGame = {
      id: game.id,
      title: game.title,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      game,
      tags: item.tags,
      whiteElo: item.whiteElo,
      blackElo: item.blackElo,
      avgElo: item.avgElo,
      year: item.year,
      source: item.source,
      era: item.era,
      externalUrl: item.url,
      syncedToCloud: Boolean(cloudUser),
    };
    await saveGameToLibrary(entry);
    if (cloudUser) {
      await saveDiscoveredGameToCloud(cloudUser.uid, item).catch(() => {});
    }
    setSavedGames(await getAllSavedGames());
  };

  const handleSyncLocalToCloud = async () => {
    if (!cloudUser) return;
    setCloudSyncing(true);
    try {
      const localOnly = mergedSavedGames.filter((g) => !g.syncedToCloud);
      for (const item of localOnly) {
        await saveGameToCloud(cloudUser.uid, item.game, {
          source: item.source,
          era: item.era,
          tags: item.tags,
          externalUrl: item.externalUrl,
        });
        await saveGameToLibrary({ ...item, syncedToCloud: true });
      }
      setSavedGames(await getAllSavedGames());
      await updateUserSyncSettings(cloudUser.uid, { markSyncedNow: true });
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleAddWatchlist = async (platform: 'lichess' | 'chesscom', username: string) => {
    if (!cloudUser) return;
    await upsertWatchlistItem(cloudUser.uid, {
      platform,
      username,
      displayName: username,
      autoSync: true,
    });
    const synced = await syncWatchlistPlayers([{ platform, username }], 4);
    await Promise.allSettled(
      synced.profiles.map((p) => upsertPlayerProfile(cloudUser.uid, p))
    );
    const prof = synced.profiles[0];
    if (prof) {
      await upsertWatchlistItem(cloudUser.uid, {
        platform,
        username,
        displayName: prof.name || username,
        latestRating: Math.max(prof.blitzRating || 0, prof.rapidRating || 0, prof.fideRating || 0),
        avatarUrl: prof.avatarUrl,
        autoSync: true,
        markSyncedNow: true,
      });
    }
  };

  const handleRemoveWatchlist = async (watchId: string) => {
    if (!cloudUser) return;
    await deleteWatchlistItem(cloudUser.uid, watchId);
  };

  const handleSignInGoogle = async () => {
    const outcome = await signInWithGoogle();
    if (outcome.user) {
      setAuthToast(null);
      return;
    }
    if (outcome.cancelled) {
      return;
    }
    const curLang = latestAppSettingsRef.current.language;
    const msg =
      outcome.errorCode === 'auth/popup-blocked'
        ? curLang === 'ar'
          ? 'تم حظر نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.'
          : 'Sign-in popup was blocked. Please allow popups and try again.'
        : outcome.errorCode === 'auth/unauthorized-domain'
        ? curLang === 'ar'
          ? 'هذا النطاق غير مصرح به في إعدادات Firebase Auth.'
          : 'This domain is not authorized for Google Sign-In.'
        : curLang === 'ar'
        ? 'تعذّر إكمال تسجيل الدخول بـ Google. حاول مرة أخرى.'
        : 'Could not complete Google Sign-In. Please try again.';
    setAuthToast(msg);
    setTimeout(() => setAuthToast(null), 4500);
  };

  const handleSignOutGoogle = async () => {
    try {
      await signOutUser();
    } catch (err) {
      console.error('Google Sign-Out failed:', err);
    }
  };

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: <Home className="w-4 h-4" /> },
    { id: 'studio', label: t.nav.studio, icon: <Clapperboard className="w-4 h-4" /> },
    { id: 'analyze', label: t.nav.analyze, icon: <Cpu className="w-4 h-4" /> },
    { id: 'bots', label: t.nav.bots, icon: <Swords className="w-4 h-4" /> },
    { id: 'import', label: t.nav.import, icon: <FileUp className="w-4 h-4" /> },
    { id: 'templates', label: t.nav.templates, icon: <LayoutTemplate className="w-4 h-4" /> },
    { id: 'videos', label: t.nav.videos, icon: <Film className="w-4 h-4" /> },
    { id: 'games', label: t.nav.games, icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'tools', label: t.nav.tools, icon: <Wrench className="w-4 h-4" /> },
    { id: 'settings', label: t.nav.settings, icon: <Settings className="w-4 h-4" /> },
  ];

  const navigateTo = (section: NavSection) => {
    if (section !== nav) {
      setNavHistory((prev) => [...prev.slice(-8), nav]);
      triggerHaptic('tap').catch(() => {});
    }
    setNav(section);
    setMobileMenuOpen(false);
  };

  return (
    <AppErrorBoundary>
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#0B0D11] text-[#F3F4F6] flex flex-col relative">
      {/* Subtle Ambient App Stage Wallpaper */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <img
          src="/src/assets/images/silentmate_wallpaper_1796292746838.jpg"
          alt=""
          className="w-full h-full object-cover opacity-[0.07]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0D11]/70 via-[#0B0D11]/80 to-[#0B0D11]" />
      </div>

      {/* Top Bar Contract: 3 clean zones with mobile-safe spacing */}
      <header className="sticky top-0 z-30 w-full min-h-16 pt-[env(safe-area-inset-top)] px-3 sm:px-6 border-b border-white/8 bg-[#0B0D11]/95 backdrop-blur-md flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 shrink">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle Menu"
            className="lg:hidden p-1.5 sm:p-2 rounded-lg text-gray-300 hover:bg-white/8 cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="text-base sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap min-w-0 cursor-pointer flex items-center gap-2 sm:gap-2.5"
          >
            <img
              src="/src/assets/images/silentmate_logo_1796292746838.jpg"
              alt="SilentMate"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-[#D4A853]/45 shrink-0"
            />
            <span className="truncate">SilentMate</span>
          </button>
        </div>

        {/* Zone 2: 5 Concise Single-Line Nav Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-400">
          {(
            [
              ['dashboard', t.nav.dashboard],
              ['bots', t.nav.bots],
              ['templates', t.nav.templates],
              ['analyze', t.nav.analyze],
              ['videos', t.nav.videos],
            ] as Array<[NavSection, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => navigateTo(id)}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
                nav === id
                  ? 'text-white border-[#D4A853]'
                  : 'border-transparent hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Radar Alert Bell & Primary CTA */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 relative">
          {(() => {
            const unreadCount = radarAlerts.filter((a) => !a.seen).length;
            return (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setRadarBellOpen((v) => !v)}
                  aria-label={lang === 'ar' ? 'إشعارات المباريات' : 'Match Alerts'}
                  className="relative p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 cursor-pointer transition-colors"
                >
                  <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-[#D4A853]' : ''}`} />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {radarBellOpen && (
                  <div className="fixed sm:absolute top-[calc(4rem+env(safe-area-inset-top))] sm:top-full mt-2 end-3 sm:end-0 w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 max-h-[75vh] flex flex-col rounded-2xl border border-[#D4A853]/35 bg-[#12151C] shadow-2xl z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-orange-400" />
                        <span>
                          {lang === 'ar' ? 'تنبيهات انتهاء المباريات' : 'Finished Match Alerts'}
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={radarLoading}
                          onClick={() => runMatchRadarScan({ suppressFirstRunOsPopups: false })}
                          className="p-1.5 rounded bg-white/8 hover:bg-white/15 text-[#D4A853] cursor-pointer disabled:opacity-50"
                          title={lang === 'ar' ? 'فحص الآن' : 'Scan Now'}
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${radarLoading ? 'animate-spin' : ''}`} />
                        </button>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllAlertsSeen}
                            className="text-[11px] text-gray-300 hover:text-white cursor-pointer"
                          >
                            {lang === 'ar' ? 'تحديد كمقروء' : 'Mark Read'}
                          </button>
                        )}
                      </div>
                    </div>

                    {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
                      <div className="px-3.5 py-2.5 bg-[#D4A853]/10 border-b border-[#D4A853]/25 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#F3D799] leading-tight">
                          {notifPermission === 'denied'
                            ? lang === 'ar'
                              ? 'إشعارات النظام محظورة من الإعدادات'
                              : 'System notifications blocked in settings'
                            : lang === 'ar'
                            ? 'فعّل إشعارات الجهاز لتصلك المباريات فور انتهائها'
                            : 'Enable OS notifications for instant match popups'}
                        </span>
                        {notifPermission !== 'denied' && (
                          <button
                            type="button"
                            onClick={handleEnableNotifications}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[10px] font-bold shrink-0 cursor-pointer"
                          >
                            <BellRing className="w-3 h-3" />
                            <span>{lang === 'ar' ? 'تفعيل' : 'Enable'}</span>
                          </button>
                        )}
                      </div>
                    )}

                    <div className="overflow-y-auto p-2.5 space-y-2">
                      {radarAlerts.length === 0 ? (
                        <p className="text-xs text-gray-400 text-center py-6">
                          {lang === 'ar'
                            ? 'لا توجد تنبيهات بعد. اضغط تحديث لفحص البث المباشر.'
                            : 'No alerts yet. Click Scan to check finished GM matches.'}
                        </p>
                      ) : (
                        radarAlerts.slice(0, 12).map((al) => (
                          <div
                            key={al.id}
                            className={`rounded-xl border p-3 space-y-2 ${
                              al.seen
                                ? 'bg-[#0B0D11]/70 border-white/8'
                                : 'bg-[#0B0D11] border-[#D4A853]/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                              <span className="text-orange-300 font-bold">
                                🔥 {al.dramaScore}/100 · {al.game.result}
                              </span>
                              <span className="text-gray-400 truncate">{al.reason}</span>
                            </div>
                            <p className="text-xs font-bold text-white leading-snug">
                              {al.game.white} vs {al.game.black}
                            </p>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleLaunch1ClickRecap(al.game, { alertId: al.id })}
                                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[11px] font-bold cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>{lang === 'ar' ? 'فيديو فوري (1-Click)' : '1-Click Video'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const parsed = parsePgnOrFen(al.game.pgn);
                                  if (parsed.game) {
                                    setActiveGame(parsed.game);
                                    markAlertSeen(al.id);
                                    setRadarBellOpen(false);
                                    navigateTo('analyze');
                                  }
                                }}
                                className="py-1.5 px-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-gray-200 cursor-pointer"
                              >
                                {t.nav.analyze}
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <button
            type="button"
            onClick={() => navigateTo('studio')}
            className="px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            {t.actions.createVideo}
          </button>
        </div>
      </header>

      <div className="flex-1 flex w-full min-w-0 relative">
        {/* Desktop Studio Sidebar */}
        <aside className="hidden lg:flex flex-col justify-between w-60 shrink-0 border-e border-white/8 bg-[#0E1117] p-4">
          <div className="space-y-1">
            {navItems.map((item) => {
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#D4A853]/15 text-[#D4A853]'
                      : 'text-gray-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-white/8 space-y-2">
            <PWAInstallButton lang={lang} variant="sidebar" />
            <button
              type="button"
              onClick={() =>
                handleUpdateAppSettings({
                  ...appSettings,
                  language: lang === 'en' ? 'ar' : 'en',
                })
              }
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#141821] hover:bg-[#1B202C] border border-white/8 text-xs font-medium text-gray-200 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#D4A853]" />
                <span>{lang === 'en' ? 'العربية (RTL)' : 'English (LTR)'}</span>
              </span>
              <span className="font-mono text-[10px] text-gray-400">{lang.toUpperCase()}</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 top-[calc(4rem+env(safe-area-inset-top))] z-40 lg:hidden bg-black/70 backdrop-blur-xs">
            <div className="w-72 max-w-[85vw] h-full overflow-y-auto bg-[#0E1117] border-e border-white/10 p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-sm font-medium cursor-pointer ${
                      nav === item.id
                        ? 'bg-[#D4A853]/15 text-[#D4A853]'
                        : 'text-gray-300 hover:bg-white/5'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
              <div className="space-y-2 pb-[env(safe-area-inset-bottom)]">
                <PWAInstallButton lang={lang} variant="drawer" />
                <button
                  type="button"
                  onClick={() => {
                    handleUpdateAppSettings({
                      ...appSettings,
                      language: lang === 'en' ? 'ar' : 'en',
                    });
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#141821] border border-white/10 text-xs font-semibold text-white"
                >
                  <Globe className="w-4 h-4 text-[#D4A853]" />
                  <span>{lang === 'en' ? 'التبديل إلى العربية' : 'Switch to English'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0 overflow-x-clip p-3 pb-24 sm:p-6 sm:pb-24 md:pb-8 lg:p-8 max-w-[1440px] mx-auto w-full">
          {nav === 'dashboard' && (
            <HomeDashboard
              t={t}
              lang={lang}
              projects={projects}
              recentFinishedGames={recentFinishedGames}
              radarLoading={radarLoading}
              notifPermission={notifPermission}
              onEnableNotifications={handleEnableNotifications}
              onRefreshRadar={() => runMatchRadarScan({ suppressFirstRunOsPopups: false })}
              onLaunch1ClickRecap={(item) => handleLaunch1ClickRecap(item)}
              onNavigate={navigateTo}
              onStartVideoFromPgn={(pgn) => {
                const parsed = parsePgnOrFen(pgn);
                if (parsed.game) applyGameToStudio(parsed.game);
              }}
              onAnalyzeFromPgn={(pgn) => {
                const parsed = parsePgnOrFen(pgn);
                if (parsed.game) {
                  setActiveGame(parsed.game);
                  navigateTo('analyze');
                }
              }}
              onOpenProject={(proj) => {
                setActiveGame(proj.game);
                setVideoSettings(proj.settings);
                navigateTo('studio');
              }}
              onPreviewProject={(proj) => setPreviewProject(proj)}
            />
          )}

          {nav === 'studio' && (
            <VideoStudio
              t={t}
              lang={lang}
              game={activeGame}
              settings={videoSettings}
              appSettings={appSettings}
              autoRecapSignal={autoRecapSignal}
              batchSeedRequest={batchQueueSeed}
              onConsumeBatchSeed={() => setBatchQueueSeed(null)}
              onGameChange={setActiveGame}
              onSettingsChange={setVideoSettings}
              onProjectSaved={handleProjectSaved}
              onPreviewProject={(proj) => setPreviewProject(proj)}
            />
          )}

          {nav === 'analyze' && (
            <GameAnalyzer
              t={t}
              lang={lang}
              game={activeGame}
              appSettings={appSettings}
              onGameChange={setActiveGame}
              onSaveGame={handleSaveGame}
              onSendToStudio={(g) => applyGameToStudio(g)}
            />
          )}

          {nav === 'bots' && (
            <PlayBotsArena
              t={t}
              lang={lang}
              appSettings={appSettings}
              activeGame={activeGame}
              initialCustomFen={botCustomStartFen}
              onClearInitialCustomFen={() => setBotCustomStartFen(null)}
              onSendToStudio={(g) => applyGameToStudio(g)}
              onSendToAnalyzer={(g) => {
                setActiveGame(g);
                navigateTo('analyze');
              }}
              onSaveGame={handleSaveGame}
            />
          )}

          {nav === 'import' && (
            <ImportCenter
              t={t}
              lang={lang}
              appSettings={appSettings}
              cloudUser={cloudUser}
              watchlist={watchlist}
              playerProfiles={playerProfiles}
              savedGameIds={savedGameIdSet}
              cloudSyncing={cloudSyncing}
              onSignInGoogle={handleSignInGoogle}
              onSyncWatchlistAndLive={() => handleSyncWatchlistAndLive(8)}
              onAddWatchlist={handleAddWatchlist}
              onRemoveWatchlist={handleRemoveWatchlist}
              onSaveDiscoveredGame={handleSaveDiscoveredGame}
              onOneClickRecapGame={(g) => {
                applyGameToStudio(g);
                setAutoRecapSignal((s) => s + 1);
              }}
              onLoadIntoStudio={(g) => applyGameToStudio(g)}
              onLoadPlaylistIntoStudio={(games, title, opts) =>
                applyPlaylistToStudio(games, title, opts)
              }
              onSendGamesToBatchQueue={handleSendGamesToBatchQueue}
              onLoadIntoAnalyzer={(g) => {
                setActiveGame(g);
                navigateTo('analyze');
              }}
            />
          )}

          {nav === 'templates' && (
            <TemplatesGallery
              t={t}
              lang={lang}
              sampleGame={activeGame}
              onSelectTemplate={(tplId) => {
                applyGameToStudio(activeGame, tplId);
              }}
            />
          )}

          {nav === 'videos' && (
            <VideoLibrary
              t={t}
              lang={lang}
              projects={projects}
              onPreview={(proj) => setPreviewProject(proj)}
              onReopen={(proj) => {
                setActiveGame(proj.game);
                setVideoSettings(proj.settings);
                navigateTo('studio');
              }}
              onRename={async (id, newName) => {
                await renameProject(id, newName);
                setProjects(await getAllProjects());
              }}
              onDelete={async (id) => {
                await deleteProject(id);
                setProjects(await getAllProjects());
              }}
              onCreateNew={() => navigateTo('studio')}
            />
          )}

          {nav === 'games' && (
            <GamesLibrary
              t={t}
              lang={lang}
              games={mergedSavedGames}
              isSignedIn={Boolean(cloudUser)}
              cloudSyncing={cloudSyncing}
              onSyncLocalToCloud={handleSyncLocalToCloud}
              onOpenStudio={(g) => applyGameToStudio(g)}
              onOpenAnalyzer={(g) => {
                setActiveGame(g);
                navigateTo('analyze');
              }}
              onDelete={async (id) => {
                await deleteSavedGame(id);
                if (cloudUser) {
                  await deleteCloudGame(cloudUser.uid, id).catch(() => {});
                }
                setSavedGames(await getAllSavedGames());
              }}
              onGoImport={() => navigateTo('import')}
            />
          )}

          {nav === 'tools' && (
            <ChessTools
              t={t}
              lang={lang}
              appSettings={appSettings}
              onOpenInAnalyzer={(g) => {
                setActiveGame(g);
                navigateTo('analyze');
              }}
              onPlayFenAgainstBot={(fen) => {
                setBotCustomStartFen(fen);
                navigateTo('bots');
              }}
            />
          )}

          {nav === 'settings' && (
            <SettingsView
              t={t}
              lang={lang}
              settings={appSettings}
              projectCount={projects.length}
              gameCount={mergedSavedGames.length}
              cloudUser={cloudUser}
              cloudSyncedGamesCount={cloudGames.length}
              watchlistCount={watchlist.length}
              playerProfileCount={playerProfiles.length}
              cloudSyncing={cloudSyncing}
              onSignInGoogle={handleSignInGoogle}
              onSignOutGoogle={handleSignOutGoogle}
              onSyncNow={() => handleSyncWatchlistAndLive(8).then(() => {})}
              onUpdateSettings={handleUpdateAppSettings}
              onClearData={async () => {
                await clearAllStudioData();
                setProjects([]);
                setSavedGames([]);
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile / Android Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#0B0D11]/95 backdrop-blur-lg pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {(
            [
              ['dashboard', t.nav.dashboard, Home],
              ['studio', t.nav.studio, Clapperboard],
              ['analyze', t.nav.analyze, Cpu],
              ['videos', t.nav.videos, Film],
            ] as Array<[NavSection, string, React.ComponentType<{ className?: string }>]>
          ).map(([id, label, Icon]) => {
            const active = nav === id && !mobileMenuOpen;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateTo(id)}
                className={`relative flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer ${
                  active ? 'text-[#D4A853]' : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-8 h-0.5 rounded-full bg-[#D4A853]" />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold truncate max-w-full">{label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap').catch(() => {});
              setMobileMenuOpen((v) => !v);
            }}
            className={`relative flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer ${
              mobileMenuOpen || ['bots', 'import', 'templates', 'games', 'tools', 'settings'].includes(nav)
                ? 'text-[#D4A853]'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            {(mobileMenuOpen || ['bots', 'import', 'templates', 'games', 'tools', 'settings'].includes(nav)) && (
              <span className="absolute top-0 w-8 h-0.5 rounded-full bg-[#D4A853]" />
            )}
            <LayoutGrid className="w-5 h-5" />
            <span className="text-[10px] font-semibold truncate max-w-full">
              {lang === 'ar' ? 'المزيد' : 'More'}
            </span>
          </button>
        </div>
      </nav>

      {/* Android Double-Back Exit Toast */}
      {exitToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#181C26] border border-white/15 text-xs font-medium text-white shadow-xl">
          {lang === 'ar' ? 'اضغط مرة أخرى للخروج من التطبيق' : 'Press back again to exit'}
        </div>
      )}

      {/* Auth Feedback Toast */}
      {authToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 max-w-sm px-4 py-2.5 rounded-xl bg-[#181C26] border border-[#D4A853]/40 text-xs font-medium text-[#F3D799] shadow-xl text-center">
          {authToast}
        </div>
      )}

      {/* Floating Breaking Match-End Banner */}
      {activeBannerAlert && (
        <div className="fixed bottom-20 md:bottom-6 end-3 sm:end-4 z-50 w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 rounded-2xl border border-[#D4A853]/60 bg-[#12151C]/95 backdrop-blur-md p-4 shadow-2xl space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-300 uppercase">
                <Flame className="w-3 h-3" />
                <span>
                  {lang === 'ar' ? 'انتهت مباراة مهمة الآن!' : 'Big Match Just Finished!'} · 🔥{' '}
                  {activeBannerAlert.dramaScore}/100
                </span>
              </span>
              <p className="text-xs font-bold text-white">
                {activeBannerAlert.game.white} vs {activeBannerAlert.game.black} (
                {activeBannerAlert.game.result})
              </p>
              <p className="text-[11px] text-gray-400">{activeBannerAlert.reason}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                markAlertSeen(activeBannerAlert.id);
                setActiveBannerAlert(null);
              }}
              aria-label="Close"
              className="p-1 rounded text-gray-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleLaunch1ClickRecap(activeBannerAlert.game, { alertId: activeBannerAlert.id })
              }
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'صناعة فيديو الآن بضغطة' : '1-Click Video Now'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Rendered MP4 Video Player Modal */}
      <VideoPlayerModal
        t={t}
        lang={lang}
        project={previewProject}
        onClose={() => setPreviewProject(null)}
      />
      <OfflineIndicator lang={lang} />
    </div>
    </AppErrorBoundary>
  );
}
