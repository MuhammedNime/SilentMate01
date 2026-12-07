import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { isNativeAndroid, triggerHaptic } from './androidNativeService';
import { resolvePlayerAliasesFromQuery } from './chessDiscoveryService';
import { evaluateGameDrama } from './matchDramaService';
import type {
  AppSettings,
  DiscoveredGameResult,
  Language,
  MatchAlertItem,
} from '../types/chess';

const SEEN_STORAGE_KEY = 'silentmate_radar_seen_v1';
const ALERTS_STORAGE_KEY = 'silentmate_radar_alerts_v1';
const NOTIF_CHANNEL_ID = 'silentmate_match_radar';

export function getDefaultAlertPlayersString(): string {
  return 'Gukesh, Sindarov, Abdusattorov, Carlsen, Firouzja, Nakamura, Caruana, Praggnanandhaa, Erigaisi';
}

export function loadSeenMatchIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveSeenMatchIds(ids: Set<string>): void {
  try {
    const capped = Array.from(ids).slice(-250);
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    // ignore storage limits
  }
}

export function loadStoredAlerts(): MatchAlertItem[] {
  try {
    const raw = localStorage.getItem(ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as MatchAlertItem[]).slice(0, 30) : [];
  } catch {
    return [];
  }
}

export function saveStoredAlerts(alerts: MatchAlertItem[]): void {
  try {
    localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts.slice(0, 30)));
  } catch {
    // ignore storage limits
  }
}

export async function getNotificationPermissionState(): Promise<'granted' | 'denied' | 'prompt' | 'unsupported'> {
  if (isNativeAndroid() && Capacitor.isPluginAvailable('LocalNotifications')) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === 'granted') return 'granted';
      if (perm.display === 'denied') return 'denied';
      return 'prompt';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission === 'default' ? 'prompt' : Notification.permission;
}

async function ensureNativeNotificationChannel(): Promise<void> {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('LocalNotifications')) return;
  await LocalNotifications.createChannel({
    id: NOTIF_CHANNEL_ID,
    name: 'SilentMate Live Match Alerts',
    description: 'Instant alerts when important grandmaster matches finish',
    importance: 4,
    visibility: 1,
  }).catch(() => {});
}

export async function requestMatchNotificationPermission(): Promise<boolean> {
  if (isNativeAndroid() && Capacitor.isPluginAvailable('LocalNotifications')) {
    try {
      await ensureNativeNotificationChannel();
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted';
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      const result = await Notification.requestPermission();
      return result === 'granted';
    } catch {
      return false;
    }
  }
  return false;
}

export async function dispatchOsMatchNotification(
  alert: MatchAlertItem,
  lang: Language,
  onSelectAlert?: (alert: MatchAlertItem) => void
): Promise<void> {
  const title =
    lang === 'ar'
      ? `🏁 انتهت مباراة مهمة: ${alert.game.white} ضد ${alert.game.black}`
      : `🏁 Match Finished: ${alert.game.white} vs ${alert.game.black}`;
  const body =
    lang === 'ar'
      ? `النتيجة ${alert.game.result} · ${alert.reason} · اضغط لصناعة فيديو فوري!`
      : `Result ${alert.game.result} · ${alert.reason} · Tap to build video now!`;

  triggerHaptic('success').catch(() => {});

  if (isNativeAndroid() && Capacitor.isPluginAvailable('LocalNotifications')) {
    try {
      await ensureNativeNotificationChannel();
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === 'granted') {
        const numericId =
          (Math.abs(
            Array.from(alert.id).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
          ) %
            2_000_000_000) ||
          1;
        await LocalNotifications.schedule({
          notifications: [
            {
              id: numericId,
              title,
              body,
              channelId: NOTIF_CHANNEL_ID,
              extra: { alertId: alert.id, gameId: alert.game.id },
            },
          ],
        });
      }
    } catch {
      // Fall through cleanly
    }
    return;
  }

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        tag: alert.id,
      });
      n.onclick = () => {
        try {
          window.focus();
          onSelectAlert?.(alert);
          n.close();
        } catch {
          // ignore
        }
      };
    } catch {
      // Some webviews block Notification constructor; ignore cleanly
    }
  }
}

export function registerNativeNotificationTapHandler(
  onAlertIdTapped: (alertId: string) => void
): () => void {
  if (!isNativeAndroid() || !Capacitor.isPluginAvailable('LocalNotifications')) {
    return () => {};
  }
  let removed = false;
  const listenerPromise = LocalNotifications.addListener('localNotificationActionPerformed', (ev) => {
    if (removed) return;
    const alertId = ev.notification?.extra?.alertId;
    if (typeof alertId === 'string' && alertId) {
      onAlertIdTapped(alertId);
    }
  });
  return () => {
    removed = true;
    listenerPromise.then((h) => h.remove()).catch(() => {});
  };
}

/**
 * Evaluates newly fetched finished games against alert settings and returns new MatchAlertItems.
 */
export function detectNewMatchAlerts(
  finishedGames: DiscoveredGameResult[],
  appSettings: AppSettings,
  existingAlerts: MatchAlertItem[],
  lang: Language,
  opts?: { suppressFirstRunOsPopups?: boolean }
): {
  newAlerts: MatchAlertItem[];
  mergedAlerts: MatchAlertItem[];
  shouldNotifyOs: MatchAlertItem[];
} {
  const seenIds = loadSeenMatchIds();
  const isFirstScan = seenIds.size === 0;

  const minElo = appSettings.matchAlertsMinElo ?? 2550;
  const skipQuietDraws = appSettings.matchAlertsSkipQuietDraws !== false;
  const rawKeywords = (appSettings.matchAlertPlayers ?? getDefaultAlertPlayersString())
    .split(/[,،]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const keywordPool = Array.from(
    new Set([
      ...rawKeywords.map((k) => k.toLowerCase()),
      ...rawKeywords.flatMap((k) => resolvePlayerAliasesFromQuery(k).map((a) => a.toLowerCase())),
    ])
  );

  const rankedCandidates: Array<{ alert: MatchAlertItem; priority: number }> = [];
  const existingMap = new Map(existingAlerts.map((a) => [a.id, a]));

  for (const game of finishedGames) {
    const drama = evaluateGameDrama(
      game.pgn,
      { result: game.result, avgElo: game.avgElo, totalPlies: game.totalPlies },
      lang
    );

    if (skipQuietDraws && drama.isQuietDraw) continue;

    const hay = `${game.white} ${game.black} ${game.event}`.toLowerCase();
    const playerMatched = keywordPool.some((kw) => kw.length >= 3 && hay.includes(kw));
    const eloMatched = game.avgElo >= minElo;
    const dramaMatched = drama.score >= 70 && (game.avgElo === 0 || game.avgElo >= 2450);

    if (!playerMatched && !eloMatched && !dramaMatched) continue;

    const alertId = `alert_${game.id}`;
    if (!seenIds.has(game.id) && !existingMap.has(alertId)) {
      seenIds.add(game.id);
      const reasonParts: string[] = [];
      if (playerMatched) reasonParts.push(lang === 'ar' ? 'لاعب مُراقَب' : 'Watched Player');
      if (game.avgElo > 0) reasonParts.push(`ELO ${game.avgElo}`);
      reasonParts.push(`🔥 ${drama.score}/100`);

      const alertItem: MatchAlertItem = {
        id: alertId,
        game: { ...game, dramaScore: drama.score, dramaBadges: drama.badges },
        dramaScore: drama.score,
        dramaBadges: drama.badges,
        reason: reasonParts.join(' · '),
        createdAt: Date.now(),
        seen: false,
      };
      const priority = (playerMatched ? 40 : 0) + drama.score + (game.avgElo >= 2700 ? 15 : 0);
      rankedCandidates.push({ alert: alertItem, priority });
    } else {
      seenIds.add(game.id);
    }
  }

  rankedCandidates.sort(
    (a, b) =>
      b.alert.game.date.localeCompare(a.alert.game.date) ||
      (b.priority - a.priority)
  );

  // On initial scan, keep top 5 highest-priority matches unread so user immediately sees them in Bell & Banner
  const newAlerts: MatchAlertItem[] = rankedCandidates.map((c, idx) => ({
    ...c.alert,
    seen: isFirstScan && idx >= 5,
  }));

  saveSeenMatchIds(seenIds);

  const mergedAlerts = [...newAlerts, ...existingAlerts]
    .sort((a, b) => (b.createdAt - a.createdAt) || (b.dramaScore - a.dramaScore))
    .slice(0, 30);

  saveStoredAlerts(mergedAlerts);

  const shouldNotifyOs =
    appSettings.matchAlertsEnabled === false
      ? []
      : isFirstScan && opts?.suppressFirstRunOsPopups
      ? []
      : newAlerts.slice(0, isFirstScan ? 1 : 2);

  return { newAlerts, mergedAlerts, shouldNotifyOs };
}

const DAILY_RADAR_CHECKIN_ID = 909102;

/**
 * Registers foreground/resume catch-up listeners (Capacitor App state + Page Visibility)
 * so any matches finished while screen was off or app was closed alert immediately on resume.
 */
export function registerBackgroundRadarLifecycle(onResumeScan: () => void): () => void {
  let lastTriggerMs = 0;
  const triggerDebounced = () => {
    const now = Date.now();
    if (now - lastTriggerMs < 25_000) return;
    lastTriggerMs = now;
    onResumeScan();
  };

  const onVisChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      triggerDebounced();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisChange);
  }

  let capHandlePromise: Promise<{ remove: () => Promise<void> }> | null = null;
  if (isNativeAndroid() && Capacitor.isPluginAvailable('App')) {
    capHandlePromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        triggerDebounced();
      }
    });
  }

  return () => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisChange);
    }
    capHandlePromise?.then((h) => h.remove()).catch(() => {});
  };
}

/**
 * Registers PWA Periodic Background Sync (when installed on Chrome/Android) and
 * optional daily Android LocalNotifications check-in reminder.
 */
export async function syncBackgroundRadarSchedule(
  enabled: boolean,
  lang: Language
): Promise<void> {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
        periodicSync?: {
          register: (tag: string, options: { minInterval: number }) => Promise<void>;
          unregister: (tag: string) => Promise<void>;
        };
      };
      if (reg.periodicSync) {
        if (enabled) {
          await reg.periodicSync
            .register('silentmate-match-radar', { minInterval: 4 * 60 * 60 * 1000 })
            .catch(() => {});
        } else {
          await reg.periodicSync.unregister('silentmate-match-radar').catch(() => {});
        }
      }
    } catch {
      // Periodic Sync unsupported or permission declined
    }
  }

  if (isNativeAndroid() && Capacitor.isPluginAvailable('LocalNotifications')) {
    try {
      await LocalNotifications.cancel({ notifications: [{ id: DAILY_RADAR_CHECKIN_ID }] }).catch(
        () => {}
      );
      if (enabled) {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display === 'granted') {
          await LocalNotifications.schedule({
            notifications: [
              {
                id: DAILY_RADAR_CHECKIN_ID,
                title:
                  lang === 'ar'
                    ? '♟️ رادار البطولات المباشرة جاهز'
                    : '♟️ SilentMate Tournament Radar Ready',
                body:
                  lang === 'ar'
                    ? 'اضغط لفحص جولات اليوم وصناعة فيديوهات الشطرنج الجديدة.'
                    : 'Tap to scan today’s finished GM rounds and build videos.',
                channelId: NOTIF_CHANNEL_ID,
                schedule: {
                  every: 'day',
                  on: { hour: 20, minute: 0 },
                  allowWhileIdle: true,
                },
              },
            ],
          }).catch(() => {});
        }
      }
    } catch {
      // Ignore Android alarm restriction
    }
  }
}

