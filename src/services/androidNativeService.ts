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

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\u0600-\u06FF._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || `silentmate_${Date.now()}`;
}

export async function saveAndShareBlob(options: {
  blob: Blob;
  filename: string;
  mimeType: string;
  title?: string;
  text?: string;
  shareImmediately?: boolean;
}): Promise<{ method: 'native-share' | 'native-saved' | 'web-share' | 'web-download'; path?: string }> {
  const safeName = sanitizeFileName(options.filename);

  if (isNativePlatform()) {
    const base64Data = await blobToBase64(options.blob);
    const dir = options.shareImmediately ? Directory.Cache : Directory.Documents;
    const relativePath = options.shareImmediately ? safeName : `SilentMate/${safeName}`;

    if (!options.shareImmediately) {
      try {
        await Filesystem.mkdir({
          path: 'SilentMate',
          directory: Directory.Documents,
          recursive: true,
        });
      } catch {
        // Directory may already exist
      }
    }

    const writeRes = await Filesystem.writeFile({
      path: relativePath,
      data: base64Data,
      directory: dir,
      recursive: true,
    });

    if (options.shareImmediately) {
      await Share.share({
        title: options.title || safeName,
        text: options.text || 'Created with SilentMate Chess Studio',
        url: writeRes.uri,
        dialogTitle: options.title || safeName,
      });
      triggerHaptic('success').catch(() => {});
      return { method: 'native-share', path: writeRes.uri };
    }

    triggerHaptic('success').catch(() => {});
    return { method: 'native-saved', path: `Documents/SilentMate/${safeName}` };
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
    const dir = options.shareImmediately ? Directory.Cache : Directory.Documents;
    const relativePath = options.shareImmediately ? safeName : `SilentMate/${safeName}`;

    if (!options.shareImmediately) {
      try {
        await Filesystem.mkdir({
          path: 'SilentMate',
          directory: Directory.Documents,
          recursive: true,
        });
      } catch {
        // Directory may already exist
      }
    }

    const writeRes = await Filesystem.writeFile({
      path: relativePath,
      data: options.content,
      directory: dir,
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
    return { method: 'native-saved', path: `Documents/SilentMate/${safeName}` };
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

function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  return typeof configured === 'string' ? configured.trim().replace(/\/+$/, '') : '';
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
  const apiBase = resolveApiBaseUrl();

  if (!isNativeAndroid() || Boolean(apiBase)) {
    const endpoint = apiBase ? `${apiBase}/api/tts` : '/api/tts';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang, voiceName, style }),
      });
      const rawText = await res.text();
      let data: { audioBase64?: string; error?: string } = {};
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
        throw err instanceof Error ? err : new Error('Gemini voice synthesis failed');
      }
    }
  }

  if (isNativeAndroid()) {
    const nativeRes = await SilentMateTts.synthesize({ text, lang, voiceName });
    if (nativeRes?.audioBase64) {
      return { audioBase64: nativeRes.audioBase64, source: 'android-tts' };
    }
    throw new Error(
      lang === 'ar'
        ? 'محرك تحويل النص إلى كلام غير متاح على هذا الجهاز.'
        : 'Android Text-to-Speech engine returned empty audio.'
    );
  }

  throw new Error('Voice synthesis is unavailable.');
}
