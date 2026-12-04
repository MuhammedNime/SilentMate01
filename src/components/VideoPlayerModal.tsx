import React, { useEffect, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import type { Translations } from '../i18n/translations';
import { saveAndShareBlob } from '../services/androidNativeService';
import type { Language, VideoProject } from '../types/chess';

interface VideoPlayerModalProps {
  t: Translations;
  lang?: Language;
  project: VideoProject | null;
  onClose: () => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  t,
  lang = 'en',
  project,
  onClose,
}) => {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!project?.mp4Blob) {
      setVideoUrl(null);
      return;
    }
    const url = URL.createObjectURL(project.mp4Blob);
    setVideoUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [project]);

  if (!project) return null;

  const handleDownload = async () => {
    if (!project.mp4Blob) return;
    const ext = project.fileExtension || 'mp4';
    const mime = project.mimeType || 'video/mp4';
    setActionNotice(lang === 'ar' ? 'جاري حفظ الفيديو...' : 'Saving video...');
    try {
      const res = await saveAndShareBlob({
        blob: project.mp4Blob,
        filename: `${project.name}.${ext}`,
        mimeType: mime,
        title: project.name,
        shareImmediately: false,
        onProgress: (pct) => {
          setActionNotice(lang === 'ar' ? `جاري الحفظ... ${pct}%` : `Saving... ${pct}%`);
        },
      });
      setActionNotice(
        res.method === 'native-saved'
          ? lang === 'ar'
            ? `تم الحفظ في ${res.path}`
            : `Saved to ${res.path}`
          : lang === 'ar'
          ? 'تم بدء التنزيل'
          : 'Download started'
      );
      setTimeout(() => setActionNotice(null), 3200);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleShare = async () => {
    if (!project.mp4Blob) return;
    const ext = project.fileExtension || 'mp4';
    const mime = project.mimeType || 'video/mp4';
    try {
      await saveAndShareBlob({
        blob: project.mp4Blob,
        filename: `${project.name}.${ext}`,
        mimeType: mime,
        title: project.name,
        text: `${project.game.title} — Created with SilentMate`,
        shareImmediately: true,
      });
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Share failed');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-4xl rounded-2xl border border-white/12 bg-[#12151C] overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-white/8">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white truncate">{project.name}</h3>
            <p className="text-xs text-gray-400 font-mono">
              {project.settings.aspectRatio} · {project.settings.resolution} · {project.durationSec.toFixed(1)}s
            </p>
            {actionNotice && (
              <p className="text-xs text-emerald-400 mt-1">{actionNotice}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {project.mp4Blob && (
              <>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/16 text-white text-xs font-semibold cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t.actions.share}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.actions.downloadMp4}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.actions.close}
              className="p-2 rounded-lg bg-white/8 hover:bg-white/14 text-gray-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-black flex items-center justify-center p-4 max-h-[75vh]">
          {videoUrl ? (
            <video
              src={videoUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[68vh] w-auto rounded-lg"
            />
          ) : (
            <p className="text-sm text-gray-400 py-16">
              Video binary not found in this project. Re-open in Video Studio to generate MP4.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
