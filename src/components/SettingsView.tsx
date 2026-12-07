import React, { useEffect, useState } from 'react';
import { Bell, Check, Cloud, LogIn, LogOut, RefreshCw, RotateCcw, Server, Smartphone, Trash2, Wifi, WifiOff } from 'lucide-react';
import { BOARD_THEMES, PIECE_THEMES } from '../data/themesAndTemplates';
import type { Translations } from '../i18n/translations';
import {
  getRuntimeApiBaseUrl,
  isNativeAndroid,
  resolveApiBaseUrl,
  setRuntimeApiBaseUrl,
  testBackendHealth,
  triggerHaptic,
} from '../services/androidNativeService';
import {
  dispatchOsMatchNotification,
  getDefaultAlertPlayersString,
  getNotificationPermissionState,
  requestMatchNotificationPermission,
} from '../services/matchRadarService';
import type { AppSettings, EncoderPreference, Language } from '../types/chess';

interface SettingsViewProps {
  t: Translations;
  lang: Language;
  settings: AppSettings;
  projectCount: number;
  gameCount: number;
  cloudUser?: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL?: string | null;
  } | null;
  cloudSyncedGamesCount?: number;
  watchlistCount?: number;
  playerProfileCount?: number;
  cloudSyncing?: boolean;
  onSignInGoogle?: () => Promise<void>;
  onSignOutGoogle?: () => Promise<void>;
  onSyncNow?: () => Promise<void>;
  onUpdateSettings: (next: AppSettings) => void;
  onClearData: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  t,
  lang,
  settings,
  projectCount,
  gameCount,
  cloudUser,
  cloudSyncedGamesCount = 0,
  watchlistCount = 0,
  playerProfileCount = 0,
  cloudSyncing = false,
  onSignInGoogle,
  onSignOutGoogle,
  onSyncNow,
  onUpdateSettings,
  onClearData,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [notifPermission, setNotifPermission] = useState<'granted' | 'denied' | 'prompt' | 'unsupported'>('prompt');
  const [backendDraftUrl, setBackendDraftUrl] = useState<string>(
    () => settings.cloudServerUrl ?? getRuntimeApiBaseUrl() ?? ''
  );
  const [testingBackend, setTestingBackend] = useState(false);
  const [backendTestResult, setBackendTestResult] = useState<{
    ok: boolean;
    ffmpeg: boolean;
    aiConfigured: boolean;
    keyCount: number;
    testedUrl: string;
    error?: string;
  } | null>(null);

  useEffect(() => {
    setBackendDraftUrl(settings.cloudServerUrl ?? getRuntimeApiBaseUrl() ?? '');
  }, [settings.cloudServerUrl]);

  const handleTestBackend = async (override?: string) => {
    if (testingBackend) return;
    setTestingBackend(true);
    try {
      const res = await testBackendHealth(override ?? backendDraftUrl);
      setBackendTestResult(res);
    } finally {
      setTestingBackend(false);
    }
  };

  useEffect(() => {
    getNotificationPermissionState().then(setNotifPermission).catch(() => {});
  }, []);

  const patch = (partial: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...partial });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1600);
  };

  return (
    <div className="w-full max-w-3xl min-w-0 space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-white">{t.settings.title}</h1>
        {savedToast && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <Check className="w-4 h-4" />
            <span>{t.settings.savedNotice}</span>
          </span>
        )}
      </div>

      {/* Cloud Database & Auto-Sync */}
      <section className="rounded-2xl border border-[#D4A853]/30 bg-[#12151C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-[#D4A853]/15 text-[#D4A853] shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                {lang === 'ar'
                  ? 'قاعدة البيانات السحابية والمزامنة التلقائية'
                  : 'Cloud Chess Database & Auto-Sync'}
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                {lang === 'ar'
                  ? 'احفظ مبارياتك، تصنيفات اللاعبين المباشرة (ELO)، وقائمة المتابعة عبر الويب والأندرويد.'
                  : 'Sync your saved games, live GM ratings (ELO), and player watchlist across Web & Android.'}
              </p>
            </div>
          </div>

          {!cloudUser ? (
            onSignInGoogle && (
              <button
                type="button"
                onClick={() => onSignInGoogle()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{lang === 'ar' ? 'تسجيل الدخول عبر Google' : 'Sign in with Google'}</span>
              </button>
            )
          ) : (
            <div className="flex items-center gap-2">
              {onSyncNow && (
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() => onSyncNow()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
                  <span>{lang === 'ar' ? 'مزامنة الآن' : 'Sync Now'}</span>
                </button>
              )}
              {onSignOutGoogle && (
                <button
                  type="button"
                  onClick={() => onSignOutGoogle()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-gray-200 text-xs font-medium cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'خروج' : 'Sign Out'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {cloudUser && (
          <div className="pt-3 border-t border-white/8 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                {cloudUser.photoURL && (
                  <img
                    src={cloudUser.photoURL}
                    alt=""
                    className="w-7 h-7 rounded-full border border-white/15"
                  />
                )}
                <div>
                  <p className="font-bold text-white">{cloudUser.displayName || cloudUser.email}</p>
                  {cloudUser.email && <p className="text-[11px] text-gray-400">{cloudUser.email}</p>}
                </div>
              </div>
              <p className="font-mono text-[11px] text-[#D4A853]">
                {cloudSyncedGamesCount} {lang === 'ar' ? 'مباراة' : 'games'} · {watchlistCount}{' '}
                {lang === 'ar' ? 'مُتابَع' : 'tracked'} · {playerProfileCount}{' '}
                {lang === 'ar' ? 'تصنيف' : 'ratings'}
              </p>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-[#0B0D11] border border-white/10">
              <div>
                <p className="text-xs font-semibold text-white">
                  {lang === 'ar'
                    ? 'مزامنة المباريات والتصنيفات تلقائياً عند فتح التطبيق'
                    : 'Auto-sync live games & player ratings on startup'}
                </p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {lang === 'ar'
                    ? 'يجلب أحدث مباريات الأساتذة وتصنيفاتهم من Lichess و Chess.com تلقائياً.'
                    : 'Automatically fetches new games & live ratings for your watchlist on launch.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoCloudSyncOnBoot !== false}
                onClick={() => patch({ autoCloudSyncOnBoot: settings.autoCloudSyncOnBoot === false })}
                className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                  settings.autoCloudSyncOnBoot !== false ? 'bg-[#D4A853]' : 'bg-white/15'
                }`}
              >
                <span
                  className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-[#0B0D11] transition-transform ${
                    settings.autoCloudSyncOnBoot !== false ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Cloud Backend URL & Android Server Bridge */}
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-sky-500/15 text-sky-400 shrink-0">
              <Server className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white">
                {lang === 'ar'
                  ? 'خادم السحابة للصوت الذكي و FFmpeg (للويب والأندرويد)'
                  : 'Cloud AI Voice & FFmpeg Server Bridge'}
              </h2>
              <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">
                {lang === 'ar'
                  ? 'اربط تطبيق الأندرويد APK أو الويب بعنوان خادمك السحابي لتشغيل تعليق جميني الصوتي وتصدير FFmpeg من أي جهاز.'
                  : 'Connect your Android APK or Web client to your deployed backend URL for Gemini AI voiceovers and server FFmpeg export.'}
              </p>
            </div>
          </div>
          <span className="text-[10px] font-mono px-2.5 py-1 rounded-lg bg-[#0B0D11] border border-white/10 text-gray-300 shrink-0">
            {resolveApiBaseUrl() || (isNativeAndroid() ? 'Offline / Local' : 'Same Origin')}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 text-xs">
          <input
            type="url"
            dir="ltr"
            value={backendDraftUrl}
            onChange={(e) => setBackendDraftUrl(e.target.value)}
            placeholder="https://your-silentmate-server.run.app"
            className="flex-1 rounded-xl bg-[#0B0D11] border border-white/12 px-3 py-2 text-white font-mono text-xs focus:border-[#D4A853] focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const normalized = setRuntimeApiBaseUrl(backendDraftUrl);
                setBackendDraftUrl(normalized);
                patch({ cloudServerUrl: normalized || undefined });
                void handleTestBackend(normalized);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] font-bold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'حفظ وفحص' : 'Save & Test'}</span>
            </button>
            <button
              type="button"
              disabled={testingBackend}
              onClick={() => handleTestBackend(backendDraftUrl)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-gray-200 font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingBackend ? 'animate-spin' : ''}`} />
              <span>{lang === 'ar' ? 'فحص الاتصال' : 'Test Connection'}</span>
            </button>
            {!isNativeAndroid() && typeof window !== 'undefined' && (
              <button
                type="button"
                onClick={() => {
                  const origin = window.location.origin;
                  setBackendDraftUrl(origin);
                  setRuntimeApiBaseUrl(origin);
                  patch({ cloudServerUrl: origin });
                  void handleTestBackend(origin);
                }}
                className="px-2.5 py-2 rounded-xl bg-white/6 hover:bg-white/12 text-gray-300 font-medium cursor-pointer"
              >
                {lang === 'ar' ? 'العنوان الحالي' : 'Use Current Host'}
              </button>
            )}
            {(backendDraftUrl || settings.cloudServerUrl) && (
              <button
                type="button"
                onClick={() => {
                  setBackendDraftUrl('');
                  setRuntimeApiBaseUrl('');
                  patch({ cloudServerUrl: undefined });
                  setBackendTestResult(null);
                }}
                className="p-2 rounded-xl bg-white/6 hover:bg-red-500/20 text-gray-300 hover:text-red-300 cursor-pointer"
                title={lang === 'ar' ? 'استعادة الافتراضي' : 'Reset Default'}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {backendTestResult && (
          <div
            className={`rounded-xl border p-3 text-xs space-y-2 ${
              backendTestResult.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : 'bg-red-500/10 border-red-500/30 text-red-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold">
                {backendTestResult.ok ? (
                  <Wifi className="w-4 h-4 text-emerald-400" />
                ) : (
                  <WifiOff className="w-4 h-4 text-red-400" />
                )}
                <span>
                  {backendTestResult.ok
                    ? lang === 'ar'
                      ? 'الخادم متصل ويعمل بنجاح'
                      : 'Backend server connected'
                    : lang === 'ar'
                    ? 'تعذر الوصول إلى الخادم'
                    : 'Server unreachable'}
                </span>
              </div>
              <span className="font-mono text-[10px] opacity-80 truncate max-w-full" dir="ltr">
                {backendTestResult.testedUrl}
              </span>
            </div>

            {backendTestResult.ok ? (
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span
                  className={`px-2 py-0.5 rounded font-semibold ${
                    backendTestResult.aiConfigured
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {backendTestResult.aiConfigured
                    ? lang === 'ar'
                      ? `Gemini AI جاهز (${backendTestResult.keyCount})`
                      : `Gemini AI Ready (${backendTestResult.keyCount})`
                    : lang === 'ar'
                    ? 'Gemini AI غير مفعّل في الخادم'
                    : 'Gemini AI key missing on server'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-semibold ${
                    backendTestResult.ffmpeg
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'bg-white/10 text-gray-300'
                  }`}
                >
                  FFmpeg: {backendTestResult.ffmpeg ? (lang === 'ar' ? 'متاح' : 'Ready') : (lang === 'ar' ? 'غير متاح' : 'Unavailable')}
                </span>
              </div>
            ) : (
              backendTestResult.error && (
                <p className="text-[11px] font-mono opacity-90">{backendTestResult.error}</p>
              )
            )}
          </div>
        )}
      </section>

      {/* Live Match-End Notifications & Radar */}
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                {lang === 'ar'
                  ? 'إشعارات انتهاء المباريات المهمة (رادار البث)'
                  : 'Live Match-End Notifications & Radar'}
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                {lang === 'ar'
                  ? 'ارسل إشعاراً فورياً عند انتهاء مباراة مهمة للاعبين تتابعهم أو بتصنيف عالمي عالٍ لتصنع عنها فيديو فوراً.'
                  : 'Get instant alerts when top GM or tracked player games finish so you can create a video right away.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.matchAlertsEnabled !== false}
            onClick={() => patch({ matchAlertsEnabled: settings.matchAlertsEnabled === false })}
            className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
              settings.matchAlertsEnabled !== false ? 'bg-[#D4A853]' : 'bg-white/15'
            }`}
          >
            <span
              className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-[#0B0D11] transition-transform ${
                settings.matchAlertsEnabled !== false ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-[#0B0D11] border border-white/10 text-gray-300">
            {lang === 'ar' ? 'حالة الإذن:' : 'Permission:'}{' '}
            <strong
              className={
                notifPermission === 'granted'
                  ? 'text-emerald-400'
                  : notifPermission === 'denied'
                  ? 'text-red-400'
                  : 'text-amber-300'
              }
            >
              {notifPermission}
            </strong>
          </span>

          <button
            type="button"
            onClick={async () => {
              const ok = await requestMatchNotificationPermission();
              setNotifPermission(await getNotificationPermissionState());
              if (ok) patch({ matchAlertsEnabled: true });
            }}
            className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
          >
            {lang === 'ar' ? 'منح إذن الإشعارات' : 'Enable OS Permission'}
          </button>

          <button
            type="button"
            onClick={async () => {
              if (notifPermission !== 'granted') {
                await requestMatchNotificationPermission();
                setNotifPermission(await getNotificationPermissionState());
              }
              await dispatchOsMatchNotification(
                {
                  id: `test_${Date.now()}`,
                  dramaScore: 92,
                  dramaBadges: ['Checkmate', '2700+ SuperGM'],
                  reason: lang === 'ar' ? 'جوكيش ضد عبد الستاروف · ELO 2770' : 'Gukesh vs Abdusattorov · ELO 2770',
                  createdAt: Date.now(),
                  seen: false,
                  game: {
                    id: 'test_gukesh_nodirbek',
                    title: 'Gukesh D vs Nodirbek Abdusattorov',
                    white: 'Gukesh D',
                    black: 'Nodirbek Abdusattorov',
                    whiteElo: 2783,
                    blackElo: 2766,
                    avgElo: 2775,
                    result: '1-0',
                    eco: 'C50',
                    opening: 'Italian Game',
                    event: 'SuperGM Live Test',
                    date: '2026.01.01',
                    year: 2026,
                    totalPlies: 54,
                    source: 'lichess_broadcast',
                    era: 'modern',
                    tags: ['SuperGM'],
                    pgn: '[Event "Test"][White "Gukesh D"][Black "Nodirbek Abdusattorov"][Result "1-0"] 1. e4 e5 1-0',
                  },
                },
                lang
              );
            }}
            className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/10 text-gray-200 text-xs font-medium cursor-pointer"
          >
            {lang === 'ar' ? 'إرسال إشعار تجريبي' : 'Send Test Notification'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-white/8">
          <div>
            <label className="block text-gray-400 mb-1">
              {lang === 'ar' ? 'الحد الأدنى لتصنيف التنبيه (ELO)' : 'Min ELO Threshold'}
            </label>
            <select
              value={settings.matchAlertsMinElo ?? 2550}
              onChange={(e) => patch({ matchAlertsMinElo: Number(e.target.value) })}
              className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-white"
            >
              <option value={0}>{lang === 'ar' ? 'اللاعبون المُراقَبون فقط' : 'Watched Players Only'}</option>
              <option value={2450}>2450+ IM / GM</option>
              <option value={2550}>2550+ Top GM</option>
              <option value={2650}>2650+ Elite</option>
              <option value={2700}>2700+ SuperGM Only</option>
            </select>
          </div>

          <div>
            <label className="block text-gray-400 mb-1">
              {lang === 'ar' ? 'معدل فحص الرادار التلقائي' : 'Radar Polling Interval'}
            </label>
            <select
              value={settings.matchRadarIntervalMin ?? 2}
              onChange={(e) => patch({ matchRadarIntervalMin: Number(e.target.value) })}
              className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-white"
            >
              <option value={1}>{lang === 'ar' ? 'كل دقيقة واحدة' : 'Every 1 minute'}</option>
              <option value={2}>{lang === 'ar' ? 'كل دقيقتين (مستحسن)' : 'Every 2 minutes (Recommended)'}</option>
              <option value={5}>{lang === 'ar' ? 'كل 5 دقائق' : 'Every 5 minutes'}</option>
              <option value={10}>{lang === 'ar' ? 'كل 10 دقائق' : 'Every 10 minutes'}</option>
            </select>
          </div>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <label className="block text-gray-400 mb-1">
              {lang === 'ar'
                ? 'أسماء اللاعبين المُراقَبين للتنبيه الفوري (مفصولة بفاصلة)'
                : 'Watched Player Names / Keywords (comma-separated)'}
            </label>
            <input
              type="text"
              value={settings.matchAlertPlayers ?? getDefaultAlertPlayersString()}
              onChange={(e) => patch({ matchAlertPlayers: e.target.value })}
              placeholder={getDefaultAlertPlayersString()}
              className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-white focus:border-[#D4A853] focus:outline-none"
            />
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0D11] border border-white/10 text-gray-200 cursor-pointer">
            <span>
              {lang === 'ar'
                ? 'تجاهل التعادلات الهادئة السريعة (تحت 18 نقلة بدون إثارة)'
                : 'Skip quiet quick draws (<18 moves without tactics)'}
            </span>
            <input
              type="checkbox"
              checked={settings.matchAlertsSkipQuietDraws !== false}
              onChange={(e) => patch({ matchAlertsSkipQuietDraws: e.target.checked })}
              className="accent-[#D4A853]"
            />
          </label>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0D11] border border-white/10 text-gray-200 cursor-pointer">
            <span>
              {lang === 'ar'
                ? 'المزامنة بالخلفية والعودة الفورية للتطبيق (Android + PWA)'
                : 'Background PWA sync, daily round check-in & resume catch-up scan'}
            </span>
            <input
              type="checkbox"
              checked={settings.backgroundRadarSyncEnabled !== false}
              onChange={(e) => patch({ backgroundRadarSyncEnabled: e.target.checked })}
              className="accent-[#D4A853]"
            />
          </label>
        </div>
      </section>

      {/* Language & RTL */}
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-3">
        <h2 className="text-sm font-bold text-white">{t.settings.language}</h2>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => patch({ language: 'en' })}
            className={`py-3 px-4 rounded-xl border text-sm font-semibold cursor-pointer ${
              settings.language === 'en'
                ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                : 'border-white/10 bg-[#0B0D11] text-gray-300'
            }`}
          >
            English (LTR)
          </button>
          <button
            type="button"
            onClick={() => patch({ language: 'ar' })}
            className={`py-3 px-4 rounded-xl border text-sm font-semibold cursor-pointer ${
              settings.language === 'ar'
                ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                : 'border-white/10 bg-[#0B0D11] text-gray-300'
            }`}
          >
            العربية (RTL)
          </button>
        </div>
      </section>

      {/* Defaults */}
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-4">
        <h2 className="text-sm font-bold text-white">{t.settings.defaults}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-gray-400 mb-1.5">{t.studio.resolution}</label>
            <select
              value={settings.defaultResolution}
              onChange={(e) => patch({ defaultResolution: e.target.value as AppSettings['defaultResolution'] })}
              className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2.5 text-white"
            >
              <option value="720p">720p HD</option>
              <option value="1080p">1080p Full HD</option>
            </select>
          </div>
          <div>
            <label className="block text-gray-400 mb-1.5">{t.studio.aspectRatio}</label>
            <select
              value={settings.defaultAspectRatio}
              onChange={(e) => patch({ defaultAspectRatio: e.target.value as AppSettings['defaultAspectRatio'] })}
              className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2.5 text-white"
            >
              <option value="16:9">16:9 Widescreen</option>
              <option value="9:16">9:16 Vertical (Shorts / Reels)</option>
              <option value="1:1">1:1 Square</option>
            </select>
          </div>
          <div>
            <label className="block text-gray-400 mb-1.5">{t.studio.boardTheme}</label>
            <select
              value={settings.defaultBoardTheme}
              onChange={(e) => patch({ defaultBoardTheme: e.target.value as AppSettings['defaultBoardTheme'] })}
              className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2.5 text-white"
            >
              {Object.values(BOARD_THEMES).map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'ar' ? b.nameAr : b.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-gray-400 mb-1.5">{t.studio.pieceDesign}</label>
            <select
              value={settings.defaultPieceTheme}
              onChange={(e) => patch({ defaultPieceTheme: e.target.value as AppSettings['defaultPieceTheme'] })}
              className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2.5 text-white"
            >
              {Object.values(PIECE_THEMES).map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'ar' ? p.nameAr : p.nameEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-white/8 space-y-3">
          <div>
            <h3 className="text-xs font-bold text-white">{t.settings.channelDefaultsTitle}</h3>
            <p className="text-[11px] text-gray-400 mt-0.5">{t.settings.channelDefaultsHint}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-gray-400 mb-1">{t.studio.channelWatermark}</label>
              <input
                type="text"
                value={settings.defaultChannelWatermark ?? ''}
                onChange={(e) => patch({ defaultChannelWatermark: e.target.value })}
                placeholder="@MyChessChannel"
                className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-white focus:border-[#D4A853] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">{t.studio.youtubeSubscribeTextLabel}</label>
              <input
                type="text"
                value={settings.defaultYoutubeSubscribeText ?? ''}
                onChange={(e) => patch({ defaultYoutubeSubscribeText: e.target.value })}
                placeholder={t.studio.youtubeSubscribePlaceholder}
                className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-white focus:border-[#D4A853] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0D11] border border-white/10 text-gray-200 cursor-pointer">
              <span>{t.studio.youtubeSubscribePrompt}</span>
              <input
                type="checkbox"
                checked={Boolean(settings.defaultYoutubeSubscribePrompt)}
                onChange={(e) => patch({ defaultYoutubeSubscribePrompt: e.target.checked })}
                className="accent-red-500"
              />
            </label>
            <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0D11] border border-white/10 text-gray-200 cursor-pointer">
              <span>{t.studio.showMoveHistoryRibbon}</span>
              <input
                type="checkbox"
                checked={Boolean(settings.defaultShowMoveHistoryRibbon)}
                onChange={(e) => patch({ defaultShowMoveHistoryRibbon: e.target.checked })}
                className="accent-[#D4A853]"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Stockfish & Video Encoder */}
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-4">
        <h2 className="text-sm font-bold text-white">{t.settings.engineConfig}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="flex justify-between text-gray-300 mb-1.5">
              <span>{t.analyze.depth}</span>
              <span className="font-mono text-[#D4A853]">{settings.stockfishDepth}</span>
            </div>
            <input
              type="range"
              min={6}
              max={18}
              value={settings.stockfishDepth}
              onChange={(e) => patch({ stockfishDepth: Number(e.target.value) })}
              className="w-full accent-[#D4A853]"
            />
          </div>
          <div>
            <div className="flex justify-between text-gray-300 mb-1.5">
              <span>MultiPV Lines</span>
              <span className="font-mono text-[#D4A853]">{settings.stockfishMultiPv}</span>
            </div>
            <input
              type="range"
              min={1}
              max={4}
              value={settings.stockfishMultiPv}
              onChange={(e) => patch({ stockfishMultiPv: Number(e.target.value) })}
              className="w-full accent-[#D4A853]"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-white/8">
          <label className="block text-xs font-bold text-white mb-2">{t.settings.encoderConfig}</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                [
                  'auto',
                  lang === 'ar'
                    ? 'تلقائي ذكي (WebCodecs / الأندرويد الآمن)'
                    : 'Auto Smart (WebCodecs + Safe Fallback)',
                ],
                [
                  'webcodecs',
                  lang === 'ar'
                    ? 'WebCodecs MP4 السريع'
                    : 'Hardware WebCodecs MP4',
                ],
                [
                  'mediarecorder',
                  lang === 'ar'
                    ? 'البث الآمن للأندرويد (بدون انترنت / بدون تجميد)'
                    : 'Safe Stream Capture (100% Offline)',
                ],
                [
                  'ffmpeg',
                  lang === 'ar'
                    ? 'خادم FFmpeg H.264 (يتطلب سيرفر)'
                    : 'Server FFmpeg H.264',
                ],
              ] as Array<[EncoderPreference, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => patch({ encoderPreference: val })}
                className={`py-2.5 px-3 rounded-lg border text-xs font-semibold text-start cursor-pointer ${
                  settings.encoderPreference === val
                    ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                    : 'border-white/10 bg-[#0B0D11] text-gray-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Android & Mobile Experience */}
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-4 sm:p-5 flex items-center justify-between gap-3 sm:gap-4 min-w-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-[#D4A853]/15 text-[#D4A853] shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">
              {lang === 'ar' ? 'الاهتزاز اللمسي وتجربة أندرويد' : 'Android Haptic Feedback'}
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {lang === 'ar'
                ? `اهتزاز خفيف عند تحريك القطع والتصدير (${isNativeAndroid() ? 'تطبيق أندرويد' : 'متصفح / PWA'})`
                : `Tactile vibration on board moves, captures, and export (${isNativeAndroid() ? 'Native Android' : 'Web / PWA'})`}
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.hapticsEnabled !== false}
          onClick={() => {
            const nextVal = settings.hapticsEnabled === false;
            patch({ hapticsEnabled: nextVal });
            if (nextVal) {
              triggerHaptic('capture', true).catch(() => {});
            }
          }}
          className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
            settings.hapticsEnabled !== false ? 'bg-[#D4A853]' : 'bg-white/15'
          }`}
        >
          <span
            className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-[#0B0D11] transition-transform ${
              settings.hapticsEnabled !== false ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </section>

      {/* Local Storage */}
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-white">{t.settings.storageTitle}</h2>
          <p className="text-xs text-gray-400 font-mono mt-1">
            {projectCount} videos · {gameCount} games stored in IndexedDB
          </p>
        </div>

        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.settings.clearStorage}</span>
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await onClearData();
                setConfirmClear(false);
              }}
              className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
            >
              {t.actions.confirm}
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="px-3.5 py-2 rounded-lg bg-white/10 text-gray-200 text-xs font-medium cursor-pointer"
            >
              {t.actions.cancel}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
