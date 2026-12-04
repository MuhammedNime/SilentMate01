import React, { useMemo, useState } from 'react';
import {
  Clapperboard,
  Cloud,
  CloudUpload,
  Cpu,
  Download,
  FolderKanban,
  HardDrive,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { Translations } from '../i18n/translations';
import { saveTextFileNative } from '../services/androidNativeService';
import type { Language, ParsedGame, SavedGame } from '../types/chess';

interface GamesLibraryProps {
  t: Translations;
  lang: Language;
  games: SavedGame[];
  isSignedIn?: boolean;
  cloudSyncing?: boolean;
  onSyncLocalToCloud?: () => Promise<void>;
  onOpenStudio: (game: ParsedGame) => void;
  onOpenAnalyzer: (game: ParsedGame) => void;
  onDelete: (id: string) => void;
  onGoImport: () => void;
}

export const GamesLibrary: React.FC<GamesLibraryProps> = ({
  t,
  lang,
  games,
  isSignedIn,
  cloudSyncing,
  onSyncLocalToCloud,
  onOpenStudio,
  onOpenAnalyzer,
  onDelete,
  onGoImport,
}) => {
  const [query, setQuery] = useState('');
  const [eraFilter, setEraFilter] = useState<'all' | 'modern' | 'classic'>('all');
  const [minElo, setMinElo] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'recent' | 'elo' | 'short'>('recent');

  const localOnlyCount = useMemo(
    () => games.filter((g) => !g.syncedToCloud).length,
    [games]
  );

  const enrichedGames = useMemo(
    () =>
      games.map((g) => {
        const wElo = g.whiteElo ?? (parseInt(g.game.headers.WhiteElo, 10) || 0);
        const bElo = g.blackElo ?? (parseInt(g.game.headers.BlackElo, 10) || 0);
        const avgElo =
          g.avgElo ??
          (wElo > 0 && bElo > 0 ? Math.round((wElo + bElo) / 2) : wElo || bElo || 0);
        const yearMatch = (g.game.headers.Date || '').match(/(\d{4})/);
        const year = g.year ?? (yearMatch ? parseInt(yearMatch[1], 10) : 2024);
        const era = g.era ?? (year >= 2015 ? 'modern' : 'classic');
        return { item: g, wElo, bElo, avgElo, year, era };
      }),
    [games]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enrichedGames.filter(({ item, avgElo, era }) => {
      if (eraFilter !== 'all' && era !== eraFilter) return false;
      if (minElo > 0 && avgElo < minElo) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.game.openingName.toLowerCase().includes(q) ||
        item.game.eco.toLowerCase().includes(q) ||
        item.game.headers.White.toLowerCase().includes(q) ||
        item.game.headers.Black.toLowerCase().includes(q) ||
        item.game.headers.Event.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'elo') {
      return [...list].sort((a, b) => b.avgElo - a.avgElo);
    }
    if (sortBy === 'short') {
      return [...list].sort((a, b) => a.item.game.totalPlies - b.item.game.totalPlies);
    }
    return [...list].sort((a, b) => b.item.updatedAt - a.item.updatedAt);
  }, [enrichedGames, query, eraFilter, minElo, sortBy]);

  const downloadPgn = (saved: SavedGame) => {
    saveTextFileNative({
      content: saved.game.pgn,
      filename: `${saved.title}.pgn`,
      title: saved.title,
    }).catch(() => {});
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">{t.libraries.gamesTitle}</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            {lang === 'ar'
              ? `${games.length} مباراة محفوظة · تصفية بالتصنيف والحقبة والمزامنة السحابية`
              : `${games.length} saved games · Filter by ELO rating, era & cloud sync status`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSignedIn && localOnlyCount > 0 && onSyncLocalToCloud && (
            <button
              type="button"
              disabled={cloudSyncing}
              onClick={() => onSyncLocalToCloud()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {cloudSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" />
              )}
              <span>
                {lang === 'ar'
                  ? `رفع ${localOnlyCount} إلى السحابة`
                  : `Sync ${localOnlyCount} to Cloud`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoImport}
            className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
          >
            {t.actions.importPgn}
          </button>
        </div>
      </div>

      {games.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="relative flex-1 min-w-[160px] w-full sm:w-auto sm:max-w-md">
            <Search className="w-4 h-4 text-gray-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.libraries.searchPlaceholder}
              className="w-full rounded-lg bg-[#12151C] border border-white/12 ps-10 pe-4 py-2.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
            />
          </div>

          <select
            value={eraFilter}
            onChange={(e) => setEraFilter(e.target.value as 'all' | 'modern' | 'classic')}
            className="flex-1 sm:flex-initial min-w-0 rounded-lg bg-[#12151C] border border-white/12 px-3 py-2.5 text-xs text-gray-200 focus:border-[#D4A853] focus:outline-none"
          >
            <option value="all">{lang === 'ar' ? 'كل الحقب' : 'All Eras'}</option>
            <option value="modern">{lang === 'ar' ? 'حديثة (2015+)' : 'Modern (2015+)'}</option>
            <option value="classic">{lang === 'ar' ? 'كلاسيكية (<2015)' : 'Classic (<2015)'}</option>
          </select>

          <select
            value={minElo}
            onChange={(e) => setMinElo(Number(e.target.value))}
            className="flex-1 sm:flex-initial min-w-0 rounded-lg bg-[#12151C] border border-white/12 px-3 py-2.5 text-xs text-gray-200 focus:border-[#D4A853] focus:outline-none"
          >
            <option value={0}>{lang === 'ar' ? 'كل التصنيفات' : 'All ELOs'}</option>
            <option value={2200}>2200+ ELO</option>
            <option value={2500}>2500+ GM</option>
            <option value={2700}>2700+ SuperGM</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'elo' | 'short')}
            className="rounded-lg bg-[#12151C] border border-white/12 px-3 py-2.5 text-xs text-gray-200 focus:border-[#D4A853] focus:outline-none"
          >
            <option value="recent">{lang === 'ar' ? 'الأحدث حفظاً' : 'Recently Saved'}</option>
            <option value="elo">{lang === 'ar' ? 'الأعلى تصنيفاً' : 'Highest ELO'}</option>
            <option value="short">{lang === 'ar' ? 'الأقصر (مناسبة للشورتس)' : 'Shortest First'}</option>
          </select>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#12151C] p-12 text-center space-y-4">
          <FolderKanban className="w-10 h-10 text-gray-500 mx-auto" />
          <p className="text-sm text-gray-400 max-w-md mx-auto">
            {games.length === 0
              ? t.libraries.gamesEmpty
              : lang === 'ar'
              ? 'لا توجد نتائج مطابقة للفلاتر الحالية.'
              : 'No matching games found for the current filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map(({ item, wElo, bElo, avgElo, year, era }) => (
            <div
              key={item.id}
              className="rounded-xl border border-white/10 bg-[#12151C] p-4 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">{item.title}</h3>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.syncedToCloud ? (
                      <span
                        title={lang === 'ar' ? 'متزامن سحابياً' : 'Synced to Cloud'}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold"
                      >
                        <Cloud className="w-3 h-3" />
                      </span>
                    ) : (
                      <span
                        title={lang === 'ar' ? 'محلي فقط' : 'Local Only'}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/8 text-gray-400 text-[10px] font-semibold"
                      >
                        <HardDrive className="w-3 h-3" />
                      </span>
                    )}
                    <span className="text-xs font-mono text-[#D4A853]">{item.game.result}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {avgElo > 0 && (
                    <span className="px-2 py-0.5 rounded bg-[#D4A853]/15 text-[#D4A853] text-[10px] font-mono font-semibold">
                      {wElo || '?'} vs {bElo || '?'} (avg {avgElo})
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-white/8 text-gray-300 text-[10px] font-mono">
                    {year} · {era === 'modern' ? (lang === 'ar' ? 'حديث' : 'Modern') : (lang === 'ar' ? 'كلاسيك' : 'Classic')}
                  </span>
                  {item.source && (
                    <span className="px-2 py-0.5 rounded bg-white/5 text-gray-400 text-[10px]">
                      {item.source.replace('_', ' ')}
                    </span>
                  )}
                </div>

                <p className="text-xs text-gray-400 mt-2">
                  {item.game.eco} · {item.game.openingName} · {item.game.totalPlies} plies
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/8">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenStudio(item.game)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    <span>{t.nav.studio}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAnalyzer(item.game)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-white text-xs font-medium cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>{t.nav.analyze}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadPgn(item)}
                    aria-label={t.actions.downloadPgn}
                    className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/8 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label={t.actions.delete}
                    className="p-2 rounded-lg text-gray-400 hover:text-red-400 hover:bg-white/8 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
