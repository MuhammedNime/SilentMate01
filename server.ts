import dotenv from 'dotenv';
import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const RENDER_ROOT = path.join(os.tmpdir(), 'silentmate-renders');

interface RenderSession {
  id: string;
  dir: string;
  fps: number;
  width: number;
  height: number;
  quality: 'fast' | 'standard' | 'high';
  hasAudio: boolean;
  frameCount: number;
  createdAt: number;
}

const sessions = new Map<string, RenderSession>();

const ALLOWED_GEMINI_VOICES = ['Fenrir', 'Charon', 'Kore', 'Puck', 'Zephyr'] as const;
type AllowedGeminiVoice = (typeof ALLOWED_GEMINI_VOICES)[number];

const ttsClientsCache = new Map<string, GoogleGenAI>();
const storyClientsCache = new Map<string, GoogleGenAI>();
let ttsRoundRobinCursor = 0;

function getConfiguredGeminiKeys(): string[] {
  const rawEntries: string[] = [];
  const pushIfValid = (val?: string) => {
    if (typeof val === 'string' && val.trim()) rawEntries.push(val);
  };

  pushIfValid(process.env.GEMINI_API_KEYS);
  pushIfValid(process.env.GEMINI_API_KEY);
  pushIfValid(process.env.GOOGLE_API_KEY);
  pushIfValid(process.env.API_KEY);
  pushIfValid(process.env.GEMINI_KEY);
  for (let i = 1; i <= 20; i++) {
    pushIfValid(process.env[`GEMINI_API_KEY_${i}`]);
  }

  // Also check .env / .env.local dynamically so newly added secrets take effect immediately
  for (const envFile of ['.env.local', '.env']) {
    try {
      const envPath = path.join(process.cwd(), envFile);
      if (fs.existsSync(envPath)) {
        const parsed = dotenv.parse(fs.readFileSync(envPath));
        pushIfValid(parsed.GEMINI_API_KEYS);
        pushIfValid(parsed.GEMINI_API_KEY);
        pushIfValid(parsed.GOOGLE_API_KEY);
        pushIfValid(parsed.API_KEY);
        pushIfValid(parsed.GEMINI_KEY);
        for (let i = 1; i <= 20; i++) {
          pushIfValid(parsed[`GEMINI_API_KEY_${i}`]);
        }
      }
    } catch {
      // Ignore unreadable env file
    }
  }

  const keys: string[] = [];
  const seen = new Set<string>();
  for (const entry of rawEntries) {
    const parts = entry.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    for (const key of parts) {
      if (
        key === 'MY_GEMINI_API_KEY' ||
        key === 'your_gemini_api_key_here' ||
        key.length < 12 ||
        seen.has(key)
      ) {
        continue;
      }
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

function getTtsClientForKey(apiKey: string): GoogleGenAI {
  let client = ttsClientsCache.get(apiKey);
  if (!client) {
    // speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
    client = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    ttsClientsCache.set(apiKey, client);
  }
  return client;
}

function getStoryClientForKey(apiKey: string): GoogleGenAI {
  let client = storyClientsCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    storyClientsCache.set(apiKey, client);
  }
  return client;
}

const waitMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|temporarily|timeout|ECONNRESET|ETIMEDOUT/i.test(
    msg
  );
}

function isKeyOrQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|401|403|quota|exhausted|rate|limit|key|permission/i.test(msg);
}

function formatGeminiError(err: unknown, lang: 'en' | 'ar', fallbackText: string): string {
  const raw = err instanceof Error ? err.message : String(err || fallbackText);
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string; status?: string } };
    if (parsed?.error?.status === 'UNAVAILABLE' || parsed?.error?.code === 503) {
      return lang === 'ar'
        ? 'خوادم Gemini تشهد ضغطاً مؤقتاً حالياً رغم إعادة المحاولة. يُرجى المحاولة بعد لحظات.'
        : 'Gemini servers are experiencing temporary high demand. Please try again in a moment.';
    }
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Not raw JSON string
  }
  if (/503|UNAVAILABLE|high demand/i.test(raw)) {
    return lang === 'ar'
      ? 'خوادم Gemini تشهد ضغطاً مؤقتاً حالياً رغم إعادة المحاولة. يُرجى المحاولة بعد لحظات.'
      : 'Gemini servers are experiencing temporary high demand. Please try again in a moment.';
  }
  return raw || fallbackText;
}

async function ensureRenderRoot() {
  await fsp.mkdir(RENDER_ROOT, { recursive: true });
}

function cleanupOldSessions() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, session] of sessions.entries()) {
    if (session.createdAt < cutoff) {
      sessions.delete(id);
      fsp.rm(session.dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

function extractLichessGameId(urlObj: URL): string | null {
  const parts = urlObj.pathname.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  if (parts[0] === 'game' && parts[1] === 'export' && parts[2]) {
    return parts[2].replace(/\.pgn$/i, '').slice(0, 8);
  }
  const candidate = parts[0].replace(/[^a-zA-Z0-9]/g, '');
  if (candidate.length >= 8) {
    return candidate.slice(0, 8);
  }
  return null;
}

function extractChessComGameInfo(urlObj: URL): { type: 'live' | 'daily'; id: string } | null {
  const parts = urlObj.pathname.split('/').filter(Boolean);
  // /game/live/123456 or /game/daily/123456 or /live/game/123456
  for (let i = 0; i < parts.length - 1; i++) {
    if ((parts[i] === 'live' || parts[i] === 'daily') && /^\d+$/.test(parts[i + 1])) {
      return { type: parts[i] as 'live' | 'daily', id: parts[i + 1] };
    }
    if (parts[i] === 'game' && /^\d+$/.test(parts[i + 1])) {
      return { type: 'live', id: parts[i + 1] };
    }
  }
  return null;
}

async function startServer() {
  await ensureRenderRoot();
  const app = express();

  app.use(express.json({ limit: '10mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (_req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const hasFfmpeg = fs.existsSync('/usr/bin/ffmpeg');
    res.json({ ok: true, ffmpeg: hasFfmpeg });
  });

  app.options('/api/ai-status', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.sendStatus(204);
  });

  app.get('/api/ai-status', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const keys = getConfiguredGeminiKeys();
    return res.json({
      ok: true,
      configured: keys.length > 0,
      keyCount: keys.length,
    });
  });

  // Real URL importer for Lichess & Chess.com
  app.post('/api/import-url', async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl) {
        return res.status(400).json({ error: 'Please provide a valid chess game URL.' });
      }

      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return res.status(400).json({ error: 'Invalid URL format.' });
      }

      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return res.status(400).json({ error: 'Only HTTP/HTTPS URLs are supported.' });
      }

      const host = parsed.hostname.toLowerCase();

      if (host === 'lichess.org' || host.endsWith('.lichess.org')) {
        const gameId = extractLichessGameId(parsed);
        if (!gameId) {
          return res.status(400).json({ error: 'Could not find a Lichess game ID in that URL.' });
        }
        const exportUrl = `https://lichess.org/game/export/${gameId}?clocks=true&evals=false`;
        const upstream = await fetch(exportUrl, {
          headers: {
            Accept: 'application/x-chess-pgn, text/plain',
            'User-Agent': 'SilentMate-Chess-Studio/1.0',
          },
          signal: AbortSignal.timeout(10000),
        });
        if (!upstream.ok) {
          return res.status(upstream.status).json({
            error: `Lichess returned status ${upstream.status}. Ensure the game is public.`,
          });
        }
        const pgn = await upstream.text();
        if (!pgn || pgn.trim().length < 5) {
          return res.status(404).json({ error: 'Empty PGN returned from Lichess.' });
        }
        return res.json({ source: 'lichess', gameId, pgn });
      }

      if (host === 'chess.com' || host === 'www.chess.com' || host.endsWith('.chess.com')) {
        // Support public Chess.com player archive URLs or game callback
        const gameInfo = extractChessComGameInfo(parsed);
        if (gameInfo) {
          const callbackUrl = `https://www.chess.com/callback/${gameInfo.type}/game/${gameInfo.id}`;
          const upstream = await fetch(callbackUrl, {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'SilentMate-Chess-Studio/1.0',
            },
            signal: AbortSignal.timeout(10000),
          });
          if (upstream.ok) {
            const data = (await upstream.json()) as {
              game?: {
                pgnHeaders?: Record<string, string>;
                moveList?: string;
                pgn?: string;
              };
            };
            if (data?.game?.pgn) {
              return res.json({ source: 'chess.com', gameId: gameInfo.id, pgn: data.game.pgn });
            }
          }
          return res.status(422).json({
            error:
              'Chess.com restricts direct PGN export on some game URLs without login. Please download the PGN from Chess.com Share → Download PGN and paste or upload it here.',
          });
        }
        return res.status(400).json({
          error: 'Could not detect a Chess.com game ID. Try a URL like https://www.chess.com/game/live/123456789.',
        });
      }

      return res.status(400).json({
        error: 'Supported URL hosts: lichess.org and chess.com. For other sites, paste or upload the PGN directly.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch remote game.';
      return res.status(422).json({ error: msg });
    }
  });

  // Real Chess.com & Lichess Player Profile Game Importer
  app.post('/api/import-profile', async (req, res) => {
    try {
      const platform = req.body?.platform === 'chesscom' ? 'chesscom' : 'lichess';
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      if (!/^[a-zA-Z0-9_-]{2,40}$/.test(username)) {
        return res.status(400).json({ error: 'Please enter a valid username (letters, numbers, _ or -).' });
      }
      const maxGames = Math.min(15, Math.max(1, Number(req.body?.max) || 12));

      if (platform === 'lichess') {
        const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${maxGames}&pgnInJson=true&clocks=true&opening=true`;
        const upstream = await fetch(url, {
          headers: {
            Accept: 'application/x-ndjson',
            'User-Agent': 'SilentMate-Chess-Studio/1.0',
          },
          signal: AbortSignal.timeout(12000),
        });
        if (!upstream.ok) {
          return res.status(upstream.status).json({
            error:
              upstream.status === 404
                ? `Lichess player "${username}" not found.`
                : `Lichess returned status ${upstream.status}.`,
          });
        }
        const raw = await upstream.text();
        const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
        const games = lines
          .map((line) => {
            try {
              const g = JSON.parse(line) as {
                id?: string;
                speed?: string;
                createdAt?: number;
                pgn?: string;
                opening?: { name?: string; eco?: string };
                winner?: 'white' | 'black';
                players?: {
                  white?: { user?: { name?: string }; rating?: number };
                  black?: { user?: { name?: string }; rating?: number };
                };
              };
              if (!g.pgn) return null;
              const result = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';
              return {
                id: g.id || `lichess_${Math.random().toString(36).slice(2, 8)}`,
                white: g.players?.white?.user?.name || 'White',
                whiteRating: g.players?.white?.rating ? String(g.players.white.rating) : '—',
                black: g.players?.black?.user?.name || 'Black',
                blackRating: g.players?.black?.rating ? String(g.players.black.rating) : '—',
                result,
                date: g.createdAt ? new Date(g.createdAt).toISOString().slice(0, 10) : '',
                opening: g.opening?.name || 'Lichess Game',
                speed: g.speed || 'rapid',
                url: g.id ? `https://lichess.org/${g.id}` : '',
                pgn: g.pgn,
              };
            } catch {
              return null;
            }
          })
          .filter(Boolean);
        return res.json({ platform: 'lichess', username, games });
      }

      // Chess.com Public API
      const archivesRes = await fetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games/archives`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!archivesRes.ok) {
        return res.status(archivesRes.status).json({
          error:
            archivesRes.status === 404
              ? `Chess.com player "${username}" not found.`
              : `Chess.com returned status ${archivesRes.status}.`,
        });
      }
      const archivesJson = (await archivesRes.json()) as { archives?: string[] };
      const archiveUrls = (archivesJson.archives || []).slice(-2).reverse();
      const collected: Array<{
        id: string;
        white: string;
        whiteRating: string;
        black: string;
        blackRating: string;
        result: string;
        date: string;
        opening: string;
        speed: string;
        url: string;
        pgn: string;
      }> = [];

      for (const archiveUrl of archiveUrls) {
        if (collected.length >= maxGames) break;
        const monthRes = await fetch(archiveUrl, {
          headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
          signal: AbortSignal.timeout(10000),
        });
        if (!monthRes.ok) continue;
        const monthJson = (await monthRes.json()) as {
          games?: Array<{
            url?: string;
            pgn?: string;
            time_class?: string;
            end_time?: number;
            white?: { username?: string; rating?: number; result?: string };
            black?: { username?: string; rating?: number; result?: string };
          }>;
        };
        const reversed = [...(monthJson.games || [])].reverse();
        for (const g of reversed) {
          if (!g.pgn) continue;
          const result =
            g.white?.result === 'win'
              ? '1-0'
              : g.black?.result === 'win'
              ? '0-1'
              : '1/2-1/2';
          const ecoMatch = g.pgn.match(/\[ECOUrl\s+"[^"]*\/([^"/]+)"\]/) || g.pgn.match(/\[Opening\s+"([^"]+)"\]/);
          collected.push({
            id: g.url?.split('/').pop() || `cc_${collected.length}`,
            white: g.white?.username || 'White',
            whiteRating: g.white?.rating ? String(g.white.rating) : '—',
            black: g.black?.username || 'Black',
            blackRating: g.black?.rating ? String(g.black.rating) : '—',
            result,
            date: g.end_time ? new Date(g.end_time * 1000).toISOString().slice(0, 10) : '',
            opening: ecoMatch?.[1]?.replace(/-/g, ' ') || 'Chess.com Game',
            speed: g.time_class || 'rapid',
            url: g.url || '',
            pgn: g.pgn,
          });
          if (collected.length >= maxGames) break;
        }
      }
      return res.json({ platform: 'chesscom', username, games: collected });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch player games.';
      return res.status(422).json({ error: msg });
    }
  });

  const portraitLookupCache = new Map<string, string | null>();

  app.get('/api/player-portrait', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const rawName = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 80) : '';
      if (!rawName || rawName.length < 2) {
        return res.status(400).json({ error: 'Valid player name is required.' });
      }
      const cacheKey = rawName.toLowerCase();
      if (portraitLookupCache.has(cacheKey)) {
        return res.json({ imageUrl: portraitLookupCache.get(cacheKey) ?? null });
      }

      const setCache = (val: string | null) => {
        if (portraitLookupCache.size > 500) {
          const firstKey = portraitLookupCache.keys().next().value;
          if (firstKey) portraitLookupCache.delete(firstKey);
        }
        portraitLookupCache.set(cacheKey, val);
      };

      const cleaned = rawName.includes(',')
        ? rawName
            .split(',')
            .map((p) => p.trim())
            .reverse()
            .join(' ')
        : rawName;

      // 1. Try Wikipedia (en first, then ar if Arabic text)
      const isArabic = /[\u0600-\u06FF]/.test(cleaned);
      const wikiHost = isArabic ? 'ar.wikipedia.org' : 'en.wikipedia.org';
      const searchUrl = `https://${wikiHost}/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        isArabic ? `${cleaned} شطرنج` : `${cleaned} chess player`
      )}&gsrlimit=3&prop=pageimages|description&pithumbsize=330&format=json`;

      const wikiRes = await fetch(searchUrl, {
        headers: { 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (wikiRes.ok) {
        const wikiData = (await wikiRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                index?: number;
                title?: string;
                description?: string;
                thumbnail?: { source?: string };
              }
            >;
          };
        };
        const pages = Object.values(wikiData.query?.pages || {}).sort(
          (a, b) => (a.index ?? 99) - (b.index ?? 99)
        );
        for (const p of pages) {
          const desc = (p.description || '').toLowerCase();
          const isChessBio =
            /chess|grandmaster|master|شطرنج|لاعب/.test(desc) || pages.length === 1;
          if (isChessBio && p.thumbnail?.source) {
            const cleanUrl = p.thumbnail.source.split('?')[0];
            setCache(cleanUrl);
            return res.json({ imageUrl: cleanUrl, source: wikiHost });
          }
        }
      }

      // 2. Fallback to Chess.com public player profile if valid username handle
      if (/^[a-zA-Z0-9_-]{2,40}$/.test(rawName)) {
        const ccRes = await fetch(
          `https://api.chess.com/pub/player/${encodeURIComponent(rawName.toLowerCase())}`,
          {
            headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
            signal: AbortSignal.timeout(5000),
          }
        );
        if (ccRes.ok) {
          const ccData = (await ccRes.json()) as { avatar?: string };
          if (ccData.avatar && ccData.avatar.startsWith('https://')) {
            setCache(ccData.avatar);
            return res.json({ imageUrl: ccData.avatar, source: 'chess.com' });
          }
        }
      }

      setCache(null);
      return res.json({ imageUrl: null });
    } catch {
      return res.json({ imageUrl: null });
    }
  });

  // ---------------------------------------------------------------------------
  // Live Chess Discovery, Player Ratings Sync & Smart Game Search
  // ---------------------------------------------------------------------------
  interface DiscoveryGameItem {
    id: string;
    title: string;
    white: string;
    black: string;
    whiteElo: number;
    blackElo: number;
    avgElo: number;
    event: string;
    date: string;
    year: number;
    result: string;
    eco: string;
    opening: string;
    totalPlies: number;
    source: 'lichess_broadcast' | 'lichess_player' | 'chesscom_player' | 'masters_db';
    era: 'modern' | 'classic';
    url?: string;
    pgn: string;
    tags: string[];
  }

  function extractPgnHeader(pgn: string, key: string): string {
    const re = new RegExp(`\\[${key}\\s+"([^"]*)"\\]`, 'i');
    const m = pgn.match(re);
    return m?.[1]?.trim() || '';
  }

  function estimatePliesFromPgn(pgn: string): number {
    const body = pgn
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\d+\.{1,3}/g, ' ')
      .replace(/(1-0|0-1|1\/2-1\/2|\*)/g, ' ')
      .trim();
    if (!body) return 0;
    const tokens = body.split(/\s+/).filter((t) => /^[a-hKQRBNO]/.test(t));
    return tokens.length;
  }

  function parsePgnToDiscoveryItem(
    rawPgn: string,
    opts: {
      idPrefix: string;
      source: DiscoveryGameItem['source'];
      defaultEvent?: string;
      url?: string;
      extraTags?: string[];
    }
  ): DiscoveryGameItem | null {
    const pgn = rawPgn.trim();
    if (!pgn || pgn.length < 20) return null;
    const plies = estimatePliesFromPgn(pgn);
    if (plies < 4) return null;

    const white = extractPgnHeader(pgn, 'White') || 'White';
    const black = extractPgnHeader(pgn, 'Black') || 'Black';
    const whiteElo = parseInt(extractPgnHeader(pgn, 'WhiteElo'), 10) || 0;
    const blackElo = parseInt(extractPgnHeader(pgn, 'BlackElo'), 10) || 0;
    const ratedCount = (whiteElo > 0 ? 1 : 0) + (blackElo > 0 ? 1 : 0);
    const avgElo = ratedCount > 0 ? Math.round((whiteElo + blackElo) / ratedCount) : 0;
    const date = extractPgnHeader(pgn, 'Date') || new Date().toISOString().slice(0, 10);
    const yearMatch = date.match(/(\d{4})/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : new Date().getFullYear();
    const event = extractPgnHeader(pgn, 'Event') || opts.defaultEvent || 'Tournament Game';
    const eco = extractPgnHeader(pgn, 'ECO') || 'A00';
    const opening =
      extractPgnHeader(pgn, 'Opening') ||
      extractPgnHeader(pgn, 'ECOUrl').split('/').pop()?.replace(/-/g, ' ') ||
      'Chess Game';
    const result = extractPgnHeader(pgn, 'Result') || '*';
    const era: 'modern' | 'classic' = year >= 2015 ? 'modern' : 'classic';
    const siteUrl = extractPgnHeader(pgn, 'Site');
    const url =
      opts.url ||
      (siteUrl.startsWith('https://lichess.org/') || siteUrl.startsWith('https://www.chess.com/')
        ? siteUrl
        : undefined);

    const hash = crypto
      .createHash('sha1')
      .update(`${white}_${black}_${date}_${plies}_${pgn.slice(0, 120)}`)
      .digest('hex')
      .slice(0, 12);

    const tags = Array.from(
      new Set([
        eco,
        era,
        avgElo >= 2700 ? 'SuperGM' : avgElo >= 2500 ? 'GM' : '',
        ...(opts.extraTags || []),
      ].filter(Boolean))
    );

    return {
      id: `${opts.idPrefix}_${hash}`,
      title: `${white} vs ${black}`,
      white,
      black,
      whiteElo,
      blackElo,
      avgElo,
      event,
      date,
      year,
      result,
      eco,
      opening,
      totalPlies: plies,
      source: opts.source,
      era,
      url,
      pgn,
      tags,
    };
  }

  function splitMultiPgnChunks(rawText: string): string[] {
    return rawText
      .replace(/\r\n/g, '\n')
      .trim()
      .split(/\n(?=\[Event\s+")/g)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  interface BroadcastTourSummary {
    id: string;
    name: string;
    slug?: string;
    tier?: number;
    description?: string;
    url?: string;
    ongoing: boolean;
    rounds: Array<{
      id: string;
      name: string;
      ongoing: boolean;
      finished: boolean;
      startsAt?: number;
      url?: string;
    }>;
  }

  function parseBroadcastEntry(item: Record<string, unknown>): BroadcastTourSummary | null {
    const tour = (item.tour as Record<string, unknown> | undefined) || item;
    const id = String(tour.id || '').trim();
    if (!id) return null;

    const rawRounds = Array.isArray(item.rounds)
      ? (item.rounds as Array<Record<string, unknown>>)
      : item.round && typeof item.round === 'object'
      ? [item.round as Record<string, unknown>]
      : [];

    const rounds = rawRounds
      .map((r) => ({
        id: String(r.id || ''),
        name: String(r.name || 'Round'),
        ongoing: Boolean(r.ongoing),
        finished: Boolean(r.finished),
        startsAt: typeof r.startsAt === 'number' ? r.startsAt : undefined,
        url: typeof r.url === 'string' ? r.url : undefined,
      }))
      .filter((r) => Boolean(r.id));

    const info = (tour.info as Record<string, unknown> | undefined) || {};
    const playersInfo = typeof info.players === 'string' ? info.players : '';
    const desc =
      typeof tour.description === 'string' && tour.description
        ? tour.description
        : playersInfo
        ? `Players: ${playersInfo}`
        : undefined;

    const ongoing = rounds.some((r) => r.ongoing) || Boolean(tour.active);
    return {
      id,
      name: String(tour.name || 'Live Chess Broadcast'),
      slug: typeof tour.slug === 'string' ? tour.slug : undefined,
      tier: typeof tour.tier === 'number' ? tour.tier : undefined,
      description: desc,
      url: typeof tour.url === 'string' ? tour.url : undefined,
      ongoing,
      rounds,
    };
  }

  let cachedBroadcastList: { ts: number; data: BroadcastTourSummary[] } | null = null;
  const pgnTextCache = new Map<string, { ts: number; items: DiscoveryGameItem[] }>();

  async function fetchBroadcastListServer(limit = 20): Promise<BroadcastTourSummary[]> {
    if (cachedBroadcastList && Date.now() - cachedBroadcastList.ts < 45_000 && cachedBroadcastList.data.length > 0) {
      return cachedBroadcastList.data.slice(0, limit);
    }

    const [topRes, listRes] = await Promise.allSettled([
      fetch('https://lichess.org/api/broadcast/top', {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'SilentMate-Chess-Studio/1.0',
        },
        signal: AbortSignal.timeout(9000),
      }),
      fetch(`https://lichess.org/api/broadcast?nb=${Math.max(16, limit)}`, {
        headers: {
          Accept: 'application/x-ndjson, application/json',
          'User-Agent': 'SilentMate-Chess-Studio/1.0',
        },
        signal: AbortSignal.timeout(9000),
      }),
    ]);

    const byId = new Map<string, BroadcastTourSummary>();

    if (listRes.status === 'fulfilled' && listRes.value.ok) {
      const text = (await listRes.value.text()).trim();
      if (text) {
        const rawItems: Array<Record<string, unknown>> = [];
        if (text.startsWith('[')) {
          rawItems.push(...(JSON.parse(text) as Array<Record<string, unknown>>));
        } else {
          for (const line of text.split('\n')) {
            const clean = line.trim();
            if (!clean) continue;
            try {
              rawItems.push(JSON.parse(clean) as Record<string, unknown>);
            } catch {
              // skip malformed line
            }
          }
        }
        for (const raw of rawItems) {
          const parsed = parseBroadcastEntry(raw);
          if (parsed) byId.set(parsed.id, parsed);
        }
      }
    }

    if (topRes.status === 'fulfilled' && topRes.value.ok) {
      try {
        const topJson = (await topRes.value.json()) as {
          active?: Array<Record<string, unknown>>;
          past?: { currentPageResults?: Array<Record<string, unknown>> };
        };
        const topEntries = [
          ...(Array.isArray(topJson.active) ? topJson.active : []),
          ...(Array.isArray(topJson.past?.currentPageResults) ? topJson.past.currentPageResults : []),
        ];
        for (const raw of topEntries) {
          const parsed = parseBroadcastEntry(raw);
          if (!parsed) continue;
          const prev = byId.get(parsed.id);
          if (prev) {
            // Keep rich multi-round list from /api/broadcast if present, while upgrading tier/desc/ongoing from /top
            byId.set(parsed.id, {
              ...parsed,
              rounds: prev.rounds.length >= parsed.rounds.length ? prev.rounds : parsed.rounds,
              ongoing: prev.ongoing || parsed.ongoing,
              tier: Math.max(prev.tier || 0, parsed.tier || 0) || undefined,
              description: parsed.description || prev.description,
            });
          } else {
            byId.set(parsed.id, parsed);
          }
        }
      } catch {
        // ignore top parse issues
      }
    }

    if (byId.size === 0) {
      if (cachedBroadcastList) return cachedBroadcastList.data.slice(0, limit);
      throw new Error('Lichess broadcasts temporarily unavailable');
    }

    const sorted = Array.from(byId.values()).sort(
      (a, b) =>
        (Number(b.ongoing) - Number(a.ongoing)) ||
        ((b.tier || 0) - (a.tier || 0)) ||
        (b.rounds.length - a.rounds.length)
    );
    cachedBroadcastList = { ts: Date.now(), data: sorted };
    return sorted.slice(0, limit);
  }

  async function fetchBroadcastSearchToursServer(query: string): Promise<BroadcastTourSummary[]> {
    const q = query.trim();
    if (!q) return [];
    const upstream = await fetch(`https://lichess.org/api/broadcast/search?q=${encodeURIComponent(q)}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SilentMate-Chess-Studio/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) return [];
    const json = (await upstream.json()) as {
      currentPageResults?: Array<Record<string, unknown>>;
    };
    const results = Array.isArray(json.currentPageResults) ? json.currentPageResults : [];
    const tours: BroadcastTourSummary[] = [];
    for (const raw of results) {
      const parsed = parseBroadcastEntry(raw);
      if (parsed) tours.push(parsed);
    }
    return tours.sort((a, b) => ((b.tier || 0) - (a.tier || 0)) || (Number(b.ongoing) - Number(a.ongoing)));
  }

  async function fetchBroadcastTournamentGamesServer(
    tourId: string,
    tournamentName?: string,
    maxGames = 48
  ): Promise<DiscoveryGameItem[]> {
    const cacheKey = `tour_${tourId}`;
    const cached = pgnTextCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 60_000) {
      return cached.items.slice(0, maxGames);
    }
    const upstream = await fetch(`https://lichess.org/api/broadcast/${encodeURIComponent(tourId)}.pgn`, {
      headers: {
        Accept: 'application/x-chess-pgn, text/plain',
        'User-Agent': 'SilentMate-Chess-Studio/1.0',
      },
      signal: AbortSignal.timeout(11000),
    });
    if (!upstream.ok) {
      return [];
    }
    const pgnText = await upstream.text();
    const allChunks = splitMultiPgnChunks(pgnText);
    const sampleChunks =
      allChunks.length > 260 ? [...allChunks.slice(0, 80), ...allChunks.slice(-180)] : allChunks;
    const items: DiscoveryGameItem[] = [];
    for (const chunk of sampleChunks) {
      const parsed = parsePgnToDiscoveryItem(chunk, {
        idPrefix: `bt_${tourId}`,
        source: 'lichess_broadcast',
        defaultEvent: tournamentName || 'Official Broadcast',
        extraTags: ['LiveBroadcast'],
      });
      if (parsed) {
        items.push(parsed);
      }
    }
    items.sort((a, b) => b.date.localeCompare(a.date) || (b.avgElo - a.avgElo));
    pgnTextCache.set(cacheKey, { ts: Date.now(), items });
    return items.slice(0, maxGames);
  }

  async function fetchBroadcastRoundGamesServer(
    roundId: string,
    tournamentName?: string,
    maxGames = 48
  ): Promise<DiscoveryGameItem[]> {
    const cacheKey = `round_${roundId}`;
    const cached = pgnTextCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 45_000) {
      return cached.items.slice(0, maxGames);
    }
    const upstream = await fetch(`https://lichess.org/api/broadcast/round/${encodeURIComponent(roundId)}.pgn`, {
      headers: {
        Accept: 'application/x-chess-pgn, text/plain',
        'User-Agent': 'SilentMate-Chess-Studio/1.0',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!upstream.ok) {
      throw new Error(`Broadcast round returned status ${upstream.status}`);
    }
    const pgnText = await upstream.text();
    const chunks = splitMultiPgnChunks(pgnText).slice(0, Math.max(maxGames * 2, 80));
    const items: DiscoveryGameItem[] = [];
    for (const chunk of chunks) {
      const parsed = parsePgnToDiscoveryItem(chunk, {
        idPrefix: `bc_${roundId}`,
        source: 'lichess_broadcast',
        defaultEvent: tournamentName || 'Official Broadcast',
        extraTags: ['LiveBroadcast'],
      });
      if (parsed) {
        items.push(parsed);
      }
    }
    items.sort((a, b) => b.avgElo - a.avgElo);
    pgnTextCache.set(cacheKey, { ts: Date.now(), items });
    return items.slice(0, maxGames);
  }

  async function syncSingleAccountServer(
    platform: 'lichess' | 'chesscom',
    username: string,
    maxGames = 5
  ): Promise<{
    profile: {
      id: string;
      name: string;
      platform: 'lichess' | 'chesscom';
      username: string;
      title?: string;
      blitzRating: number;
      rapidRating: number;
      bulletRating: number;
      classicalRating: number;
      fideRating: number;
      avatarUrl?: string;
    } | null;
    games: DiscoveryGameItem[];
  }> {
    if (!/^[a-zA-Z0-9_-]{2,40}$/.test(username)) {
      return { profile: null, games: [] };
    }

    if (platform === 'lichess') {
      const [userRes, gamesRes] = await Promise.all([
        fetch(`https://lichess.org/api/user/${encodeURIComponent(username)}`, {
          headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
          signal: AbortSignal.timeout(7000),
        }),
        fetch(
          `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${maxGames}&pgnInJson=true&clocks=true&opening=true`,
          {
            headers: { Accept: 'application/x-ndjson', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
            signal: AbortSignal.timeout(9000),
          }
        ),
      ]);

      let profile: {
        id: string;
        name: string;
        platform: 'lichess' | 'chesscom';
        username: string;
        title?: string;
        blitzRating: number;
        rapidRating: number;
        bulletRating: number;
        classicalRating: number;
        fideRating: number;
        avatarUrl?: string;
      } | null = null;

      if (userRes.ok) {
        const u = (await userRes.json()) as {
          username?: string;
          title?: string;
          profile?: { firstName?: string; lastName?: string; fideRating?: number };
          perfs?: Record<string, { rating?: number }>;
        };
        const fullName = [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ').trim();
        profile = {
          id: `lichess_${username.toLowerCase()}`,
          name: fullName || u.username || username,
          platform: 'lichess',
          username: u.username || username,
          title: u.title,
          blitzRating: u.perfs?.blitz?.rating || 0,
          rapidRating: u.perfs?.rapid?.rating || 0,
          bulletRating: u.perfs?.bullet?.rating || 0,
          classicalRating: u.perfs?.classical?.rating || 0,
          fideRating: u.profile?.fideRating || 0,
        };
      }

      const games: DiscoveryGameItem[] = [];
      if (gamesRes.ok) {
        const ndjson = await gamesRes.text();
        for (const line of ndjson.split('\n')) {
          const clean = line.trim();
          if (!clean) continue;
          try {
            const g = JSON.parse(clean) as { id?: string; pgn?: string; speed?: string };
            if (!g.pgn) continue;
            const parsed = parsePgnToDiscoveryItem(g.pgn, {
              idPrefix: `li_${g.id || username}`,
              source: 'lichess_player',
              url: g.id ? `https://lichess.org/${g.id}` : undefined,
              extraTags: [g.speed || 'lichess'],
            });
            if (parsed) games.push(parsed);
          } catch {
            // skip line
          }
        }
      }
      return { profile, games };
    }

    // Chess.com
    const lower = username.toLowerCase();
    const [playerRes, statsRes, archivesRes] = await Promise.all([
      fetch(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
        signal: AbortSignal.timeout(7000),
      }),
      fetch(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}/stats`, {
        headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
        signal: AbortSignal.timeout(7000),
      }),
      fetch(`https://api.chess.com/pub/player/${encodeURIComponent(lower)}/games/archives`, {
        headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
        signal: AbortSignal.timeout(7000),
      }),
    ]);

    let profile: {
      id: string;
      name: string;
      platform: 'lichess' | 'chesscom';
      username: string;
      title?: string;
      blitzRating: number;
      rapidRating: number;
      bulletRating: number;
      classicalRating: number;
      fideRating: number;
      avatarUrl?: string;
    } | null = null;

    if (playerRes.ok) {
      const p = (await playerRes.json()) as {
        username?: string;
        name?: string;
        title?: string;
        avatar?: string;
      };
      const st = statsRes.ok
        ? ((await statsRes.json()) as {
            chess_blitz?: { last?: { rating?: number } };
            chess_rapid?: { last?: { rating?: number } };
            chess_bullet?: { last?: { rating?: number } };
            fide?: number;
          })
        : {};
      profile = {
        id: `chesscom_${lower}`,
        name: p.name || p.username || username,
        platform: 'chesscom',
        username: p.username || username,
        title: p.title,
        blitzRating: st.chess_blitz?.last?.rating || 0,
        rapidRating: st.chess_rapid?.last?.rating || 0,
        bulletRating: st.chess_bullet?.last?.rating || 0,
        classicalRating: 0,
        fideRating: st.fide || 0,
        avatarUrl: p.avatar,
      };
    }

    const games: DiscoveryGameItem[] = [];
    if (archivesRes.ok) {
      const archJson = (await archivesRes.json()) as { archives?: string[] };
      const latestUrl = (archJson.archives || []).slice(-1)[0];
      if (latestUrl) {
        const monthRes = await fetch(latestUrl, {
          headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
          signal: AbortSignal.timeout(8000),
        });
        if (monthRes.ok) {
          const mj = (await monthRes.json()) as {
            games?: Array<{ url?: string; pgn?: string; time_class?: string }>;
          };
          for (const g of [...(mj.games || [])].reverse()) {
            if (!g.pgn) continue;
            const parsed = parsePgnToDiscoveryItem(g.pgn, {
              idPrefix: `cc_${g.url?.split('/').pop() || lower}`,
              source: 'chesscom_player',
              url: g.url,
              extraTags: [g.time_class || 'chesscom'],
            });
            if (parsed) {
              games.push(parsed);
              if (games.length >= maxGames) break;
            }
          }
        }
      }
    }

    return { profile, games };
  }

  app.get('/api/discovery/broadcasts', async (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const tournaments = await fetchBroadcastListServer(22);
      return res.json({ tournaments });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load live broadcasts.';
      return res.status(502).json({ error: msg, tournaments: [] });
    }
  });

  app.get('/api/discovery/broadcast-round', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const roundId = typeof req.query.roundId === 'string' ? req.query.roundId.trim() : '';
      const tournamentName =
        typeof req.query.tournament === 'string' ? req.query.tournament.slice(0, 120) : undefined;
      if (!/^[a-zA-Z0-9_-]{4,24}$/.test(roundId)) {
        return res.status(400).json({ error: 'Valid roundId is required.' });
      }
      const games = await fetchBroadcastRoundGamesServer(roundId, tournamentName, 60);
      return res.json({ roundId, games });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch broadcast round.';
      return res.status(502).json({ error: msg, games: [] });
    }
  });

  app.post('/api/discovery/sync-players', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const rawAccounts = (Array.isArray(req.body?.accounts) ? req.body.accounts : []) as unknown[];
      const maxPerPlayer = Math.min(8, Math.max(1, Number(req.body?.maxPerPlayer) || 4));
      const accounts: Array<{ platform: 'lichess' | 'chesscom'; username: string }> = rawAccounts
        .slice(0, 8)
        .filter(
          (a: unknown): a is { platform: 'lichess' | 'chesscom'; username: string } =>
            Boolean(a) &&
            typeof a === 'object' &&
            ((a as { platform?: string }).platform === 'lichess' ||
              (a as { platform?: string }).platform === 'chesscom') &&
            typeof (a as { username?: string }).username === 'string'
        );

      const results = await Promise.allSettled(
        accounts.map((acc) => syncSingleAccountServer(acc.platform, acc.username.trim(), maxPerPlayer))
      );

      const profiles: unknown[] = [];
      const games: DiscoveryGameItem[] = [];
      const seenIds = new Set<string>();

      for (const r of results) {
        if (r.status === 'fulfilled') {
          if (r.value.profile) profiles.push(r.value.profile);
          for (const g of r.value.games) {
            if (!seenIds.has(g.id)) {
              seenIds.add(g.id);
              games.push(g);
            }
          }
        }
      }

      games.sort((a, b) => (b.year - a.year) || (b.avgElo - a.avgElo));
      return res.json({ profiles, games });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync players.';
      return res.status(500).json({ error: msg, profiles: [], games: [] });
    }
  });

  const OPENING_FEN_MAP: Array<{ keywords: string[]; fen: string; label: string }> = [
    {
      keywords: ['najdorf', 'ناجدورف', 'نجدورف'],
      fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
      label: 'Sicilian Najdorf',
    },
    {
      keywords: ['sicilian', 'صقلي', 'سيسيليان'],
      fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      label: 'Sicilian Defense',
    },
    {
      keywords: ['italian', 'إيطالي', 'ايطالي'],
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
      label: 'Italian Game',
    },
    {
      keywords: ['ruy lopez', 'spanish', 'روي لوبيز', 'إسباني', 'اسباني'],
      fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
      label: 'Ruy Lopez',
    },
    {
      keywords: ['queen\'s gambit', 'queens gambit', 'غامبت الملكة', 'مناورة الملكة'],
      fen: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 2',
      label: "Queen's Gambit",
    },
    {
      keywords: ['king\'s indian', 'kings indian', 'الهندي الملكي'],
      fen: 'rnbqkb1r/pppppp1p/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 0 4',
      label: "King's Indian Defense",
    },
    {
      keywords: ['caro', 'كارو', 'كاروكان'],
      fen: 'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      label: 'Caro-Kann Defense',
    },
    {
      keywords: ['french', 'فرنسي'],
      fen: 'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      label: 'French Defense',
    },
    {
      keywords: ['london', 'لندن'],
      fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/5N2/PPP1PPPP/RN1QKB1R b KQkq - 3 3',
      label: 'London System',
    },
  ];

  const PLAYER_ALIAS_MAP: Array<{
    terms: string[];
    canonical: string;
    lichess?: string;
    chesscom?: string;
  }> = [
    { terms: ['كارلسن', 'ماغنوس', 'ماجنوس', 'carlsen', 'magnus', 'drnykterstein'], canonical: 'Carlsen', lichess: 'DrNykterstein', chesscom: 'MagnusCarlsen' },
    { terms: ['هيكارو', 'ناكامورا', 'hikaru', 'nakamura'], canonical: 'Nakamura', lichess: 'Hikaru', chesscom: 'Hikaru' },
    { terms: ['فيروزجا', 'فيروزا', 'علي رضا', 'firouzja', 'alireza'], canonical: 'Firouzja', lichess: 'Firouzja2003', chesscom: 'Firouzja2003' },
    { terms: ['كاروانا', 'فابيانو', 'caruana', 'fabiano'], canonical: 'Caruana', lichess: 'FabianoCaruana', chesscom: 'FabianoCaruana' },
    { terms: ['جوكيش', 'غوكيش', 'دومراجو', 'gukesh', 'dommaraju'], canonical: 'Gukesh', lichess: 'GukeshD', chesscom: 'GukeshDommaraju' },
    { terms: ['سنداروف', 'سينداروف', 'سمداروف', 'سمنداروف', 'جافوخير', 'جافوخر', 'sindarov', 'javokhir'], canonical: 'Sindarov', lichess: 'Javokhir_Sindarov05', chesscom: 'Javokhir_Sindarov' },
    { terms: ['نوديربيك', 'نوديربك', 'عبدالستاروف', 'عبد الستاروف', 'عبدالساتوروف', 'عبد الساتوروف', 'nodirbek', 'abdusattorov'], canonical: 'Abdusattorov', lichess: 'ChessWarrior7197', chesscom: 'NodirbekAbdusattorov' },
    { terms: ['براغناناندا', 'براغناندا', 'براغ', 'برجناندا', 'praggnanandhaa', 'pragg', 'rpragchess'], canonical: 'Praggnanandhaa', chesscom: 'rpragchess' },
    { terms: ['إريغايسي', 'إريجايسي', 'اريغايسي', 'أرجون', 'ارجون', 'erigaisi', 'arjun'], canonical: 'Erigaisi', chesscom: 'ArjunErigaisi' },
    { terms: ['كايمر', 'كيمر', 'فنسنت', 'keymer', 'vincent'], canonical: 'Keymer' },
    { terms: ['وي يي', 'wei yi'], canonical: 'Wei Yi' },
    { terms: ['رابورت', 'ربور', 'rapport'], canonical: 'Rapport' },
    { terms: ['دودا', 'duda'], canonical: 'Duda' },
    { terms: ['كاسباروف', 'غاري', 'kasparov', 'garry'], canonical: 'Kasparov' },
    { terms: ['فيشر', 'بوبي', 'fischer', 'bobby'], canonical: 'Fischer' },
    { terms: ['تال', 'ميخائيل تال', 'tal', 'mikhail tal'], canonical: 'Tal' },
    { terms: ['كاربوف', 'أناتولي', 'اناطولي', 'karpov'], canonical: 'Karpov' },
    { terms: ['أناند', 'اناند', 'فيشواناثان', 'anand'], canonical: 'Anand' },
    { terms: ['أليخين', 'اليخين', 'alekhine'], canonical: 'Alekhine' },
    { terms: ['مورفي', 'بول مورفي', 'morphy'], canonical: 'Morphy' },
    { terms: ['ديب بلو', 'deep blue'], canonical: 'Deep Blue' },
    { terms: ['نيبو', 'نيفو', 'نيبومنياتشي', 'nepomniachtchi', 'nepo'], canonical: 'Nepomniachtchi', lichess: 'lachesisQ' },
    { terms: ['دينغ', 'ليرين', 'ding'], canonical: 'Ding' },
  ];

  app.post('/api/discovery/smart-search', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 220) : '';
      const era =
        req.body?.era === 'modern' || req.body?.era === 'classic' ? req.body.era : 'all';
      const minElo = Math.max(0, Math.min(3500, Number(req.body?.minElo) || 0));
      const maxPlies = Math.max(0, Math.min(400, Number(req.body?.maxPlies) || 0));
      const sourceFilter =
        req.body?.sourceFilter === 'broadcasts' ||
        req.body?.sourceFilter === 'masters' ||
        req.body?.sourceFilter === 'players'
          ? req.body.sourceFilter
          : 'all';
      const watchlist = Array.isArray(req.body?.watchlist)
        ? (req.body.watchlist as Array<{ platform: 'lichess' | 'chesscom'; username: string }>).slice(0, 6)
        : [];

      const qLower = rawQuery.toLowerCase();
      const matchedPlayers = PLAYER_ALIAS_MAP.filter((p) =>
        p.terms.some((term) => qLower.includes(term.toLowerCase()))
      );
      const matchedOpening = OPENING_FEN_MAP.find((op) =>
        op.keywords.some((kw) => qLower.includes(kw.toLowerCase()))
      );

      // Optional Gemini query interpretation when configured (fast 4s timeout)
      let aiSearchHints: {
        playerTerms?: string[];
        openingFen?: string;
        preferModern?: boolean;
        preferClassic?: boolean;
      } = {};
      const apiKeys = getConfiguredGeminiKeys();
      if (apiKeys.length > 0 && rawQuery.length >= 3) {
        try {
          const ai = getStoryClientForKey(apiKeys[0]);
          const aiResp = await Promise.race([
            ai.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents: `Parse this chess game request into search hints: "${rawQuery}"`,
              config: {
                systemInstruction:
                  'Extract English surname(s) of any chess players mentioned, whether modern (>=2015) or classic (<2015) era is implied, and optional opening ECO/FEN if an opening is requested. Keep JSON compact.',
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    playerTerms: { type: Type.ARRAY, items: { type: Type.STRING } },
                    era: { type: Type.STRING },
                  },
                },
              },
            }),
            waitMs(3500).then(() => null),
          ]);
          if (aiResp && 'text' in aiResp && aiResp.text) {
            const parsed = JSON.parse(aiResp.text) as { playerTerms?: string[]; era?: string };
            aiSearchHints = {
              playerTerms: Array.isArray(parsed.playerTerms) ? parsed.playerTerms : [],
              preferModern: parsed.era === 'modern',
              preferClassic: parsed.era === 'classic',
            };
          }
        } catch {
          // Optional enhancement; ignore errors cleanly
        }
      }

      const effectiveEra =
        era !== 'all'
          ? era
          : aiSearchHints.preferClassic || /قديم|تاريخ|كلاسيك|أسطوري|classic|historical|19\d\d|18\d\d/i.test(rawQuery)
          ? 'classic'
          : aiSearchHints.preferModern || /حديث|اليوم|بطولة|مباشر|modern|recent|202\d|live/i.test(rawQuery)
          ? 'modern'
          : 'all';

      const jobs: Array<Promise<DiscoveryGameItem[]>> = [];

      // 1. Live & Searched Lichess Official Broadcasts (Top SuperGM events + Player broadcast search)
      if (sourceFilter === 'all' || sourceFilter === 'broadcasts') {
        jobs.push(
          (async () => {
            const searchQueryTerms = Array.from(
              new Set([
                ...matchedPlayers.map((p) => p.canonical),
                ...(aiSearchHints.playerTerms || []),
                ...(/^[a-zA-Z0-9\s.'-]{3,40}$/.test(rawQuery) && matchedPlayers.length === 0 ? [rawQuery] : []),
              ])
            ).slice(0, 3);

            const [topListRes, ...searchTourRes] = await Promise.allSettled([
              fetchBroadcastListServer(16),
              ...searchQueryTerms.map((term) => fetchBroadcastSearchToursServer(term)),
            ]);

            const prioritizedTours: BroadcastTourSummary[] = [];
            const seenTourIds = new Set<string>();
            for (const sr of searchTourRes) {
              if (sr.status === 'fulfilled') {
                for (const t of sr.value.slice(0, 3)) {
                  if (!seenTourIds.has(t.id)) {
                    seenTourIds.add(t.id);
                    prioritizedTours.push(t);
                  }
                }
              }
            }
            if (topListRes.status === 'fulfilled') {
              for (const t of topListRes.value.slice(0, 6)) {
                if (!seenTourIds.has(t.id)) {
                  seenTourIds.add(t.id);
                  prioritizedTours.push(t);
                }
              }
            }

            const targetTours = prioritizedTours.slice(0, searchQueryTerms.length > 0 ? 5 : 4);
            const bundleSettled = await Promise.allSettled(
              targetTours.map(async (tour, idx) => {
                // Use full tournament PGN bundle primarily for top 2 explicit search matches or when round list is sparse
                if ((searchQueryTerms.length > 0 && idx < 2) || tour.rounds.length === 0) {
                  const fullGames = await fetchBroadcastTournamentGamesServer(tour.id, tour.name, 48).catch(
                    () => [] as DiscoveryGameItem[]
                  );
                  if (fullGames.length > 0) return fullGames;
                }
                const targetRound =
                  [...tour.rounds].reverse().find((r) => r.finished) ||
                  tour.rounds.find((r) => r.ongoing) ||
                  tour.rounds[tour.rounds.length - 1];
                if (targetRound?.id) {
                  return fetchBroadcastRoundGamesServer(targetRound.id, tour.name, 40);
                }
                return [];
              })
            );
            return bundleSettled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
          })().catch(() => [])
        );
      }

      // 2. Player Accounts (matched GMs on Chess.com & Lichess + user watchlist)
      if (sourceFilter === 'all' || sourceFilter === 'players') {
        const accountsToFetch: Array<{ platform: 'lichess' | 'chesscom'; username: string }> = [];
        for (const p of matchedPlayers) {
          if (p.chesscom) accountsToFetch.push({ platform: 'chesscom', username: p.chesscom });
          if (p.lichess) accountsToFetch.push({ platform: 'lichess', username: p.lichess });
        }
        for (const w of watchlist) {
          if (
            !accountsToFetch.some(
              (a) => a.platform === w.platform && a.username.toLowerCase() === w.username.toLowerCase()
            )
          ) {
            accountsToFetch.push(w);
          }
        }
        const capped = accountsToFetch.slice(0, 6);
        if (capped.length > 0) {
          jobs.push(
            (async () => {
              const resList = await Promise.allSettled(
                capped.map((acc) => syncSingleAccountServer(acc.platform, acc.username, 6))
              );
              return resList.flatMap((r) => (r.status === 'fulfilled' ? r.value.games : []));
            })().catch(() => [])
          );
        }
      }

      // 3. Lichess Masters OTB Explorer
      if (sourceFilter === 'all' || sourceFilter === 'masters') {
        jobs.push(
          (async () => {
            const fen =
              matchedOpening?.fen ||
              'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
            const expUrl = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&topGames=8`;
            const expRes = await fetch(expUrl, {
              headers: { Accept: 'application/json', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
              signal: AbortSignal.timeout(7000),
            });
            if (!expRes.ok) return [];
            const expData = (await expRes.json()) as {
              topGames?: Array<{
                id: string;
                winner?: string;
                white?: { name?: string; rating?: number };
                black?: { name?: string; rating?: number };
                year?: number;
                month?: string;
              }>;
            };
            const top = (expData.topGames || []).slice(0, 6);
            const pgnResults = await Promise.allSettled(
              top.map(async (tg) => {
                const pRes = await fetch(
                  `https://lichess.org/game/export/${encodeURIComponent(tg.id)}?clocks=false&evals=false`,
                  {
                    headers: { Accept: 'application/x-chess-pgn, text/plain', 'User-Agent': 'SilentMate-Chess-Studio/1.0' },
                    signal: AbortSignal.timeout(6000),
                  }
                );
                if (!pRes.ok) return null;
                const pgn = await pRes.text();
                return parsePgnToDiscoveryItem(pgn, {
                  idPrefix: `mast_${tg.id}`,
                  source: 'masters_db',
                  url: `https://lichess.org/${tg.id}`,
                  extraTags: [matchedOpening?.label || 'MastersOTB'],
                });
              })
            );
            return pgnResults
              .filter(
                (r): r is PromiseFulfilledResult<DiscoveryGameItem | null> =>
                  r.status === 'fulfilled' && r.value !== null
              )
              .map((r) => r.value!);
          })().catch(() => [])
        );
      }

      const settled = await Promise.allSettled(jobs);
      const allGames: DiscoveryGameItem[] = [];
      const seenIds = new Set<string>();
      for (const s of settled) {
        if (s.status === 'fulfilled') {
          for (const g of s.value) {
            if (!seenIds.has(g.id)) {
              seenIds.add(g.id);
              allGames.push(g);
            }
          }
        }
      }

      const searchTokens = Array.from(
        new Set([
          ...matchedPlayers.map((p) => p.canonical.toLowerCase()),
          ...(aiSearchHints.playerTerms || []).map((s) => s.toLowerCase()),
          ...String(qLower)
            .split(/\s+/)
            .filter((w: string) => w.length >= 3 && !/[\u0600-\u06FF]/.test(w)),
        ])
      );

      const scoredAll = allGames
        .filter((g) => {
          if (effectiveEra !== 'all' && g.era !== effectiveEra) return false;
          if (minElo > 0 && g.avgElo > 0 && g.avgElo < minElo) return false;
          if (maxPlies > 0 && g.totalPlies > maxPlies) return false;
          return true;
        })
        .map((g) => {
          let score = 0;
          let tokenHits = 0;
          const haystack = `${g.white} ${g.black} ${g.event} ${g.opening} ${g.eco} ${g.tags.join(' ')}`.toLowerCase();
          for (const tok of searchTokens) {
            if (haystack.includes(tok)) {
              score += 55;
              tokenHits++;
            }
          }
          if (matchedOpening && haystack.includes(matchedOpening.label.split(' ')[0].toLowerCase())) {
            score += 15;
          }
          if (g.result === '1-0' || g.result === '0-1') score += 5;
          if (g.avgElo >= 2700) score += 10;
          else if (g.avgElo >= 2500) score += 6;
          if (g.source === 'lichess_broadcast') score += 4;
          return { g, score, tokenHits };
        });

      const hasExactHits = searchTokens.length > 0 && scoredAll.some((x) => x.tokenHits > 0);
      const filteredFinal = hasExactHits ? scoredAll.filter((x) => x.tokenHits > 0) : scoredAll;

      const scored = filteredFinal
        .sort(
          (a, b) =>
            (b.score - a.score) ||
            b.g.date.localeCompare(a.g.date) ||
            (b.g.year - a.g.year) ||
            (b.g.avgElo - a.g.avgElo)
        )
        .slice(0, 30)
        .map((x) => x.g);

      return res.json({
        games: scored,
        detectedPlayers: matchedPlayers.map((p) => p.canonical),
        detectedOpening: matchedOpening?.label || null,
        effectiveEra,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Smart search failed.';
      return res.status(500).json({ error: msg, games: [] });
    }
  });

  app.post('/api/discovery/recent-finished', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const minElo = Math.max(0, Math.min(3500, Number(req.body?.minElo) || 0));
      const watchlist = (
        Array.isArray(req.body?.watchlist) ? req.body.watchlist : []
      ) as Array<{ platform: 'lichess' | 'chesscom'; username: string }>;

      const tours = await fetchBroadcastListServer(16).catch(() => []);
      const topTours = tours.slice(0, 5);

      const tourJobs = topTours.map(async (tour) => {
        const finishedRound = [...tour.rounds].reverse().find((r) => r.finished);
        const ongoingRound = tour.rounds.find((r) => r.ongoing);
        const preferredRound = finishedRound || ongoingRound || tour.rounds[tour.rounds.length - 1];

        let roundGames: DiscoveryGameItem[] = [];
        if (preferredRound?.id) {
          roundGames = await fetchBroadcastRoundGamesServer(preferredRound.id, tour.name, 36).catch(
            () => [] as DiscoveryGameItem[]
          );
        }
        const finishedInRound = roundGames.filter((g) => g.result !== '*' && g.totalPlies >= 8);
        if (finishedInRound.length > 0) return finishedInRound;

        // If ongoing round has 0 finished boards yet (e.g. single-board Championship match), fall back to full tour bundle
        return fetchBroadcastTournamentGamesServer(tour.id, tour.name, 28).catch(() => []);
      });

      const playerJobs = watchlist
        .slice(0, 8)
        .filter(
          (w) =>
            w &&
            (w.platform === 'lichess' || w.platform === 'chesscom') &&
            typeof w.username === 'string'
        )
        .map((w) => syncSingleAccountServer(w.platform, w.username.trim(), 4));

      const [roundSettled, playerSettled] = await Promise.all([
        Promise.allSettled(tourJobs),
        Promise.allSettled(playerJobs),
      ]);

      const collected: DiscoveryGameItem[] = [];
      const seen = new Set<string>();
      for (const r of roundSettled) {
        if (r.status === 'fulfilled') {
          for (const g of r.value) {
            if (g.result === '*' || g.totalPlies < 8) continue;
            if (!seen.has(g.id)) {
              seen.add(g.id);
              collected.push(g);
            }
          }
        }
      }
      for (const p of playerSettled) {
        if (p.status === 'fulfilled') {
          for (const g of p.value.games) {
            if (g.result === '*' || g.totalPlies < 8) continue;
            if (!seen.has(g.id)) {
              seen.add(g.id);
              collected.push(g);
            }
          }
        }
      }

      const filtered = collected
        .filter((g) => (minElo > 0 && g.avgElo > 0 ? g.avgElo >= minElo : minElo === 0 || g.avgElo === 0))
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            (b.year - a.year) ||
            (b.avgElo - a.avgElo)
        )
        .slice(0, 36);

      return res.json({ games: filtered });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to poll finished matches.';
      return res.status(500).json({ error: msg, games: [] });
    }
  });

  app.options('/api/tts', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.sendStatus(204);
  });

  app.get('/api/discovery/opening-explorer', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const fen = typeof req.query?.fen === 'string' ? req.query.fen.trim() : '';
      if (!fen) {
        return res.status(400).json({ error: 'FEN query parameter is required.' });
      }
      const explorerRes = await fetch(
        `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=5&topGames=0`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(7000),
        }
      );
      if (!explorerRes.ok) {
        return res.status(502).json({ error: 'Upstream opening explorer unavailable.' });
      }
      const data = await explorerRes.json();
      return res.json(data);
    } catch {
      return res.status(502).json({ error: 'Opening explorer request failed.' });
    }
  });

  // Server-side AI Chess Voiceover TTS (Gemini 3.8 Flash Lite TTS)
  app.post('/api/tts', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const lang = req.body?.lang === 'ar' ? 'ar' : 'en';
      const apiKeys = getConfiguredGeminiKeys();
      if (apiKeys.length === 0) {
        return res.status(422).json({
          error:
            lang === 'ar'
              ? 'مفتاح GEMINI_API_KEY غير مُعدّ في الخادم. أضف المفتاح في Settings > Secrets ثم أعد المحاولة.'
              : 'GEMINI_API_KEY is not configured in the server environment. Please add it in Settings > Secrets.',
        });
      }
      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!rawText) {
        return res.status(400).json({ error: 'Text is required for speech synthesis.' });
      }
      const text = rawText.slice(0, 420);
      const requestedVoice = typeof req.body?.voiceName === 'string' ? req.body.voiceName.trim() : '';
      const voiceName: AllowedGeminiVoice = (ALLOWED_GEMINI_VOICES as readonly string[]).includes(
        requestedVoice
      )
        ? (requestedVoice as AllowedGeminiVoice)
        : lang === 'ar'
        ? 'Charon'
        : 'Fenrir';
      const style =
        typeof req.body?.style === 'string' && req.body.style.trim()
          ? req.body.style.trim().slice(0, 220)
          : lang === 'ar'
          ? 'Clear, dramatic Arabic chess commentator with crisp pacing'
          : 'Clear, engaging grandmaster chess commentator with crisp pacing';

      const startOffset = ttsRoundRobinCursor % apiKeys.length;
      ttsRoundRobinCursor = (ttsRoundRobinCursor + 1) % 1_000_000;

      const ttsModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;
      let lastErr: unknown = null;

      outerTts: for (const modelName of ttsModels) {
        const totalTries = Math.max(3, apiKeys.length * 2);
        for (let attempt = 0; attempt < totalTries; attempt++) {
          const key = apiKeys[(startOffset + attempt) % apiKeys.length];
          const ttsAi = getTtsClientForKey(key);
          try {
            const runTtsCall = async (includeStyle: boolean) =>
              ttsAi.models.generateContent({
                model: modelName,
                contents: [
                  {
                    role: 'user',
                    parts: [
                      includeStyle
                        ? ({
                            text,
                            speechMetadata: { style },
                          } as { text: string; speechMetadata: { style: string } })
                        : { text },
                    ],
                  },
                ],
                config: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName },
                    },
                  },
                },
              });

            let response;
            try {
              response = await runTtsCall(true);
            } catch (styleErr) {
              const errMsg = styleErr instanceof Error ? styleErr.message : String(styleErr);
              if (/400|INVALID_ARGUMENT|speechMetadata|style/i.test(errMsg)) {
                response = await runTtsCall(false);
              } else {
                throw styleErr;
              }
            }

            const parts = response.candidates?.[0]?.content?.parts || [];
            const base64Audio = parts.find((p) => Boolean(p.inlineData?.data))?.inlineData?.data;
            if (!base64Audio) {
              lastErr = new Error('TTS model returned no audio data.');
              continue;
            }

            return res.json({
              audioBase64: base64Audio,
              mimeType: 'audio/wav',
              voiceName,
              model: modelName,
            });
          } catch (err) {
            lastErr = err;
            const transient = isTransientGeminiError(err);
            const keyIssue = isKeyOrQuotaError(err);
            if (!transient && !keyIssue) {
              break;
            }
            if (attempt < totalTries - 1) {
              await waitMs(transient ? 900 * Math.pow(1.8, Math.min(attempt, 2)) : 250);
            }
          }
        }
      }

      return res.status(422).json({
        error: formatGeminiError(lastErr, lang, 'TTS generation failed.'),
      });
    } catch (err) {
      const langFallback = req.body?.lang === 'ar' ? 'ar' : 'en';
      return res.status(422).json({
        error: formatGeminiError(err, langFallback, 'TTS generation failed.'),
      });
    }
  });

  app.options('/api/ai-story', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.sendStatus(204);
  });

  // Server-side Full-Game Segmented Chess Story & Analysis Generator (gemini-4-hydrogen)
  app.post('/api/ai-story', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const lang = req.body?.lang === 'ar' ? 'ar' : 'en';
      const apiKeys = getConfiguredGeminiKeys();
      if (apiKeys.length === 0) {
        return res.status(422).json({
          error:
            lang === 'ar'
              ? 'مفتاح GEMINI_API_KEY غير مُعدّ في الخادم. أضف المفتاح في Settings > Secrets ثم أعد المحاولة.'
              : 'GEMINI_API_KEY is not configured in the server environment. Please add it in Settings > Secrets.',
        });
      }
      const styleMode = req.body?.styleMode === 'shorts' ? 'shorts' : 'deep';
      const white = typeof req.body?.white === 'string' ? req.body.white.slice(0, 50) : 'White';
      const black = typeof req.body?.black === 'string' ? req.body.black.slice(0, 50) : 'Black';
      const whiteElo = typeof req.body?.whiteElo === 'string' ? req.body.whiteElo : '—';
      const blackElo = typeof req.body?.blackElo === 'string' ? req.body.blackElo : '—';
      const opening = typeof req.body?.opening === 'string' ? req.body.opening.slice(0, 90) : 'Chess Game';
      const eco = typeof req.body?.eco === 'string' ? req.body.eco.slice(0, 12) : '';
      const result = typeof req.body?.result === 'string' ? req.body.result.slice(0, 12) : '*';

      const rawMoves = Array.isArray(req.body?.moves) ? req.body.moves : [];
      if (rawMoves.length === 0) {
        return res.status(400).json({ error: 'Game moves are required to analyze.' });
      }

      const totalPlies = rawMoves.length;
      const moveDigest = rawMoves
        .slice(0, 140)
        .map((m: Record<string, unknown>) => {
          const ply = Number(m.ply) || 1;
          const mn = Number(m.moveNumber) || Math.ceil(ply / 2);
          const side = m.color === 'b' ? '...' : '.';
          const san = String(m.san || '');
          const cls = m.classification ? ` [${String(m.classification)}]` : '';
          const ev = m.evalText ? ` (${String(m.evalText)})` : '';
          const flags = [
            m.isCheckmate ? 'CHECKMATE' : m.isCheck ? 'check' : '',
            m.captured ? `x${String(m.captured)}` : '',
            m.to ? `@${String(m.to)}` : '',
            m.bestMoveSan && m.bestMoveSan !== san ? `best:${String(m.bestMoveSan)}` : '',
          ]
            .filter(Boolean)
            .join(',');
          const idea = m.tacticalIdea ? ` — ${String(m.tacticalIdea).slice(0, 90)}` : '';
          return `#${ply} ${mn}${side}${san}${cls}${ev}${flags ? ` {${flags}}` : ''}${idea}`;
        })
        .join('\n');

      const minMoveSegs = styleMode === 'shorts' ? 5 : 8;
      const maxMoveSegs = styleMode === 'shorts' ? 9 : 14;
      const wordsPerSeg = styleMode === 'shorts' ? '10 to 18 words' : '15 to 28 words';

      const systemInstruction =
        lang === 'ar'
          ? `أنت أستاذ كبير ومعلّق شطرنج عربي محترف. مهمتك تقسيم المباراة كاملة إلى فقرات تحليلية متسلسلة ومترابطة تُقرأ صوتياً وتُعرض على الشاشة مع حركة الرقعة.
قواعد صارمة:
1. ابدأ بفقرة intro (startPly=0, endPly=0) لتقديم اللاعبين والافتتاح.
2. قسّم جميع النقلات من 1 إلى ${totalPlies} إلى ${minMoveSegs} إلى ${maxMoveSegs} فقرة متتابعة بدون فجوات أو تداخل (بحيث endPly للفقرة + 1 = startPly للفقرة التالية).
3. جمّع النقلات الهادئة أو نقلات الافتتاح في فقرة واحدة بنطاق (مثلاً 1 إلى 6)، وأفرد للنقلات الحاسمة (التضحية، الخطأ الكارثي، النقلة العبقرية، الكش الحاسم) فقرة مستقلة بنقلة واحدة (startPly = endPly) تشرح الفكرة التكتيكية وماذا كان الرد الأفضل.
4. اختم بفقرة outro (startPly=${totalPlies + 1}, endPly=${totalPlies + 1}) تلخص حسم المباراة والنتيجة (${result}).
5. اجعل طول كل فقرة ${wordsPerSeg} باللغة العربية الفصحى الواضحة والحماسية والسهلة للنطق بدون رموز غريبة أو أقواس.`
          : `You are a Grandmaster chess broadcaster. Divide the entire game into cohesive, sequential narration segments designed to be spoken aloud and displayed in sync with the board.
Strict rules:
1. Start with an 'intro' segment (startPly=0, endPly=0) introducing the players and opening.
2. Partition ALL moves from ply 1 to ${totalPlies} into ${minMoveSegs} to ${maxMoveSegs} contiguous, non-overlapping move segments (next.startPly === prev.endPly + 1).
3. Group calm opening/buildup sequences into multi-move ranges (e.g. 1..6), while isolating critical turning points (sacrifices, blunders, brilliant moves, checkmates) into single-ply segments (startPly === endPly) explaining why it matters and the best idea.
4. End with an 'outro' segment (startPly=${totalPlies + 1}, endPly=${totalPlies + 1}) summarizing the decisive finish and result (${result}).
5. Keep each segment ${wordsPerSeg}, natural for spoken commentary with zero markdown or cryptic notation.`;

      const userPrompt = `Match: ${white} (${whiteElo}) vs ${black} (${blackElo})
Opening: ${eco} ${opening}
Result: ${result}
Total Plies: ${totalPlies}

Move Timeline:
${moveDigest}`;

      const startOffset = ttsRoundRobinCursor % apiKeys.length;
      ttsRoundRobinCursor = (ttsRoundRobinCursor + 1) % 1_000_000;

      const storyModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
      let lastErr: unknown = null;

      outerStory: for (const modelName of storyModels) {
        const totalTries = Math.max(3, apiKeys.length * 2);
        for (let attempt = 0; attempt < totalTries; attempt++) {
          const key = apiKeys[(startOffset + attempt) % apiKeys.length];
          const ai = getStoryClientForKey(key);
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: userPrompt,
              config: {
                systemInstruction,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    segments: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          phase: {
                            type: Type.STRING,
                            description: "One of: intro, opening, middlegame, tactic, endgame, outro",
                          },
                          title: {
                            type: Type.STRING,
                            description: 'Short 2-5 word segment title',
                          },
                          startPly: { type: Type.INTEGER },
                          endPly: { type: Type.INTEGER },
                          text: {
                            type: Type.STRING,
                            description: 'Spoken commentary & on-screen analysis text',
                          },
                          highlightSq: {
                            type: Type.STRING,
                            description: 'Optional target chess square like e4 or h7',
                          },
                        },
                        required: ['phase', 'title', 'startPly', 'endPly', 'text'],
                      },
                    },
                  },
                  required: ['segments'],
                },
              },
            });

            const rawJson = (response.text ?? '{}').trim();
            const parsed = JSON.parse(rawJson) as {
              segments?: Array<{
                phase?: string;
                title?: string;
                startPly?: number;
                endPly?: number;
                text?: string;
                highlightSq?: string;
              }>;
            };

            const rawList = Array.isArray(parsed.segments) ? parsed.segments : [];
            if (rawList.length === 0) {
              lastErr = new Error('Gemini returned empty story segments.');
              continue;
            }

            // Normalize strictly so intro (0), contiguous moves (1..totalPlies), and outro (totalPlies+1) never overlap
            const allowedPhases = new Set(['intro', 'opening', 'middlegame', 'tactic', 'endgame', 'outro']);
            const introRaw = rawList.find((s) => s.phase === 'intro' || Number(s.startPly) === 0);
            const outroRaw = rawList.find(
              (s) => s.phase === 'outro' || Number(s.startPly) > totalPlies
            );
            const middleRaw = rawList
              .filter(
                (s) =>
                  s !== introRaw &&
                  s !== outroRaw &&
                  Number(s.endPly) >= 1 &&
                  Number(s.startPly) <= totalPlies
              )
              .sort((a, b) => Number(a.startPly) - Number(b.startPly));

            const normalized: Array<{
              id: string;
              phase: 'intro' | 'opening' | 'middlegame' | 'tactic' | 'endgame' | 'outro';
              title: string;
              startPly: number;
              endPly: number;
              text: string;
              highlightSq?: string;
            }> = [];

            normalized.push({
              id: 'seg_intro',
              phase: 'intro',
              title:
                introRaw?.title?.trim() ||
                (lang === 'ar' ? 'تقديم المواجهة' : 'Match Introduction'),
              startPly: 0,
              endPly: 0,
              text:
                introRaw?.text?.trim() ||
                (lang === 'ar'
                  ? `مواجهة مثيرة بين ${white} و${black} في ${opening}.`
                  : `An exciting clash between ${white} and ${black} featuring the ${opening}.`),
            });

            let nextPly = 1;
            for (let idx = 0; idx < middleRaw.length; idx++) {
              if (nextPly > totalPlies) break;
              const item = middleRaw[idx];
              const isLastMiddle = idx === middleRaw.length - 1;
              const rawEnd = Math.max(nextPly, Math.min(totalPlies, Number(item.endPly) || nextPly));
              const endPly = isLastMiddle ? totalPlies : rawEnd;
              const phaseCandidate = String(item.phase || 'middlegame');
              const phase = (
                allowedPhases.has(phaseCandidate) && phaseCandidate !== 'intro' && phaseCandidate !== 'outro'
                  ? phaseCandidate
                  : nextPly <= 10
                  ? 'opening'
                  : nextPly >= Math.max(12, totalPlies - 10)
                  ? 'endgame'
                  : 'middlegame'
              ) as 'opening' | 'middlegame' | 'tactic' | 'endgame';

              const sq =
                typeof item.highlightSq === 'string' && /^[a-h][1-8]$/.test(item.highlightSq.trim())
                  ? item.highlightSq.trim()
                  : undefined;

              normalized.push({
                id: `seg_m_${nextPly}_${endPly}`,
                phase,
                title:
                  item.title?.trim() ||
                  (nextPly === endPly
                    ? lang === 'ar'
                      ? `نقلة ${Math.ceil(nextPly / 2)}`
                      : `Move ${Math.ceil(nextPly / 2)}`
                    : lang === 'ar'
                    ? `النقلات ${nextPly}–${endPly}`
                    : `Plies ${nextPly}–${endPly}`),
                startPly: nextPly,
                endPly,
                text: String(item.text || '').trim(),
                highlightSq: sq,
              });
              nextPly = endPly + 1;
            }

            if (nextPly <= totalPlies) {
              normalized.push({
                id: `seg_m_${nextPly}_${totalPlies}`,
                phase: 'endgame',
                title: lang === 'ar' ? 'الحسم والنهاية' : 'Decisive Finish',
                startPly: nextPly,
                endPly: totalPlies,
                text:
                  lang === 'ar'
                    ? `تتصاعد الأحداث في المراحل الأخيرة نحو حسم المواجهة بنتيجة ${result}.`
                    : `The final phase unfolds decisively toward the ${result} result.`,
              });
            }

            normalized.push({
              id: 'seg_outro',
              phase: 'outro',
              title: outroRaw?.title?.trim() || (lang === 'ar' ? 'خاتمة المباراة' : 'Game Summary'),
              startPly: totalPlies + 1,
              endPly: totalPlies + 1,
              text:
                outroRaw?.text?.trim() ||
                (lang === 'ar'
                  ? `انتهت المباراة بنتيجة ${result} بعد صراع تكتيكي رائع.`
                  : `The game concludes at ${result} after an instructive tactical battle.`),
            });

            return res.json({
              segments: normalized.filter((s) => s.text.length > 0),
              model: modelName,
            });
          } catch (err) {
            lastErr = err;
            const transient = isTransientGeminiError(err);
            const keyIssue = isKeyOrQuotaError(err);
            if (!transient && !keyIssue) {
              break outerStory;
            }
            if (attempt < totalTries - 1) {
              await waitMs(transient ? 900 * Math.pow(1.8, Math.min(attempt, 2)) : 250);
            }
          }
        }
      }

      return res.status(422).json({
        error: formatGeminiError(lastErr, lang, 'AI story analysis failed.'),
      });
    } catch (err) {
      const langFallback = req.body?.lang === 'ar' ? 'ar' : 'en';
      return res.status(422).json({
        error: formatGeminiError(err, langFallback, 'AI story analysis failed.'),
      });
    }
  });

  // Server-side Full-Tournament Multi-Game Story & Standings Commentary Generator (gemini-4-hydrogen)
  app.post('/api/ai-tournament-story', async (req, res) => {
    try {
      const lang = req.body?.lang === 'ar' ? 'ar' : 'en';
      const apiKeys = getConfiguredGeminiKeys();
      if (apiKeys.length === 0) {
        return res.status(422).json({
          error:
            lang === 'ar'
              ? 'مفتاح GEMINI_API_KEY غير مُعدّ في الخادم. أضف المفتاح في Settings > Secrets ثم أعد المحاولة.'
              : 'GEMINI_API_KEY is not configured in the server environment. Please add it in Settings > Secrets.',
        });
      }

      const styleMode = req.body?.styleMode === 'shorts' ? 'shorts' : 'deep';
      const tournamentName =
        typeof req.body?.tournamentName === 'string'
          ? req.body.tournamentName.slice(0, 120)
          : 'Chess Tournament';
      const rawGames = Array.isArray(req.body?.games) ? req.body.games.slice(0, 14) : [];
      if (rawGames.length === 0) {
        return res.status(400).json({ error: 'Tournament games list is required.' });
      }

      interface TournamentInputGame {
        chapterIndex: number;
        roundLabel: string;
        white: string;
        black: string;
        whiteElo: string;
        blackElo: string;
        opening: string;
        eco: string;
        result: string;
        startPly: number;
        endPly: number;
        totalPlies: number;
        climaxPly?: number;
        climaxSan?: string;
        climaxIdea?: string;
      }

      const games: TournamentInputGame[] = rawGames.map((g: Record<string, unknown>, idx: number) => ({
        chapterIndex: typeof g.chapterIndex === 'number' ? g.chapterIndex : idx,
        roundLabel: String(g.roundLabel || idx + 1).slice(0, 20),
        white: String(g.white || 'White').slice(0, 45),
        black: String(g.black || 'Black').slice(0, 45),
        whiteElo: String(g.whiteElo || '—'),
        blackElo: String(g.blackElo || '—'),
        opening: String(g.opening || 'Chess').slice(0, 70),
        eco: String(g.eco || '').slice(0, 12),
        result: String(g.result || '*').slice(0, 12),
        startPly: Math.max(1, Number(g.startPly) || 1),
        endPly: Math.max(1, Number(g.endPly) || Number(g.totalPlies) || 1),
        totalPlies: Math.max(1, Number(g.totalPlies) || 1),
        climaxPly: typeof g.climaxPly === 'number' ? g.climaxPly : undefined,
        climaxSan: typeof g.climaxSan === 'string' ? g.climaxSan.slice(0, 24) : undefined,
        climaxIdea: typeof g.climaxIdea === 'string' ? g.climaxIdea.slice(0, 110) : undefined,
      }));

      // Pre-compute running standings so Gemini reads accurate tournament standings per round
      const normKey = (n: string) =>
        n.replace(/\b(gm|im|fm|cm)\b/gi, '').replace(/[.,\-_/]+/g, ' ').toLowerCase().trim().split(/\s+/).sort().join(' ');
      const ptsMap = new Map<string, { name: string; pts: number }>();
      const roundLines: string[] = [];

      for (const g of games) {
        const wK = normKey(g.white);
        const bK = normKey(g.black);
        const wE = ptsMap.get(wK) || { name: g.white, pts: 0 };
        const bE = ptsMap.get(bK) || { name: g.black, pts: 0 };
        if (g.result === '1-0') wE.pts += 1;
        else if (g.result === '0-1') bE.pts += 1;
        else if (g.result === '1/2-1/2' || g.result === '½-½') {
          wE.pts += 0.5;
          bE.pts += 0.5;
        }
        ptsMap.set(wK, wE);
        if (bK !== wK) ptsMap.set(bK, bE);
        const leader = Array.from(ptsMap.values()).sort((a, b) => b.pts - a.pts)[0];
        roundLines.push(
          `Game #${g.chapterIndex} (Round ${g.roundLabel}): ${g.white} (${g.whiteElo}) vs ${g.black} (${g.blackElo}) | ${g.eco} ${g.opening} | Result: ${g.result} | Range plies ${g.startPly}..${g.endPly} | Climax: ${g.climaxSan || 'Endgame'} (ply ${g.climaxPly || g.endPly}) ${g.climaxIdea || ''} | Current Leader: ${leader?.name || g.white} (${leader?.pts ?? 0} pts)`
        );
      }

      const wordsHint = styleMode === 'shorts' ? '10 to 16 words' : '14 to 24 words';
      const systemInstruction =
        lang === 'ar'
          ? `أنت معلق بطولات شطرنج عالمي. مهمتك كتابة سيناريو صوتي متكامل لبطولة كاملة من ${games.length} مباريات.
قواعد صارمة:
1. فقرة intro واحدة (chapterIndex=0, phase='intro') تفتتح البطولة (${tournamentName}).
2. لكل مباراة c من 0 إلى ${games.length - 1}:
   - فقرة opening/middlegame في بداية لقطات المباراة (تغطي بداية المباراة).
   - فقرة tactic عند لحظة الذروة المذكورة للمباراة.
   - فقرة standings (phase='standings') قصيرة تقرأ نتيجة المباراة وترتيب الصدارة الحالي بعد الجولة!
3. فقرة outro واحدة (phase='outro', chapterIndex=${games.length - 1}) تختم البطولة وتعلن المتصدر/النتيجة النهائية.
4. اجعل كل فقرة واضحة ومشوقة وسهلة النطق بطول ${wordsHint} بالعربية الفصحى بدون رموز غريبة.`
          : `You are a world-championship chess commentator. Write a cohesive spoken script covering an entire ${games.length}-game tournament (${tournamentName}).
Strict rules:
1. One 'intro' segment (chapterIndex=0, phase='intro') introducing the tournament.
2. For EVERY game index c from 0 to ${games.length - 1}:
   - One 'opening' or 'middlegame' segment introducing the game matchup & opening.
   - One 'tactic' segment highlighting the climax moment provided.
   - One 'standings' segment (phase='standings') reading the game result and who leads the tournament after that round!
3. One final 'outro' segment (phase='outro', chapterIndex=${games.length - 1}) wrapping up the tournament.
4. Keep each segment ${wordsHint}, crisp for spoken TTS with zero markdown.`;

      const userPrompt = `Tournament: ${tournamentName} (${games.length} Games)
${roundLines.join('\n')}`;

      const startOffset = ttsRoundRobinCursor % apiKeys.length;
      ttsRoundRobinCursor = (ttsRoundRobinCursor + 1) % 1_000_000;
      const storyModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
      let lastErr: unknown = null;

      outerTour: for (const modelName of storyModels) {
        const totalTries = Math.max(2, apiKeys.length * 2);
        for (let attempt = 0; attempt < totalTries; attempt++) {
          const key = apiKeys[(startOffset + attempt) % apiKeys.length];
          const ai = getStoryClientForKey(key);
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: userPrompt,
              config: {
                systemInstruction,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    segments: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          chapterIndex: { type: Type.INTEGER },
                          phase: {
                            type: Type.STRING,
                            description: 'One of: intro, opening, middlegame, tactic, endgame, standings, outro',
                          },
                          title: { type: Type.STRING },
                          text: { type: Type.STRING },
                        },
                        required: ['chapterIndex', 'phase', 'title', 'text'],
                      },
                    },
                  },
                  required: ['segments'],
                },
              },
            });

            const parsed = JSON.parse((response.text ?? '{}').trim()) as {
              segments?: Array<{
                chapterIndex?: number;
                phase?: string;
                title?: string;
                text?: string;
              }>;
            };
            const rawList = Array.isArray(parsed.segments) ? parsed.segments : [];
            if (rawList.length === 0) {
              lastErr = new Error('Gemini returned empty tournament segments.');
              continue;
            }

            const introRaw = rawList.find((s) => s.phase === 'intro');
            const outroRaw = [...rawList].reverse().find((s) => s.phase === 'outro');

            const normalized: Array<{
              id: string;
              chapterIndex: number;
              phase: 'intro' | 'opening' | 'middlegame' | 'tactic' | 'endgame' | 'standings' | 'outro';
              title: string;
              startPly: number;
              endPly: number;
              text: string;
            }> = [];

            normalized.push({
              id: 'tour_intro',
              chapterIndex: 0,
              phase: 'intro',
              title: introRaw?.title?.trim() || (lang === 'ar' ? 'افتتاح البطولة' : 'Tournament Opening'),
              startPly: 0,
              endPly: 0,
              text:
                introRaw?.text?.trim() ||
                (lang === 'ar'
                  ? `أهلاً بكم في ملخص بطولة ${tournamentName} عبر ${games.length} مواجهات حاسمة.`
                  : `Welcome to the full recap of ${tournamentName} across ${games.length} decisive games.`),
            });

            for (const g of games) {
              const cSegs = rawList.filter((s) => Number(s.chapterIndex) === g.chapterIndex);
              const openSeg = cSegs.find((s) => s.phase === 'opening' || s.phase === 'middlegame');
              const tacticSeg = cSegs.find((s) => s.phase === 'tactic' || s.phase === 'endgame');
              const standSeg = cSegs.find((s) => s.phase === 'standings');

              const splitPly = Math.max(
                g.startPly,
                Math.min(g.endPly, g.climaxPly ?? Math.floor((g.startPly + g.endPly) / 2))
              );
              const secondStart = splitPly < g.endPly ? splitPly + 1 : splitPly;

              normalized.push({
                id: `tour_g${g.chapterIndex}_open`,
                chapterIndex: g.chapterIndex,
                phase: 'opening',
                title:
                  openSeg?.title?.trim() ||
                  (lang === 'ar' ? `جولة ${g.roundLabel}: البداية` : `Game ${g.chapterIndex + 1} · Opening`),
                startPly: g.startPly,
                endPly: splitPly,
                text:
                  openSeg?.text?.trim() ||
                  (lang === 'ar'
                    ? `في الجولة ${g.roundLabel}، يلتقي ${g.white} مع ${g.black} في ${g.opening}.`
                    : `In Round ${g.roundLabel}, ${g.white} faces ${g.black} in the ${g.opening}.`),
              });

              if (tacticSeg || splitPly < g.endPly) {
                normalized.push({
                  id: `tour_g${g.chapterIndex}_tactic`,
                  chapterIndex: g.chapterIndex,
                  phase: 'tactic',
                  title:
                    tacticSeg?.title?.trim() ||
                    (lang === 'ar' ? `لحظة الحسم · جولة ${g.roundLabel}` : `Game ${g.chapterIndex + 1} · Turning Point`),
                  startPly: splitPly < g.endPly ? secondStart : g.startPly,
                  endPly: g.endPly,
                  text:
                    tacticSeg?.text?.trim() ||
                    (lang === 'ar'
                      ? `تشتد المواجهة عند النقلة الحاسمة ${g.climaxSan || ''} لتنتهي بنتيجة ${g.result}.`
                      : `Tension peaks around ${g.climaxSan || 'the endgame'}, sealing a ${g.result} finish.`),
                });
              }

              normalized.push({
                id: `tour_g${g.chapterIndex}_standings`,
                chapterIndex: g.chapterIndex,
                phase: 'standings',
                title:
                  standSeg?.title?.trim() ||
                  (lang === 'ar' ? `نتيجة والترتيب · ج${g.roundLabel}` : `Game ${g.chapterIndex + 1} Standings`),
                startPly: g.endPly,
                endPly: g.endPly,
                text:
                  standSeg?.text?.trim() ||
                  (lang === 'ar'
                    ? `انتهت المباراة بنتيجة ${g.result}، ويتحدث جدول الترتيب الآن.`
                    : `The game finishes ${g.result}, updating the live tournament standings.`),
              });
            }

            const lastIdx = games[games.length - 1].chapterIndex;
            normalized.push({
              id: 'tour_outro',
              chapterIndex: lastIdx,
              phase: 'outro',
              title: outroRaw?.title?.trim() || (lang === 'ar' ? 'ختام البطولة' : 'Tournament Finale'),
              startPly: 9999,
              endPly: 9999,
              text:
                outroRaw?.text?.trim() ||
                (lang === 'ar'
                  ? `وهكذا يُسدل الستار على منافسات ${tournamentName} بالنتائج النهائية.`
                  : `That wraps up our complete tournament coverage of ${tournamentName}.`),
            });

            return res.json({
              segments: normalized.filter((s) => s.text.length > 0),
              model: modelName,
            });
          } catch (err) {
            lastErr = err;
            const transient = isTransientGeminiError(err);
            const keyIssue = isKeyOrQuotaError(err);
            if (!transient && !keyIssue) {
              break outerTour;
            }
            if (attempt < totalTries - 1) {
              await waitMs(transient ? 900 * Math.pow(1.8, Math.min(attempt, 2)) : 250);
            }
          }
        }
      }

      return res.status(422).json({
        error: formatGeminiError(lastErr, lang, 'AI tournament story analysis failed.'),
      });
    } catch (err) {
      const langFallback = req.body?.lang === 'ar' ? 'ar' : 'en';
      return res.status(422).json({
        error: formatGeminiError(err, langFallback, 'AI tournament story analysis failed.'),
      });
    }
  });

  app.post('/api/youtube-seo', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const lang = req.body?.lang === 'ar' ? 'ar' : 'en';
      const apiKeys = getConfiguredGeminiKeys();
      if (apiKeys.length === 0) {
        return res.status(422).json({
          error:
            lang === 'ar'
              ? 'مفتاح GEMINI_API_KEY غير مُعدّ في الخادم.'
              : 'GEMINI_API_KEY is not configured in the server environment.',
        });
      }

      const title = typeof req.body?.title === 'string' ? req.body.title.slice(0, 120) : '';
      const white = typeof req.body?.white === 'string' ? req.body.white.slice(0, 60) : 'White';
      const black = typeof req.body?.black === 'string' ? req.body.black.slice(0, 60) : 'Black';
      const whiteElo = typeof req.body?.whiteElo === 'string' ? req.body.whiteElo : '—';
      const blackElo = typeof req.body?.blackElo === 'string' ? req.body.blackElo : '—';
      const opening = typeof req.body?.opening === 'string' ? req.body.opening.slice(0, 90) : 'Chess';
      const eco = typeof req.body?.eco === 'string' ? req.body.eco.slice(0, 12) : '';
      const result = typeof req.body?.result === 'string' ? req.body.result.slice(0, 12) : '*';
      const aspectRatio = typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : '16:9';
      const chaptersText = typeof req.body?.chaptersText === 'string' ? req.body.chaptersText.slice(0, 1500) : '';
      const keyMoves = Array.isArray(req.body?.keyMoves)
        ? req.body.keyMoves.slice(0, 8).map((x: unknown) => String(x)).join(', ')
        : '';

      const systemInstruction =
        lang === 'ar'
          ? 'أنت خبير نمو قنوات شطرنج على يوتيوب. أنشئ 3 عناوين احترافية مثيرة غير متكررة، ووصفاً غنياً متوافقاً مع خوارزميات يوتيوب (مع تضمين الفصول الزمنية المرفقة كما هي)، وقائمة وسوم مفصولة بفواصل، باللغة العربية الفصحى الجذابة.'
          : 'You are a YouTube chess growth strategist. Generate 3 distinct high-CTR chess video titles, an engaging SEO YouTube description (preserving the exact timestamp chapters provided), and comma-separated tags.';

      const userPrompt = `Match: ${white} (${whiteElo}) vs ${black} (${blackElo})
Title hint: ${title}
Opening: ${eco} ${opening}
Result: ${result}
Format: ${aspectRatio === '9:16' ? 'YouTube Shorts (9:16)' : 'Standard YouTube Video'}
Key turning points: ${keyMoves || 'Instructive master battle'}
Exact Video Chapters:
${chaptersText}`;

      const startOffset = ttsRoundRobinCursor % apiKeys.length;
      ttsRoundRobinCursor = (ttsRoundRobinCursor + 1) % 1_000_000;
      const seoModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
      let lastErr: unknown = null;

      outerSeo: for (const modelName of seoModels) {
        const totalTries = Math.max(2, apiKeys.length * 2);
        for (let attempt = 0; attempt < totalTries; attempt++) {
          const key = apiKeys[(startOffset + attempt) % apiKeys.length];
          const ai = getStoryClientForKey(key);
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: userPrompt,
              config: {
                systemInstruction,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    titles: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    description: { type: Type.STRING },
                    tags: { type: Type.STRING },
                  },
                  required: ['titles', 'description', 'tags'],
                },
              },
            });

            const parsed = JSON.parse((response.text ?? '{}').trim()) as {
              titles?: string[];
              description?: string;
              tags?: string;
            };
            if (Array.isArray(parsed.titles) && parsed.titles.length > 0 && parsed.description) {
              return res.json({
                titles: parsed.titles.slice(0, 3),
                description: parsed.description,
                tags: parsed.tags || '',
              });
            }
          } catch (err) {
            lastErr = err;
            const transient = isTransientGeminiError(err);
            const keyIssue = isKeyOrQuotaError(err);
            if (!transient && !keyIssue) {
              break outerSeo;
            }
            if (attempt < totalTries - 1) {
              await waitMs(transient ? 700 : 200);
            }
          }
        }
      }

      return res.status(422).json({
        error: formatGeminiError(lastErr, lang, 'YouTube SEO generation failed.'),
      });
    } catch (err) {
      const langFallback = req.body?.lang === 'ar' ? 'ar' : 'en';
      return res.status(422).json({
        error: formatGeminiError(err, langFallback, 'YouTube SEO generation failed.'),
      });
    }
  });

async function saveSessionMeta(session: RenderSession) {
  await fsp.writeFile(
    path.join(session.dir, 'meta.json'),
    JSON.stringify({
      id: session.id,
      fps: session.fps,
      width: session.width,
      height: session.height,
      quality: session.quality,
      hasAudio: session.hasAudio,
      frameCount: session.frameCount,
      createdAt: session.createdAt,
    })
  );
}

async function getSession(id: string): Promise<RenderSession | null> {
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(id)) return null;
  const existing = sessions.get(id);
  if (existing) return existing;
  const dir = path.join(RENDER_ROOT, id);
  try {
    const raw = await fsp.readFile(path.join(dir, 'meta.json'), 'utf8');
    const parsed = JSON.parse(raw) as Omit<RenderSession, 'dir'>;
    const restored: RenderSession = { ...parsed, dir };
    sessions.set(id, restored);
    return restored;
  } catch {
    return null;
  }
}

  // Server-side FFmpeg render session start
  app.post('/api/video/session/start', async (req, res) => {
    try {
      cleanupOldSessions();
      const fps = Math.min(60, Math.max(15, Number(req.body?.fps) || 30));
      const width = Math.min(1920, Math.max(360, Number(req.body?.width) || 1280));
      const height = Math.min(1920, Math.max(360, Number(req.body?.height) || 720));
      const rawQuality = req.body?.quality;
      const quality: RenderSession['quality'] =
        rawQuality === 'fast' || rawQuality === 'high' ? rawQuality : 'standard';

      const id = crypto.randomUUID();
      const dir = path.join(RENDER_ROOT, id);
      await fsp.mkdir(dir, { recursive: true });

      const session: RenderSession = {
        id,
        dir,
        fps,
        width,
        height,
        quality,
        hasAudio: false,
        frameCount: 0,
        createdAt: Date.now(),
      };
      sessions.set(id, session);
      await saveSessionMeta(session);

      res.json({ sessionId: id });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create render session.';
      res.status(500).json({ error: msg });
    }
  });

  // Upload a single rendered JPEG frame
  app.post(
    '/api/video/session/:id/frame',
    express.raw({ type: ['image/jpeg', 'image/png', 'application/octet-stream'], limit: '15mb' }),
    async (req, res) => {
      const session = await getSession(req.params.id);
      if (!session) {
        return res.status(404).json({ error: 'Render session not found.' });
      }
      const index = Number(req.query.index);
      if (!Number.isInteger(index) || index < 0 || index > 200000) {
        return res.status(400).json({ error: 'Invalid frame index.' });
      }
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        return res.status(400).json({ error: 'Empty frame payload.' });
      }
      const padded = String(index).padStart(6, '0');
      const framePath = path.join(session.dir, `frame_${padded}.jpg`);
      await fsp.writeFile(framePath, buf);
      session.frameCount = Math.max(session.frameCount, index + 1);
      res.json({ ok: true, index });
    }
  );

  // Batch upload multiple JPEG frames in one binary HTTP request:
  // Header: uint32LE startIndex, uint32LE count, followed by `count` entries of [uint32LE len, bytes...]
  app.post(
    '/api/video/session/:id/frames',
    express.raw({ type: ['application/octet-stream'], limit: '40mb' }),
    async (req, res) => {
      try {
        const session = await getSession(req.params.id);
        if (!session) {
          return res.status(404).json({ error: 'Render session not found.' });
        }
        const buf = req.body as Buffer;
        if (!Buffer.isBuffer(buf) || buf.length < 8) {
          return res.status(400).json({ error: 'Invalid frame batch payload.' });
        }
        const startIndex = buf.readUInt32LE(0);
        const count = buf.readUInt32LE(4);
        if (count === 0 || count > 200 || startIndex + count > 200000) {
          return res.status(400).json({ error: 'Invalid batch header range.' });
        }

        let offset = 8;
        const writes: Promise<void>[] = [];
        for (let i = 0; i < count; i++) {
          if (offset + 4 > buf.length) {
            return res.status(400).json({ error: 'Truncated frame batch length.' });
          }
          const frameLen = buf.readUInt32LE(offset);
          offset += 4;
          if (frameLen === 0 || offset + frameLen > buf.length) {
            return res.status(400).json({ error: 'Truncated frame bytes in batch.' });
          }
          const frameIndex = startIndex + i;
          const padded = String(frameIndex).padStart(6, '0');
          const framePath = path.join(session.dir, `frame_${padded}.jpg`);
          const slice = buf.subarray(offset, offset + frameLen);
          offset += frameLen;
          writes.push(fsp.writeFile(framePath, slice));
        }

        await Promise.all(writes);
        session.frameCount = Math.max(session.frameCount, startIndex + count);
        res.json({ ok: true, startIndex, count });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Batch upload error.';
        res.status(500).json({ error: msg });
      }
    }
  );

  // Upload mixed WAV audio track
  app.post(
    '/api/video/session/:id/audio',
    express.raw({ type: ['audio/wav', 'audio/wave', 'application/octet-stream'], limit: '150mb' }),
    async (req, res) => {
      const session = await getSession(req.params.id);
      if (!session) {
        return res.status(404).json({ error: 'Render session not found.' });
      }
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length < 44) {
        return res.status(400).json({ error: 'Invalid WAV audio payload.' });
      }
      await fsp.writeFile(path.join(session.dir, 'audio.wav'), buf);
      session.hasAudio = true;
      await saveSessionMeta(session);
      res.json({ ok: true });
    }
  );

  // Encode frames + WAV into MP4 via FFmpeg libx264 + AAC
  app.post('/api/video/session/:id/encode', async (req, res) => {
    const session = await getSession(req.params.id);
    if (!session) {
      return res.status(404).json({ error: 'Render session not found.' });
    }
    if (session.frameCount === 0) {
      const files = await fsp.readdir(session.dir).catch(() => []);
      const jpgCount = files.filter((f) => f.startsWith('frame_') && f.endsWith('.jpg')).length;
      if (jpgCount === 0) {
        return res.status(400).json({ error: 'No frames uploaded for encoding.' });
      }
      session.frameCount = jpgCount;
    }

    const outPath = path.join(session.dir, 'output.mp4');
    const args: string[] = [
      '-y',
      '-framerate',
      String(session.fps),
      '-i',
      path.join(session.dir, 'frame_%06d.jpg'),
    ];

    if (session.hasAudio) {
      args.push('-i', path.join(session.dir, 'audio.wav'));
    }

    const ffPreset =
      session.quality === 'fast' ? 'veryfast' : session.quality === 'high' ? 'slow' : 'fast';
    const ffCrf = session.quality === 'fast' ? '23' : session.quality === 'high' ? '14' : '18';
    const audioBitrate =
      session.quality === 'fast' ? '128k' : session.quality === 'high' ? '256k' : '192k';

    args.push(
      '-c:v',
      'libx264',
      '-preset',
      ffPreset,
      '-crf',
      ffCrf,
      '-pix_fmt',
      'yuv420p',
      '-vf',
      `scale=${session.width}:${session.height}:flags=lanczos`
    );

    if (session.hasAudio) {
      args.push('-c:a', 'aac', '-b:a', audioBitrate, '-shortest');
    }

    args.push('-movflags', '+faststart', outPath);

    try {
      await new Promise<void>((resolve, reject) => {
        const ff = spawn('/usr/bin/ffmpeg', args);
        let stderr = '';
        ff.stderr.on('data', (chunk) => {
          stderr += String(chunk);
        });
        ff.on('error', (err) => reject(err));
        ff.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-400)}`));
        });
      });

      const stat = await fsp.stat(outPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(stat.size));
      const stream = fs.createReadStream(outPath);
      stream.pipe(res);
      stream.on('close', () => {
        sessions.delete(session.id);
        fsp.rm(session.dir, { recursive: true, force: true }).catch(() => {});
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'FFmpeg encoding failed.';
      res.status(500).json({ error: msg });
    }
  });

  // Cancel / clean up session
  app.delete('/api/video/session/:id', async (req, res) => {
    const session = sessions.get(req.params.id);
    if (session) {
      sessions.delete(session.id);
      await fsp.rm(session.dir, { recursive: true, force: true }).catch(() => {});
    }
    res.json({ ok: true });
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR ??= 'true';
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SilentMate server listening on http://localhost:${PORT}`);
  });
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
}

startServer().catch((err) => {
  console.error('Failed to start SilentMate server:', err);
  process.exit(1);
});
