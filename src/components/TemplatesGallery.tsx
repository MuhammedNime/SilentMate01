import React, { useEffect, useRef, useState } from 'react';
import { Clapperboard } from 'lucide-react';
import {
  VIDEO_TEMPLATES,
  createSettingsFromTemplate,
  getOutputDimensions,
  type VideoTemplateSpec,
} from '../data/themesAndTemplates';
import type { Translations } from '../i18n/translations';
import { preloadVideoAssets, renderVideoFrame } from '../services/videoFrameRenderer';
import type { AspectRatio, Language, ParsedGame, VideoTemplateId } from '../types/chess';

interface TemplatesGalleryProps {
  t: Translations;
  lang: Language;
  sampleGame: ParsedGame;
  onSelectTemplate: (templateId: VideoTemplateId) => void;
}

const TemplateMiniPreview: React.FC<{ tpl: VideoTemplateSpec; game: ParsedGame }> = ({ tpl, game }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const settings = createSettingsFromTemplate(tpl.id, {
      videoTitle: game.title,
      whiteName: game.headers.White,
      blackName: game.headers.Black,
      whiteRating: game.headers.WhiteElo,
      blackRating: game.headers.BlackElo,
      tournamentName: game.headers.Event,
    });
    const out = getOutputDimensions('720p', settings.aspectRatio);
    const scale = 320 / Math.max(out.width, out.height);
    const w = Math.round(out.width * scale);
    const h = Math.round(out.height * scale);
    canvas.width = w;
    canvas.height = h;

    preloadVideoAssets(settings).then((img) => {
      const sampleTime = settings.introDurationSec + Math.min(8, game.moves.length) * settings.moveDurationSec * 0.6;
      renderVideoFrame(ctx, w, h, sampleTime, game, settings, img);
    });
  }, [tpl.id, game]);

  return (
    <div className="w-full h-48 bg-[#080A0E] flex items-center justify-center p-2 overflow-hidden">
      <canvas ref={canvasRef} className="max-w-full max-h-full rounded shadow-lg" />
    </div>
  );
};

export const TemplatesGallery: React.FC<TemplatesGalleryProps> = ({
  t,
  lang,
  sampleGame,
  onSelectTemplate,
}) => {
  const [filterRatio, setFilterRatio] = useState<'all' | AspectRatio>('all');

  const filtered = VIDEO_TEMPLATES.filter(
    (tpl) => filterRatio === 'all' || tpl.defaultAspectRatio === filterRatio
  );

  return (
    <div className="space-y-6 pb-10 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-white">{t.nav.templates}</h1>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            {lang === 'ar'
              ? `${VIDEO_TEMPLATES.length} قالباً إنتاجياً متنوعاً مهيأة لقبول قنوات يوتيوب والشورتس وريلز وتيك توك.`
              : `${VIDEO_TEMPLATES.length} distinct video templates engineered for widescreen YouTube broadcasts, Shorts, Reels, and TikTok.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#12151C] border border-white/10 max-w-full">
          {(['all', '16:9', '9:16', '1:1'] as const).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => setFilterRatio(ratio)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer ${
                filterRatio === ratio
                  ? 'bg-[#D4A853] text-[#0B0D11]'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {ratio === 'all' ? (lang === 'ar' ? 'الكل' : 'All') : ratio}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((tpl) => (
          <div
            key={tpl.id}
            className="rounded-2xl border border-white/10 bg-[#12151C] overflow-hidden flex flex-col justify-between"
          >
            <TemplateMiniPreview tpl={tpl} game={sampleGame} />
            <div className="p-4 flex-1 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-white">
                    {lang === 'ar' ? tpl.nameAr : tpl.nameEn}
                  </h3>
                  <span className="text-xs font-mono text-[#D4A853]">
                    {tpl.defaultAspectRatio}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-gray-400 mt-0.5">
                  {lang === 'ar' ? tpl.categoryAr : tpl.categoryEn}
                </p>
                <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">
                  {lang === 'ar' ? tpl.descriptionAr : tpl.descriptionEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTemplate(tpl.id)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold transition-colors cursor-pointer"
              >
                <Clapperboard className="w-4 h-4" />
                <span>{t.actions.useTemplate}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
