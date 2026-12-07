import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { getOutputDimensions } from '../data/themesAndTemplates';
import type { EncoderPreference, ParsedGame, RenderProgress, VideoSettings } from '../types/chess';
import { canReachBackendApi, isNativeAndroid, resolveApiUrl } from './androidNativeService';
import { audioBufferToWavArrayBuffer, renderGameAudioBuffer } from './audioMixerService';
import {
  computeTimeline,
  preloadVideoAssets,
  renderVideoFrame,
  type LoadedVideoAssets,
} from './videoFrameRenderer';

export type EncoderUsed = 'webcodecs' | 'mediarecorder' | 'ffmpeg';

export interface RenderResult {
  mp4Blob: Blob;
  mimeType: string;
  fileExtension: 'mp4' | 'webm';
  durationSec: number;
  width: number;
  height: number;
  encoderUsed: EncoderUsed;
  thumbnailDataUrl: string;
}

interface NegotiatedWebCodecsConfig {
  videoConfig: VideoEncoderConfig;
  audioConfig: AudioEncoderConfig;
}

function yieldToUi(ms = 0): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireScreenWakeLock(): Promise<{ release: () => Promise<void> } | null> {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock?.request) {
      return await nav.wakeLock.request('screen');
    }
  } catch {
    // Wake lock not supported or rejected in current context
  }
  return null;
}

export interface VideoRenderEstimate {
  durationSec: number;
  totalFrames: number;
  estimatedSizeMb: number;
  estimatedPeakRamMb: number;
  riskLevel: 'low' | 'medium' | 'high';
  warningsAr: string[];
  warningsEn: string[];
}

export function estimateVideoRenderMetrics(
  game: ParsedGame,
  settings: VideoSettings
): VideoRenderEstimate {
  const { width, height } = getOutputDimensions(settings.resolution, settings.aspectRatio);
  const timeline = computeTimeline(game, settings);
  const fps = Math.max(24, settings.fps || 30);
  const durationSec = Math.max(0.5, timeline.totalDuration);
  const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
  const targetVideoBps = computeTargetVideoBitrate(width, settings.exportQuality);
  const totalBps = targetVideoBps + 128_000;
  const estimatedSizeMb = Number(((totalBps * durationSec) / 8 / (1024 * 1024)).toFixed(1));

  // Audio PCM stereo float buffer (~44.1kHz * 2ch * 4B/sample) + frame pixel buffer + compressed muxer buffer
  const audioBufferMb = (durationSec * 44100 * 8) / (1024 * 1024);
  const frameBufferMb = (width * height * 4 * (isNativeAndroid() ? 4 : 7)) / (1024 * 1024);
  const estimatedPeakRamMb = Math.round(45 + audioBufferMb * 1.45 + frameBufferMb + estimatedSizeMb * 1.25);

  const warningsAr: string[] = [];
  const warningsEn: string[] = [];
  let riskLevel: 'low' | 'medium' | 'high' = 'low';

  const onAndroid = isNativeAndroid();
  if ((onAndroid && (durationSec > 240 || estimatedPeakRamMb > 250)) || durationSec > 600 || estimatedPeakRamMb > 650) {
    riskLevel = 'high';
    warningsAr.push(
      'المدة أو الذاكرة المقدرة مرتفعة لهذا التصدير. لتجنب التوقف على الهاتف، فعّل 720p + تسريع الافتتاح أو قسّم البطولة لطابور منفصل.'
    );
    warningsEn.push(
      'Long duration or high peak RAM detected. Switch to 720p + Fast Opening or split into Batch Queue for smooth mobile export.'
    );
  } else if ((onAndroid && (durationSec > 140 || estimatedPeakRamMb > 165)) || durationSec > 340 || estimatedPeakRamMb > 400) {
    riskLevel = 'medium';
    warningsAr.push('فيديو متوسط-طويل: يُفضّل إبقاء الشاشة مفتوحة وعدم تبديل التطبيقات أثناء التصدير.');
    warningsEn.push('Medium-long export: keep the app open in foreground while rendering.');
  }

  return {
    durationSec,
    totalFrames,
    estimatedSizeMb,
    estimatedPeakRamMb,
    riskLevel,
    warningsAr,
    warningsEn,
  };
}

function computeTargetVideoBitrate(width: number, quality?: 'fast' | 'standard' | 'high'): number {
  const base = width >= 1920 ? 4_600_000 : isNativeAndroid() ? 2_200_000 : 2_800_000;
  const mult = quality === 'high' ? 1.5 : quality === 'fast' ? 0.72 : 1;
  return Math.round(base * mult);
}

async function negotiateWebCodecsConfigs(
  width: number,
  height: number,
  fps: number,
  sampleRate: number,
  bitrate: number
): Promise<NegotiatedWebCodecsConfig[]> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    return [];
  }

  // Test AudioEncoder once for AAC support at actual sampleRate
  let audioConfig: AudioEncoderConfig | null = null;
  const audioCandidates: AudioEncoderConfig[] = [
    {
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels: 2,
      bitrate: 128_000,
    },
    {
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128_000,
    },
  ];
  for (const cand of audioCandidates) {
    try {
      const aSup = await AudioEncoder.isConfigSupported(cand);
      if (aSup.supported) {
        audioConfig = cand;
        break;
      }
    } catch {
      // try next audio config
    }
  }
  if (!audioConfig) return [];

  const codecProfiles = ['avc1.42001f', 'avc1.42E01F', 'avc1.420028', 'avc1.4d002a', 'avc1.640028'];
  const accelModes: HardwareAcceleration[] = isNativeAndroid()
    ? ['no-preference', 'prefer-software', 'prefer-hardware']
    : ['no-preference', 'prefer-hardware', 'prefer-software'];

  const results: NegotiatedWebCodecsConfig[] = [];
  const seenKeys = new Set<string>();

  for (const accel of accelModes) {
    for (const codec of codecProfiles) {
      const vCfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration: accel,
        latencyMode: 'quality',
      };
      try {
        const support = await VideoEncoder.isConfigSupported(vCfg);
        if (support.supported) {
          const finalCfg = support.config || vCfg;
          const dedupKey = `${finalCfg.codec}_${finalCfg.hardwareAcceleration || accel}`;
          if (!seenKeys.has(dedupKey)) {
            seenKeys.add(dedupKey);
            results.push({ videoConfig: finalCfg, audioConfig });
            break; // One working profile per acceleration tier is sufficient
          }
        }
      } catch {
        // Fallback try without optional latencyMode
        try {
          const minimalCfg: VideoEncoderConfig = {
            codec,
            width,
            height,
            bitrate,
            framerate: fps,
            hardwareAcceleration: accel,
          };
          const support = await VideoEncoder.isConfigSupported(minimalCfg);
          if (support.supported) {
            const finalCfg = support.config || minimalCfg;
            const dedupKey = `${finalCfg.codec}_${finalCfg.hardwareAcceleration || accel}`;
            if (!seenKeys.has(dedupKey)) {
              seenKeys.add(dedupKey);
              results.push({ videoConfig: finalCfg, audioConfig });
              break;
            }
          }
        } catch {
          // ignore unsupported config
        }
      }
    }
  }

  return results;
}

function pickSupportedMediaRecorderMime(): { mimeType: string; fileExtension: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates: Array<{ mime: string; ext: 'mp4' | 'webm' }> = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mime: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=h264,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const item of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(item.mime)) {
        return { mimeType: item.mime, fileExtension: item.ext };
      }
    } catch {
      // continue checking
    }
  }
  return { mimeType: 'video/webm', fileExtension: 'webm' };
}

function resampleAudioBufferIfNeeded(
  audioBuffer: AudioBuffer,
  targetSampleRate: number
): AudioBuffer | Promise<AudioBuffer> {
  if (audioBuffer.sampleRate === targetSampleRate) return audioBuffer;
  const targetLen = Math.max(1, Math.ceil(audioBuffer.duration * targetSampleRate));
  const offline = new OfflineAudioContext(2, targetLen, targetSampleRate);
  const src = offline.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

function captureThumbnailDataUrl(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  midTime: number,
  game: ParsedGame,
  settings: VideoSettings,
  assets: LoadedVideoAssets
): string {
  try {
    const thumbCanvas = document.createElement('canvas');
    const thumbW = 480;
    const thumbH = Math.round((height / width) * thumbW);
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const thumbCtx = thumbCanvas.getContext('2d');
    renderVideoFrame(ctx, width, height, midTime, game, settings, assets);
    if (thumbCtx) {
      thumbCtx.drawImage(canvas, 0, 0, thumbW, thumbH);
    }
    return thumbCanvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return '';
  }
}

export async function generateChessVideoMp4(
  game: ParsedGame,
  settings: VideoSettings,
  encoderPreference: EncoderPreference,
  onProgress: (p: RenderProgress) => void,
  signal?: AbortSignal
): Promise<RenderResult> {
  const startTime = performance.now();
  const { width, height } = getOutputDimensions(settings.resolution, settings.aspectRatio);
  const timeline = computeTimeline(game, settings);
  const fps = settings.fps;
  const totalFrames = Math.max(1, Math.ceil(timeline.totalDuration * fps));

  const report = (
    stage: RenderProgress['stage'],
    currentFrame: number,
    encoder: EncoderUsed,
    message: string,
    overridePercent?: number
  ) => {
    const elapsedSec = (performance.now() - startTime) / 1000;
    const rawPct = overridePercent ?? Math.round((currentFrame / totalFrames) * 100);
    const percent = Math.max(0, Math.min(100, rawPct));
    const rate = currentFrame > 2 ? currentFrame / elapsedSec : 0;
    const etaSec = rate > 0 ? Math.max(0, (totalFrames - currentFrame) / rate) : 0;
    onProgress({
      stage,
      percent,
      currentFrame,
      totalFrames,
      elapsedSec,
      etaSec,
      encoder,
      message,
    });
  };

  const initialEncoder: EncoderUsed =
    encoderPreference === 'ffmpeg'
      ? 'ffmpeg'
      : encoderPreference === 'mediarecorder'
      ? 'mediarecorder'
      : 'webcodecs';

  const wakeLock = await acquireScreenWakeLock();

  try {
    report('preparing', 0, initialEncoder, 'Loading studio assets, logos & avatars...', 2);
    const assets = await preloadVideoAssets(settings);
    if (signal?.aborted) throw new Error('Render cancelled');

    report('audio', 0, initialEncoder, 'Synthesizing music, voiceover & chess audio...', 6);
    const audioBuffer = await renderGameAudioBuffer(game, settings);
    if (signal?.aborted) throw new Error('Render cancelled');

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D rendering context');

    const midTime = Math.min(
      timeline.totalDuration - 0.1,
      timeline.introEnd + Math.max(0, (timeline.movesEnd - timeline.introEnd) * 0.55)
    );
    const thumbnailDataUrl = captureThumbnailDataUrl(
      canvas,
      ctx,
      width,
      height,
      midTime,
      game,
      settings,
      assets
    );

    const targetBitrate = computeTargetVideoBitrate(width, settings.exportQuality);
    const errors: string[] = [];

    // Direct Offline MediaRecorder mode if explicitly selected
    if (encoderPreference === 'mediarecorder') {
      const recRes = await encodeWithMediaRecorder(
        canvas,
        ctx,
        width,
        height,
        fps,
        totalFrames,
        timeline.totalDuration,
        targetBitrate,
        audioBuffer,
        game,
        settings,
        assets,
        (frame) => {
          const pct = 10 + Math.round((frame / totalFrames) * 85);
          report(
            'frames',
            frame,
            'mediarecorder',
            `Recording hardware stream ${frame} / ${totalFrames}`,
            pct
          );
        },
        () => {
          report('encoding', totalFrames, 'mediarecorder', 'Finalizing video container...', 96);
        },
        signal
      );

      report('done', totalFrames, 'mediarecorder', 'Video ready for preview & save', 100);
      return {
        mp4Blob: recRes.blob,
        mimeType: recRes.mimeType,
        fileExtension: recRes.fileExtension,
        durationSec: timeline.totalDuration,
        width,
        height,
        encoderUsed: 'mediarecorder',
        thumbnailDataUrl,
      };
    }

    // Tier 1: Hardened WebCodecs (tries negotiated hardware & software H.264 profiles)
    if (encoderPreference === 'auto' || encoderPreference === 'webcodecs') {
      const configs = await negotiateWebCodecsConfigs(
        width,
        height,
        fps,
        audioBuffer.sampleRate,
        targetBitrate
      );

      for (let i = 0; i < configs.length; i++) {
        if (signal?.aborted) throw new Error('Render cancelled');
        const cfg = configs[i];
        try {
          const mp4Blob = await encodeWithWebCodecs(
            canvas,
            ctx,
            width,
            height,
            fps,
            totalFrames,
            audioBuffer,
            cfg,
            game,
            settings,
            assets,
            (frame) => {
              const pct = 10 + Math.round((frame / totalFrames) * 85);
              report(
                'frames',
                frame,
                'webcodecs',
                `Rendering & encoding frame ${frame} / ${totalFrames}`,
                pct
              );
            },
            signal
          );

          report('done', totalFrames, 'webcodecs', 'MP4 ready for preview & download', 100);
          return {
            mp4Blob,
            mimeType: 'video/mp4',
            fileExtension: 'mp4',
            durationSec: timeline.totalDuration,
            width,
            height,
            encoderUsed: 'webcodecs',
            thumbnailDataUrl,
          };
        } catch (err) {
          if (signal?.aborted) throw err;
          errors.push(`WebCodecs(${cfg.videoConfig.hardwareAcceleration || 'auto'}): ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      if (encoderPreference === 'webcodecs') {
        throw new Error(
          errors[errors.length - 1] ||
            'WebCodecs H.264 encoder is unavailable on this device. Switch Encoder to Auto or Safe Stream in Settings.'
        );
      }
    }

    // Tier 2: Offline Hardware MediaRecorder (default fallback on Android APK when no server FFmpeg exists)
    const shouldTryFfmpegBeforeRecorder =
      encoderPreference === 'ffmpeg' || (canReachBackendApi() && !isNativeAndroid());

    if (shouldTryFfmpegBeforeRecorder && canReachBackendApi()) {
      try {
        const mp4Blob = await encodeWithServerFfmpeg(
          canvas,
          ctx,
          width,
          height,
          fps,
          totalFrames,
          audioBuffer,
          game,
          settings,
          assets,
          (frame) => {
            const pct = 10 + Math.round((frame / totalFrames) * 74);
            report('frames', frame, 'ffmpeg', `Rendering frame ${frame} / ${totalFrames}`, pct);
          },
          () => {
            report('encoding', totalFrames, 'ffmpeg', 'Encoding H.264 + AAC MP4 via FFmpeg...', 88);
          },
          signal
        );

        report('done', totalFrames, 'ffmpeg', 'MP4 ready for preview & download', 100);
        return {
          mp4Blob,
          mimeType: 'video/mp4',
          fileExtension: 'mp4',
          durationSec: timeline.totalDuration,
          width,
          height,
          encoderUsed: 'ffmpeg',
          thumbnailDataUrl,
        };
      } catch (err) {
        if (signal?.aborted || encoderPreference === 'ffmpeg') throw err;
        errors.push(`FFmpeg: ${err instanceof Error ? err.message : String(err)}`);
      }
    } else if (encoderPreference === 'ffmpeg' && !canReachBackendApi()) {
      throw new Error('Server FFmpeg requires an online backend URL. Switch Encoder to Auto or Safe Stream.');
    }

    // Offline MediaRecorder Hardware Capture (works 100% offline on Android WebView & Desktop browsers)
    try {
      const recRes = await encodeWithMediaRecorder(
        canvas,
        ctx,
        width,
        height,
        fps,
        totalFrames,
        timeline.totalDuration,
        targetBitrate,
        audioBuffer,
        game,
        settings,
        assets,
        (frame) => {
          const pct = 10 + Math.round((frame / totalFrames) * 85);
          report(
            'frames',
            frame,
            'mediarecorder',
            `Recording safe video stream ${frame} / ${totalFrames}`,
            pct
          );
        },
        () => {
          report('encoding', totalFrames, 'mediarecorder', 'Finalizing video file...', 96);
        },
        signal
      );

      report('done', totalFrames, 'mediarecorder', 'Video ready for preview & save', 100);
      return {
        mp4Blob: recRes.blob,
        mimeType: recRes.mimeType,
        fileExtension: recRes.fileExtension,
        durationSec: timeline.totalDuration,
        width,
        height,
        encoderUsed: 'mediarecorder',
        thumbnailDataUrl,
      };
    } catch (err) {
      if (signal?.aborted) throw err;
      errors.push(`MediaRecorder: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Final fallback: Server FFmpeg on native Android if VITE_API_BASE_URL is reachable
    if (canReachBackendApi()) {
      const mp4Blob = await encodeWithServerFfmpeg(
        canvas,
        ctx,
        width,
        height,
        fps,
        totalFrames,
        audioBuffer,
        game,
        settings,
        assets,
        (frame) => {
          const pct = 10 + Math.round((frame / totalFrames) * 74);
          report('frames', frame, 'ffmpeg', `Rendering frame ${frame} / ${totalFrames}`, pct);
        },
        () => {
          report('encoding', totalFrames, 'ffmpeg', 'Encoding H.264 + AAC MP4 via FFmpeg...', 88);
        },
        signal
      );

      report('done', totalFrames, 'ffmpeg', 'MP4 ready for preview & download', 100);
      return {
        mp4Blob,
        mimeType: 'video/mp4',
        fileExtension: 'mp4',
        durationSec: timeline.totalDuration,
        width,
        height,
        encoderUsed: 'ffmpeg',
        thumbnailDataUrl,
      };
    }

    throw new Error(errors.join(' | ') || 'No supported video encoder available on this device.');
  } finally {
    await wakeLock?.release().catch(() => {});
  }
}

async function waitForEncoderQueueDrain(
  encoder: { encodeQueueSize: number; state: string },
  maxQueue: number,
  getError: () => Error | null,
  signal?: AbortSignal,
  stallTimeoutMs = 8500
): Promise<void> {
  if (encoder.encodeQueueSize <= maxQueue) return;

  let lastQueueSize = encoder.encodeQueueSize;
  let lastProgressAt = performance.now();

  while (encoder.encodeQueueSize > maxQueue) {
    if (signal?.aborted) throw new Error('Render cancelled');
    const err = getError();
    if (err) throw err;
    if (encoder.state === 'closed') {
      throw new Error('Hardware video encoder closed unexpectedly');
    }

    if (encoder.encodeQueueSize < lastQueueSize) {
      lastQueueSize = encoder.encodeQueueSize;
      lastProgressAt = performance.now();
    } else if (performance.now() - lastProgressAt > stallTimeoutMs) {
      throw new Error('Video encoder stalled waiting for frame output');
    }

    await yieldToUi(8);
  }
}

async function flushWithTimeout(
  flushPromise: Promise<void>,
  timeoutMs: number,
  label: string,
  signal?: AbortSignal
): Promise<void> {
  let timer = 0;
  let abortListener: (() => void) | null = null;
  try {
    await Promise.race([
      flushPromise,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(`${label} flush timed out`)), timeoutMs);
        if (signal) {
          if (signal.aborted) {
            reject(new Error('Render cancelled'));
            return;
          }
          abortListener = () => reject(new Error('Render cancelled'));
          signal.addEventListener('abort', abortListener, { once: true });
        }
      }),
    ]);
  } finally {
    if (timer) window.clearTimeout(timer);
    if (signal && abortListener) {
      signal.removeEventListener('abort', abortListener);
    }
  }
}

async function encodeWithWebCodecs(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fps: number,
  totalFrames: number,
  rawAudioBuffer: AudioBuffer,
  config: NegotiatedWebCodecsConfig,
  game: ParsedGame,
  settings: VideoSettings,
  assets: LoadedVideoAssets,
  onFrame: (frame: number) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const targetSampleRate = config.audioConfig.sampleRate || rawAudioBuffer.sampleRate;
  const audioBuffer = await resampleAudioBufferIfNeeded(rawAudioBuffer, targetSampleRate);
  if (signal?.aborted) throw new Error('Render cancelled');

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    audio: {
      codec: 'aac',
      numberOfChannels: 2,
      sampleRate: audioBuffer.sampleRate,
    },
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  try {
    videoEncoder.configure(config.videoConfig);
    audioEncoder.configure(config.audioConfig);

    // Feed audio in bounded 1024-sample f32-planar chunks with backpressure & UI yield
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
    const chunkSize = 1024;
    let audioChunkIdx = 0;

    for (let offset = 0; offset < audioBuffer.length; offset += chunkSize) {
      if (signal?.aborted) throw new Error('Render cancelled');
      if (encodeError) throw encodeError;

      await waitForEncoderQueueDrain(audioEncoder, 8, () => encodeError, signal, 8000);

      const frames = Math.min(chunkSize, audioBuffer.length - offset);
      const planar = new Float32Array(frames * 2);
      planar.set(ch0.subarray(offset, offset + frames), 0);
      planar.set(ch1.subarray(offset, offset + frames), frames);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: audioBuffer.sampleRate,
        numberOfFrames: frames,
        numberOfChannels: 2,
        timestamp: Math.round((offset / audioBuffer.sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();

      audioChunkIdx++;
      if (audioChunkIdx % 24 === 0) {
        await yieldToUi(0);
      }
    }

    const frameDurationUs = Math.round(1_000_000 / fps);
    const maxVideoQueue = isNativeAndroid() ? 2 : 5;
    let lastYieldAt = performance.now();
    let lastProgressAt = performance.now();

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal?.aborted) throw new Error('Render cancelled');
      if (encodeError) throw encodeError;

      const timeSec = frameIdx / fps;
      renderVideoFrame(ctx, width, height, timeSec, game, settings, assets);

      await waitForEncoderQueueDrain(videoEncoder, maxVideoQueue, () => encodeError, signal, 8500);

      if (signal?.aborted) throw new Error('Render cancelled');
      if (encodeError) throw encodeError;

      const vf = new VideoFrame(canvas, {
        timestamp: frameIdx * frameDurationUs,
        duration: frameDurationUs,
      });
      try {
        videoEncoder.encode(vf, { keyFrame: frameIdx % (fps * 2) === 0 });
      } finally {
        vf.close();
      }

      const now = performance.now();
      if (now - lastProgressAt >= 120 || frameIdx === totalFrames - 1) {
        onFrame(frameIdx + 1);
        lastProgressAt = now;
      }

      // Guarantee frequent main-thread breathing room + periodic GC slice on long tournament exports
      if (frameIdx > 0 && frameIdx % 60 === 0) {
        await yieldToUi(1);
        lastYieldAt = performance.now();
      } else if (now - lastYieldAt >= 14 || frameIdx % 2 === 1) {
        await yieldToUi(0);
        lastYieldAt = performance.now();
      }
    }

    await flushWithTimeout(videoEncoder.flush(), 14000, 'Video encoder', signal);
    await flushWithTimeout(audioEncoder.flush(), 10000, 'Audio encoder', signal);
    if (encodeError) throw encodeError;

    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore close errors
    }
    try {
      if (audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore close errors
    }
  }
}

async function encodeWithMediaRecorder(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fps: number,
  totalFrames: number,
  totalDurationSec: number,
  videoBitsPerSecond: number,
  audioBuffer: AudioBuffer,
  game: ParsedGame,
  settings: VideoSettings,
  assets: LoadedVideoAssets,
  onFrame: (frame: number) => void,
  onFinalizing: () => void,
  signal?: AbortSignal
): Promise<{ blob: Blob; mimeType: string; fileExtension: 'mp4' | 'webm' }> {
  const mimeChoice = pickSupportedMediaRecorderMime();
  if (!mimeChoice) {
    throw new Error('MediaRecorder is unavailable on this browser/device.');
  }

  if (typeof canvas.captureStream !== 'function') {
    throw new Error('Canvas stream capture is unsupported on this WebView.');
  }

  const canvasStream = canvas.captureStream(fps);
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  if (Ctx) {
    try {
      audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = audioBuffer;
      audioSource.connect(dest);
      const aTracks = dest.stream.getAudioTracks();
      if (aTracks.length > 0) {
        combinedTracks.push(...aTracks);
      }
    } catch {
      // Proceed with video-only stream if audio capture fails
    }
  }

  const combinedStream = new MediaStream(combinedTracks);
  const chunks: BlobPart[] = [];

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType: mimeChoice.mimeType,
      videoBitsPerSecond,
      audioBitsPerSecond: 128_000,
    });
  } catch {
    recorder = new MediaRecorder(combinedStream);
  }

  const actualMime = recorder.mimeType || mimeChoice.mimeType;
  const actualExt: 'mp4' | 'webm' = actualMime.toLowerCase().includes('mp4') ? 'mp4' : 'webm';

  // Pre-draw frame 0 cleanly before recording starts
  renderVideoFrame(ctx, width, height, 0, game, settings, assets);

  return new Promise<{ blob: Blob; mimeType: string; fileExtension: 'mp4' | 'webm' }>(
    (resolve, reject) => {
      let finished = false;
      let rafId = 0;
      let timerId = 0;

      const cleanup = () => {
        if (rafId) cancelAnimationFrame(rafId);
        if (timerId) window.clearTimeout(timerId);
        if (signal) signal.removeEventListener('abort', handleAbort);
        try {
          audioSource?.stop();
        } catch {
          // ignore
        }
        try {
          audioCtx?.close();
        } catch {
          // ignore
        }
        for (const tr of combinedTracks) {
          try {
            tr.stop();
          } catch {
            // ignore
          }
        }
      };

      const handleAbort = () => {
        if (finished) return;
        finished = true;
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        cleanup();
        reject(new Error('Render cancelled'));
      };

      if (signal) {
        if (signal.aborted) {
          cleanup();
          reject(new Error('Render cancelled'));
          return;
        }
        signal.addEventListener('abort', handleAbort, { once: true });
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onerror = (ev) => {
        if (finished) return;
        finished = true;
        cleanup();
        reject(
          new Error(
            (ev as unknown as { error?: { message?: string } })?.error?.message ||
              'MediaRecorder stream failed'
          )
        );
      };

      recorder.onstop = () => {
        if (finished) return;
        finished = true;
        cleanup();
        if (chunks.length === 0) {
          reject(new Error('Recorded video produced empty output.'));
          return;
        }
        resolve({
          blob: new Blob(chunks, { type: actualMime }),
          mimeType: actualMime,
          fileExtension: actualExt,
        });
      };

      recorder.start(250);
      const startAudioOffset = audioCtx ? audioCtx.currentTime : 0;
      if (audioSource && audioCtx) {
        try {
          audioSource.start(startAudioOffset + 0.02);
        } catch {
          // ignore
        }
      }

      const startMs = performance.now();
      const frameIntervalMs = 1000 / fps;
      let lastReportMs = startMs;

      const step = () => {
        if (finished || signal?.aborted) return;

        const elapsedSec = (performance.now() - startMs) / 1000;
        const clampedSec = Math.min(totalDurationSec, elapsedSec);
        renderVideoFrame(ctx, width, height, clampedSec, game, settings, assets);

        const now = performance.now();
        if (now - lastReportMs >= 140) {
          const estFrame = Math.min(totalFrames, Math.max(1, Math.round(clampedSec * fps)));
          onFrame(estFrame);
          lastReportMs = now;
        }

        if (elapsedSec >= totalDurationSec + 0.12) {
          onFrame(totalFrames);
          onFinalizing();
          try {
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          } catch (err) {
            if (!finished) {
              finished = true;
              cleanup();
              reject(err instanceof Error ? err : new Error('Failed to finalize recording'));
            }
          }
          return;
        }

        // Pair rAF with timeout fallback in case Android background throttles rAF
        timerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(step);
        }, Math.max(4, Math.floor(frameIntervalMs * 0.45)));
      };

      rafId = requestAnimationFrame(step);
    }
  );
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 4
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (init.signal?.aborted) {
      throw new Error('Render cancelled');
    }
    try {
      const res = await fetch(url, init);
      if (res.ok) return res;
      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      if (!retryable || attempt === maxAttempts) {
        return res;
      }
    } catch (err) {
      lastError = err;
      if (init.signal?.aborted || attempt === maxAttempts) {
        throw err;
      }
    }
    await yieldToUi(350 * attempt);
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}

function packFrameBatch(startIndex: number, buffers: Uint8Array[]): ArrayBuffer {
  let totalBytes = 8;
  for (const b of buffers) {
    totalBytes += 4 + b.byteLength;
  }
  const out = new ArrayBuffer(totalBytes);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);
  view.setUint32(0, startIndex, true);
  view.setUint32(4, buffers.length, true);
  let offset = 8;
  for (const b of buffers) {
    view.setUint32(offset, b.byteLength, true);
    offset += 4;
    bytes.set(b, offset);
    offset += b.byteLength;
  }
  return out;
}

async function encodeWithServerFfmpeg(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fps: number,
  totalFrames: number,
  audioBuffer: AudioBuffer,
  game: ParsedGame,
  settings: VideoSettings,
  assets: LoadedVideoAssets,
  onFrame: (frame: number) => void,
  onEncodingStart: () => void,
  signal?: AbortSignal
): Promise<Blob> {
  const startRes = await fetchWithRetry(resolveApiUrl('/api/video/session/start'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fps,
      width,
      height,
      quality: settings.exportQuality || 'standard',
    }),
    signal,
  });
  if (!startRes.ok) {
    throw new Error(`Could not start FFmpeg render session on server (${startRes.status}).`);
  }
  const { sessionId } = (await startRes.json()) as { sessionId: string };

  try {
    // Upload mixed WAV audio track
    const wavBuf = audioBufferToWavArrayBuffer(audioBuffer);
    const audioRes = await fetchWithRetry(resolveApiUrl(`/api/video/session/${sessionId}/audio`), {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: wavBuf,
      signal,
    });
    if (!audioRes.ok) {
      throw new Error(`Failed to upload mixed audio track (${audioRes.status}).`);
    }

    // Render and batch-upload JPEG frames with frequent UI yields
    const jpegQuality =
      settings.exportQuality === 'fast' ? 0.78 : settings.exportQuality === 'high' ? 0.94 : 0.88;
    const MAX_BATCH_FRAMES = 10;
    const MAX_BATCH_BYTES = 1_400_000;
    const inflight = new Set<Promise<void>>();
    let uploadedCount = 0;

    let batchStart = 0;
    let batchBuffers: Uint8Array[] = [];
    let batchBytes = 0;

    const flushBatch = async (startIdx: number, framesToSend: Uint8Array[]) => {
      if (framesToSend.length === 0) return;
      const payload = packFrameBatch(startIdx, framesToSend);
      const task = fetchWithRetry(resolveApiUrl(`/api/video/session/${sessionId}/frames`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: payload,
        signal,
      }).then(async (batchRes) => {
        if (!batchRes.ok) {
          const errJson = (await batchRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            errJson.error ||
              `Failed uploading frames ${startIdx}–${startIdx + framesToSend.length - 1} (HTTP ${batchRes.status})`
          );
        }
        uploadedCount += framesToSend.length;
        onFrame(Math.min(totalFrames, uploadedCount));
      });

      const tracked = task.finally(() => {
        inflight.delete(tracked);
      });
      inflight.add(tracked);

      if (inflight.size >= 2) {
        await Promise.race(inflight);
      }
    };

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) throw new Error('Render cancelled');
      const timeSec = i / fps;
      renderVideoFrame(ctx, width, height, timeSec, game, settings, assets);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Canvas frame export failed'))),
          'image/jpeg',
          jpegQuality
        );
      });
      const bytes = new Uint8Array(await blob.arrayBuffer());

      if (
        batchBuffers.length > 0 &&
        (batchBuffers.length >= MAX_BATCH_FRAMES || batchBytes + bytes.byteLength > MAX_BATCH_BYTES)
      ) {
        await flushBatch(batchStart, batchBuffers);
        batchStart = i;
        batchBuffers = [];
        batchBytes = 0;
      }

      batchBuffers.push(bytes);
      batchBytes += bytes.byteLength;

      if (i % 2 === 0) {
        await yieldToUi(0);
      }
    }

    if (batchBuffers.length > 0) {
      await flushBatch(batchStart, batchBuffers);
    }

    await Promise.all(inflight);

    onEncodingStart();
    const encodeRes = await fetchWithRetry(resolveApiUrl(`/api/video/session/${sessionId}/encode`), {
      method: 'POST',
      signal,
    });
    if (!encodeRes.ok) {
      const errJson = (await encodeRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(errJson.error || `FFmpeg encoding failed (${encodeRes.status}).`);
    }

    return await encodeRes.blob();
  } catch (err) {
    fetch(resolveApiUrl(`/api/video/session/${sessionId}`), { method: 'DELETE' }).catch(() => {});
    throw err;
  }
}
