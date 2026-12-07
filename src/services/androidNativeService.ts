import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { GeminiVoiceId } from '../types/chess';

export type HapticKind = 'tap' | 'move' | 'capture' | 'check' | 'success' | 'warning';

let globalHapticsEnabled = true;

export function setGlobalHapticsEnabled(enabled: boolean): void {
  globalHapticsEnabled = enabled;
}

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function initAndroidShell(): Promise<void> {
  if (!isNativePlatform()) return;

  document.documentElement.dataset.nativeApp = 'true';

  if (isNativeAndroid()) {
    try {
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.setBackgroundColor({ color: '#0B0D11' });
    } catch {
      // Ignore if status bar plugin is unavailable
    }
  }

  try {
    await SplashScreen.hide({ fadeOutDuration: 280 });
  } catch {
    // Ignore if splash screen plugin is unavailable
  }
}

export function registerAndroidBackButton(onBack: () => void): () => void {
  if (!isNativeAndroid()) return () => {};

  let handle: { remove: () => Promise<void> } | null = null;
  let disposed = false;

  CapApp.addListener('backButton', () => {
    onBack();
  })
    .then((listener) => {
      if (disposed) {
        listener.remove().catch(() => {});
      } else {
        handle = listener;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    handle?.remove().catch(() => {});
  };
}

export function exitNativeApp(): void {
  if (!isNativeAndroid()) return;
  CapApp.exitApp().catch(() => {});
}

export async function triggerHaptic(kind: HapticKind = 'tap', enabled?: boolean): Promise<void> {
  const allow = enabled ?? globalHapticsEnabled;
  if (!allow) return;

  if (isNativePlatform()) {
    try {
      switch (kind) {
        case 'tap':
          await Haptics.impact({ style: ImpactStyle.Light });
          break;
        case 'move':
          await Haptics.impact({ style: ImpactStyle.Light });
          break;
        case 'capture':
          await Haptics.impact({ style: ImpactStyle.Medium });
          break;
        case 'check':
          await Haptics.impact({ style: ImpactStyle.Heavy });
          break;
        case 'success':
          await Haptics.notification({ type: NotificationType.Success });
          break;
        case 'warning':
          await Haptics.notification({ type: NotificationType.Warning });
          break;
      }
      return;
    } catch {
      // Fallback to web vibration below
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const duration =
      kind === 'check' ? 28 : kind === 'capture' ? 18 : kind === 'success' ? [18, 36, 24] : 10;
    try {
      navigator.vibrate(duration);
    } catch {
      // Ignore blocked vibration
    }
  }
}

const RUNTIME_API_URL_KEY = 'silentmate_cloud_api_url';

function normalizeServerBaseUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getRuntimeApiBaseUrl(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return normalizeServerBaseUrl(window.localStorage.getItem(RUNTIME_API_URL_KEY));
    }
  } catch {
    // Ignore storage access errors
  }
  return '';
}

export function setRuntimeApiBaseUrl(url?: string): string {
  const normalized = normalizeServerBaseUrl(url);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (normalized) {
        window.localStorage.setItem(RUNTIME_API_URL_KEY, normalized);
      } else {
        window.localStorage.removeItem(RUNTIME_API_URL_KEY);
      }
    }
  } catch {
    // Ignore storage write errors
  }
  return normalized;
}

export function resolveApiBaseUrl(): string {
  const runtimeUrl = getRuntimeApiBaseUrl();
  if (runtimeUrl) return runtimeUrl;
  const configured = import.meta.env.VITE_API_BASE_URL;
  return normalizeServerBaseUrl(typeof configured === 'string' ? configured : '');
}

export function resolveApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = resolveApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}

export function canReachBackendApi(): boolean {
  return !isNativeAndroid() || Boolean(resolveApiBaseUrl());
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const subChunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += subChunkSize) {
    const slice = bytes.subarray(i, Math.min(i + subChunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\u0600-\u06FF._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || `silentmate_${Date.now()}`;
}

async function ensureNativeWriteDirectory(
  preferDocuments: boolean
): Promise<{ directory: Directory; prefixLabel: string }> {
  if (!preferDocuments) {
    return { directory: Directory.Cache, prefixLabel: 'Cache' };
  }

  try {
    const perms = await Filesystem.checkPermissions();
    if (perms.publicStorage !== 'granted') {
      await Filesystem.requestPermissions().catch(() => {});
    }
  } catch {
    // Android 11+ scoped storage may not require or expose runtime publicStorage permission
  }

  try {
    await Filesystem.mkdir({
      path: 'SilentMate',
      directory: Directory.Documents,
      recursive: true,
    });
    return { directory: Directory.Documents, prefixLabel: 'Documents/SilentMate' };
  } catch {
    try {
      await Filesystem.mkdir({
        path: 'SilentMate',
        directory: Directory.External,
        recursive: true,
      });
      return { directory: Directory.External, prefixLabel: 'Android/data/SilentMate' };
    } catch {
      return { directory: Directory.Data, prefixLabel: 'AppStorage/SilentMate' };
    }
  }
}

async function writeBlobInChunksNative(
  blob: Blob,
  relativePath: string,
  directory: Directory,
  onProgress?: (pct: number) => void
): Promise<string> {
  // Strictly divisible by 3 so every base64 chunk concatenates cleanly at byte boundaries without mid-stream '=' padding
  const CHUNK_SIZE = 384 * 1024;
  const totalBytes = blob.size;

  if (totalBytes === 0) {
    const res = await Filesystem.writeFile({
      path: relativePath,
      data: '',
      directory,
      recursive: true,
    });
    onProgress?.(100);
    return res.uri;
  }

  let fileUri = '';
  let offset = 0;
  let chunkIndex = 0;

  while (offset < totalBytes) {
    const end = Math.min(offset + CHUNK_SIZE, totalBytes);
    const sliceBuf = await blob.slice(offset, end).arrayBuffer();
    const b64Chunk = arrayBufferToBase64(sliceBuf);

    if (chunkIndex === 0) {
      const writeRes = await Filesystem.writeFile({
        path: relativePath,
        data: b64Chunk,
        directory,
        recursive: true,
      });
      fileUri = writeRes.uri;
    } else {
      await Filesystem.appendFile({
        path: relativePath,
        data: b64Chunk,
        directory,
      });
    }

    offset = end;
    chunkIndex++;
    onProgress?.(Math.min(100, Math.round((offset / totalBytes) * 100)));

    // Yield back to UI thread between native bridge writes to prevent ANRs on large MP4s
    if (offset < totalBytes) {
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }

  return fileUri;
}

export async function saveAndShareBlob(options: {
  blob: Blob;
  filename: string;
  mimeType: string;
  title?: string;
  text?: string;
  shareImmediately?: boolean;
  onProgress?: (percent: number) => void;
}): Promise<{ method: 'native-share' | 'native-saved' | 'web-share' | 'web-download'; path?: string }> {
  const safeName = sanitizeFileName(options.filename);

  if (isNativePlatform()) {
    const target = await ensureNativeWriteDirectory(!options.shareImmediately);
    const relativePath = options.shareImmediately ? safeName : `SilentMate/${safeName}`;
    const fileUri = await writeBlobInChunksNative(
      options.blob,
      relativePath,
      target.directory,
      options.onProgress
    );

    if (options.shareImmediately) {
      await Share.share({
        title: options.title || safeName,
        text: options.text || 'Created with SilentMate Chess Studio',
        url: fileUri,
        dialogTitle: options.title || safeName,
      });
      triggerHaptic('success').catch(() => {});
      return { method: 'native-share', path: fileUri };
    }

    triggerHaptic('success').catch(() => {});
    return { method: 'native-saved', path: `${target.prefixLabel}/${safeName}` };
  }

  if (options.shareImmediately) {
    try {
      const file = new File([options.blob], safeName, { type: options.mimeType });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: options.title || safeName,
          text: options.text || 'Created with SilentMate Chess Studio',
          files: [file],
        });
        return { method: 'web-share' };
      }
    } catch {
      // Fallback to browser download
    }
  }

  const url = URL.createObjectURL(options.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { method: 'web-download' };
}

export async function saveTextFileNative(options: {
  content: string;
  filename: string;
  title?: string;
  shareImmediately?: boolean;
}): Promise<{ method: 'native-share' | 'native-saved' | 'web-download'; path?: string }> {
  const safeName = sanitizeFileName(options.filename);

  if (isNativePlatform()) {
    const target = await ensureNativeWriteDirectory(!options.shareImmediately);
    const relativePath = options.shareImmediately ? safeName : `SilentMate/${safeName}`;

    const writeRes = await Filesystem.writeFile({
      path: relativePath,
      data: options.content,
      directory: target.directory,
      encoding: Encoding.UTF8,
      recursive: true,
    });

    if (options.shareImmediately) {
      await Share.share({
        title: options.title || safeName,
        url: writeRes.uri,
        dialogTitle: options.title || safeName,
      });
      triggerHaptic('success').catch(() => {});
      return { method: 'native-share', path: writeRes.uri };
    }

    triggerHaptic('success').catch(() => {});
    return { method: 'native-saved', path: `${target.prefixLabel}/${safeName}` };
  }

  const blob = new Blob([options.content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { method: 'web-download' };
}

interface SilentMateTtsPlugin {
  synthesize(options: { text: string; lang: 'en' | 'ar'; voiceName?: GeminiVoiceId }): Promise<{
    audioBase64: string;
    mimeType: string;
  }>;
}

const SilentMateTts = registerPlugin<SilentMateTtsPlugin>('SilentMateTts');

export async function testBackendHealth(overrideUrl?: string): Promise<{
  ok: boolean;
  ffmpeg: boolean;
  aiConfigured: boolean;
  keyCount: number;
  testedUrl: string;
  error?: string;
}> {
  const customBase = normalizeServerBaseUrl(overrideUrl);
  const base = customBase || resolveApiBaseUrl();
  const buildUrl = (path: string) => (base ? `${base}${path}` : path);

  if (isNativeAndroid() && !base) {
    return {
      ok: false,
      ffmpeg: false,
      aiConfigured: false,
      keyCount: 0,
      testedUrl: '',
      error: 'No Cloud Server URL configured yet.',
    };
  }

  try {
    const [healthRes, aiRes] = await Promise.all([
      fetch(buildUrl('/api/health'), { signal: AbortSignal.timeout(6000) }),
      fetch(buildUrl('/api/ai-status'), { signal: AbortSignal.timeout(6000) }).catch(() => null),
    ]);
    if (!healthRes.ok) {
      return {
        ok: false,
        ffmpeg: false,
        aiConfigured: false,
        keyCount: 0,
        testedUrl: base || (typeof window !== 'undefined' ? window.location.origin : ''),
        error: `HTTP ${healthRes.status}`,
      };
    }
    const healthJson = (await healthRes.json()) as { ok?: boolean; ffmpeg?: boolean };
    const aiJson = aiRes && aiRes.ok
      ? ((await aiRes.json()) as { configured?: boolean; keyCount?: number })
      : { configured: false, keyCount: 0 };

    return {
      ok: Boolean(healthJson.ok),
      ffmpeg: Boolean(healthJson.ffmpeg),
      aiConfigured: Boolean(aiJson.configured),
      keyCount: typeof aiJson.keyCount === 'number' ? aiJson.keyCount : 0,
      testedUrl: base || (typeof window !== 'undefined' ? window.location.origin : ''),
    };
  } catch (err) {
    return {
      ok: false,
      ffmpeg: false,
      aiConfigured: false,
      keyCount: 0,
      testedUrl: base || (typeof window !== 'undefined' ? window.location.origin : ''),
      error: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}

export async function fetchAiServerStatus(): Promise<{
  reachable: boolean;
  configured: boolean;
  keyCount: number;
}> {
  if (!canReachBackendApi()) {
    return { reachable: false, configured: false, keyCount: 0 };
  }
  try {
    const res = await fetch(resolveApiUrl('/api/ai-status'), {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return { reachable: false, configured: false, keyCount: 0 };
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return { reachable: false, configured: false, keyCount: 0 };
    }
    const data = (await res.json()) as { ok?: boolean; configured?: boolean; keyCount?: number };
    if (data.ok === false) {
      return { reachable: false, configured: false, keyCount: 0 };
    }
    return {
      reachable: true,
      configured: Boolean(data.configured),
      keyCount: typeof data.keyCount === 'number' ? data.keyCount : 0,
    };
  } catch {
    return { reachable: false, configured: false, keyCount: 0 };
  }
}

export async function synthesizeSpeechClip(
  text: string,
  lang: 'en' | 'ar',
  options?: {
    voiceName?: GeminiVoiceId;
    style?: string;
  }
): Promise<{ audioBase64: string; source: 'gemini-tts' | 'android-tts' }> {
  const voiceName: GeminiVoiceId = options?.voiceName || (lang === 'ar' ? 'Charon' : 'Fenrir');
  const style = options?.style;

  if (canReachBackendApi()) {
    const endpoint = resolveApiUrl('/api/tts');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang, voiceName, style }),
        signal: AbortSignal.timeout(25000),
      });
      const rawText = await res.text();
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      let data: { audioBase64?: string; error?: string } = {};
      const looksLikeStaticHost =
        res.status === 404 && !contentType.includes('application/json');

      if (looksLikeStaticHost || (!contentType.includes('application/json') && rawText.trim().startsWith('<'))) {
        if (isNativeAndroid()) {
          throw new Error('__USE_NATIVE_TTS__');
        }
        throw new Error(
          lang === 'ar'
            ? 'المتصفح يعمل بدون خادم حالياً. لتوليد صوت تلقائي بدون خادم استخدم تطبيق الأندرويد APK (يحتوي نطقاً صوتياً مدمجاً)، أو سجّل بصوتك من المايكروفون.'
            : 'Running without a backend server. Use the Android APK for built-in offline voice synthesis, connect a server URL in Settings, or record via microphone.'
        );
      }

      try {
        data = JSON.parse(rawText) as { audioBase64?: string; error?: string };
      } catch {
        throw new Error(
          lang === 'ar'
            ? 'تعذر قراءة استجابة خدمة الصوت من الخادم. تأكد من تشغيل الخادم وإعداد GEMINI_API_KEY.'
            : 'Voice service returned a non-JSON response. Please verify the server and GEMINI_API_KEY.'
        );
      }
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Gemini voice synthesis failed');
      }
      return { audioBase64: data.audioBase64, source: 'gemini-tts' };
    } catch (err) {
      if (!isNativeAndroid()) {
        if (err instanceof DOMException && err.name === 'TimeoutError') {
          throw new Error(
            lang === 'ar'
              ? 'انتهت مهلة الاتصال بخادم الصوت. يرجى إعادة المحاولة.'
              : 'Voice synthesis request timed out. Please try again.'
          );
        }
        throw err instanceof Error ? err : new Error('Gemini voice synthesis failed');
      }
    }
  }

  if (isNativeAndroid()) {
    const cleanSpeechText = text
      .replace(/[*_`#]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const nativeRes = await SilentMateTts.synthesize({
      text: cleanSpeechText || text,
      lang,
      voiceName,
    });
    if (nativeRes?.audioBase64) {
      return { audioBase64: nativeRes.audioBase64, source: 'android-tts' };
    }
    throw new Error(
      lang === 'ar'
        ? 'محرك تحويل النص إلى كلام غير متاح على هذا الجهاز.'
        : 'Android Text-to-Speech engine returned empty audio.'
    );
  }

  throw new Error(
    lang === 'ar'
      ? 'النطق التلقائي بدون خادم يعمل مدمجاً على تطبيق الأندرويد، أو عبر المايكروفون هنا.'
      : 'Offline device voice synthesis is built into the Android app; on static web, use mic/audio upload or connect a server.'
  );
}
