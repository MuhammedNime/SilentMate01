import React from 'react';
import { GitBranch, Play, Sparkles } from 'lucide-react';
import type { Translations } from '../i18n/translations';
import { formatEval } from '../services/chessService';
import type { GameMove, Language, MoveClassification } from '../types/chess';

export interface ClassificationMeta {
  symbol: string;
  labelEn: string;
  labelAr: string;
  color: string;
  bg: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    symbol: '!!',
    labelEn: 'Brilliant Move',
    labelAr: 'نقلة عبقرية',
    color: '#22D3EE',
    bg: 'rgba(34, 211, 238, 0.14)',
  },
  great: {
    symbol: '!',
    labelEn: 'Great Move',
    labelAr: 'نقلة رائعة',
    color: '#38BDF8',
    bg: 'rgba(56, 189, 248, 0.14)',
  },
  strong_tactical: {
    symbol: '⚡',
    labelEn: 'Strong Tactical',
    labelAr: 'نقلة تكتيكية قوية',
    color: '#D4A853',
    bg: 'rgba(212, 168, 83, 0.14)',
  },
  only_move: {
    symbol: '!',
    labelEn: 'Only Move',
    labelAr: 'النقلة الوحيدة',
    color: '#818CF8',
    bg: 'rgba(129, 140, 248, 0.14)',
  },
  forced: {
    symbol: '□',
    labelEn: 'Forced Move',
    labelAr: 'نقلة إجبارية',
    color: '#A78BFA',
    bg: 'rgba(167, 139, 250, 0.14)',
  },
  best: {
    symbol: '★',
    labelEn: 'Best Move',
    labelAr: 'أفضل نقلة',
    color: '#34D399',
    bg: 'rgba(52, 211, 153, 0.14)',
  },
  excellent: {
    symbol: '✓',
    labelEn: 'Excellent Move',
    labelAr: 'نقلة ممتازة',
    color: '#2DD4BF',
    bg: 'rgba(45, 212, 191, 0.12)',
  },
  book: {
    symbol: 'Bk',
    labelEn: 'Book Move',
    labelAr: 'نقلة نظرية',
    color: '#A8A29E',
    bg: 'rgba(168, 162, 158, 0.12)',
  },
  good: {
    symbol: '○',
    labelEn: 'Good Move',
    labelAr: 'نقلة جيدة',
    color: '#94A3B8',
    bg: 'rgba(148, 163, 184, 0.12)',
  },
  inaccuracy: {
    symbol: '?!',
    labelEn: 'Inaccuracy',
    labelAr: 'عدم دقة',
    color: '#FBBF24',
    bg: 'rgba(251, 191, 36, 0.14)',
  },
  mistake: {
    symbol: '?',
    labelEn: 'Mistake',
    labelAr: 'خطأ',
    color: '#FB923C',
    bg: 'rgba(251, 146, 60, 0.14)',
  },
  missed_win: {
    symbol: '✕!',
    labelEn: 'Missed Win',
    labelAr: 'إضاعة فوز',
    color: '#FB7185',
    bg: 'rgba(251, 113, 133, 0.15)',
  },
  blunder: {
    symbol: '??',
    labelEn: 'Blunder',
    labelAr: 'خطأ فادح',
    color: '#F87171',
    bg: 'rgba(248, 113, 113, 0.15)',
  },
};

interface MoveAnalysisCardProps {
  t: Translations;
  lang: Language;
  move?: GameMove;
  onExploreLine: (baseFen: string, pvUci: string[], title: string, stepIndex?: number) => void;
  onComparePlayedVsBest: () => void;
  comparingBest: boolean;
}

export const MoveAnalysisCard: React.FC<MoveAnalysisCardProps> = ({
  t,
  lang,
  move,
  onExploreLine,
  onComparePlayedVsBest,
  comparingBest,
}) => {
  if (!move) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-1.5">
        <h3 className="text-sm font-bold text-white">{t.analyze.moveAnalysisTitle}</h3>
        <p className="text-xs text-gray-400">
          {lang === 'ar'
            ? 'اختر أي نقلة من السجل أو شغّل تحليل المباراة الكامل لعرض التصنيف والشرح والتفريعات.'
            : 'Select any move or run Full Game Analysis to view move classification, verified tactical explanation, and engine continuations.'}
        </p>
      </div>
    );
  }

  const detail = move.analysis;
  const meta = move.classification ? CLASSIFICATION_META[move.classification] : null;
  const sideLabel =
    move.color === 'w'
      ? lang === 'ar'
        ? 'الأبيض'
        : 'White'
      : lang === 'ar'
      ? 'الأسود'
      : 'Black';
  const moveLabel = `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;

  if (!detail || !meta) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-white font-mono" dir="ltr">
            {sideLabel} — {moveLabel}
          </span>
          <span className="text-xs text-gray-400">
            {lang === 'ar' ? 'بانتظار التحليل الكامل' : 'Awaiting Full Analysis'}
          </span>
        </div>
        <p className="text-xs text-gray-400">
          {lang === 'ar'
            ? 'اضغط "تحليل المباراة بالكامل" لتصنيف هذه النقلة بمحرك Stockfish 19 وعرض الشرح والأسهم.'
            : 'Click "Analyze Full Game" above to classify this move with Stockfish 19, generate explanations, and reveal tactical arrows.'}
        </p>
      </div>
    );
  }

  const evalBeforeStr = formatEval(detail.evalBeforeCp, detail.evalBeforeMate);
  const evalAfterStr = formatEval(detail.evalAfterCp, detail.evalAfterMate);

  return (
    <div className="rounded-2xl border border-white/10 bg-[#12151C] p-4 space-y-3.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className="px-2.5 py-1 rounded-md text-xs font-bold font-mono"
            style={{ color: meta.color, backgroundColor: meta.bg, border: `1px solid ${meta.color}40` }}
          >
            {lang === 'ar' ? meta.labelAr : meta.labelEn} {meta.symbol}
          </span>
          <span className="text-sm font-bold text-white font-mono" dir="ltr">
            {sideLabel} — {moveLabel}
          </span>
        </div>

        <span className="text-xs font-mono text-gray-300 tabular-nums" dir="ltr">
          {t.analyze.evalLabel}: <strong className="text-white">{evalBeforeStr}</strong> →{' '}
          <strong style={{ color: meta.color }}>{evalAfterStr}</strong>
        </span>
      </div>

      {/* Explanation Text */}
      <p className="text-xs sm:text-[13px] text-gray-200 leading-relaxed">
        {lang === 'ar' ? detail.explanationAr : detail.explanationEn}
      </p>

      {/* Verified Tactical Idea & Metrics */}
      <div className="rounded-xl bg-[#0B0D11] border border-white/8 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-gray-400">
          <span>
            {t.analyze.bestMove}: <strong className="text-emerald-400">{detail.bestMoveSan}</strong>
          </span>
          <span>
            {t.analyze.depth}: <strong className="text-gray-200">{detail.depth}</strong>
          </span>
          {detail.tacticalTag && (
            <span className="inline-flex items-center gap-1 text-[#D4A853]">
              <Sparkles className="w-3 h-3" />
              {detail.tacticalTag}
            </span>
          )}
        </div>

        <p className="text-xs text-gray-300">
          <span className="text-gray-400 font-semibold">{t.analyze.tacticalIdea}: </span>
          {lang === 'ar' ? detail.tacticalIdeaAr : detail.tacticalIdeaEn}
        </p>
      </div>

      {/* Best Continuation Interactive Variation */}
      {detail.bestContinuationSan.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-gray-400">
              {t.analyze.bestContinuation}
            </span>
            <div className="flex items-center gap-2">
              {detail.bestMoveUci !== move.uci && (
                <button
                  type="button"
                  onClick={onComparePlayedVsBest}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    comparingBest
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-white/6 hover:bg-white/12 text-gray-200'
                  }`}
                >
                  <GitBranch className="w-3 h-3" />
                  <span>{t.analyze.comparePlayedVsBest}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onExploreLine(
                    move.beforeFen,
                    detail.bestContinuationUci,
                    `${t.analyze.bestContinuation}: ${detail.bestMoveSan}`,
                    1
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] text-[11px] font-semibold cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>{t.analyze.exploreVariation}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {detail.bestContinuationSan.slice(0, 6).map((san, idx) => (
              <button
                key={`${san}-${idx}`}
                type="button"
                onClick={() =>
                  onExploreLine(
                    move.beforeFen,
                    detail.bestContinuationUci,
                    `${t.analyze.bestContinuation}: ${detail.bestMoveSan}`,
                    idx + 1
                  )
                }
                className="px-2 py-1 rounded bg-[#171C26] hover:bg-[#D4A853]/20 border border-white/8 text-xs font-mono text-emerald-300 cursor-pointer"
              >
                {san}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Alternative Candidate Continuation */}
      {detail.alternativeContinuationSan && detail.alternativeContinuationSan.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-white/8">
          <span className="text-[11px] font-semibold text-gray-400">
            {t.analyze.alternativeContinuation}
          </span>
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {detail.alternativeContinuationSan.slice(0, 5).map((san, idx) => (
              <button
                key={`alt-${san}-${idx}`}
                type="button"
                onClick={() =>
                  onExploreLine(
                    move.beforeFen,
                    detail.alternativeContinuationUci || [],
                    `${t.analyze.alternativeContinuation}: ${detail.alternativeMoveSan || ''}`,
                    idx + 1
                  )
                }
                className="px-2 py-1 rounded bg-[#0B0D11] hover:bg-amber-500/20 border border-white/8 text-xs font-mono text-amber-300 cursor-pointer"
              >
                {san}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
