import { parsePgnOrFen } from './chessService';
import { evaluateGameDrama } from './matchDramaService';
import type {
  DiscoveredGameResult,
  Language,
  ParsedGame,
  PlaylistGameItem,
} from '../types/chess';

export interface TournamentRoundRecapResult {
  primaryGame: ParsedGame;
  playlistGames: ParsedGame[];
  recapPlaylistItems: PlaylistGameItem[];
  summaryHeadline: string;
  decisiveCount: number;
  drawCount: number;
  topGameCount: number;
}

/**
 * Ranks all finished games in a tournament round by drama score and ELO,
 * selects the top 3-5 decisive/exciting games, and builds a compilation pack
 * with round results summary chapter notes.
 */
export function buildTournamentRoundRecap(
  games: DiscoveredGameResult[],
  tournamentName: string,
  roundName: string,
  lang: Language = 'en',
  maxGames = 4
): TournamentRoundRecapResult | null {
  if (games.length === 0) return null;

  const finished = games.filter((g) => g.result !== '*' && g.totalPlies >= 8);
  const pool = finished.length >= 2 ? finished : games.filter((g) => g.totalPlies >= 6);
  if (pool.length === 0) return null;

  let decisiveCount = 0;
  let drawCount = 0;
  for (const g of pool) {
    if (g.result === '1-0' || g.result === '0-1') decisiveCount++;
    else if (g.result === '1/2-1/2') drawCount++;
  }

  const scored = pool
    .map((item) => {
      const drama = evaluateGameDrama(
        item.pgn,
        { result: item.result, avgElo: item.avgElo, totalPlies: item.totalPlies },
        lang
      );
      return { item, drama };
    })
    .sort((a, b) => (b.drama.score - a.drama.score) || (b.item.avgElo - a.item.avgElo));

  const targetCount = Math.min(Math.max(3, maxGames), 5, scored.length);
  const selected = scored.slice(0, targetCount);

  const playlistGames: ParsedGame[] = [];
  const recapPlaylistItems: PlaylistGameItem[] = [];

  selected.forEach(({ item, drama }, idx) => {
    const parsed = parsePgnOrFen(item.pgn);
    if (!parsed.game) return;
    const g: ParsedGame = {
      ...parsed.game,
      id: item.id || parsed.game.id,
      title: `${item.white} vs ${item.black}`,
    };
    playlistGames.push(g);

    const badgeNote = drama.badges.slice(0, 2).join(' · ');
    const chapterNote =
      lang === 'ar'
        ? `#${idx + 1} · ${item.result} · إثارة ${drama.score}/100${badgeNote ? ` · ${badgeNote}` : ''}`
        : `Board #${idx + 1} · ${item.result} · Drama ${drama.score}/100${badgeNote ? ` · ${badgeNote}` : ''}`;

    recapPlaylistItems.push({
      id: `recap_${g.id}_${idx}`,
      title: g.title,
      game: g,
      chapterNote,
    });
  });

  if (playlistGames.length === 0) return null;

  const cleanTour = tournamentName.trim() || playlistGames[0].headers.Event || 'Tournament';
  const cleanRound = roundName.trim();
  const summaryHeadline =
    lang === 'ar'
      ? `ملخص ${cleanTour}${cleanRound ? ` - ${cleanRound}` : ''} (${decisiveCount} حسم · ${drawCount} تعادل)`
      : `${cleanTour}${cleanRound ? ` · ${cleanRound}` : ''} Recap (${decisiveCount} Decisive · ${drawCount} Draws)`;

  return {
    primaryGame: playlistGames[0],
    playlistGames,
    recapPlaylistItems,
    summaryHeadline,
    decisiveCount,
    drawCount,
    topGameCount: playlistGames.length,
  };
}
