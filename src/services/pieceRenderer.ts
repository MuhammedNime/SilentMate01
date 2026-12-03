import { PIECE_THEMES } from '../data/themesAndTemplates';
import type { PieceThemeId } from '../types/chess';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceColor = 'w' | 'b';

const PIECE_SPRITE_CACHE = new Map<string, HTMLCanvasElement>();
const SPRITE_PAD_RATIO = 0.14;

function getCachedPieceSprite(
  type: PieceType,
  color: PieceColor,
  pxSize: number,
  themeId: PieceThemeId
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const roundedPx = Math.max(16, Math.round(pxSize));
  const key = `${themeId}_${color}_${type}_${roundedPx}`;
  const existing = PIECE_SPRITE_CACHE.get(key);
  if (existing) return existing;

  const pad = Math.ceil(roundedPx * SPRITE_PAD_RATIO);
  const canvas = document.createElement('canvas');
  canvas.width = roundedPx + pad * 2;
  canvas.height = roundedPx + pad * 2;
  const offCtx = canvas.getContext('2d');
  if (!offCtx) return null;

  drawPieceVectorCore(offCtx, type, color, pad, pad, roundedPx, themeId);
  if (PIECE_SPRITE_CACHE.size > 160) {
    PIECE_SPRITE_CACHE.clear();
  }
  PIECE_SPRITE_CACHE.set(key, canvas);
  return canvas;
}

/**
 * Draws a crisp vector chess piece centered in [x, y, size, size] on CanvasRenderingContext2D.
 * Uses cached offscreen piece sprites for ultra-fast multi-game video rendering.
 */
export function drawChessPieceOnCanvas(
  ctx: CanvasRenderingContext2D,
  type: PieceType,
  color: PieceColor,
  x: number,
  y: number,
  size: number,
  themeId: PieceThemeId,
  alpha = 1
) {
  const sprite = getCachedPieceSprite(type, color, size, themeId);
  if (sprite) {
    const pad = size * SPRITE_PAD_RATIO;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(sprite, x - pad, y - pad, size + pad * 2, size + pad * 2);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.globalAlpha *= alpha;
  drawPieceVectorCore(ctx, type, color, x, y, size, themeId);
  ctx.restore();
}

function drawPieceVectorCore(
  ctx: CanvasRenderingContext2D,
  type: PieceType,
  color: PieceColor,
  x: number,
  y: number,
  size: number,
  themeId: PieceThemeId
) {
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
  const detailStroke =
    color === 'w'
      ? isOrnate
        ? theme.whiteStroke
        : theme.whiteStroke
      : isOrnate
      ? theme.accentStroke
      : '#EAECEF';

  ctx.save();
  ctx.translate(x, y);
  const scale = size / 45;
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Subtle drop shadow for depth on board
  ctx.shadowColor = themeId === 'cyber_cyan' ? 'rgba(34, 211, 238, 0.35)' : 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = themeId === 'cyber_cyan' ? 3.5 : 2.5;
  ctx.shadowOffsetY = 1.4;

  const isMinimal = themeId === 'minimal_flat';
  const isNeo = themeId === 'neo_geometric' || themeId === 'cyber_cyan';
  const lineWidth = isMinimal ? 1.3 : isNeo ? 1.7 : 1.5;

  const applyBaseStyle = () => {
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
  };

  if (type === 'p') {
    applyBaseStyle();
    ctx.beginPath();
    if (isNeo) {
      ctx.moveTo(22.5, 9);
      ctx.lineTo(27, 15);
      ctx.lineTo(25, 20);
      ctx.lineTo(29.5, 31.5);
      ctx.lineTo(33.5, 37.5);
      ctx.lineTo(11.5, 37.5);
      ctx.lineTo(15.5, 31.5);
      ctx.lineTo(20, 20);
      ctx.lineTo(18, 15);
      ctx.closePath();
    } else {
      ctx.arc(22.5, 13.5, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(18.5, 18);
      ctx.quadraticCurveTo(22.5, 19.5, 26.5, 18);
      ctx.quadraticCurveTo(25.5, 24.5, 29, 31);
      ctx.lineTo(33, 37.5);
      ctx.lineTo(12, 37.5);
      ctx.lineTo(16, 31);
      ctx.quadraticCurveTo(19.5, 24.5, 18.5, 18);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    if (!isMinimal) {
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = detailStroke;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(15, 34);
      ctx.lineTo(30, 34);
      ctx.stroke();
    }
  } else if (type === 'r') {
    applyBaseStyle();
    ctx.beginPath();
    ctx.moveTo(11, 37.5);
    ctx.lineTo(34, 37.5);
    ctx.lineTo(34, 34);
    ctx.lineTo(31, 31.5);
    ctx.lineTo(31, 18.5);
    ctx.lineTo(33.5, 15.5);
    ctx.lineTo(33.5, 9.5);
    ctx.lineTo(29, 9.5);
    ctx.lineTo(29, 12.5);
    ctx.lineTo(25, 12.5);
    ctx.lineTo(25, 9.5);
    ctx.lineTo(20, 9.5);
    ctx.lineTo(20, 12.5);
    ctx.lineTo(16, 12.5);
    ctx.lineTo(16, 9.5);
    ctx.lineTo(11.5, 9.5);
    ctx.lineTo(11.5, 15.5);
    ctx.lineTo(14, 18.5);
    ctx.lineTo(14, 31.5);
    ctx.lineTo(11, 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!isMinimal) {
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = detailStroke;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(14, 18.5);
      ctx.lineTo(31, 18.5);
      ctx.moveTo(14, 31.5);
      ctx.lineTo(31, 31.5);
      ctx.stroke();
    }
  } else if (type === 'n') {
    applyBaseStyle();
    ctx.beginPath();
    ctx.moveTo(12, 37.5);
    ctx.lineTo(33.5, 37.5);
    ctx.lineTo(33.5, 34);
    ctx.lineTo(30.5, 31.5);
    ctx.quadraticCurveTo(32.5, 21, 29, 13.5);
    ctx.quadraticCurveTo(26.5, 8.5, 20.5, 8.5);
    ctx.lineTo(19, 6.5);
    ctx.lineTo(17, 10);
    ctx.quadraticCurveTo(13.5, 12, 10.5, 17.5);
    ctx.lineTo(12, 20.5);
    ctx.quadraticCurveTo(16, 20, 19.5, 17.5);
    ctx.quadraticCurveTo(21, 21, 16, 26.5);
    ctx.lineTo(13.5, 31.5);
    ctx.lineTo(12, 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Eye & mane accent
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = detailStroke;
    ctx.beginPath();
    ctx.arc(16.8, 13.8, 1.15, 0, Math.PI * 2);
    ctx.fill();

    if (!isMinimal) {
      ctx.strokeStyle = detailStroke;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(25.5, 12);
      ctx.quadraticCurveTo(28.5, 19, 27.5, 29);
      ctx.stroke();
    }
  } else if (type === 'b') {
    applyBaseStyle();
    // Finial top
    ctx.beginPath();
    ctx.arc(22.5, 7.5, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Mitre body
    ctx.beginPath();
    ctx.moveTo(11.5, 37.5);
    ctx.lineTo(33.5, 37.5);
    ctx.lineTo(33.5, 34.2);
    ctx.lineTo(29.5, 31.5);
    ctx.quadraticCurveTo(31, 22, 27.5, 15.5);
    ctx.quadraticCurveTo(25.2, 11.2, 22.5, 10);
    ctx.quadraticCurveTo(19.8, 11.2, 17.5, 15.5);
    ctx.quadraticCurveTo(14, 22, 15.5, 31.5);
    ctx.lineTo(11.5, 34.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!isMinimal) {
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = detailStroke;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(19.5, 18.5);
      ctx.lineTo(25.5, 23.5);
      ctx.moveTo(24.5, 17.5);
      ctx.lineTo(20, 22.5);
      ctx.moveTo(15.5, 31.5);
      ctx.lineTo(29.5, 31.5);
      ctx.stroke();
    }
  } else if (type === 'q') {
    applyBaseStyle();
    // Crown tips
    const tips: Array<[number, number]> = [
      [8.5, 12.5],
      [15, 9.5],
      [22.5, 8],
      [30, 9.5],
      [36.5, 12.5],
    ];

    ctx.beginPath();
    ctx.moveTo(11.5, 37.5);
    ctx.lineTo(33.5, 37.5);
    ctx.lineTo(32.5, 33.5);
    ctx.lineTo(36, 14.5);
    ctx.lineTo(29.5, 22);
    ctx.lineTo(29.5, 11.5);
    ctx.lineTo(24.8, 21);
    ctx.lineTo(22.5, 10);
    ctx.lineTo(20.2, 21);
    ctx.lineTo(15.5, 11.5);
    ctx.lineTo(15.5, 22);
    ctx.lineTo(9, 14.5);
    ctx.lineTo(12.5, 33.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    for (const [tx, ty] of tips) {
      ctx.beginPath();
      ctx.arc(tx, ty, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (!isMinimal) {
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = detailStroke;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(13.5, 32.5);
      ctx.quadraticCurveTo(22.5, 30.5, 31.5, 32.5);
      ctx.stroke();
    }
  } else if (type === 'k') {
    applyBaseStyle();
    // Cross
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(22.5, 5.5);
    ctx.lineTo(22.5, 13.5);
    ctx.moveTo(19, 8.5);
    ctx.lineTo(26, 8.5);
    ctx.stroke();

    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
    applyBaseStyle();
    // Crown lobes
    ctx.beginPath();
    ctx.moveTo(11.5, 37.5);
    ctx.lineTo(33.5, 37.5);
    ctx.lineTo(33, 33);
    ctx.lineTo(36.5, 20.5);
    ctx.quadraticCurveTo(37, 13.5, 30, 14.5);
    ctx.quadraticCurveTo(25.5, 15.2, 22.5, 18.5);
    ctx.quadraticCurveTo(19.5, 15.2, 15, 14.5);
    ctx.quadraticCurveTo(8, 13.5, 8.5, 20.5);
    ctx.lineTo(12, 33);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!isMinimal) {
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = detailStroke;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(22.5, 18.5);
      ctx.lineTo(22.5, 29.5);
      ctx.moveTo(12.5, 32.5);
      ctx.quadraticCurveTo(22.5, 30.2, 32.5, 32.5);
      ctx.stroke();
    }
  }

  ctx.restore();
}
