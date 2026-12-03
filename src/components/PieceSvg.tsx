import React from 'react';
import { PIECE_THEMES } from '../data/themesAndTemplates';
import type { PieceThemeId } from '../types/chess';

interface PieceSvgProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  themeId: PieceThemeId;
  className?: string;
}

export const PieceSvg: React.FC<PieceSvgProps> = ({ type, color, themeId, className = 'w-full h-full' }) => {
  const theme = PIECE_THEMES[themeId] || PIECE_THEMES.classic_staunton;
  const fill = color === 'w' ? theme.whiteFill : theme.blackFill;
  const stroke = color === 'w' ? theme.whiteStroke : theme.blackStroke;
  const isOrnate =
    themeId === 'gold_obsidian' ||
    themeId === 'cyber_cyan' ||
    themeId === 'crimson_imperial' ||
    themeId === 'emerald_jade' ||
    themeId === 'ruby_amber' ||
    themeId === 'royal_woodcut';
  const detail = color === 'w' ? theme.whiteStroke : isOrnate ? theme.accentStroke : '#EAECEF';
  const isMinimal = themeId === 'minimal_flat';
  const isNeo = themeId === 'neo_geometric' || themeId === 'cyber_cyan';
  const sw = isMinimal ? 1.3 : isNeo ? 1.7 : 1.5;

  return (
    <svg
      viewBox="0 0 45 45"
      className={className}
      style={{
        filter:
          themeId === 'cyber_cyan'
            ? 'drop-shadow(0 2px 4px rgba(34,211,238,0.45))'
            : 'drop-shadow(0 2px 3px rgba(0,0,0,0.45))',
      }}
      aria-hidden="true"
    >
      {type === 'p' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          {isNeo ? (
            <polygon points="22.5,9 27,15 25,20 29.5,31.5 33.5,37.5 11.5,37.5 15.5,31.5 20,20 18,15" />
          ) : (
            <>
              <circle cx="22.5" cy="13.5" r="4.4" />
              <path d="M 18.5 18 Q 22.5 19.5 26.5 18 Q 25.5 24.5 29 31 L 33 37.5 L 12 37.5 L 16 31 Q 19.5 24.5 18.5 18 Z" />
            </>
          )}
          {!isMinimal && <line x1="15" y1="34" x2="30" y2="34" stroke={detail} strokeWidth="1.1" />}
        </g>
      )}

      {type === 'r' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M 11 37.5 L 34 37.5 L 34 34 L 31 31.5 L 31 18.5 L 33.5 15.5 L 33.5 9.5 L 29 9.5 L 29 12.5 L 25 12.5 L 25 9.5 L 20 9.5 L 20 12.5 L 16 12.5 L 16 9.5 L 11.5 9.5 L 11.5 15.5 L 14 18.5 L 14 31.5 L 11 34 Z" />
          {!isMinimal && (
            <>
              <line x1="14" y1="18.5" x2="31" y2="18.5" stroke={detail} strokeWidth="1.1" />
              <line x1="14" y1="31.5" x2="31" y2="31.5" stroke={detail} strokeWidth="1.1" />
            </>
          )}
        </g>
      )}

      {type === 'n' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M 12 37.5 L 33.5 37.5 L 33.5 34 L 30.5 31.5 Q 32.5 21 29 13.5 Q 26.5 8.5 20.5 8.5 L 19 6.5 L 17 10 Q 13.5 12 10.5 17.5 L 12 20.5 Q 16 20 19.5 17.5 Q 21 21 16 26.5 L 13.5 31.5 L 12 34 Z" />
          <circle cx="16.8" cy="13.8" r="1.15" fill={detail} stroke="none" />
          {!isMinimal && (
            <path d="M 25.5 12 Q 28.5 19 27.5 29" fill="none" stroke={detail} strokeWidth="1.05" />
          )}
        </g>
      )}

      {type === 'b' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22.5" cy="7.5" r="2.3" />
          <path d="M 11.5 37.5 L 33.5 37.5 L 33.5 34.2 L 29.5 31.5 Q 31 22 27.5 15.5 Q 25.2 11.2 22.5 10 Q 19.8 11.2 17.5 15.5 Q 14 22 15.5 31.5 L 11.5 34.2 Z" />
          {!isMinimal && (
            <>
              <line x1="19.5" y1="18.5" x2="25.5" y2="23.5" stroke={detail} strokeWidth="1.25" />
              <line x1="24.5" y1="17.5" x2="20" y2="22.5" stroke={detail} strokeWidth="1.25" />
              <line x1="15.5" y1="31.5" x2="29.5" y2="31.5" stroke={detail} strokeWidth="1.2" />
            </>
          )}
        </g>
      )}

      {type === 'q' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M 11.5 37.5 L 33.5 37.5 L 32.5 33.5 L 36 14.5 L 29.5 22 L 29.5 11.5 L 24.8 21 L 22.5 10 L 20.2 21 L 15.5 11.5 L 15.5 22 L 9 14.5 L 12.5 33.5 Z" />
          {[
            [8.5, 12.5],
            [15, 9.5],
            [22.5, 8],
            [30, 9.5],
            [36.5, 12.5],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r="1.9" />
          ))}
          {!isMinimal && (
            <path d="M 13.5 32.5 Q 22.5 30.5 31.5 32.5" fill="none" stroke={detail} strokeWidth="1.15" />
          )}
        </g>
      )}

      {type === 'k' && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <line x1="22.5" y1="5.5" x2="22.5" y2="13.5" stroke={stroke} strokeWidth="2.1" />
          <line x1="19" y1="8.5" x2="26" y2="8.5" stroke={stroke} strokeWidth="2.1" />
          <path d="M 11.5 37.5 L 33.5 37.5 L 33 33 L 36.5 20.5 Q 37 13.5 30 14.5 Q 25.5 15.2 22.5 18.5 Q 19.5 15.2 15 14.5 Q 8 13.5 8.5 20.5 L 12 33 Z" />
          {!isMinimal && (
            <>
              <line x1="22.5" y1="18.5" x2="22.5" y2="29.5" stroke={detail} strokeWidth="1.15" />
              <path d="M 12.5 32.5 Q 22.5 30.2 32.5 32.5" fill="none" stroke={detail} strokeWidth="1.15" />
            </>
          )}
        </g>
      )}
    </svg>
  );
};
