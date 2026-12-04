import React from 'react';
import {
  Clapperboard,
  Cpu,
  FileUp,
  Film,
  Flame,
  FolderKanban,
  LayoutTemplate,
  Play,
  Radio,
  RefreshCw,
  Settings,
  Sparkles,
  Swords,
  Wrench,
} from 'lucide-react';
import { CURATED_GAMES } from '../data/masterGames';
import { VIDEO_TEMPLATES } from '../data/themesAndTemplates';
import type { Translations } from '../i18n/translations';
import type { DiscoveredGameResult, Language, NavSection, VideoProject } from '../types/chess';

interface HomeDashboardProps {
  t: Translations;
  lang: Language;
  projects: VideoProject[];
  recentFinishedGames?: DiscoveredGameResult[];
  radarLoading?: boolean;
  onRefreshRadar?: () => void;
  onLaunch1ClickRecap?: (item: DiscoveredGameResult) => void;
  onNavigate: (section: NavSection) => void;
  onStartVideoFromPgn: (pgn: string, templateId?: string) => void;
  onAnalyzeFromPgn: (pgn: string) => void;
  onOpenProject: (project: VideoProject) => void;
  onPreviewProject: (project: VideoProject) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  t,
  lang,
  projects,
  recentFinishedGames = [],
  radarLoading = false,
  onRefreshRadar,
  onLaunch1ClickRecap,
  onNavigate,
  onStartVideoFromPgn,
  onAnalyzeFromPgn,
  onOpenProject,
  onPreviewProject,
}) => {
  const modules: Array<{
    id: NavSection;
    label: string;
    desc: string;
    icon: React.ReactNode;
    accent?: boolean;
  }> = [
    {
      id: 'studio',
      label: t.nav.studio,
      desc: lang === 'ar' ? 'إنتاج فيديو شطرنج متزامن الصوت' : 'Automated scenes & MP4 export',
      icon: <Clapperboard className="w-5 h-5" />,
      accent: true,
    },
    {
      id: 'analyze',
      label: t.nav.analyze,
      desc: lang === 'ar' ? 'محرك Stockfish 19 وكشف الأخطاء' : 'Stockfish 19 depth & blunder check',
      icon: <Cpu className="w-5 h-5" />,
    },
    {
      id: 'bots',
      label: t.nav.bots,
      desc: lang === 'ar' ? '20 بوت (250-3100) + بوت ضد بوت' : '20 rated bots & custom openings',
      icon: <Swords className="w-5 h-5" />,
    },
    {
      id: 'import',
      label: t.nav.import,
      desc: lang === 'ar' ? 'ملفات PGN و FEN وروابط المباريات' : 'Files, text, FEN & Lichess URLs',
      icon: <FileUp className="w-5 h-5" />,
    },
    {
      id: 'templates',
      label: t.nav.templates,
      desc: lang === 'ar' ? '10 قوالب احترافية للعرض' : '10 broadcast & vertical formats',
      icon: <LayoutTemplate className="w-5 h-5" />,
    },
    {
      id: 'videos',
      label: t.nav.videos,
      desc: lang === 'ar' ? 'مكتبة الفيديوهات والمشاريع' : `${projects.length} saved renders`,
      icon: <Film className="w-5 h-5" />,
    },
    {
      id: 'games',
      label: t.nav.games,
      desc: lang === 'ar' ? 'مكتبة المباريات المحفوظة' : 'Saved PGN studies & openings',
      icon: <FolderKanban className="w-5 h-5" />,
    },
    {
      id: 'tools',
      label: t.nav.tools,
      desc: lang === 'ar' ? 'محرر FEN ومنسق PGN' : 'FEN builder & render estimator',
      icon: <Wrench className="w-5 h-5" />,
    },
    {
      id: 'settings',
      label: t.nav.settings,
      desc: lang === 'ar' ? 'اللغة والدقة وإعدادات المحرك' : 'Language, RTL & encoder defaults',
      icon: <Settings className="w-5 h-5" />,
    },
  ];

  return (
    <div className="space-y-10 pb-10">
      {/* Studio Hero Stage */}
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#12151C]">
        <div className="grid lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-between gap-6 relative z-10">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#D4A853]">
                <span>SilentMate</span>
                <span aria-hidden="true">·</span>
                <span className="text-gray-400">
                  {lang === 'ar' ? 'محرك Stockfish 19 + تصدير MP4' : 'Stockfish 19 · 10 Studio Templates · MP4 Pipeline'}
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[2.6rem] font-bold tracking-tight text-white leading-[1.15]">
                {t.dashboard.heroTitle}
              </h1>

              <p className="text-sm sm:text-base text-gray-300 max-w-2xl leading-relaxed">
                {t.dashboard.heroSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Clapperboard className="w-4 h-4" />
                <span>{t.actions.createVideo}</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('analyze')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#1A1F2B] hover:bg-[#232A3A] text-gray-100 border border-white/12 font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Cpu className="w-4 h-4 text-[#34D399]" />
                <span>{t.actions.analyzeGame}</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('bots')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-[#1A1F2B] hover:bg-[#232A3A] text-gray-100 border border-white/12 font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Swords className="w-4 h-4 text-[#D4A853]" />
                <span>{t.nav.bots}</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('import')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg text-gray-300 hover:text-white hover:bg-white/5 font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileUp className="w-4 h-4" />
                <span>{t.actions.importPgn}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-gradient-to-br from-[#171B24] via-[#12151C] to-[#0B0D11]">
            <img
              src="/src/assets/images/silentmate_wallpaper_1796292746838.jpg"
              alt="SilentMate Chess Broadcast Stage"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-75"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#12151C] via-[#12151C]/35 to-transparent rtl:bg-gradient-to-l" />
            <div className="relative h-full p-6 flex flex-col justify-end gap-2">
              <p className="text-xs font-mono text-[#D4A853]">
                {lang === 'ar' ? 'مخرجات جاهزة للنشر' : '720p / 1080p · 16:9 / 9:16 / 1:1'}
              </p>
              <p className="text-sm font-medium text-gray-200">
                {lang === 'ar'
                  ? 'معالجة تلقائية كاملة من ملف PGN إلى فيديو MP4'
                  : 'Zero manual editing from PGN import to final MP4'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Recently Finished High-Drama Matches Radar */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-rose-500/15 text-rose-400">
              <Radio className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-white">
                {lang === 'ar'
                  ? 'رادار المباريات المهمة (انتهت للتو)'
                  : 'Live Match-End Radar (Just Finished)'}
              </h2>
              <p className="text-xs text-gray-400">
                {lang === 'ar'
                  ? 'مباريات كبار الأساتذة والبطولات الجاهزة لتحويلها إلى فيديو فوري بضغطة واحدة'
                  : 'Finished GM & broadcast games ranked by drama score for instant video creation'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onRefreshRadar && (
              <button
                type="button"
                disabled={radarLoading}
                onClick={onRefreshRadar}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12151C] hover:bg-[#1B202C] border border-white/12 text-xs font-semibold text-gray-200 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#D4A853] ${radarLoading ? 'animate-spin' : ''}`} />
                <span>{lang === 'ar' ? 'فحص الآن' : 'Scan Now'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="text-xs font-medium text-[#D4A853] hover:underline cursor-pointer"
            >
              {t.importCenter.title}
            </button>
          </div>
        </div>

        {recentFinishedGames.length === 0 ? (
          <div className="rounded-xl border border-white/8 bg-[#12151C] p-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-gray-400">
              {radarLoading
                ? lang === 'ar'
                  ? 'جاري فحص البث المباشر وحسابات الأساتذة...'
                  : 'Scanning live broadcasts and GM accounts...'
                : lang === 'ar'
                ? 'اضغط "فحص الآن" لجلب أحدث المباريات المنتهية وتقييم إثارتها فوراً.'
                : 'Click Scan Now to load recently finished broadcast & GM games.'}
            </p>
            {onRefreshRadar && (
              <button
                type="button"
                disabled={radarLoading}
                onClick={onRefreshRadar}
                className="px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {lang === 'ar' ? 'تحديث الرادار' : 'Refresh Radar'}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {recentFinishedGames.slice(0, 4).map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-white/10 bg-[#12151C] p-4 flex flex-col justify-between gap-3 hover:border-[#D4A853]/40 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-500/15 text-orange-300 font-bold">
                      <Flame className="w-3 h-3" />
                      <span>{item.dramaScore ?? 60}/100</span>
                    </span>
                    <span className="text-gray-300">
                      {item.result} · {item.avgElo > 0 ? `ELO ${item.avgElo}` : `${item.totalPlies}p`}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-white leading-snug line-clamp-2">
                    {item.white} {item.whiteElo > 0 ? `(${item.whiteElo})` : ''} vs{' '}
                    {item.black} {item.blackElo > 0 ? `(${item.blackElo})` : ''}
                  </p>
                  <p className="text-[11px] text-gray-400 line-clamp-1">{item.event}</p>
                  {item.dramaBadges && item.dramaBadges.length > 0 && (
                    <div className="flex flex-wrap gap-1">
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
                  {onLaunch1ClickRecap ? (
                    <button
                      type="button"
                      onClick={() => onLaunch1ClickRecap(item)}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[11px] font-bold cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{lang === 'ar' ? 'فيديو فوري' : '1-Click Video'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartVideoFromPgn(item.pgn)}
                      className="flex-1 py-2 px-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[11px] font-bold cursor-pointer"
                    >
                      {t.nav.studio}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAnalyzeFromPgn(item.pgn)}
                    className="py-2 px-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-gray-200 text-[11px] font-medium cursor-pointer"
                  >
                    {t.nav.analyze}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recently Finished High-Drama Matches Radar */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-rose-500/15 text-rose-400">
              <Radio className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-white">
                {lang === 'ar'
                  ? 'رادار المباريات المهمة (انتهت للتو)'
                  : 'Live Match-End Radar (Just Finished)'}
              </h2>
              <p className="text-xs text-gray-400">
                {lang === 'ar'
                  ? 'مباريات كبار الأساتذة والبطولات الجاهزة لتحويلها إلى فيديو فوري بضغطة واحدة'
                  : 'Finished GM & broadcast games ranked by drama score for instant video creation'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onRefreshRadar && (
              <button
                type="button"
                disabled={radarLoading}
                onClick={onRefreshRadar}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12151C] hover:bg-[#1B202C] border border-white/12 text-xs font-semibold text-gray-200 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#D4A853] ${radarLoading ? 'animate-spin' : ''}`} />
                <span>{lang === 'ar' ? 'فحص الآن' : 'Scan Now'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="text-xs font-medium text-[#D4A853] hover:underline cursor-pointer"
            >
              {t.importCenter.title}
            </button>
          </div>
        </div>

        {recentFinishedGames.length === 0 ? (
          <div className="rounded-xl border border-white/8 bg-[#12151C] p-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-gray-400">
              {radarLoading
                ? lang === 'ar'
                  ? 'جاري فحص البث المباشر وحسابات الأساتذة...'
                  : 'Scanning live broadcasts and GM accounts...'
                : lang === 'ar'
                ? 'اضغط "فحص الآن" لجلب أحدث المباريات المنتهية وتقييم إثارتها فوراً.'
                : 'Click Scan Now to load recently finished broadcast & GM games.'}
            </p>
            {onRefreshRadar && (
              <button
                type="button"
                disabled={radarLoading}
                onClick={onRefreshRadar}
                className="px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {lang === 'ar' ? 'تحديث الرادار' : 'Refresh Radar'}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {recentFinishedGames.slice(0, 4).map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-white/10 bg-[#12151C] p-4 flex flex-col justify-between gap-3 hover:border-[#D4A853]/40 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-500/15 text-orange-300 font-bold">
                      <Flame className="w-3 h-3" />
                      <span>{item.dramaScore ?? 60}/100</span>
                    </span>
                    <span className="text-gray-300">
                      {item.result} · {item.avgElo > 0 ? `ELO ${item.avgElo}` : `${item.totalPlies}p`}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-white leading-snug line-clamp-2">
                    {item.white} {item.whiteElo > 0 ? `(${item.whiteElo})` : ''} vs{' '}
                    {item.black} {item.blackElo > 0 ? `(${item.blackElo})` : ''}
                  </p>
                  <p className="text-[11px] text-gray-400 line-clamp-1">{item.event}</p>
                  {item.dramaBadges && item.dramaBadges.length > 0 && (
                    <div className="flex flex-wrap gap-1">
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
                  {onLaunch1ClickRecap ? (
                    <button
                      type="button"
                      onClick={() => onLaunch1ClickRecap(item)}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[11px] font-bold cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{lang === 'ar' ? 'فيديو فوري' : '1-Click Video'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartVideoFromPgn(item.pgn)}
                      className="flex-1 py-2 px-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[11px] font-bold cursor-pointer"
                    >
                      {t.nav.studio}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAnalyzeFromPgn(item.pgn)}
                    className="py-2 px-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-gray-200 text-[11px] font-medium cursor-pointer"
                  >
                    {t.nav.analyze}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Workspace Modules */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{t.dashboard.quickModules}</h2>
          <span className="text-xs text-gray-400">
            {VIDEO_TEMPLATES.length} {lang === 'ar' ? 'قوالب فيديو' : 'studio templates'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {modules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onNavigate(mod.id)}
              className={`group text-start p-4 rounded-xl border transition-colors cursor-pointer ${
                mod.accent
                  ? 'bg-[#171C26] border-[#D4A853]/35 hover:border-[#D4A853]'
                  : 'bg-[#12151C] border-white/8 hover:border-white/20 hover:bg-[#171B24]'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <span
                  className={`p-2 rounded-lg ${
                    mod.accent
                      ? 'bg-[#D4A853]/15 text-[#D4A853]'
                      : 'bg-white/5 text-gray-300 group-hover:text-white'
                  }`}
                >
                  {mod.icon}
                </span>
              </div>
              <p className="font-semibold text-sm text-white mb-1">{mod.label}</p>
              <p className="text-xs text-gray-400 line-clamp-1">{mod.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Video Projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{t.dashboard.recentVideos}</h2>
          {projects.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('videos')}
              className="text-xs font-medium text-[#D4A853] hover:underline cursor-pointer"
            >
              {t.nav.videos}
            </button>
          )}
        </div>

        {projects.length === 0 ? (
          <div className="rounded-xl border border-white/8 bg-[#12151C] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <p className="text-sm text-gray-400">{t.dashboard.noRecentVideos}</p>
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.dashboard.createFirstVideo}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {projects.slice(0, 3).map((proj) => (
              <div
                key={proj.id}
                className="rounded-xl border border-white/8 bg-[#12151C] overflow-hidden flex flex-col"
              >
                <div className="relative aspect-video bg-[#0B0D11]">
                  {proj.thumbnailDataUrl ? (
                    <img
                      src={proj.thumbnailDataUrl}
                      alt={proj.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-600">
                      <Film className="w-8 h-8" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onPreviewProject(proj)}
                    aria-label={t.actions.preview}
                    className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <span className="p-3 rounded-full bg-[#D4A853] text-[#0B0D11]">
                      <Play className="w-5 h-5 fill-current" />
                    </span>
                  </button>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-white truncate">{proj.name}</p>
                    <p className="text-xs text-gray-400 mt-1 font-mono tabular-nums">
                      {proj.settings.aspectRatio} · {proj.settings.resolution} · {proj.durationSec.toFixed(1)}s
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onPreviewProject(proj)}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-white transition-colors cursor-pointer"
                    >
                      {t.actions.preview}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj)}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-xs font-medium text-[#D4A853] transition-colors cursor-pointer"
                    >
                      {t.actions.reopen}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Curated Master Games */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{t.dashboard.featuredGames}</h2>
          <button
            type="button"
            onClick={() => onNavigate('import')}
            className="text-xs font-medium text-[#D4A853] hover:underline cursor-pointer"
          >
            {t.importCenter.database}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {CURATED_GAMES.slice(0, 4).map((entry) => (
            <div
              key={entry.id}
              className="rounded-xl border border-white/8 bg-[#12151C] p-4 flex flex-col justify-between gap-4"
            >
              <div>
                <p className="text-sm font-semibold text-white leading-snug">
                  {lang === 'ar' ? entry.titleAr : entry.titleEn}
                </p>
                <p className="text-xs text-gray-400 mt-1.5">
                  {lang === 'ar' ? entry.subtitleAr : entry.subtitleEn}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStartVideoFromPgn(entry.pgn)}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  {t.nav.studio}
                </button>
                <button
                  type="button"
                  onClick={() => onAnalyzeFromPgn(entry.pgn)}
                  className="px-3 py-2 rounded-lg bg-white/6 hover:bg-white/12 text-gray-200 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  {t.nav.analyze}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
