import React, { useMemo, useState } from 'react';
import { Clapperboard, Cpu, Download, FolderKanban, Search, Trash2 } from 'lucide-react';
import type { Translations } from '../i18n/translations';
import { saveTextFileNative } from '../services/androidNativeService';
import type { Language, ParsedGame, SavedGame } from '../types/chess';

interface GamesLibraryProps {
  t: Translations;
  lang: Language;
  games: SavedGame[];
  onOpenStudio: (game: ParsedGame) => void;
  onOpenAnalyzer: (game: ParsedGame) => void;
  onDelete: (id: string) => void;
  onGoImport: () => void;
}

export const GamesLibrary: React.FC<GamesLibraryProps> = ({
  t,
  lang,
  games,
  onOpenStudio,
  onOpenAnalyzer,
  onDelete,
  onGoImport,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return games;
    return games.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.game.openingName.toLowerCase().includes(q) ||
        g.game.headers.White.toLowerCase().includes(q) ||
        g.game.headers.Black.toLowerCase().includes(q)
    );
  }, [games, query]);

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
        <h1 className="text-2xl font-bold text-white">{t.libraries.gamesTitle}</h1>
        <button
          type="button"
          onClick={onGoImport}
          className="px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
        >
          {t.actions.importPgn}
        </button>
      </div>

      {games.length > 0 && (
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.libraries.searchPlaceholder}
            className="w-full rounded-lg bg-[#12151C] border border-white/12 ps-10 pe-4 py-2.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#12151C] p-12 text-center space-y-4">
          <FolderKanban className="w-10 h-10 text-gray-500 mx-auto" />
          <p className="text-sm text-gray-400 max-w-md mx-auto">
            {games.length === 0
              ? t.libraries.gamesEmpty
              : lang === 'ar'
              ? 'لا توجد نتائج مطابقة.'
              : 'No matching games found.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-white/10 bg-[#12151C] p-4 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">{item.title}</h3>
                  <span className="text-xs font-mono text-[#D4A853] shrink-0">{item.game.result}</span>
                </div>
                <p className="text-xs text-gray-400 mt-1">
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
