import type {
  CommentaryStyleMode,
  Language,
  ParsedGame,
  StoryNarrationSegment,
  VideoSettings,
} from '../types/chess';
import { formatEval } from './chessService';
import { resolveApiUrl } from './androidNativeService';

export async function generateAiStoryScript(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language,
  styleMode: CommentaryStyleMode
): Promise<StoryNarrationSegment[]> {
  const endpoint = resolveApiUrl('/api/ai-story');

  const movesPayload = game.moves.map((m) => ({
    ply: m.ply,
    moveNumber: m.moveNumber,
    color: m.color,
    san: m.san,
    to: m.to,
    captured: m.captured,
    isCheck: m.isCheck,
    isCheckmate: m.isCheckmate,
    classification: m.classification,
    evalText:
      m.evalMate !== undefined || m.evalCp !== undefined
        ? formatEval(m.evalCp, m.evalMate)
        : undefined,
    bestMoveSan: m.analysis?.bestMoveSan || m.bestMoveSan,
    tacticalIdea:
      lang === 'ar'
        ? m.analysis?.tacticalIdeaAr || m.analysis?.explanationAr
        : m.analysis?.tacticalIdeaEn || m.analysis?.explanationEn,
  }));

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      white: settings.whiteName || game.headers.White,
      black: settings.blackName || game.headers.Black,
      whiteElo: settings.whiteRating || game.headers.WhiteElo,
      blackElo: settings.blackRating || game.headers.BlackElo,
      opening: game.openingName,
      eco: game.eco,
      result: game.result,
      lang,
      styleMode,
      moves: movesPayload,
    }),
  });

  const rawText = await res.text();
  let data: { segments?: StoryNarrationSegment[]; error?: string } = {};
  try {
    data = JSON.parse(rawText) as { segments?: StoryNarrationSegment[]; error?: string };
  } catch {
    throw new Error(
      lang === 'ar'
        ? 'الخادم لم يُرجع استجابة صالحة من الذكاء الاصطناعي. تأكد من تشغيل الخادم وإعداد GEMINI_API_KEY.'
        : 'Server returned a non-JSON response. Please ensure the server is running and GEMINI_API_KEY is configured.'
    );
  }
  if (!res.ok || !Array.isArray(data.segments) || data.segments.length === 0) {
    throw new Error(data.error || 'AI story analysis failed.');
  }

  return data.segments;
}

export async function generateAiTournamentStoryScript(
  playlist: Array<{ title: string; roundLabel?: string; game: ParsedGame; clipStartPly?: number; clipEndPly?: number }>,
  settings: VideoSettings,
  lang: Language,
  styleMode: CommentaryStyleMode
): Promise<StoryNarrationSegment[]> {
  const endpoint = resolveApiUrl('/api/ai-tournament-story');

  const gamesPayload = playlist.slice(0, 14).map((item, idx) => {
    const g = item.game;
    const startPly = item.clipStartPly ?? 1;
    const endPly = item.clipEndPly ?? g.moves.length;
    const sliceMoves = g.moves.filter((m) => m.ply >= startPly && m.ply <= endPly);
    const climax =
      sliceMoves.find((m) => m.isCheckmate) ||
      sliceMoves.find((m) => m.classification === 'brilliant') ||
      sliceMoves.find((m) => m.classification === 'blunder') ||
      sliceMoves.find((m) => m.analysis?.isSacrifice) ||
      sliceMoves[Math.max(0, Math.floor(sliceMoves.length * 0.72))];

    return {
      chapterIndex: idx,
      roundLabel: item.roundLabel || g.headers.Round || String(idx + 1),
      white: g.headers.White,
      black: g.headers.Black,
      whiteElo: g.headers.WhiteElo || '—',
      blackElo: g.headers.BlackElo || '—',
      opening: g.openingName,
      eco: g.eco,
      result: g.result,
      startPly: sliceMoves[0]?.ply ?? 1,
      endPly: sliceMoves[sliceMoves.length - 1]?.ply ?? Math.max(1, g.moves.length),
      totalPlies: g.moves.length,
      climaxPly: climax?.ply,
      climaxSan: climax ? `${climax.moveNumber}${climax.color === 'w' ? '.' : '...'} ${climax.san}` : undefined,
      climaxIdea:
        lang === 'ar'
          ? climax?.analysis?.tacticalIdeaAr || climax?.analysis?.explanationAr
          : climax?.analysis?.tacticalIdeaEn || climax?.analysis?.explanationEn,
    };
  });

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang,
      styleMode,
      tournamentName: settings.tournamentName || settings.videoTitle || 'Chess Tournament',
      games: gamesPayload,
    }),
  });

  const rawText = await res.text();
  let data: { segments?: StoryNarrationSegment[]; error?: string } = {};
  try {
    data = JSON.parse(rawText) as { segments?: StoryNarrationSegment[]; error?: string };
  } catch {
    throw new Error(
      lang === 'ar'
        ? 'الخادم لم يُرجع استجابة صالحة لتحليل البطولة. تأكد من تشغيل الخادم وإعداد GEMINI_API_KEY.'
        : 'Server returned a non-JSON response for tournament narration. Verify server and GEMINI_API_KEY.'
    );
  }
  if (!res.ok || !Array.isArray(data.segments) || data.segments.length === 0) {
    throw new Error(data.error || 'AI tournament story analysis failed.');
  }

  return data.segments;
}

/**
 * Measures the exact playback duration of a base64 audio clip (WAV or WebM)
 * so video scenes & moves stay locked in millisecond sync with the narrator.
 */
export async function measureAudioDurationSec(base64OrDataUrl: string): Promise<number> {
  const raw = base64OrDataUrl.includes(',')
    ? base64OrDataUrl.split(',')[1]
    : base64OrDataUrl;
  if (!raw) return 2.0;

  try {
    const bin = atob(raw);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }

    // Try Web Audio API decode first (works for WAV, WebM, MP3, etc.)
    if (typeof window !== 'undefined') {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        try {
          const ctx = new Ctx();
          const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
          const dur = decoded.duration;
          ctx.close().catch(() => {});
          if (Number.isFinite(dur) && dur > 0.1) {
            return dur;
          }
        } catch {
          // Fall back to RIFF/WAV header parsing
        }
      }
    }

    // Instant RIFF/WAV header fallback (byteRate at offset 28, data size scan)
    if (bytes.length >= 44 && bytes[0] === 0x52 && bytes[1] === 0x49) {
      const view = new DataView(bytes.buffer);
      const byteRate = view.getUint32(28, true);
      if (byteRate > 0) {
        const dataBytes = bytes.length - 44;
        return Math.max(0.5, dataBytes / byteRate);
      }
    }
  } catch {
    // Ignore decode issues
  }
  return 2.4;
}
