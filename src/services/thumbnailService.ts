import { Chess } from 'chess.js';
import { BACKGROUNDS, BOARD_THEMES, VIDEO_TEMPLATES } from '../data/themesAndTemplates';
import type { Language, ParsedGame, ThumbnailPresetId, VideoSettings } from '../types/chess';
import { drawChessPieceOnCanvas, type PieceColor, type PieceType } from './pieceRenderer';
import {
  computeTimeline,
  drawAmbientEffectOverlay,
  drawBoardFrameVisual,
  drawSquareSurfaceTexture,
  getCachedPlayerPortraitImg,
  getClassificationBadge,
  getOrBuildBackgroundLayer,
  preloadVideoAssets,
  prepareTransparentLogoSource,
} from './videoFrameRenderer';

export interface ThumbnailOptions {
  highlightPly?: number;
  headline?: string;
  aspect?: '16:9' | '9:16';
  preset?: ThumbnailPresetId;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function squareToGrid(sq: string, flipped: boolean): { col: number; row: number } {
  const file = sq.charCodeAt(0) - 97;
  const rank = 8 - parseInt(sq[1], 10);
  if (!flipped) return { col: file, row: rank };
  return { col: 7 - file, row: 7 - rank };
}

export async function generateThumbnailDataUrl(
  game: ParsedGame,
  settings: VideoSettings,
  lang: Language,
  opts: ThumbnailOptions = {}
): Promise<string> {
  const isVert = opts.aspect === '9:16';
  const width = isVert ? 1080 : 1280;
  const height = isVert ? 1920 : 720;
  const scale = Math.min(width, height) / 720;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create thumbnail canvas context');

  const assets = await preloadVideoAssets(settings);
  const tpl = VIDEO_TEMPLATES.find((t) => t.id === settings.templateId) || VIDEO_TEMPLATES[0];
  const bg = BACKGROUNDS[settings.backgroundId] || BACKGROUNDS.obsidian_stage;
  const boardTheme = BOARD_THEMES[settings.boardTheme] || BOARD_THEMES.obsidian_gold;

  // Choose dramatic move
  const fallbackMove =
    game.moves.find((m) => m.classification === 'brilliant') ||
    game.moves.find((m) => m.isCheckmate) ||
    game.moves.find((m) => m.classification === 'blunder') ||
    game.moves.find((m) => m.classification === 'strong_tactical') ||
    game.moves[Math.max(0, game.moves.length - 1)];
  const targetMove =
    (opts.highlightPly ? game.moves.find((m) => m.ply === opts.highlightPly) : undefined) ||
    fallbackMove;
  const fen = targetMove ? targetMove.afterFen : game.initialFen;

  // Shared Studio Background Layer + Ambient Lighting Effect
  const bgCached = getOrBuildBackgroundLayer(
    width,
    height,
    settings.backgroundId,
    bg,
    assets.bgImage,
    settings.customBgDataUrl
  );
  if (bgCached) {
    ctx.drawImage(bgCached, 0, 0);
  } else {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, bg.primaryColor);
    grad.addColorStop(1, '#07080C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  const preset: ThumbnailPresetId = opts.preset || settings.thumbnailPreset || 'classic_climax';
  const timeline = preset === 'tournament_trophy' ? computeTimeline(game, settings) : null;
  const activeAmbient = settings.ambientEffect ?? tpl.ambientEffect ?? 'none';
  drawAmbientEffectOverlay(ctx, width, height, 3.2, activeAmbient, tpl.accentColor, scale);

  if (preset === 'shockwave_blunder') {
    // High-contrast diagonal crimson shockwave burst for maximum CTR
    const shockGrad = ctx.createRadialGradient(
      isVert ? width * 0.5 : width * 0.34,
      height * 0.5,
      30,
      isVert ? width * 0.5 : width * 0.34,
      height * 0.5,
      width * 0.78
    );
    shockGrad.addColorStop(0, 'rgba(239, 68, 68, 0.36)');
    shockGrad.addColorStop(0.55, 'rgba(220, 38, 38, 0.14)');
    shockGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shockGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.22)';
    ctx.lineWidth = 42 * scale;
    ctx.beginPath();
    ctx.moveTo(width * 0.55, -height * 0.1);
    ctx.lineTo(width * 1.05, height * 0.75);
    ctx.stroke();
    ctx.restore();
  } else if (preset === 'tournament_trophy') {
    const goldGrad = ctx.createRadialGradient(
      width * 0.72,
      height * 0.38,
      24,
      width * 0.72,
      height * 0.38,
      width * 0.65
    );
    goldGrad.addColorStop(0, 'rgba(212, 168, 83, 0.34)');
    goldGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = goldGrad;
    ctx.fillRect(0, 0, width, height);
  } else {
    // Dramatic radial accent glow behind board
    const glow = ctx.createRadialGradient(
      isVert ? width * 0.5 : width * 0.35,
      height * 0.5,
      40,
      isVert ? width * 0.5 : width * 0.35,
      height * 0.5,
      width * 0.7
    );
    glow.addColorStop(0, bg.accentGlow || 'rgba(212, 168, 83, 0.25)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // Board placement
  const boardSize = isVert ? Math.round(width * 0.84) : Math.round(height * 0.82);
  const boardX = isVert ? Math.round((width - boardSize) / 2) : Math.round(width * 0.05);
  const boardY = isVert ? Math.round(height * 0.31) : Math.round((height - boardSize) / 2);
  const sqSize = boardSize / 8;

  // Board Frame synced with user's selected boardFrameStyle
  const frameStyle = settings.boardFrameStyle ?? tpl.boardFrameStyle ?? 'classic';
  const framePad = frameStyle === 'minimal_border' ? Math.round(6 * scale) : Math.round(12 * scale);
  const cornerR = Math.round((tpl.boardCornerRadius || 10) * scale);
  drawBoardFrameVisual(
    ctx,
    boardX,
    boardY,
    boardSize,
    framePad,
    cornerR,
    boardTheme.frameColor,
    tpl.accentColor,
    frameStyle,
    scale
  );

  // Draw squares, square texture & pieces
  ctx.save();
  drawRoundedRect(ctx, boardX, boardY, boardSize, boardSize, Math.max(4, cornerR - 2));
  ctx.clip();

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? boardTheme.lightSquare : boardTheme.darkSquare;
      ctx.fillRect(boardX + c * sqSize, boardY + r * sqSize, sqSize + 0.6, sqSize + 0.6);
    }
  }

  const sqTexture = settings.squareTexture ?? tpl.squareTexture ?? 'flat';
  drawSquareSurfaceTexture(ctx, boardX, boardY, boardSize, sqSize, sqTexture, scale);

  if (targetMove) {
    const fg = squareToGrid(targetMove.from, settings.boardFlipped);
    const tg = squareToGrid(targetMove.to, settings.boardFlipped);
    ctx.fillStyle = boardTheme.highlightFrom || 'rgba(212, 168, 83, 0.48)';
    ctx.fillRect(boardX + fg.col * sqSize, boardY + fg.row * sqSize, sqSize, sqSize);
    ctx.fillStyle = boardTheme.highlightTo || 'rgba(6, 182, 212, 0.5)';
    ctx.fillRect(boardX + tg.col * sqSize, boardY + tg.row * sqSize, sqSize, sqSize);
  }

  const chess = new Chess(fen);
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const sq = `${String.fromCharCode(97 + c)}${8 - r}`;
      const g = squareToGrid(sq, settings.boardFlipped);
      drawChessPieceOnCanvas(
        ctx,
        cell.type as PieceType,
        cell.color as PieceColor,
        boardX + g.col * sqSize,
        boardY + g.row * sqSize,
        sqSize,
        settings.pieceTheme,
        1
      );
    }
  }

  // Glowing thumbnail arrow + gigantic glossy badge
  if (targetMove) {
    const fg = squareToGrid(targetMove.from, settings.boardFlipped);
    const tg = squareToGrid(targetMove.to, settings.boardFlipped);
    const x1 = boardX + (fg.col + 0.5) * sqSize;
    const y1 = boardY + (fg.row + 0.5) * sqSize;
    const x2 = boardX + (tg.col + 0.5) * sqSize;
    const y2 = boardY + (tg.row + 0.5) * sqSize;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const headLen = sqSize * 0.42;
    const headW = sqSize * 0.3;

    const manualBadge = settings.moveAnnotations?.[targetMove.ply]?.badge;
    const resolvedBadge =
      manualBadge === 'none' ? undefined : manualBadge ?? targetMove.classification ?? 'brilliant';
    const badge = getClassificationBadge(resolvedBadge);
    const accentCol = badge?.color || '#06B6D4';

    ctx.save();
    ctx.strokeStyle = accentCol;
    ctx.fillStyle = accentCol;
    ctx.lineWidth = sqSize * 0.16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1 + ux * sqSize * 0.15, y1 + uy * sqSize * 0.15);
    ctx.lineTo(x2 - ux * headLen * 0.75, y2 - uy * headLen * 0.75);
    ctx.stroke();

    const px = -uy;
    const py = ux;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - ux * headLen + px * headW, y2 - uy * headLen + py * headW);
    ctx.lineTo(x2 - ux * headLen - px * headW, y2 - uy * headLen - py * headW);
    ctx.closePath();
    ctx.fill();

    if (badge) {
      const bx = boardX + (tg.col + 0.8) * sqSize;
      const by = boardY + (tg.row + 0.2) * sqSize;
      const r = sqSize * 0.34;
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 12 * scale;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fillStyle = badge.color;
      ctx.fill();
      ctx.lineWidth = 4 * scale;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${Math.round(sqSize * 0.34)}px "JetBrains Mono", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.symbol, bx, by + 1);
    }
    ctx.restore();
  }
  ctx.restore();

  const standingsRows = timeline?.finalStandings || [];
  const defaultHeadline =
    preset === 'tournament_trophy'
      ? settings.tournamentName?.trim() ||
        (lang === 'ar' ? 'ملخص البطولة والترتيب النهائي' : 'TOURNAMENT FINAL STANDINGS')
      : preset === 'shockwave_blunder'
      ? lang === 'ar'
        ? 'كارثة على الرقعة!! نقلة قلبت المباراة'
        : 'INSANE BLUNDER!! GAME CHANGED'
      : targetMove?.isCheckmate
      ? lang === 'ar'
        ? 'كش مات لا يُصدق!!'
        : 'INSANE CHECKMATE!!'
      : targetMove?.classification === 'blunder'
      ? lang === 'ar'
        ? 'أكبر بلندر في المباراة!!'
        : 'SHOCKING BLUNDER!!'
      : lang === 'ar'
      ? 'نقلة عبقرية حاسمة!!'
      : 'BRILLIANT MOVE !!';

  const headline = (opts.headline?.trim() || settings.videoTitle || defaultHeadline).slice(0, 60);
  const badgeSpec =
    preset === 'shockwave_blunder'
      ? {
          label: lang === 'ar' ? 'صدمة !!' : 'SHOCKWAVE !!',
          symbol: '?!',
          color: '#EF4444',
        }
      : preset === 'tournament_trophy'
      ? {
          label:
            (settings.playlist?.length || 0) > 1
              ? lang === 'ar'
                ? `بطولة · ${settings.playlist?.length} مباريات`
                : `EVENT · ${settings.playlist?.length} GAMES`
              : lang === 'ar'
              ? 'مواجهة البطولة'
              : 'CHAMPIONSHIP',
          symbol: '★',
          color: '#D4A853',
        }
      : targetMove
      ? getClassificationBadge(targetMove.classification || (targetMove.isCheckmate ? 'brilliant' : 'best'))
      : null;

  const drawPortrait = (img: HTMLImageElement | null, cx: number, cy: number, r: number, isWhite: boolean, ringCol?: string) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = isWhite ? '#F3F4F6' : '#1F2937';
    ctx.fill();
    ctx.clip();
    if (img) {
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    } else {
      drawChessPieceOnCanvas(ctx, 'k', isWhite ? 'w' : 'b', cx - r * 0.75, cy - r * 0.75, r * 1.5, settings.pieceTheme, 1);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = ringCol || tpl.accentColor;
    ctx.lineWidth = 2.5 * scale;
    ctx.stroke();
  };

  ctx.save();
  if (!isVert) {
    const px = boardX + boardSize + 44 * scale;
    const pw = width - px - 36 * scale;

    if (badgeSpec) {
      ctx.fillStyle = badgeSpec.color;
      drawRoundedRect(ctx, px, 58 * scale, Math.min(pw, 260 * scale), 42 * scale, 10 * scale);
      ctx.fill();
      ctx.fillStyle = preset === 'tournament_trophy' ? '#0B0D11' : '#FFFFFF';
      ctx.font = `900 ${Math.round(18 * scale)}px "JetBrains Mono", "IBM Plex Sans Arabic", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeSpec.label, px + Math.min(pw, 260 * scale) / 2, 79 * scale);
    }

    const isRtl = /[\u0600-\u06FF]/.test(headline);
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.font = `900 ${Math.round(42 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
    ctx.fillStyle = preset === 'shockwave_blunder' ? '#FEF2F2' : '#FFFFFF';
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 14 * scale;
    const textX = isRtl ? px + pw : px;
    const words = headline.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width <= pw) cur = cand;
      else {
        if (cur) lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    lines.slice(0, 3).forEach((ln, idx) => {
      ctx.fillText(ln, textX, (124 + idx * 54) * scale);
    });
    ctx.shadowColor = 'transparent';

    if (preset === 'tournament_trophy' && standingsRows.length > 0) {
      // Tournament Standings Trophy Card with player portraits
      const cardY = height - 292 * scale;
      const cardH = 228 * scale;
      ctx.fillStyle = 'rgba(13, 16, 23, 0.94)';
      ctx.strokeStyle = '#D4A853';
      ctx.lineWidth = 2.2 * scale;
      drawRoundedRect(ctx, px, cardY, pw, cardH, 16 * scale);
      ctx.fill();
      ctx.stroke();

      const topRows = standingsRows.slice(0, 3);
      const rowH = (cardH - 28 * scale) / Math.max(1, topRows.length);
      topRows.forEach((row, rIdx) => {
        const ry = cardY + 14 * scale + rIdx * rowH;
        if (rIdx === 0) {
          ctx.fillStyle = 'rgba(212, 168, 83, 0.16)';
          drawRoundedRect(ctx, px + 10 * scale, ry, pw - 20 * scale, rowH - 6 * scale, 10 * scale);
          ctx.fill();
        }
        const av = getCachedPlayerPortraitImg(row.name) || (rIdx === 0 ? assets.whiteAvatar : assets.blackAvatar);
        drawPortrait(av, px + 44 * scale, ry + (rowH - 6 * scale) / 2, 22 * scale, rIdx === 0, rIdx === 0 ? '#D4A853' : '#6B7280');

        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = rIdx === 0 ? '#FDE68A' : '#F3F4F6';
        ctx.font = `800 ${Math.round(17 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
        ctx.fillText(`${rIdx === 0 ? '★ ' : `${rIdx + 1}. `}${row.name.split(',')[0].slice(0, 17)}`, px + 78 * scale, ry + (rowH - 6 * scale) / 2);

        ctx.textAlign = 'right';
        ctx.fillStyle = rIdx === 0 ? '#D4A853' : '#93C5FD';
        ctx.font = `900 ${Math.round(19 * scale)}px "JetBrains Mono", sans-serif`;
        ctx.fillText(`${row.points} pts`, px + pw - 22 * scale, ry + (rowH - 6 * scale) / 2);
      });
    } else {
      const vsY = height - 245 * scale;
      const borderCol = preset === 'shockwave_blunder' ? '#EF4444' : tpl.accentColor;
      ctx.fillStyle = preset === 'shockwave_blunder' ? 'rgba(30, 12, 16, 0.92)' : 'rgba(18, 21, 28, 0.9)';
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2.4 * scale;
      drawRoundedRect(ctx, px, vsY, pw, 155 * scale, 16 * scale);
      ctx.fill();
      ctx.stroke();

      drawPortrait(assets.whiteAvatar, px + 68 * scale, vsY + 62 * scale, 38 * scale, true, borderCol);
      drawPortrait(assets.blackAvatar, px + pw - 68 * scale, vsY + 62 * scale, 38 * scale, false, borderCol);

      ctx.fillStyle = borderCol;
      ctx.font = `900 ${Math.round(28 * scale)}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(preset === 'shockwave_blunder' ? '?!' : 'VS', px + pw / 2, vsY + 62 * scale);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(17 * scale)}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(settings.whiteName.slice(0, 14), px + 68 * scale, vsY + 124 * scale);
      ctx.fillText(settings.blackName.slice(0, 14), px + pw - 68 * scale, vsY + 124 * scale);
    }
  } else {
    const isRtl = /[\u0600-\u06FF]/.test(headline);
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.font = `900 ${Math.round(46 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
    ctx.fillStyle = preset === 'shockwave_blunder' ? '#FEF2F2' : '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 16 * scale;
    const maxW = width * 0.88;
    const words = headline.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width <= maxW) cur = cand;
      else {
        if (cur) lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    lines.slice(0, 2).forEach((ln, idx) => {
      ctx.fillText(ln, width / 2, (110 + idx * 62) * scale);
    });
    ctx.shadowColor = 'transparent';

    if (badgeSpec) {
      ctx.fillStyle = badgeSpec.color;
      drawRoundedRect(ctx, width / 2 - 155 * scale, 248 * scale, 310 * scale, 46 * scale, 12 * scale);
      ctx.fill();
      ctx.fillStyle = preset === 'tournament_trophy' ? '#0B0D11' : '#FFFFFF';
      ctx.font = `900 ${Math.round(21 * scale)}px "JetBrains Mono", "IBM Plex Sans Arabic", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeSpec.label, width / 2, 271 * scale);
    }

    // Bottom strip on 9:16
    const vsY = boardY + boardSize + 40 * scale;
    const vsW = boardSize;
    const borderCol =
      preset === 'shockwave_blunder' ? '#EF4444' : preset === 'tournament_trophy' ? '#D4A853' : tpl.accentColor;

    if (preset === 'tournament_trophy' && standingsRows.length > 0) {
      ctx.fillStyle = 'rgba(13, 16, 23, 0.94)';
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2.2 * scale;
      drawRoundedRect(ctx, boardX, vsY, vsW, 148 * scale, 16 * scale);
      ctx.fill();
      ctx.stroke();

      standingsRows.slice(0, 2).forEach((row, rIdx) => {
        const ry = vsY + 14 * scale + rIdx * 62 * scale;
        const av = getCachedPlayerPortraitImg(row.name) || (rIdx === 0 ? assets.whiteAvatar : assets.blackAvatar);
        drawPortrait(av, boardX + 46 * scale, ry + 26 * scale, 22 * scale, rIdx === 0, borderCol);

        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = rIdx === 0 ? '#FDE68A' : '#F3F4F6';
        ctx.font = `800 ${Math.round(18 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
        ctx.fillText(`${rIdx === 0 ? '★ ' : '2. '}${row.name.split(',')[0].slice(0, 18)}`, boardX + 82 * scale, ry + 26 * scale);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#D4A853';
        ctx.font = `900 ${Math.round(18 * scale)}px "JetBrains Mono", sans-serif`;
        ctx.fillText(`${row.points} pts`, boardX + vsW - 24 * scale, ry + 26 * scale);
      });
    } else {
      ctx.fillStyle = preset === 'shockwave_blunder' ? 'rgba(30, 12, 16, 0.92)' : 'rgba(18, 21, 28, 0.9)';
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2.2 * scale;
      drawRoundedRect(ctx, boardX, vsY, vsW, 130 * scale, 16 * scale);
      ctx.fill();
      ctx.stroke();

      drawPortrait(assets.whiteAvatar, boardX + 80 * scale, vsY + 52 * scale, 34 * scale, true, borderCol);
      drawPortrait(assets.blackAvatar, boardX + vsW - 80 * scale, vsY + 52 * scale, 34 * scale, false, borderCol);

      ctx.fillStyle = borderCol;
      ctx.font = `900 ${Math.round(26 * scale)}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(preset === 'shockwave_blunder' ? '?!' : 'VS', boardX + vsW / 2, vsY + 52 * scale);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(16 * scale)}px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(settings.whiteName.slice(0, 14), boardX + 80 * scale, vsY + 104 * scale);
      ctx.fillText(settings.blackName.slice(0, 14), boardX + vsW - 80 * scale, vsY + 104 * scale);
    }
  }

  // Optional custom logo badge + channel watermark
  if (assets.logoImage) {
    const logoSource = prepareTransparentLogoSource(assets.logoImage);
    const lSize = 68 * scale;
    const ratio = logoSource.width / Math.max(1, logoSource.height);
    const lw = ratio >= 1 ? lSize : lSize * ratio;
    const lh = ratio >= 1 ? lSize / ratio : lSize;
    ctx.globalAlpha = 0.88;
    ctx.drawImage(logoSource, width - lw - 28 * scale, 24 * scale, lw, lh);
  } else if (settings.channelWatermark?.trim()) {
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(18 * scale)}px "IBM Plex Sans Arabic", "Outfit", sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(settings.channelWatermark.trim().slice(0, 28), width - 28 * scale, 24 * scale);
  }
  ctx.restore();

  return canvas.toDataURL('image/png');
}
