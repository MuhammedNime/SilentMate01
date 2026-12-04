import React, { useState } from 'react';
import { Download, Edit3, Film, Play, Share2, Trash2, FolderOpen } from 'lucide-react';
import type { Translations } from '../i18n/translations';
import { saveAndShareBlob } from '../services/androidNativeService';
import type { Language, VideoProject } from '../types/chess';

interface VideoLibraryProps {
  t: Translations;
  lang: Language;
  projects: VideoProject[];
  onPreview: (project: VideoProject) => void;
  onReopen: (project: VideoProject) => void;
  onRename: (id: string, newName: string) => void;
  onDelete: (id: string) => void;
  onCreateNew: () => void;
}

export const VideoLibrary: React.FC<VideoLibraryProps> = ({
  t,
  lang,
  projects,
  onPreview,
  onReopen,
  onRename,
  onDelete,
  onCreateNew,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const handleDownload = async (proj: VideoProject) => {
    if (!proj.mp4Blob) return;
    const ext = proj.fileExtension || 'mp4';
    const mime = proj.mimeType || 'video/mp4';
    setShareStatus(lang === 'ar' ? 'جاري حفظ الفيديو...' : 'Saving video...');
    try {
      const res = await saveAndShareBlob({
        blob: proj.mp4Blob,
        filename: `${proj.name}.${ext}`,
        mimeType: mime,
        title: proj.name,
        shareImmediately: false,
        onProgress: (pct) => {
          setShareStatus(lang === 'ar' ? `جاري الحفظ... ${pct}%` : `Saving... ${pct}%`);
        },
      });
      setShareStatus(
        res.method === 'native-saved'
          ? lang === 'ar'
            ? `تم حفظ الفيديو في ${res.path}`
            : `Saved video to ${res.path}`
          : lang === 'ar'
          ? 'تم بدء تنزيل الفيديو'
          : 'Download started'
      );
      setTimeout(() => setShareStatus(null), 3200);
    } catch (err) {
      setShareStatus(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleShare = async (proj: VideoProject) => {
    if (!proj.mp4Blob) return;
    const ext = proj.fileExtension || 'mp4';
    const mime = proj.mimeType || 'video/mp4';
    try {
      const res = await saveAndShareBlob({
        blob: proj.mp4Blob,
        filename: `${proj.name}.${ext}`,
        mimeType: mime,
        title: proj.name,
        text: `${proj.game.title} — Created with SilentMate`,
        shareImmediately: true,
      });
      if (res.method === 'web-download') {
        setShareStatus(lang === 'ar' ? 'تم تنزيل الفيديو للمشاركة' : 'Downloaded video for sharing');
        setTimeout(() => setShareStatus(null), 2200);
      }
    } catch (err) {
      setShareStatus(err instanceof Error ? err.message : 'Share failed');
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">{t.libraries.videosTitle}</h1>
          {shareStatus && <p className="text-xs text-emerald-400 mt-1">{shareStatus}</p>}
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
        >
          {t.actions.createVideo}
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#12151C] p-12 text-center space-y-4">
          <Film className="w-10 h-10 text-gray-500 mx-auto" />
          <p className="text-sm text-gray-400 max-w-md mx-auto">{t.libraries.videosEmpty}</p>
          <button
            type="button"
            onClick={onCreateNew}
            className="px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
          >
            {t.actions.createVideo}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((proj) => (
            <div
              key={proj.id}
              className="rounded-2xl border border-white/10 bg-[#12151C] overflow-hidden flex flex-col justify-between"
            >
              <div className="relative aspect-video bg-[#080A0E]">
                {proj.thumbnailDataUrl ? (
                  <img
                    src={proj.thumbnailDataUrl}
                    alt={proj.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-600">
                    <Film className="w-10 h-10" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onPreview(proj)}
                  aria-label={t.actions.preview}
                  className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <span className="p-3.5 rounded-full bg-[#D4A853] text-[#0B0D11]">
                    <Play className="w-5 h-5 fill-current" />
                  </span>
                </button>
              </div>

              <div className="p-4 space-y-3">
                {editingId === proj.id ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      className="flex-1 rounded-lg bg-[#0B0D11] border border-[#D4A853] px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onRename(proj.id, draftName);
                        setEditingId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#0B0D11] text-xs font-bold cursor-pointer"
                    >
                      {t.actions.confirm}
                    </button>
                  </div>
                ) : (
                  <div>
                    <h3 className="text-sm font-bold text-white truncate">{proj.name}</h3>
                    <p className="text-xs text-gray-400 font-mono tabular-nums mt-1">
                      {proj.settings.aspectRatio} · {proj.settings.resolution} · {proj.durationSec.toFixed(1)}s ·{' '}
                      {((proj.fileSizeBytes || 0) / (1024 * 1024)).toFixed(2)} MB
                    </p>
                    <p className="text-[11px] text-gray-500 mt-1">
                      {new Date(proj.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onPreview(proj)}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{t.actions.preview}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(proj)}
                    disabled={!proj.mp4Blob}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-xs font-bold text-[#0B0D11] cursor-pointer disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.actions.exportMp4}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/8 text-xs text-gray-400">
                  <button
                    type="button"
                    onClick={() => onReopen(proj)}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{t.actions.reopen}</span>
                  </button>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(proj.id);
                        setDraftName(proj.name);
                      }}
                      aria-label={t.actions.rename}
                      className="hover:text-white cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShare(proj)}
                      aria-label={t.actions.share}
                      className="hover:text-white cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(proj.id)}
                      aria-label={t.actions.delete}
                      className="hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
