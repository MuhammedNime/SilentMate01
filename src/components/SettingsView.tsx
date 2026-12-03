import React, { useState } from 'react';
import { Check, Smartphone, Trash2 } from 'lucide-react';
import { BOARD_THEMES, PIECE_THEMES } from '../data/themesAndTemplates';
import type { Translations } from '../i18n/translations';
import { isNativeAndroid, triggerHaptic } from '../services/androidNativeService';
import type { AppSettings, EncoderPreference, Language } from '../types/chess';

interface SettingsViewProps {
  t: Translations;
  lang: Language;
  settings: AppSettings;
  projectCount: number;
  gameCount: number;
  onUpdateSettings: (next: AppSettings) => void;
  onClearData: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  t,
  lang,
  settings,
  projectCount,
  gameCount,
  onUpdateSettings,
  onClearData,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const patch = (partial: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...partial });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1600);
  };

  return (
    <div className="max-w-3xl space-y-6 pb-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">{t.settings.title}</h1>
        {savedToast && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <Check className="w-4 h-4" />
            <span>{t.settings.savedNotice}</span>
          </span>
        )}
      </div>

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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                ['auto', 'Auto (WebCodecs / FFmpeg)'],
                ['webcodecs', 'Browser WebCodecs'],
                ['ffmpeg', 'Server FFmpeg H.264'],
              ] as Array<[EncoderPreference, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => patch({ encoderPreference: val })}
                className={`py-2.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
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
      <section className="rounded-2xl border border-white/10 bg-[#12151C] p-5 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3">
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
