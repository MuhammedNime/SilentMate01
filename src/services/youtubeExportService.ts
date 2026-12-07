import type { Language, ParsedGame, VideoSettings, YoutubeSeoPackage } from '../types/chess';
import { computeTimeline } from './videoFrameRenderer';
import { canReachBackendApi, resolveApiUrl } from './androidNativeService';

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTimestamp(sec: number): string {
  return formatSrtTimestamp(sec).replace(',', '.');
}

function formatYoutubeChapterTimestamp(sec: number): string {
  const totalSec = Math.max(0, Math.floor(sec));
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

function collectSubtitleCues(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language
): SubtitleCue[] {
  const timeline = computeTimeline(game, settings);
  const cues: SubtitleCue[] = [];

  if (settings.viralHookEnabled && timeline.hookEnd > 0.2) {
    cues.push({
      startSec: 0,
      endSec: timeline.hookEnd,
      text:
        settings.viralHookText?.trim() ||
        (lang === 'ar'
          ? 'شاهد هذه التضحية الصادمة على الرقعة!'
          : 'Watch this unbelievable chess tactic unfold!'),
    });
  }

  // Build from AI story anchors when available (highest narrative quality)
  if (timeline.storyAnchors.length > 0) {
    for (const anchor of timeline.storyAnchors) {
      if (!anchor.text.trim() || anchor.endSec <= anchor.startSec + 0.15) continue;
      cues.push({
        startSec: anchor.startSec,
        endSec: anchor.endSec,
        text: anchor.text.trim(),
      });
    }
  } else {
    // Build from Intro + Chapter transitions + Move captions/tactics + Outro
    if (timeline.introEnd > timeline.hookEnd + 0.2) {
      cues.push({
        startSec: timeline.hookEnd,
        endSec: timeline.introEnd,
        text:
          lang === 'ar'
            ? `${settings.whiteName} ضد ${settings.blackName} — ${game.openingName}`
            : `${settings.whiteName} vs ${settings.blackName} — ${game.openingName}`,
      });
    }

    for (const tr of timeline.chapterTransitions) {
      if (tr.endSec > tr.startSec + 0.2) {
        cues.push({
          startSec: tr.startSec,
          endSec: tr.endSec,
          text: `${tr.title}${tr.chapterNote ? ` (${tr.chapterNote})` : ''}`,
        });
      }
    }

    let pendingStart = -1;
    let pendingEnd = -1;
    let pendingParts: string[] = [];

    const flushPending = () => {
      if (pendingParts.length > 0 && pendingEnd > pendingStart + 0.15) {
        cues.push({
          startSec: pendingStart,
          endSec: pendingEnd,
          text: pendingParts.join(' · '),
        });
      }
      pendingStart = -1;
      pendingEnd = -1;
      pendingParts = [];
    };

    for (const slot of timeline.moveSlots) {
      const ch = timeline.chapters[slot.chapterIndex];
      const move = ch?.game.moves[slot.plyIndex];
      if (!move) continue;
      const ann = ch?.annotations?.[move.ply];
      const customCap = ann?.caption?.trim();

      if (slot.puzzleFreezeSec > 0 && slot.moveBeginSec > slot.startSec + 0.3) {
        flushPending();
        cues.push({
          startSec: slot.startSec,
          endSec: slot.moveBeginSec,
          text:
            settings.puzzlePrompt?.trim() ||
            (lang === 'ar'
              ? 'أوقف الفيديو وحاول إيجاد أفضل نقلة!'
              : 'Pause and find the winning move!'),
        });
      }

      const moveNotation = `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
      const isSignificant =
        Boolean(customCap) ||
        move.isCheckmate ||
        move.classification === 'brilliant' ||
        move.classification === 'blunder' ||
        move.classification === 'mistake' ||
        move.classification === 'strong_tactical';

      if (customCap) {
        flushPending();
        cues.push({
          startSec: slot.moveBeginSec,
          endSec: slot.endSec,
          text: `${moveNotation} — ${customCap}`,
        });
      } else if (isSignificant) {
        flushPending();
        const extra =
          lang === 'ar'
            ? move.analysis?.tacticalIdeaAr || move.analysis?.explanationAr || ''
            : move.analysis?.tacticalIdeaEn || move.analysis?.explanationEn || '';
        const fallbackNote = move.isCheckmate
          ? lang === 'ar'
            ? 'كش مات حاسمة!'
            : 'Checkmate!'
          : move.classification === 'brilliant'
          ? lang === 'ar'
            ? 'نقلة عبقرية!!'
            : 'Brilliant move!!'
          : move.classification === 'blunder'
          ? lang === 'ar'
            ? 'خطأ فادح قلب الموازين!'
            : 'Critical blunder!'
          : '';
        cues.push({
          startSec: slot.moveBeginSec,
          endSec: slot.endSec,
          text: `${moveNotation}${(extra || fallbackNote) ? ` — ${(extra || fallbackNote).slice(0, 96)}` : ''}`,
        });
      } else {
        if (pendingStart < 0) pendingStart = slot.moveBeginSec;
        pendingEnd = slot.endSec;
        pendingParts.push(moveNotation);
        if (pendingParts.length >= 4 || pendingEnd - pendingStart >= 2.6) {
          flushPending();
        }
      }
    }
    flushPending();

    if (timeline.totalDuration > timeline.movesEnd + 0.2) {
      cues.push({
        startSec: timeline.movesEnd,
        endSec: timeline.totalDuration,
        text:
          settings.youtubeSubscribePrompt && settings.youtubeSubscribeText?.trim()
            ? `${game.result} — ${settings.youtubeSubscribeText.trim()}`
            : lang === 'ar'
            ? `انتهت المواجهة بنتيجة ${game.result}. شكراً للمشاهدة!`
            : `Game concluded (${game.result}). Thanks for watching!`,
      });
    }
  }

  // Ensure strictly non-overlapping monotonically increasing cues
  const normalized: SubtitleCue[] = [];
  for (const c of cues) {
    const prevEnd = normalized.length > 0 ? normalized[normalized.length - 1].endSec : 0;
    const startSec = Math.max(prevEnd, c.startSec);
    const endSec = Math.max(startSec + 0.25, c.endSec);
    if (c.text.trim()) {
      normalized.push({ startSec, endSec, text: c.text.trim() });
    }
  }
  return normalized;
}

export function buildSubtitleSrt(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language
): string {
  const cues = collectSubtitleCues(game, settings, lang);
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${cue.text}\n`
    )
    .join('\n');
}

export function buildSubtitleVtt(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language
): string {
  const cues = collectSubtitleCues(game, settings, lang);
  const body = cues
    .map(
      (cue) =>
        `${formatVttTimestamp(cue.startSec)} --> ${formatVttTimestamp(cue.endSec)}\n${cue.text}\n`
    )
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

export function buildYoutubeChapters(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language
): Array<{ timestamp: string; label: string; sec: number }> {
  const timeline = computeTimeline(game, settings);
  const list: Array<{ timestamp: string; label: string; sec: number }> = [];

  list.push({
    timestamp: '00:00',
    label: lang === 'ar' ? 'المقدمة واستعراض اللاعبين' : 'Intro & Players',
    sec: 0,
  });

  if (timeline.chapters.length > 1) {
    timeline.chapters.forEach((ch, idx) => {
      const startSec = idx === 0 ? Math.max(1, timeline.introEnd) : ch.startSec;
      list.push({
        timestamp: formatYoutubeChapterTimestamp(startSec),
        label: `${lang === 'ar' ? `المباراة ${idx + 1}` : `Game ${idx + 1}`}: ${ch.title}`,
        sec: startSec,
      });

      const standingCard = timeline.standingsCards.find((s) => s.chapterIndex === idx);
      if (standingCard && standingCard.startSec - startSec >= 3) {
        const leader = standingCard.standingsSnapshot[0];
        list.push({
          timestamp: formatYoutubeChapterTimestamp(standingCard.startSec),
          label: leader
            ? lang === 'ar'
              ? `نتيجة الجولة ${idx + 1} · المتصدر: ${leader.name.split(',')[0]} (${leader.points})`
              : `Round ${idx + 1} Standings · Leader: ${leader.name.split(',')[0]} (${leader.points} pts)`
            : lang === 'ar'
            ? `نتائج الجولة ${idx + 1}`
            : `Round ${idx + 1} Results`,
          sec: standingCard.startSec,
        });
      }
    });

    if (timeline.movesEnd > 5 && timeline.totalDuration > timeline.movesEnd + 0.6) {
      const champ = timeline.finalStandings[0];
      list.push({
        timestamp: formatYoutubeChapterTimestamp(timeline.movesEnd),
        label: champ
          ? lang === 'ar'
            ? `الترتيب النهائي والبطل: ${champ.name.split(',')[0]} (${champ.points})`
            : `Final Standings & Champion: ${champ.name.split(',')[0]} (${champ.points} pts)`
          : lang === 'ar'
          ? 'النتائج النهائية والخاتمة'
          : 'Final Results & Outro',
        sec: timeline.movesEnd,
      });
    }
  } else if (timeline.storyAnchors.length > 0) {
    for (const seg of timeline.storyAnchors) {
      if (seg.phase === 'intro' || seg.startSec < 2) continue;
      list.push({
        timestamp: formatYoutubeChapterTimestamp(seg.startSec),
        label: seg.title,
        sec: seg.startSec,
      });
    }
  } else {
    if (timeline.moveSlots.length > 0) {
      const openingSec = timeline.moveSlots[0].startSec;
      if (openingSec >= 2) {
        list.push({
          timestamp: formatYoutubeChapterTimestamp(openingSec),
          label: `${lang === 'ar' ? 'الافتتاح' : 'Opening'}: ${game.openingName}`,
          sec: openingSec,
        });
      }

      // Pick up to 5 well-spaced critical moments (brilliant / blunder / checkmate)
      const pickedTimes: number[] = [openingSec];
      for (const slot of timeline.moveSlots) {
        const move = game.moves[slot.plyIndex];
        if (!move) continue;
        const critical =
          move.isCheckmate ||
          move.classification === 'brilliant' ||
          move.classification === 'blunder' ||
          move.classification === 'strong_tactical';
        if (!critical) continue;
        const tooClose = pickedTimes.some((t) => Math.abs(slot.startSec - t) < 4);
        if (tooClose) continue;
        pickedTimes.push(slot.startSec);
        const tag = move.isCheckmate
          ? lang === 'ar'
            ? 'كش مات!'
            : 'Checkmate!'
          : move.classification === 'brilliant'
          ? lang === 'ar'
            ? 'نقلة عبقرية'
            : 'Brilliant Move'
          : move.classification === 'blunder'
          ? lang === 'ar'
            ? 'خطأ حاسم'
            : 'Game-Changing Blunder'
          : lang === 'ar'
          ? 'ضربة تكتيكية'
          : 'Tactical Strike';
        list.push({
          timestamp: formatYoutubeChapterTimestamp(slot.startSec),
          label: `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san} — ${tag}`,
          sec: slot.startSec,
        });
        if (list.length >= 7) break;
      }
    }

    if (timeline.movesEnd > 4 && timeline.totalDuration > timeline.movesEnd + 0.4) {
      list.push({
        timestamp: formatYoutubeChapterTimestamp(timeline.movesEnd),
        label: lang === 'ar' ? `النتيجة والتحليل الختامي (${game.result})` : `Final Result (${game.result})`,
        sec: timeline.movesEnd,
      });
    }
  }

  // Deduplicate timestamps cleanly (YouTube requires strictly ascending timestamps starting at 00:00)
  const deduped: Array<{ timestamp: string; label: string; sec: number }> = [];
  for (const item of list.sort((a, b) => a.sec - b.sec)) {
    const floorSec = Math.max(0, Math.floor(item.sec));
    const ts = formatYoutubeChapterTimestamp(floorSec);
    if (deduped.length === 0 || (floorSec > deduped[deduped.length - 1].sec && ts !== deduped[deduped.length - 1].timestamp)) {
      deduped.push({ timestamp: ts, label: item.label, sec: floorSec });
    }
  }
  return deduped;
}

export function buildSmartYoutubeSeoPackage(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language
): YoutubeSeoPackage {
  const chapters = buildYoutubeChapters(game, settings, lang);
  const chaptersText = chapters.map((c) => `${c.timestamp} ${c.label}`).join('\n');
  const white = settings.whiteName || game.headers.White || 'White';
  const black = settings.blackName || game.headers.Black || 'Black';
  const isShorts = settings.aspectRatio === '9:16';
  const hasBrilliant = game.moves.some((m) => m.classification === 'brilliant');
  const hasMate = game.moves.some((m) => m.isCheckmate);

  const titles =
    lang === 'ar'
      ? [
          `${white} ضد ${black} | ${hasBrilliant ? 'تضحية عبقرية حسمت المواجهة!!' : hasMate ? 'نهاية بكش مات لا تُنسى!!' : game.openingName}`,
          `تحليل شطرنج: كيف حسم ${game.result === '0-1' ? black : white} هذه المباراة الملحمية؟`,
          `${settings.videoTitle || `${white} vs ${black}`} — تحليل ستوكفيش 19 الكامل${isShorts ? ' #Shorts' : ''}`,
        ]
      : [
          `${white} vs ${black} | ${hasBrilliant ? 'An Unbelievable Brilliant Sacrifice!!' : hasMate ? 'Insane Checkmate Finish!!' : game.openingName}`,
          `How ${game.result === '0-1' ? black : white} Crushed the ${game.openingName} (${game.result})`,
          `${settings.videoTitle || `${white} vs ${black}`} — Stockfish 19 Full Analysis${isShorts ? ' #Shorts' : ''}`,
        ];

  const description =
    lang === 'ar'
      ? `مواجهة شطرنج قوية بين ${white} (${settings.whiteRating || '—'}) و${black} (${settings.blackRating || '—'}) ضمن ${settings.tournamentName || 'مباراة مميزة'}.\nالافتتاح: ${game.eco ? `${game.eco} — ` : ''}${game.openingName}\nالنتيجة النهائية: ${game.result}\n\n⏱️ فصول الفيديو (Chapters):\n${chaptersText}\n\nلا تنسَ الاشتراك في القناة وتفعيل الجرس لمتابعة أقوى تحليلات الشطرنج يومياً!\n${isShorts ? '#Shorts #شطرنج' : '#شطرنج #تحليل_شطرنج #ستوكفيش'}`
      : `Full animated Stockfish 19 breakdown of ${white} (${settings.whiteRating || '—'}) vs ${black} (${settings.blackRating || '—'}) at ${settings.tournamentName || 'Featured Match'}.\nOpening: ${game.eco ? `${game.eco} — ` : ''}${game.openingName}\nResult: ${game.result}\n\n⏱️ Video Chapters:\n${chaptersText}\n\nSubscribe for daily master chess breakdowns, tactical puzzles, and engine analysis!\n${isShorts ? '#Shorts #Chess' : '#Chess #ChessAnalysis #Stockfish19'}`;

  const tags =
    lang === 'ar'
      ? `شطرنج, تعليم الشطرنج, تحليل مباريات شطرنج, ${white}, ${black}, ${game.openingName}, ستوكفيش 19, تكتيكات شطرنج, كش مات, ألغاز شطرنج`
      : `chess, chess analysis, ${white}, ${black}, ${game.openingName}, stockfish 19, brilliant move, chess tactics, checkmate, chess game`;

  return {
    titles,
    description,
    chaptersText,
    tags,
    source: 'smart',
  };
}

export async function generateAiYoutubeSeoPackage(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language
): Promise<YoutubeSeoPackage> {
  const fallback = buildSmartYoutubeSeoPackage(game, settings, lang);
  if (!canReachBackendApi()) {
    return fallback;
  }
  const endpoint = resolveApiUrl('/api/youtube-seo');

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lang,
        title: settings.videoTitle || game.title,
        white: settings.whiteName || game.headers.White,
        black: settings.blackName || game.headers.Black,
        whiteElo: settings.whiteRating || game.headers.WhiteElo,
        blackElo: settings.blackRating || game.headers.BlackElo,
        opening: game.openingName,
        eco: game.eco,
        result: game.result,
        aspectRatio: settings.aspectRatio,
        chaptersText: fallback.chaptersText,
        keyMoves: game.moves
          .filter(
            (m) =>
              m.isCheckmate ||
              m.classification === 'brilliant' ||
              m.classification === 'blunder' ||
              m.classification === 'strong_tactical'
          )
          .slice(0, 8)
          .map((m) => `${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san} (${m.classification || 'key'})`),
      }),
    });

    const raw = await res.text();
    const parsed = JSON.parse(raw) as Partial<YoutubeSeoPackage>;
    if (res.ok && Array.isArray(parsed.titles) && parsed.titles.length > 0 && parsed.description) {
      return {
        titles: parsed.titles.slice(0, 4),
        description: parsed.description.includes(fallback.chaptersText)
          ? parsed.description
          : `${parsed.description.trim()}\n\n${lang === 'ar' ? '⏱️ الفصول:' : '⏱️ Chapters:'}\n${fallback.chaptersText}`,
        chaptersText: fallback.chaptersText,
        tags: parsed.tags || fallback.tags,
        source: 'gemini',
      };
    }
  } catch {
    // Gracefully fall back to smart deterministic SEO package
  }
  return fallback;
}
