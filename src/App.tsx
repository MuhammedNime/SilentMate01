import React, { useEffect, useRef, useState } from 'react';
import {
  Clapperboard,
  Cpu,
  FileUp,
  Film,
  FolderKanban,
  Globe,
  Home,
  LayoutGrid,
  LayoutTemplate,
  Menu,
  Settings,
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
  registerAndroidBackButton,
  setGlobalHapticsEnabled,
  triggerHaptic,
} from './services/androidNativeService';
import { parsePgnOrFen } from './services/chessService';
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
import type {
  AppSettings,
  NavSection,
  ParsedGame,
  SavedGame,
  VideoProject,
  VideoSettings,
  VideoTemplateId,
} from './types/chess';

const INITIAL_PARSED = parsePgnOrFen(CURATED_GAMES[0].pgn).game!;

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
  const [previewProject, setPreviewProject] = useState<VideoProject | null>(null);
  const [botCustomStartFen, setBotCustomStartFen] = useState<string | null>(null);
  const [navHistory, setNavHistory] = useState<NavSection[]>([]);
  const [exitToast, setExitToast] = useState(false);
  const lastBackPressRef = useRef<number>(0);

  const lang = appSettings.language;
  const t = TRANSLATIONS[lang];

  // Hydrate IndexedDB & initialize native Android shell on boot
  useEffect(() => {
    initAndroidShell().catch(() => {});
    loadAppSettings().then((loaded) => {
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
    });
    getAllProjects().then((list) => setProjects(list));
    getAllSavedGames().then((list) => setSavedGames(list));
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
    setAppSettings(next);
    saveAppSettings(next).catch(() => {});
  };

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

  const applyPlaylistToStudio = (games: ParsedGame[], seriesTitle?: string) => {
    if (games.length === 0) return;
    const primary = games[0];
    setActiveGame(primary);
    setVideoSettings({
      ...videoSettings,
      videoTitle: seriesTitle || (games.length > 1 ? `${primary.headers.White} Series (${games.length} Games)` : primary.title),
      whiteName: primary.headers.White,
      blackName: primary.headers.Black,
      whiteRating: primary.headers.WhiteElo,
      blackRating: primary.headers.BlackElo,
      tournamentName: primary.headers.Event,
      whiteAvatarUrl: findLocalPlayerPortrait(primary.headers.White)?.imageUrl,
      blackAvatarUrl: findLocalPlayerPortrait(primary.headers.Black)?.imageUrl,
      playlist: games.map((g, idx) => ({
        id: `${g.id}_${idx}`,
        title: g.title,
        game: g,
        chapterNote: `${g.headers.Event} · ${g.result}`,
      })),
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

  const handleProjectSaved = async (project: VideoProject) => {
    await saveProject(project);
    const list = await getAllProjects();
    setProjects(list);
  };

  const handleSaveGame = async (game: ParsedGame) => {
    const entry: SavedGame = {
      id: game.id,
      title: game.title,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      game,
      tags: [game.eco, game.result],
    };
    await saveGameToLibrary(entry);
    const list = await getAllSavedGames();
    setSavedGames(list);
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
    <div className="min-h-screen bg-[#0B0D11] text-[#F3F4F6] flex flex-col relative">
      {/* Subtle Ambient App Stage Wallpaper */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <img
          src="/src/assets/images/silentmate_wallpaper_1796292746838.jpg"
          alt=""
          className="w-full h-full object-cover opacity-[0.07]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0D11]/70 via-[#0B0D11]/80 to-[#0B0D11]" />
      </div>

      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 min-h-16 pt-[env(safe-area-inset-top)] px-4 sm:px-6 border-b border-white/8 bg-[#0B0D11]/95 backdrop-blur-md flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle Menu"
            className="lg:hidden p-2 rounded-lg text-gray-300 hover:bg-white/8 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5"
          >
            <img
              src="/src/assets/images/silentmate_logo_1796292746838.jpg"
              alt="SilentMate"
              className="w-8 h-8 rounded-lg object-cover border border-[#D4A853]/45 shrink-0"
            />
            <span>SilentMate</span>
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

        {/* Zone 3: 1 Primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('studio')}
            className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            {t.actions.createVideo}
          </button>
        </div>
      </header>

      <div className="flex-1 flex relative">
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
            <div className="w-72 h-full bg-[#0E1117] border-e border-white/10 p-4 flex flex-col justify-between">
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
              <div className="space-y-2">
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
        <main className="flex-1 min-w-0 p-4 pb-24 sm:p-6 sm:pb-24 md:pb-8 lg:p-8 max-w-[1440px] mx-auto w-full">
          {nav === 'dashboard' && (
            <HomeDashboard
              t={t}
              lang={lang}
              projects={projects}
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
              onLoadIntoStudio={(g) => applyGameToStudio(g)}
              onLoadPlaylistIntoStudio={(games, title) => applyPlaylistToStudio(games, title)}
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
              games={savedGames}
              onOpenStudio={(g) => applyGameToStudio(g)}
              onOpenAnalyzer={(g) => {
                setActiveGame(g);
                navigateTo('analyze');
              }}
              onDelete={async (id) => {
                await deleteSavedGame(id);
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
              gameCount={savedGames.length}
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

      {/* Rendered MP4 Video Player Modal */}
      <VideoPlayerModal
        t={t}
        lang={lang}
        project={previewProject}
        onClose={() => setPreviewProject(null)}
      />
      <OfflineIndicator lang={lang} />
    </div>
  );
}
