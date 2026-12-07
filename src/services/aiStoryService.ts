import type {
  CommentaryStyleMode,
  GameMove,
  Language,
  ParsedGame,
  StoryNarrationSegment,
  VideoSettings,
} from '../types/chess';
import { formatEval } from './chessService';
import { canReachBackendApi, resolveApiUrl } from './androidNativeService';

function resultLabelText(result: string, white: string, black: string, lang: Language): string {
  if (result === '1-0') {
    return lang === 'ar'
      ? `انتصار حاسم للأبيض ${white}`
      : `A decisive victory for White, ${white}`;
  }
  if (result === '0-1') {
    return lang === 'ar'
      ? `انتصار رائع للأسود ${black}`
      : `A commanding win for Black, ${black}`;
  }
  if (result === '1/2-1/2') {
    return lang === 'ar'
      ? 'تنتهي المواجهة بالتعادل بعد معركة متكافئة'
      : 'The clash ends in a hard-fought draw';
  }
  return lang === 'ar' ? 'نهاية اللقطة التحليلية' : 'End of the highlighted sequence';
}

function moveDisplayNotation(m: GameMove): string {
  return `${m.moveNumber}${m.color === 'w' ? '. ' : '... '}${m.san}`;
}

function buildCriticalMoveDescription(
  m: GameMove,
  white: string,
  black: string,
  lang: Language,
  styleMode: CommentaryStyleMode
): { title: string; text: string } {
  const player = m.color === 'w' ? white : black;
  const notation = moveDisplayNotation(m);
  const evalStr =
    m.evalMate !== undefined || m.evalCp !== undefined ? formatEval(m.evalCp, m.evalMate) : '';
  const idea =
    lang === 'ar'
      ? m.analysis?.tacticalIdeaAr || m.analysis?.explanationAr
      : m.analysis?.tacticalIdeaEn || m.analysis?.explanationEn;
  const bestAlt = m.analysis?.bestMoveSan || m.bestMoveSan;

  if (m.isCheckmate) {
    return lang === 'ar'
      ? {
          title: `كش مات حاسمة (${notation})`,
          text: `${player} يوجه الضربة القاضية بالنقلة ${m.san}! كش مات رائعة تنهي المباراة فوراً.`,
        }
      : {
          title: `Checkmate! (${notation})`,
          text: `${player} delivers checkmate with ${m.san}, sealing the game immediately!`,
        };
  }

  if (m.classification === 'brilliant' || m.analysis?.isSacrifice) {
    return lang === 'ar'
      ? {
          title: `نقلة عبقرية (${notation})`,
          text:
            styleMode === 'shorts'
              ? `لحظة مذهلة من ${player}! ${m.san} تضحية تقلب الموازين على الرقعة${evalStr ? ` بتقييم ${evalStr}` : ''}.`
              : `نقلة عبقرية مذهلة من ${player} عبر ${m.san}! ${idea || 'تضحية جريئة تفتح خطوط الهجوم على الملك وتمنح الأفضلية الحاسمة.'}`,
        }
      : {
          title: `Brilliant Move (${notation})`,
          text:
            styleMode === 'shorts'
              ? `Unbelievable resource by ${player}! ${m.san} blows the position wide open.`
              : `A brilliant strike by ${player} with ${m.san}! ${idea || `This bold sacrifice creates unstoppable initiative${evalStr ? ` (${evalStr})` : ''}.`}`,
        };
  }

  if (m.classification === 'blunder') {
    return lang === 'ar'
      ? {
          title: `خطأ فادح (${notation})`,
          text:
            styleMode === 'shorts'
              ? `غفلة مكلفة من ${player} بالنقلة ${m.san}!${bestAlt ? ` البديل الأفضل كان ${bestAlt}.` : ''}`
              : `${player} يرتكب خطأً فادحاً بالنقلة ${m.san}. ${idea || (bestAlt ? `النقلة الأقوى بحسب ستوكفيش كانت ${bestAlt}.` : 'يتحول التقييم بشكل دراماتيكي للخصم.')}`,
        }
      : {
          title: `Costly Blunder (${notation})`,
          text:
            styleMode === 'shorts'
              ? `Massive blunder by ${player} with ${m.san}!${bestAlt ? ` ${bestAlt} was needed.` : ''}`
              : `${player} stumbles with ${m.san}. ${idea || (bestAlt ? `Stockfish points out ${bestAlt} was the saving defense.` : 'The evaluation swings dramatically.')}`,
        };
  }

  if (m.classification === 'mistake' || m.classification === 'missed_win') {
    return lang === 'ar'
      ? {
          title: `نقطة تحول (${notation})`,
          text: `${player} يلعب ${m.san}، وتفوت فرصة مهمّة${bestAlt ? ` أمام النقلة الأدق ${bestAlt}` : ''}.`,
        }
      : {
          title: `Critical Slip (${notation})`,
          text: `${player} chooses ${m.san}, missing a sharper continuation${bestAlt ? ` with ${bestAlt}` : ''}.`,
        };
  }

  return lang === 'ar'
    ? {
        title: `هجوم تكتيكي (${notation})`,
        text: `${player} يضغط بقوة بالنقلة ${m.san}${idea ? `: ${idea}` : ' لفرض السيطرة على المربعات الحساسة.'}`,
      }
    : {
        title: `Tactical Strike (${notation})`,
        text: `${player} applies fierce pressure with ${m.san}. ${idea || 'The initiative builds toward the decisive phase.'}`,
      };
}

/**
 * Generates deterministic, chess-aware story segments on-device without requiring a backend server.
 */
export function buildOfflineStoryScript(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language,
  styleMode: CommentaryStyleMode
): StoryNarrationSegment[] {
  const totalPlies = Math.max(1, game.moves.length);
  const white = (settings.whiteName || game.headers.White || 'White').trim();
  const black = (settings.blackName || game.headers.Black || 'Black').trim();
  const opening = game.openingName || (lang === 'ar' ? 'افتتاحية كلاسيكية' : 'Classical Opening');

  // Identify up to 3 standout tactical/turning moves spread reasonably across the game
  const priorityScore = (m: GameMove): number => {
    if (m.isCheckmate) return 100;
    if (m.classification === 'brilliant') return 92;
    if (m.analysis?.isSacrifice) return 85;
    if (m.classification === 'blunder') return 78;
    if (m.classification === 'strong_tactical') return 66;
    if (m.classification === 'missed_win' || m.classification === 'mistake') return 54;
    if (m.isCheck && m.captured) return 38;
    return 0;
  };

  const maxHighlights = styleMode === 'shorts' ? 2 : 3;
  const chosenHighlights: GameMove[] = [];
  const rankedCandidates = [...game.moves]
    .filter((m) => m.ply >= 5 && priorityScore(m) > 0)
    .sort((a, b) => priorityScore(b) - priorityScore(a) || b.ply - a.ply);

  for (const cand of rankedCandidates) {
    if (chosenHighlights.length >= maxHighlights) break;
    if (chosenHighlights.some((x) => Math.abs(x.ply - cand.ply) < 4)) continue;
    chosenHighlights.push(cand);
  }
  chosenHighlights.sort((a, b) => a.ply - b.ply);

  const segments: StoryNarrationSegment[] = [];

  // 1. Intro / Hook segment (plays during intro / early moves)
  segments.push({
    id: 'seg_intro',
    phase: 'intro',
    chapterIndex: 0,
    title: lang === 'ar' ? `${white} ضد ${black}` : `${white} vs ${black}`,
    startPly: 1,
    endPly: 1,
    text:
      lang === 'ar'
        ? styleMode === 'shorts'
          ? `مواجهة مشتعلة بين ${white} و${black} في ${opening}! تابع هذه اللحظة الحاسمة.`
          : `أهلاً بكم في تحليل مواجهة مثيرة تجمع ${white} بالأبيض ضد ${black} بالأسود، ضمن ${opening}.`
        : styleMode === 'shorts'
        ? `${white} versus ${black} in the ${opening}! Watch how this battle explodes.`
        : `Welcome to this clash between ${white} with White and ${black} with Black, featuring the ${opening}.`,
  });

  if (totalPlies <= 4) {
    segments.push({
      id: 'seg_main_1',
      phase: 'tactic',
      chapterIndex: 0,
      title: lang === 'ar' ? 'تسلسل النقلات' : 'Opening Sequence',
      startPly: 1,
      endPly: totalPlies,
      text:
        lang === 'ar'
          ? `انطلاقة سريعة في ${opening}. ${resultLabelText(game.result, white, black, lang)}.`
          : `A sharp start in the ${opening}. ${resultLabelText(game.result, white, black, lang)}.`,
    });
    return segments;
  }

  let cursorPly = 1;
  let stepIdx = 1;

  for (const hi of chosenHighlights) {
    if (hi.ply > cursorPly) {
      const bridgeEnd = hi.ply - 1;
      const isOpening = cursorPly <= 12;
      segments.push({
        id: `seg_phase_${stepIdx++}`,
        phase: isOpening ? 'opening' : 'middlegame',
        chapterIndex: 0,
        title: isOpening
          ? lang === 'ar'
            ? `الافتتاحية (${opening})`
            : `Opening: ${opening}`
          : lang === 'ar'
          ? `وسط الدور (نقلات ${cursorPly}–${bridgeEnd})`
          : `Middlegame (Plies ${cursorPly}–${bridgeEnd})`,
        startPly: cursorPly,
        endPly: bridgeEnd,
        text: isOpening
          ? lang === 'ar'
            ? `يتطور الصراع سريعاً في ${opening} مع حشد القطع نحو المركز والضغط على أجنحة الرقعة.`
            : `Both sides develop quickly in the ${opening}, fighting for central control before sparks fly.`
          : lang === 'ar'
          ? `تتصاعد وتيرة الحسابات في وسط الدور مع تبادل التهديدات التكتيكية واشتداد الضغط الزمني.`
          : `Tension mounts across the board as both players maneuver for tactical targets.`,
      });
    }

    const desc = buildCriticalMoveDescription(hi, white, black, lang, styleMode);
    segments.push({
      id: `seg_key_${hi.ply}`,
      phase: 'tactic',
      chapterIndex: 0,
      title: desc.title,
      startPly: hi.ply,
      endPly: hi.ply,
      highlightSq: hi.to,
      zoomScale: hi.isCheckmate || hi.classification === 'brilliant' ? 1.24 : 1.15,
      badge: hi.classification,
      text: desc.text,
    });
    cursorPly = hi.ply + 1;
  }

  // Remaining moves into Endgame / Finale
  if (cursorPly <= totalPlies) {
    const lastMove = game.moves[totalPlies - 1];
    const evalStr =
      lastMove?.evalMate !== undefined || lastMove?.evalCp !== undefined
        ? formatEval(lastMove.evalCp, lastMove.evalMate)
        : '';
    segments.push({
      id: `seg_end_${cursorPly}`,
      phase: 'endgame',
      chapterIndex: 0,
      title: lang === 'ar' ? 'الحسم ونهاية الدور' : 'Endgame & Conclusion',
      startPly: cursorPly,
      endPly: totalPlies,
      highlightSq: lastMove?.isCheckmate ? lastMove.to : undefined,
      zoomScale: lastMove?.isCheckmate ? 1.2 : undefined,
      text:
        lang === 'ar'
          ? `في المرحلة الختامية${evalStr ? ` (تقييم ${evalStr})` : ''}، ${resultLabelText(game.result, white, black, lang)}.`
          : `In the closing phase${evalStr ? ` (${evalStr})` : ''}, ${resultLabelText(game.result, white, black, lang)}.`,
    });
  }

  // Outro summary segment
  segments.push({
    id: 'seg_outro',
    phase: 'outro',
    chapterIndex: 0,
    title: lang === 'ar' ? 'النتيجة النهائية' : 'Final Verdict',
    startPly: totalPlies,
    endPly: totalPlies,
    text:
      lang === 'ar'
        ? `${resultLabelText(game.result, white, black, lang)} (${game.result}). لا تنسَ الإعجاب والاشتراك لمتابعة المزيد من روائع الشطرنج!`
        : `${resultLabelText(game.result, white, black, lang)} (${game.result}). Subscribe for more master chess breakdowns!`,
  });

  return segments;
}

/**
 * Generates deterministic multi-game tournament story + running standings narration on-device.
 */
export function buildOfflineTournamentStoryScript(
  playlist: Array<{ title: string; roundLabel?: string; game: ParsedGame; clipStartPly?: number; clipEndPly?: number }>,
  settings: VideoSettings,
  lang: Language,
  styleMode: CommentaryStyleMode
): StoryNarrationSegment[] {
  const tournamentName =
    settings.tournamentName || settings.videoTitle || (lang === 'ar' ? 'ملخص البطولة' : 'Tournament Recap');
  const sliced = playlist.slice(0, 14);
  const segments: StoryNarrationSegment[] = [];

  segments.push({
    id: 't_intro',
    phase: 'intro',
    chapterIndex: 0,
    title: tournamentName,
    startPly: 1,
    endPly: 1,
    text:
      lang === 'ar'
        ? `ملخص كامل لبطولة ${tournamentName} عبر ${sliced.length} مباريات حاسمة، نستعرض فيه أبرز النقلات والترتيب بعد كل جولة!`
        : `Complete recap of ${tournamentName} across ${sliced.length} decisive battles, featuring key moments and live standings after each game!`,
  });

  const standings = new Map<string, { name: string; pts: number }>();
  const addPts = (name: string, pts: number) => {
    const key = name.trim().toLowerCase();
    const prev = standings.get(key) || { name: name.trim(), pts: 0 };
    prev.pts += pts;
    standings.set(key, prev);
  };

  sliced.forEach((item, idx) => {
    const g = item.game;
    const white = g.headers.White || 'White';
    const black = g.headers.Black || 'Black';
    const startPly = Math.max(1, item.clipStartPly ?? 1);
    const endPly = Math.min(Math.max(1, g.moves.length), item.clipEndPly ?? Math.max(1, g.moves.length));
    const sliceMoves = g.moves.filter((m) => m.ply >= startPly && m.ply <= endPly);
    const climax =
      sliceMoves.find((m) => m.isCheckmate) ||
      sliceMoves.find((m) => m.classification === 'brilliant') ||
      sliceMoves.find((m) => m.analysis?.isSacrifice) ||
      sliceMoves.find((m) => m.classification === 'blunder') ||
      sliceMoves[Math.max(0, Math.floor(sliceMoves.length * 0.68))];

    const roundLabel = item.roundLabel || g.headers.Round || String(idx + 1);

    if (climax && climax.ply > startPly && climax.ply < endPly) {
      segments.push({
        id: `t_g${idx}_open`,
        phase: 'opening',
        chapterIndex: idx,
        title: lang === 'ar' ? `المباراة ${idx + 1}: ${white} ضد ${black}` : `Game ${idx + 1}: ${white} vs ${black}`,
        startPly,
        endPly: climax.ply - 1,
        text:
          lang === 'ar'
            ? `في الجولة ${roundLabel}، مواجهة بين ${white} و${black} في ${g.openingName}.`
            : `In Round ${roundLabel}, ${white} faces ${black} in the ${g.openingName}.`,
      });

      const desc = buildCriticalMoveDescription(climax, white, black, lang, styleMode);
      segments.push({
        id: `t_g${idx}_climax`,
        phase: 'tactic',
        chapterIndex: idx,
        title: desc.title,
        startPly: climax.ply,
        endPly: climax.ply,
        highlightSq: climax.to,
        zoomScale: climax.isCheckmate || climax.classification === 'brilliant' ? 1.22 : 1.14,
        badge: climax.classification,
        text: desc.text,
      });

      segments.push({
        id: `t_g${idx}_end`,
        phase: 'endgame',
        chapterIndex: idx,
        title: lang === 'ar' ? `ختام المباراة ${idx + 1}` : `Game ${idx + 1} Finish`,
        startPly: climax.ply + 1,
        endPly,
        text:
          lang === 'ar'
            ? `${resultLabelText(g.result, white, black, lang)} (${g.result}).`
            : `${resultLabelText(g.result, white, black, lang)} (${g.result}).`,
      });
    } else {
      segments.push({
        id: `t_g${idx}_main`,
        phase: 'middlegame',
        chapterIndex: idx,
        title: lang === 'ar' ? `المباراة ${idx + 1}: ${white} ضد ${black}` : `Game ${idx + 1}: ${white} vs ${black}`,
        startPly,
        endPly,
        highlightSq: climax?.to,
        text:
          lang === 'ar'
            ? `الجولة ${roundLabel}: ${white} ضد ${black} في ${g.openingName}. ${resultLabelText(g.result, white, black, lang)} (${g.result}).`
            : `Round ${roundLabel}: ${white} vs ${black} (${g.openingName}). ${resultLabelText(g.result, white, black, lang)} (${g.result}).`,
      });
    }

    // Update standings after this match
    if (g.result === '1-0') {
      addPts(white, 1);
      addPts(black, 0);
    } else if (g.result === '0-1') {
      addPts(white, 0);
      addPts(black, 1);
    } else if (g.result === '1/2-1/2') {
      addPts(white, 0.5);
      addPts(black, 0.5);
    }

    const topTwo = Array.from(standings.values())
      .sort((a, b) => b.pts - a.pts)
      .slice(0, 2);
    const leaderText = topTwo
      .map((p) => (lang === 'ar' ? `${p.name} (${p.pts} نقطة)` : `${p.name} (${p.pts} pts)`))
      .join(lang === 'ar' ? ' يليه ' : ' followed by ');

    segments.push({
      id: `t_g${idx}_standings`,
      phase: 'standings',
      chapterIndex: idx,
      title: lang === 'ar' ? `الترتيب بعد المباراة ${idx + 1}` : `Standings after Game ${idx + 1}`,
      startPly: endPly,
      endPly,
      text:
        lang === 'ar'
          ? `جدول الترتيب بعد هذه المواجهة: يتصدر ${leaderText}.`
          : `Updated standings after Game ${idx + 1}: ${leaderText}.`,
    });
  });

  const champion = Array.from(standings.values()).sort((a, b) => b.pts - a.pts)[0];
  segments.push({
    id: 't_outro',
    phase: 'outro',
    chapterIndex: Math.max(0, sliced.length - 1),
    title: lang === 'ar' ? 'الترتيب النهائي للبطولة' : 'Final Tournament Standings',
    startPly: 1,
    endPly: 1,
    text:
      lang === 'ar'
        ? `وهكذا يُختتم ملخص ${tournamentName}${champion ? ` بتصدّر ${champion.name} برصيد ${champion.pts} نقطة` : ''}. اشتركوا لمتابعة البطولات القادمة!`
        : `That wraps up ${tournamentName}${champion ? `, led by ${champion.name} with ${champion.pts} points` : ''}. Subscribe for full tournament coverage!`,
  });

  return segments;
}

export async function generateAiStoryScript(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language,
  styleMode: CommentaryStyleMode
): Promise<StoryNarrationSegment[]> {
  if (!canReachBackendApi()) {
    return buildOfflineStoryScript(game, settings, lang, styleMode);
  }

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

  let res: Response;
  try {
    res = await fetch(endpoint, {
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
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    return buildOfflineStoryScript(game, settings, lang, styleMode);
  }

  const rawText = await res.text();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (
    (res.status === 404 && !contentType.includes('application/json')) ||
    (!contentType.includes('application/json') && rawText.trim().startsWith('<'))
  ) {
    // Static web hosting without Node/Express backend: generate rich on-device story seamlessly
    return buildOfflineStoryScript(game, settings, lang, styleMode);
  }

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
  if (!canReachBackendApi()) {
    return buildOfflineTournamentStoryScript(playlist, settings, lang, styleMode);
  }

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

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lang,
        styleMode,
        tournamentName: settings.tournamentName || settings.videoTitle || 'Chess Tournament',
        games: gamesPayload,
      }),
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    return buildOfflineTournamentStoryScript(playlist, settings, lang, styleMode);
  }

  const rawText = await res.text();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (
    (res.status === 404 && !contentType.includes('application/json')) ||
    (!contentType.includes('application/json') && rawText.trim().startsWith('<'))
  ) {
    return buildOfflineTournamentStoryScript(playlist, settings, lang, styleMode);
  }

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
