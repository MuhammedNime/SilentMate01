import React from 'react';
import { Award, AlertTriangle, Crosshair } from 'lucide-react';
import type { Translations } from '../i18n/translations';
import type { GameAnalysisSummary, Language, MoveClassification } from '../types/chess';
import { CLASSIFICATION_META } from './MoveAnalysisCard';

interface GameSummaryReportProps {
  t: Translations;
  lang: Language;
  summary: GameAnalysisSummary;
  whiteName: string;
  blackName: string;
  onJumpToPly: (ply: number) => void;
}

const REPORT_ROWS: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'blunder',
  'missed_win',
  'strong_tactical',
  'only_move',
  'forced',
];

export const GameSummaryReport: React.FC<GameSummaryReportProps> = ({
  t,
  lang,
  summary,
  whiteName,
  blackName,
  onJumpToPly,
}) => {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#12151C] p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white">{t.analyze.summaryReport}</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {t.analyze.openingLabel}: {summary.eco} · {summary.openingName} · {t.analyze.resultLabel}:{' '}
            <span className="font-mono text-white">{summary.result}</span>
          </p>
        </div>
      </div>

      {/* White vs Black Accuracy */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#0B0D11] border border-white/8 p-3.5">
          <div className="flex items-center justify-between text-xs text-gray-400 mb-1">
            <span className="font-semibold text-gray-200 truncate">{whiteName}</span>
            <span>{t.analyze.accuracy}</span>
          </div>
          <p className="text-2xl font-mono font-bold text-white tabular-nums">
            {summary.white.accuracy}%
          </p>
          <div className="w-full h-1.5 rounded-full bg-white/10 mt-2 overflow-hidden">
            <div
              className="h-full bg-[#F1F5F9]"
              style={{ width: `${summary.white.accuracy}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl bg-[#0B0D11] border border-white/8 p-3.5">
          <div className="flex items-center justify-between text-xs text-gray-400 mb-1">
            <span className="font-semibold text-gray-200 truncate">{blackName}</span>
            <span>{t.analyze.accuracy}</span>
          </div>
          <p className="text-2xl font-mono font-bold text-[#D4A853] tabular-nums">
            {summary.black.accuracy}%
          </p>
          <div className="w-full h-1.5 rounded-full bg-white/10 mt-2 overflow-hidden">
            <div
              className="h-full bg-[#D4A853]"
              style={{ width: `${summary.black.accuracy}%` }}
            />
          </div>
        </div>
      </div>

      {/* Detailed White vs Black Classification Matrix */}
      <div className="rounded-xl bg-[#0B0D11] border border-white/8 overflow-hidden min-w-0">
        <div className="grid grid-cols-12 px-3 py-2 border-b border-white/8 text-[11px] font-semibold text-gray-400">
          <span className="col-span-6 min-w-0 truncate">{lang === 'ar' ? 'التصنيف' : 'Classification'}</span>
          <span className="col-span-3 min-w-0 text-center truncate">{whiteName}</span>
          <span className="col-span-3 min-w-0 text-center truncate">{blackName}</span>
        </div>
        <div className="divide-y divide-white/5">
          {REPORT_ROWS.map((key) => {
            const meta = CLASSIFICATION_META[key];
            const wCount = summary.white[key];
            const bCount = summary.black[key];
            return (
              <div
                key={key}
                className="grid grid-cols-12 items-center px-3 py-1.5 text-xs"
              >
                <div className="col-span-6 min-w-0 flex items-center gap-2">
                  <span
                    className="w-6 text-center font-mono font-bold shrink-0"
                    style={{ color: meta.color }}
                  >
                    {meta.symbol}
                  </span>
                  <span className="text-gray-200 truncate">
                    {lang === 'ar' ? meta.labelAr : meta.labelEn}
                  </span>
                </div>
                <span className="col-span-3 min-w-0 text-center font-mono tabular-nums text-gray-100">
                  {wCount}
                </span>
                <span className="col-span-3 min-w-0 text-center font-mono tabular-nums text-gray-100">
                  {bCount}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Key Turning Points */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {summary.bestMoveOfGame && (
          <button
            type="button"
            onClick={() => onJumpToPly(summary.bestMoveOfGame!.ply)}
            className="text-start p-3 rounded-xl bg-[#0B0D11] hover:bg-white/5 border border-emerald-500/25 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-semibold">
              <Award className="w-3.5 h-3.5" />
              <span>{t.analyze.bestMoveOfGame}</span>
            </div>
            <p className="text-sm font-mono font-bold text-white mt-1" dir="ltr">
              {summary.bestMoveOfGame.moveNumber}
              {summary.bestMoveOfGame.color === 'w' ? '.' : '...'} {summary.bestMoveOfGame.san}
            </p>
          </button>
        )}

        {summary.biggestMistake && (
          <button
            type="button"
            onClick={() => onJumpToPly(summary.biggestMistake!.ply)}
            className="text-start p-3 rounded-xl bg-[#0B0D11] hover:bg-white/5 border border-red-500/25 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-red-400 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{t.analyze.biggestMistake}</span>
            </div>
            <p className="text-sm font-mono font-bold text-white mt-1" dir="ltr">
              {summary.biggestMistake.moveNumber}
              {summary.biggestMistake.color === 'w' ? '.' : '...'} {summary.biggestMistake.san}
            </p>
          </button>
        )}

        {summary.mostCriticalMoment && (
          <button
            type="button"
            onClick={() => onJumpToPly(summary.mostCriticalMoment!.ply)}
            className="text-start p-3 rounded-xl bg-[#0B0D11] hover:bg-white/5 border border-[#D4A853]/30 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-[#D4A853] font-semibold">
              <Crosshair className="w-3.5 h-3.5" />
              <span>{t.analyze.mostCriticalMoment}</span>
            </div>
            <p className="text-sm font-mono font-bold text-white mt-1" dir="ltr">
              {summary.mostCriticalMoment.moveNumber}
              {summary.mostCriticalMoment.color === 'w' ? '.' : '...'} {summary.mostCriticalMoment.san}
            </p>
          </button>
        )}
      </div>

      {/* Overall Performance Summary */}
      <p className="text-xs text-gray-300 leading-relaxed pt-1 border-t border-white/8">
        {lang === 'ar' ? summary.summaryAr : summary.summaryEn}
      </p>
    </div>
  );
};
