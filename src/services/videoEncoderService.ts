import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { getOutputDimensions } from '../data/themesAndTemplates';
import type { EncoderPreference, ParsedGame, RenderProgress, VideoSettings } from '../types/chess';
import { audioBufferToWavArrayBuffer, renderGameAudioBuffer } from './audioMixerService';
import {
  computeTimeline,
  preloadVideoAssets,
  renderVideoFrame,
  type LoadedVideoAssets,
} from './videoFrameRenderer';

export interface RenderResult {
  mp4Blob: Blob;
  durationSec: number;
  width: number;
  height: number;
  encoderUsed: 'webcodecs' | 'ffmpeg';
  thumbnailDataUrl: string;
}

async function canUseWebCodecs(width: number, height: number, fps: number): Promise<boolean> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    return false;
  }
  try {
    const vSupport = await VideoEncoder.isConfigSupported({
      codec: 'avc1.420028',
      width,
      height,
      bitrate: width >= 1920 ? 5_000_000 : 2_800_000,
      framerate: fps,
    });
    const aSupport = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate: 44100,
      numberOfChannels: 2,
      bitrate: 128_000,
    });
    return Boolean(vSupport.supported && aSupport.supported);
  } catch {
    return false;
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
    encoder: 'webcodecs' | 'ffmpeg',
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

  let useWebCodecs = false;
  if (encoderPreference === 'webcodecs') {
    useWebCodecs = await canUseWebCodecs(width, height, fps);
  } else if (encoderPreference === 'auto') {
    useWebCodecs = await canUseWebCodecs(width, height, fps);
  }

  const chosenEncoder: 'webcodecs' | 'ffmpeg' = useWebCodecs ? 'webcodecs' : 'ffmpeg';

  report('preparing', 0, chosenEncoder, 'Loading studio assets, logos & avatars...', 2);
  const assets = await preloadVideoAssets(settings);
  if (signal?.aborted) throw new Error('Render cancelled');

  report('audio', 0, chosenEncoder, 'Synthesizing music, voiceover & chess audio...', 6);
  const audioBuffer = await renderGameAudioBuffer(game, settings);
  if (signal?.aborted) throw new Error('Render cancelled');

  // Create offscreen rendering canvas
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not initialize 2D rendering context');

  // Capture representative mid-game thumbnail
  const thumbCanvas = document.createElement('canvas');
  const thumbW = 480;
  const thumbH = Math.round((height / width) * thumbW);
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext('2d');
  const midTime = Math.min(
    timeline.totalDuration - 0.1,
    timeline.introEnd + Math.max(0, (timeline.movesEnd - timeline.introEnd) * 0.55)
  );
  renderVideoFrame(ctx, width, height, midTime, game, settings, assets);
  if (thumbCtx) {
    thumbCtx.drawImage(canvas, 0, 0, thumbW, thumbH);
  }
  const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.85);

  if (useWebCodecs) {
    try {
      const mp4Blob = await encodeWithWebCodecs(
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
          const pct = 10 + Math.round((frame / totalFrames) * 85);
          report('frames', frame, 'webcodecs', `Rendering & encoding frame ${frame} / ${totalFrames}`, pct);
        },
        signal
      );

      report('done', totalFrames, 'webcodecs', 'MP4 ready for preview & download', 100);
      return {
        mp4Blob,
        durationSec: timeline.totalDuration,
        width,
        height,
        encoderUsed: 'webcodecs',
        thumbnailDataUrl,
      };
    } catch (err) {
      if (signal?.aborted || encoderPreference === 'webcodecs') {
        throw err;
      }
      // Fallback transparently to server FFmpeg pipeline if WebCodecs fails at runtime
    }
  }

  // Server FFmpeg H.264 + AAC Pipeline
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
    durationSec: timeline.totalDuration,
    width,
    height,
    encoderUsed: 'ffmpeg',
    thumbnailDataUrl,
  };
}

async function encodeWithWebCodecs(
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
  signal?: AbortSignal
): Promise<Blob> {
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
      encodeError = err;
    },
  });

  const qualityMult =
    settings.exportQuality === 'high' ? 1.55 : settings.exportQuality === 'fast' ? 0.72 : 1;
  videoEncoder.configure({
    codec: 'avc1.420028',
    width,
    height,
    bitrate: Math.round((width >= 1920 ? 5_000_000 : 2_800_000) * qualityMult),
    framerate: fps,
  });

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeError = err;
    },
  });

  audioEncoder.configure({
    codec: 'mp4a.40.2',
    sampleRate: audioBuffer.sampleRate,
    numberOfChannels: 2,
    bitrate: 128_000,
  });

  // Feed audio in 1024-sample f32-planar chunks
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
  const chunkSize = 1024;
  for (let offset = 0; offset < audioBuffer.length; offset += chunkSize) {
    if (signal?.aborted) throw new Error('Render cancelled');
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
  }

  const frameDurationUs = Math.round(1_000_000 / fps);

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    if (signal?.aborted) {
      videoEncoder.close();
      audioEncoder.close();
      throw new Error('Render cancelled');
    }
    if (encodeError) throw encodeError;

    const timeSec = frameIdx / fps;
    renderVideoFrame(ctx, width, height, timeSec, game, settings, assets);

    const vf = new VideoFrame(canvas, {
      timestamp: frameIdx * frameDurationUs,
      duration: frameDurationUs,
    });

    while (videoEncoder.encodeQueueSize > 8) {
      await new Promise((r) => setTimeout(r, 4));
    }

    videoEncoder.encode(vf, { keyFrame: frameIdx % (fps * 2) === 0 });
    vf.close();

    if (frameIdx % 4 === 0 || frameIdx === totalFrames - 1) {
      onFrame(frameIdx + 1);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  await audioEncoder.flush();
  videoEncoder.close();
  audioEncoder.close();
  if (encodeError) throw encodeError;

  muxer.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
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
    await new Promise((r) => setTimeout(r, 350 * attempt));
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
  const startRes = await fetchWithRetry('/api/video/session/start', {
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
    const audioRes = await fetchWithRetry(`/api/video/session/${sessionId}/audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: wavBuf,
      signal,
    });
    if (!audioRes.ok) {
      throw new Error(`Failed to upload mixed audio track (${audioRes.status}).`);
    }

    // Render and batch-upload JPEG frames (up to 12 frames / ~1.5MB per POST) with retries
    const jpegQuality =
      settings.exportQuality === 'fast' ? 0.78 : settings.exportQuality === 'high' ? 0.94 : 0.88;
    const MAX_BATCH_FRAMES = 12;
    const MAX_BATCH_BYTES = 1_500_000;
    const inflight = new Set<Promise<void>>();
    let uploadedCount = 0;

    let batchStart = 0;
    let batchBuffers: Uint8Array[] = [];
    let batchBytes = 0;

    const flushBatch = async (startIdx: number, framesToSend: Uint8Array[]) => {
      if (framesToSend.length === 0) return;
      const payload = packFrameBatch(startIdx, framesToSend);
      const task = fetchWithRetry(`/api/video/session/${sessionId}/frames`, {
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

      if (i % 6 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (batchBuffers.length > 0) {
      await flushBatch(batchStart, batchBuffers);
    }

    await Promise.all(inflight);

    onEncodingStart();
    const encodeRes = await fetchWithRetry(`/api/video/session/${sessionId}/encode`, {
      method: 'POST',
      signal,
    });
    if (!encodeRes.ok) {
      const errJson = (await encodeRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(errJson.error || `FFmpeg encoding failed (${encodeRes.status}).`);
    }

    return await encodeRes.blob();
  } catch (err) {
    fetch(`/api/video/session/${sessionId}`, { method: 'DELETE' }).catch(() => {});
    throw err;
  }
}
