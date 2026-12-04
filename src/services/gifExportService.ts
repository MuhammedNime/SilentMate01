import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { getOutputDimensions } from '../data/themesAndTemplates';
import type { ParsedGame, VideoSettings } from '../types/chess';
import { suggestBestClipRange } from './autoDirectorService';
import {
  computeTimeline,
  preloadVideoAssets,
  renderVideoFrame,
} from './videoFrameRenderer';

export interface GifExportOptions {
  startPly?: number;
  endPly?: number;
  maxDimension?: number;
  fps?: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

export interface GifExportResult {
  blob: Blob;
  startPly: number;
  endPly: number;
  width: number;
  height: number;
  frameCount: number;
  durationSec: number;
}

export async function generateClimaxAnimatedGif(
  game: ParsedGame,
  settings: VideoSettings,
  options: GifExportOptions = {}
): Promise<GifExportResult> {
  if (game.moves.length === 0) {
    throw new Error('Cannot export GIF for a game with zero moves.');
  }

  const defaultClip = suggestBestClipRange(game, Math.min(10, game.moves.length));
  const startPly = Math.max(
    1,
    Math.min(game.moves.length, options.startPly ?? settings.clipStartPly ?? defaultClip.startPly)
  );
  const endPly = Math.max(
    startPly,
    Math.min(game.moves.length, options.endPly ?? settings.clipEndPly ?? defaultClip.endPly)
  );

  const gifSettings: VideoSettings = {
    ...settings,
    playlist: undefined,
    clipStartPly: startPly,
    clipEndPly: endPly,
    introDurationSec: 0,
    outroDurationSec: 0,
    viralHookEnabled: false,
    youtubeEndScreenEnabled: false,
    puzzleMode: false,
    moveDurationSec: Math.min(0.85, Math.max(0.45, settings.moveDurationSec)),
    animationSpeed: Math.max(1.0, settings.animationSpeed),
  };

  const fullDims = getOutputDimensions(settings.resolution, settings.aspectRatio);
  const maxDim = options.maxDimension ?? 480;
  const scale = Math.min(1, maxDim / Math.max(fullDims.width, fullDims.height));
  const width = Math.max(160, Math.round((fullDims.width * scale) / 2) * 2);
  const height = Math.max(160, Math.round((fullDims.height * scale) / 2) * 2);

  const fps = Math.max(6, Math.min(18, options.fps ?? 11));
  const timeline = computeTimeline(game, gifSettings);
  const durationSec = Math.min(14, Math.max(1.2, timeline.totalDuration));
  const frameCount = Math.max(4, Math.ceil(durationSec * fps));
  const delayMs = Math.round(1000 / fps);

  const assets = await preloadVideoAssets(gifSettings);
  if (options.signal?.aborted) throw new Error('GIF export cancelled');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable for GIF encoding');

  const gif = GIFEncoder();
  let sharedPalette: number[][] | null = null;

  for (let i = 0; i < frameCount; i++) {
    if (options.signal?.aborted) throw new Error('GIF export cancelled');
    const tSec = Math.min(durationSec - 0.01, (i / frameCount) * durationSec);
    renderVideoFrame(ctx, width, height, tSec, game, gifSettings, assets);

    const imgData = ctx.getImageData(0, 0, width, height);
    if (!sharedPalette || i % 6 === 0) {
      sharedPalette = quantize(imgData.data, 192);
    }
    const index = applyPalette(imgData.data, sharedPalette);
    gif.writeFrame(index, width, height, {
      palette: sharedPalette,
      delay: delayMs,
      repeat: 0,
    });

    options.onProgress?.(Math.min(99, Math.round(((i + 1) / frameCount) * 100)));
    if (i % 3 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  gif.finish();
  const rawBytes = new Uint8Array(gif.bytesView());
  const blob = new Blob([rawBytes], { type: 'image/gif' });
  options.onProgress?.(100);

  return {
    blob,
    startPly,
    endPly,
    width,
    height,
    frameCount,
    durationSec,
  };
}
