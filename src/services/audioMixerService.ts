import type { GameMove, MusicTrackId, ParsedGame, VideoSettings } from '../types/chess';
import { computeTimeline } from './videoFrameRenderer';

const SAMPLE_RATE = 44100;

let sharedAudioCtx: AudioContext | null = null;

function getLiveAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function scheduleWoodTap(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number, heavy = false) {
  // Resonant low wood body
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(heavy ? 165 : 220, time);
  osc.frequency.exponentialRampToValueAtTime(heavy ? 68 : 95, time + 0.065);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(volume * (heavy ? 0.85 : 0.65), time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.075);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.085);

  // Crisp transient click
  const clickLen = Math.floor(ctx.sampleRate * 0.025);
  const buf = ctx.createBuffer(1, clickLen, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < clickLen; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (clickLen * 0.25));
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = heavy ? 1100 : 1650;
  filter.Q.value = 1.4;

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(volume * (heavy ? 0.55 : 0.4), time);
  nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.025);

  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(dest);
  noise.start(time);
}

function scheduleCheckPing(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(880, time);
  osc.frequency.exponentialRampToValueAtTime(660, time + 0.22);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(volume * 0.38, time + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.26);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.28);
}

function scheduleCheckmateChord(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number) {
  const freqs = [220, 277.18, 329.63, 440]; // A major dramatic finale chord
  for (const f of freqs) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, time);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume * 0.22, time + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 1.6);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 1.65);
  }
}

function scheduleCheckmateSubBass(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number) {
  const sub = ctx.createOscillator();
  const gain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(95, time);
  sub.frequency.exponentialRampToValueAtTime(36, time + 0.62);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(volume * 0.48, time + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.68);

  sub.connect(gain);
  gain.connect(dest);
  sub.start(time);
  sub.stop(time + 0.72);
}

function scheduleTransitionWhoosh(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number) {
  const dur = 0.34;
  const len = Math.max(128, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 1337;
  let b0 = 0;
  let b1 = 0;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    b0 = 0.92 * b0 + white * 0.08;
    b1 = 0.72 * b1 + b0 * 0.28;
    const env = Math.sin((i / len) * Math.PI);
    data[i] = b1 * env;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(1.8, time);
  filter.frequency.setValueAtTime(220, time);
  filter.frequency.exponentialRampToValueAtTime(1400, time + dur * 0.45);
  filter.frequency.exponentialRampToValueAtTime(340, time + dur);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(volume * 0.28, time + dur * 0.42);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + dur + 0.02);
}

function schedulePromotionShimmer(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number) {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, idx) => {
    const t = time + idx * 0.045;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume * 0.24, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.3);
  });
}

export function playLiveMoveSound(move: Partial<GameMove>, volume = 0.7) {
  const ctx = getLiveAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  scheduleMoveSfx(ctx, ctx.destination, now, move, volume);
}

export function playLiveGhostPing(volume = 0.55) {
  const ctx = getLiveAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  scheduleGhostPing(ctx, ctx.destination, now, volume);
}

export function playLiveAudioTest(
  track: MusicTrackId,
  musicVolume = 0.5,
  sfxVolume = 0.7,
  soundEffects = true,
  musicEnabled = true,
  customMusicDataUrl?: string
) {
  const ctx = getLiveAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.02;

  if (soundEffects && sfxVolume > 0.01) {
    scheduleWoodTap(ctx, ctx.destination, now, sfxVolume, false);
    scheduleWoodTap(ctx, ctx.destination, now + 0.32, sfxVolume, true);
  }

  if (musicEnabled && track !== 'none' && musicVolume > 0.01) {
    if (customMusicDataUrl) {
      try {
        const ab = decodeBase64AudioToArrayBuffer(customMusicDataUrl);
        ctx.decodeAudioData(ab.slice(0)).then((decoded) => {
          const src = ctx.createBufferSource();
          src.buffer = decoded;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, ctx.currentTime);
          g.gain.linearRampToValueAtTime(musicVolume * 0.42, ctx.currentTime + 0.15);
          g.gain.setValueAtTime(musicVolume * 0.42, ctx.currentTime + 1.4);
          g.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 1.9);
          src.connect(g);
          g.connect(ctx.destination);
          src.start(ctx.currentTime, 0, Math.min(decoded.duration, 1.95));
        }).catch(() => {});
        return;
      } catch {
        // fall through to built-in chord preview
      }
    }

    const freqs =
      track === 'electronic_pulse'
        ? [110, 220, 329.63]
        : track === 'grandmaster_piano'
        ? [261.63, 329.63, 392.0]
        : track === 'epic_orchestral'
        ? [146.83, 220.0, 293.66, 440.0]
        : track === 'lofi_chill_chess'
        ? [196.0, 246.94, 293.66, 369.99]
        : track === 'arabesque_oud_pulse'
        ? [146.83, 155.56, 196.0, 220.0] // Hijaz preview
        : track === 'dark_suspense_bass'
        ? [73.42, 110.0, 155.56]
        : [146.83, 220.0, 261.63];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type =
        track === 'electronic_pulse' || track === 'dark_suspense_bass'
          ? 'sawtooth'
          : track === 'lofi_chill_chess'
          ? 'sine'
          : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(musicVolume * 0.16, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.15);
    });
  }
}

function scheduleMoveSfx(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  move: Partial<GameMove>,
  volume: number,
  checkmateSubBassEnabled = true
) {
  if (move.isCheckmate) {
    scheduleWoodTap(ctx, dest, time, volume, true);
    scheduleCheckmateChord(ctx, dest, time + 0.05, volume);
    if (checkmateSubBassEnabled) {
      scheduleCheckmateSubBass(ctx, dest, time + 0.01, volume);
    }
    return;
  }
  if (move.isCastleKingside || move.isCastleQueenside) {
    scheduleWoodTap(ctx, dest, time, volume, false);
    scheduleWoodTap(ctx, dest, time + 0.09, volume, false);
    return;
  }
  if (move.captured || move.isEnPassant) {
    scheduleWoodTap(ctx, dest, time, volume, true);
  } else {
    scheduleWoodTap(ctx, dest, time, volume, false);
  }
  if (move.promotion) {
    schedulePromotionShimmer(ctx, dest, time + 0.03, volume);
  }
  if (move.isCheck) {
    scheduleCheckPing(ctx, dest, time + 0.04, volume);
  }
}

function scheduleCountdownTick(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number, finalTick = false) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(finalTick ? 987.77 : 659.25, time);
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(volume * 0.25, time + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.16);
}

let activeLiveVoiceSource: AudioBufferSourceNode | null = null;

export function stopLiveVoiceover() {
  if (activeLiveVoiceSource) {
    try {
      activeLiveVoiceSource.stop();
    } catch {
      // ignore if already stopped
    }
    activeLiveVoiceSource = null;
  }
}

export function playVoiceoverClipBase64(base64OrDataUrl: string, volume = 0.95) {
  const ctx = getLiveAudioContext();
  if (!ctx || !base64OrDataUrl) return;
  const rawB64 = base64OrDataUrl.includes(',') ? base64OrDataUrl.split(',')[1] : base64OrDataUrl;
  try {
    const bin = atob(rawB64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    ctx.decodeAudioData(bytes.buffer.slice(0)).then((decoded) => {
      stopLiveVoiceover();
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      const g = ctx.createGain();
      g.gain.value = volume;
      src.connect(g);
      g.connect(ctx.destination);
      src.onended = () => {
        if (activeLiveVoiceSource === src) {
          activeLiveVoiceSource = null;
        }
      };
      activeLiveVoiceSource = src;
      src.start();
    }).catch(() => {});
  } catch {
    // ignore invalid base64
  }
}

interface LiveMusicSession {
  token: number;
  bus: GainNode;
  sources: AudioNode[];
  timerId: number | null;
}

let liveMusicSession: LiveMusicSession | null = null;
let liveMusicTokenCounter = 0;

export function stopLiveBackgroundMusic() {
  liveMusicTokenCounter++;
  if (!liveMusicSession) return;
  if (liveMusicSession.timerId !== null) {
    window.clearInterval(liveMusicSession.timerId);
  }
  for (const node of liveMusicSession.sources) {
    try {
      if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
        (node as AudioScheduledSourceNode).stop();
      }
      node.disconnect();
    } catch {
      // ignore stopped nodes
    }
  }
  try {
    liveMusicSession.bus.disconnect();
  } catch {
    // ignore
  }
  liveMusicSession = null;
}

export function updateLiveBackgroundMusicMix(
  volume: number,
  musicEnabled: boolean,
  isVoiceSpeaking = false
) {
  if (!liveMusicSession) return;
  const ctx = getLiveAudioContext();
  if (!ctx) return;
  const normal = musicEnabled ? Math.max(0, Math.min(1, volume)) * 0.42 : 0;
  const target = isVoiceSpeaking ? normal * 0.24 : normal;
  liveMusicSession.bus.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
}

export function startLiveBackgroundMusic(
  track: MusicTrackId,
  volume: number,
  musicEnabled = true,
  customMusicDataUrl?: string,
  offsetSec = 0
) {
  stopLiveBackgroundMusic();
  if (!musicEnabled || track === 'none' || volume <= 0.01) return;

  const ctx = getLiveAudioContext();
  if (!ctx) return;
  const token = ++liveMusicTokenCounter;

  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.001, ctx.currentTime);
  bus.gain.linearRampToValueAtTime(Math.max(0, Math.min(1, volume)) * 0.42, ctx.currentTime + 0.35);
  bus.connect(ctx.destination);

  const session: LiveMusicSession = { token, bus, sources: [], timerId: null };
  liveMusicSession = session;

  if (customMusicDataUrl) {
    try {
      const ab = decodeBase64AudioToArrayBuffer(customMusicDataUrl);
      ctx
        .decodeAudioData(ab.slice(0))
        .then((decoded) => {
          if (liveMusicTokenCounter !== token || liveMusicSession !== session) return;
          const src = ctx.createBufferSource();
          src.buffer = decoded;
          src.loop = true;
          src.connect(bus);
          const safeOffset = decoded.duration > 0.2 ? Math.max(0, offsetSec) % decoded.duration : 0;
          src.start(ctx.currentTime, safeOffset);
          session.sources.push(src);
        })
        .catch(() => {
          // If custom file fails to decode, keep silent rather than crashing live playback
        });
      return;
    } catch {
      return;
    }
  }

  const chords = MUSIC_PROGRESSIONS[track];
  const barLen = getTrackBarLen(track);
  let barIdx = 0;

  const scheduleBar = (t: number) => {
    if (liveMusicTokenCounter !== token || liveMusicSession !== session) return;
    const chord = chords[barIdx % chords.length];
    barIdx++;
    scheduleMusicBarForTrack(ctx, bus, track, chord, t, barLen, t + barLen + 0.05, (node) =>
      session.sources.push(node)
    );
    if (session.sources.length > 72) {
      session.sources.splice(0, session.sources.length - 48);
    }
  };

  let nextBarStart = ctx.currentTime + 0.04;
  scheduleBar(nextBarStart);
  nextBarStart += barLen;

  session.timerId = window.setInterval(() => {
    if (liveMusicTokenCounter !== token || liveMusicSession !== session) return;
    while (nextBarStart < ctx.currentTime + 1.0) {
      scheduleBar(nextBarStart);
      nextBarStart += barLen;
    }
  }, 350);
}

const MUSIC_PROGRESSIONS: Record<Exclude<MusicTrackId, 'none'>, number[][]> = {
  cinematic_tension: [
    [146.83, 220.0, 261.63, 349.23],
    [130.81, 196.0, 246.94, 329.63],
    [116.54, 174.61, 220.0, 293.66],
    [110.0, 164.81, 220.0, 277.18],
  ],
  grandmaster_piano: [
    [130.81, 196.0, 246.94, 329.63],
    [110.0, 164.81, 220.0, 293.66],
    [174.61, 220.0, 261.63, 349.23],
    [146.83, 196.0, 246.94, 329.63],
  ],
  electronic_pulse: [
    [110.0, 220.0, 261.63, 329.63],
    [130.81, 261.63, 329.63, 392.0],
    [146.83, 293.66, 349.23, 440.0],
    [123.47, 246.94, 293.66, 392.0],
  ],
  minimal_strings: [
    [146.83, 220.0, 293.66],
    [130.81, 196.0, 261.63],
    [116.54, 174.61, 233.08],
    [110.0, 164.81, 220.0],
  ],
  epic_orchestral: [
    [146.83, 220.0, 293.66, 440.0], // Dm power
    [116.54, 174.61, 233.08, 349.23], // Bb heroic
    [130.81, 196.0, 261.63, 392.0], // C triumph
    [110.0, 164.81, 220.0, 329.63], // Am dramatic
  ],
  lofi_chill_chess: [
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [164.81, 196.0, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
  ],
  arabesque_oud_pulse: [
    [146.83, 155.56, 185.0, 220.0], // D Hijaz (D - Eb - F# - A)
    [130.81, 155.56, 196.0, 233.08], // Cm color
    [146.83, 185.0, 220.0, 293.66], // D Hijaz upper
    [110.0, 146.83, 155.56, 220.0], // Pedal resolution
  ],
  dark_suspense_bass: [
    [73.42, 110.0, 146.83, 155.56], // D minor b2 tension
    [65.41, 98.0, 130.81, 155.56],
    [61.74, 92.5, 130.81, 146.83],
    [55.0, 82.41, 110.0, 138.59],
  ],
};

function getTrackBarLen(track: Exclude<MusicTrackId, 'none'>): number {
  if (track === 'electronic_pulse') return 2.1;
  if (track === 'grandmaster_piano') return 3.0;
  if (track === 'epic_orchestral') return 2.5;
  if (track === 'lofi_chill_chess') return 2.9;
  if (track === 'arabesque_oud_pulse') return 2.8;
  if (track === 'dark_suspense_bass') return 2.6;
  return 3.2;
}

function scheduleMusicBarForTrack(
  ctx: BaseAudioContext,
  bus: AudioNode,
  track: Exclude<MusicTrackId, 'none'>,
  chord: number[],
  t: number,
  barLen: number,
  maxDurationSec: number,
  onNode?: (node: AudioNode) => void
) {
  const segEnd = Math.min(maxDurationSec, t + barLen);

  if (track === 'cinematic_tension' || track === 'minimal_strings') {
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(idx === 0 ? 360 : 760, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.12, Math.min(segEnd, t + 0.6));
      g.gain.setValueAtTime(idx === 0 ? 0.22 : 0.12, Math.max(t + 0.6, segEnd - 0.5));
      g.gain.linearRampToValueAtTime(0.001, segEnd);
      osc.connect(filter);
      filter.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(segEnd + 0.05);
      onNode?.(osc);
    });
  } else if (track === 'grandmaster_piano') {
    const step = barLen / 4;
    chord.forEach((freq, idx) => {
      const noteStart = t + idx * step;
      if (noteStart >= maxDurationSec) return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 1.5, noteStart);
      g.gain.setValueAtTime(0.001, noteStart);
      g.gain.linearRampToValueAtTime(0.24, noteStart + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, Math.min(maxDurationSec, noteStart + 1.8));
      osc.connect(g);
      g.connect(bus);
      osc.start(noteStart);
      osc.stop(Math.min(maxDurationSec, noteStart + 1.85));
      onNode?.(osc);
    });
  } else if (track === 'electronic_pulse') {
    const step = barLen / 8;
    for (let s = 0; s < 8; s++) {
      const nt = t + s * step;
      if (nt >= maxDurationSec) break;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(chord[s % chord.length], nt);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, nt);
      filter.frequency.exponentialRampToValueAtTime(280, nt + step * 0.8);
      g.gain.setValueAtTime(0.001, nt);
      g.gain.linearRampToValueAtTime(0.18, nt + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, Math.min(maxDurationSec, nt + step * 0.85));
      osc.connect(filter);
      filter.connect(g);
      g.connect(bus);
      osc.start(nt);
      osc.stop(Math.min(maxDurationSec, nt + step * 0.9));
      onNode?.(osc);
    }
  } else if (track === 'epic_orchestral') {
    // Rich heroic brass swell + rhythmic low ostinato
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(idx === 0 ? 420 : 1200, t);
      filter.frequency.linearRampToValueAtTime(idx === 0 ? 680 : 1900, Math.min(segEnd, t + 1.0));
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.13, Math.min(segEnd, t + 0.35));
      g.gain.setValueAtTime(idx === 0 ? 0.24 : 0.13, Math.max(t + 0.4, segEnd - 0.35));
      g.gain.linearRampToValueAtTime(0.001, segEnd);
      osc.connect(filter);
      filter.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(segEnd + 0.05);
      onNode?.(osc);
    });
  } else if (track === 'lofi_chill_chess') {
    // Warm electric-piano style chords + mellow soft kick pulse
    chord.forEach((freq) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(850, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, Math.min(segEnd, t + 0.08));
      g.gain.exponentialRampToValueAtTime(0.001, segEnd);
      osc.connect(filter);
      filter.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(segEnd + 0.04);
      onNode?.(osc);
    });
    const beatStep = barLen / 4;
    for (let b = 0; b < 4; b++) {
      const bt = t + b * beatStep;
      if (bt >= maxDurationSec) break;
      const thump = ctx.createOscillator();
      const tg = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(b % 2 === 0 ? 92 : 68, bt);
      thump.frequency.exponentialRampToValueAtTime(40, bt + 0.12);
      tg.gain.setValueAtTime(0.001, bt);
      tg.gain.linearRampToValueAtTime(0.18, bt + 0.01);
      tg.gain.exponentialRampToValueAtTime(0.001, Math.min(maxDurationSec, bt + 0.18));
      thump.connect(tg);
      tg.connect(bus);
      thump.start(bt);
      thump.stop(Math.min(maxDurationSec, bt + 0.2));
      onNode?.(thump);
    }
  } else if (track === 'arabesque_oud_pulse') {
    // Deep D drone + plucked Hijaz maqam melody steps
    const drone = ctx.createOscillator();
    const df = ctx.createBiquadFilter();
    const dg = ctx.createGain();
    drone.type = 'triangle';
    drone.frequency.setValueAtTime(chord[0] * 0.5, t);
    df.type = 'lowpass';
    df.frequency.setValueAtTime(340, t);
    dg.gain.setValueAtTime(0.001, t);
    dg.gain.linearRampToValueAtTime(0.2, Math.min(segEnd, t + 0.3));
    dg.gain.linearRampToValueAtTime(0.001, segEnd);
    drone.connect(df);
    df.connect(dg);
    dg.connect(bus);
    drone.start(t);
    drone.stop(segEnd + 0.05);
    onNode?.(drone);

    const step = barLen / 6;
    const pattern = [0, 1, 2, 3, 2, 1];
    for (let s = 0; s < 6; s++) {
      const nt = t + s * step;
      if (nt >= maxDurationSec) break;
      const pl = ctx.createOscillator();
      const pf = ctx.createBiquadFilter();
      const pg = ctx.createGain();
      pl.type = 'sawtooth';
      pl.frequency.setValueAtTime(chord[pattern[s]] * 1.5, nt);
      pf.type = 'bandpass';
      pf.frequency.setValueAtTime(1100, nt);
      pf.Q.setValueAtTime(1.6, nt);
      pg.gain.setValueAtTime(0.001, nt);
      pg.gain.linearRampToValueAtTime(0.15, nt + 0.015);
      pg.gain.exponentialRampToValueAtTime(0.001, Math.min(maxDurationSec, nt + step * 0.92));
      pl.connect(pf);
      pf.connect(pg);
      pg.connect(bus);
      pl.start(nt);
      pl.stop(Math.min(maxDurationSec, nt + step * 0.95));
      onNode?.(pl);
    }
  } else if (track === 'dark_suspense_bass') {
    // Sub-bass thriller pulse + eerie high harmonic bell
    const sub = ctx.createOscillator();
    const sf = ctx.createBiquadFilter();
    const sg = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(chord[0], t);
    sf.type = 'lowpass';
    sf.frequency.setValueAtTime(260, t);
    sg.gain.setValueAtTime(0.001, t);
    sg.gain.linearRampToValueAtTime(0.26, Math.min(segEnd, t + 0.25));
    sg.gain.linearRampToValueAtTime(0.001, segEnd);
    sub.connect(sf);
    sf.connect(sg);
    sg.connect(bus);
    sub.start(t);
    sub.stop(segEnd + 0.05);
    onNode?.(sub);

    const bellTime = t + barLen * 0.45;
    if (bellTime < maxDurationSec) {
      const bell = ctx.createOscillator();
      const bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(chord[3] * 2, bellTime);
      bg.gain.setValueAtTime(0.001, bellTime);
      bg.gain.linearRampToValueAtTime(0.1, bellTime + 0.02);
      bg.gain.exponentialRampToValueAtTime(0.001, Math.min(maxDurationSec, bellTime + 1.2));
      bell.connect(bg);
      bg.connect(bus);
      bell.start(bellTime);
      bell.stop(Math.min(maxDurationSec, bellTime + 1.25));
      onNode?.(bell);
    }
  }
}

async function scheduleBackgroundMusic(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  track: MusicTrackId,
  durationSec: number,
  volume: number,
  duckWindows: Array<{ start: number; end: number }> = [],
  musicEnabled = true,
  customMusicDataUrl?: string
) {
  if (!musicEnabled || track === 'none' || volume <= 0.01) return;

  const normalGain = volume * 0.42;
  const duckedGain = normalGain * 0.24;
  const musicBus = ctx.createGain();
  musicBus.gain.setValueAtTime(0.001, 0);
  musicBus.gain.linearRampToValueAtTime(normalGain, Math.min(1.2, durationSec * 0.2));

  // Duck background music cleanly whenever AI voiceover narration plays
  const sorted = [...duckWindows].sort((a, b) => a.start - b.start);
  for (const w of sorted) {
    const ds = Math.max(0.2, w.start - 0.12);
    const de = Math.min(durationSec - 0.2, w.end + 0.15);
    if (de <= ds) continue;
    musicBus.gain.setValueAtTime(normalGain, ds);
    musicBus.gain.linearRampToValueAtTime(duckedGain, Math.min(de, ds + 0.18));
    musicBus.gain.setValueAtTime(duckedGain, Math.max(ds + 0.18, de - 0.18));
    musicBus.gain.linearRampToValueAtTime(normalGain, de);
  }

  if (durationSec > 2.2) {
    musicBus.gain.setValueAtTime(normalGain, Math.max(0.5, durationSec - 1.5));
    musicBus.gain.linearRampToValueAtTime(0.001, durationSec - 0.05);
  }
  musicBus.connect(dest);

  if (customMusicDataUrl) {
    try {
      const ab = decodeBase64AudioToArrayBuffer(customMusicDataUrl);
      const decoded = await ctx.decodeAudioData(ab.slice(0));
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.loop = true;
      src.connect(musicBus);
      src.start(0, 0, durationSec);
      return;
    } catch {
      // Fall back to synthesized built-in progression if custom audio decode fails
    }
  }

  const chords = MUSIC_PROGRESSIONS[track];
  const barLen = getTrackBarLen(track);

  for (let t = 0, bar = 0; t < durationSec; t += barLen, bar++) {
    const chord = chords[bar % chords.length];
    scheduleMusicBarForTrack(ctx, musicBus, track, chord, t, barLen, durationSec);
  }
}

function decodeBase64AudioToArrayBuffer(b64OrDataUrl: string): ArrayBuffer {
  const raw = b64OrDataUrl.includes(',') ? b64OrDataUrl.split(',')[1] : b64OrDataUrl;
  const bin = atob(raw);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

function scheduleChapterChime(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number) {
  const freqs = [440, 554.37, 659.25];
  freqs.forEach((f, idx) => {
    const t = time + idx * 0.06;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(volume * 0.2, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 0.48);
  });
}

function scheduleGhostPing(ctx: BaseAudioContext, dest: AudioNode, time: number, volume: number) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(523.25, time);
  osc.frequency.exponentialRampToValueAtTime(783.99, time + 0.16);
  g.gain.setValueAtTime(0.001, time);
  g.gain.linearRampToValueAtTime(volume * 0.18, time + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.25);
  osc.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + 0.28);
}

function createSafeOfflineAudioContext(durationSec: number): OfflineAudioContext {
  const candidates = [SAMPLE_RATE, 48000];
  let lastErr: unknown;
  for (const rate of candidates) {
    try {
      const totalSamples = Math.max(rate, Math.ceil(durationSec * rate));
      return new OfflineAudioContext(2, totalSamples, rate);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('OfflineAudioContext unavailable');
}

export async function renderGameAudioBuffer(
  game: ParsedGame,
  settings: VideoSettings
): Promise<AudioBuffer> {
  const timeline = computeTimeline(game, settings);
  const offline = createSafeOfflineAudioContext(timeline.totalDuration);

  const master = offline.createGain();
  master.gain.value = 0.9;
  if (settings.audioCompressorEnabled !== false) {
    const compressor = offline.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, 0);
    compressor.knee.setValueAtTime(18, 0);
    compressor.ratio.setValueAtTime(4, 0);
    compressor.attack.setValueAtTime(0.005, 0);
    compressor.release.setValueAtTime(0.16, 0);
    master.connect(compressor);
    compressor.connect(offline.destination);
  } else {
    master.connect(offline.destination);
  }

  // Decode & schedule AI / Mic / Uploaded voiceover narration clips
  const voiceGainLevel = Math.max(0.1, Math.min(2.0, settings.voiceoverVolume ?? 1.05));
  const duckWindows: Array<{ start: number; end: number }> = [];
  if (settings.voiceoverEnabled) {
    const coveredPlies = new Set<number>();
    let hasIntroVoice = false;
    let hasOutroVoice = false;
    let decodedClipCount = 0;

    for (const anchor of timeline.storyAnchors) {
      if (!anchor.audioBase64) continue;
      try {
        const ab = decodeBase64AudioToArrayBuffer(anchor.audioBase64);
        const decoded = await offline.decodeAudioData(ab);
        const startAt = Math.min(
          Math.max(0, timeline.totalDuration - 0.15),
          Math.max(0, anchor.startSec + 0.05)
        );
        const maxPlayDur = Math.max(0.25, timeline.totalDuration - startAt - 0.03);
        const playDur = Math.min(decoded.duration, maxPlayDur);

        const src = offline.createBufferSource();
        src.buffer = decoded;
        const vGain = offline.createGain();
        vGain.gain.value = voiceGainLevel;
        src.connect(vGain);
        vGain.connect(master);
        src.start(startAt, 0, playDur);

        duckWindows.push({ start: startAt, end: startAt + playDur });
        if (anchor.phase === 'intro') hasIntroVoice = true;
        else if (anchor.phase === 'outro') hasOutroVoice = true;
        else if (anchor.phase !== 'standings' && (anchor.chapterIndex ?? 0) === 0) {
          for (let p = anchor.startPly; p <= anchor.endPly; p++) {
            coveredPlies.add(p);
          }
        }
        decodedClipCount++;
        if (decodedClipCount % 5 === 0) {
          await new Promise<void>((r) => setTimeout(r, 0));
        }
      } catch {
        // skip corrupted/empty clip safely
      }
    }

    if (!hasIntroVoice && settings.introAudioBase64) {
      try {
        const ab = decodeBase64AudioToArrayBuffer(settings.introAudioBase64);
        const decoded = await offline.decodeAudioData(ab);
        const startAt = Math.min(Math.max(0, timeline.totalDuration - 0.2), timeline.hookEnd + 0.05);
        const maxPlayDur = Math.max(0.25, timeline.totalDuration - startAt - 0.03);
        const playDur = Math.min(decoded.duration, maxPlayDur);
        const src = offline.createBufferSource();
        src.buffer = decoded;
        const vGain = offline.createGain();
        vGain.gain.value = voiceGainLevel;
        src.connect(vGain);
        vGain.connect(master);
        src.start(startAt, 0, playDur);
        duckWindows.push({ start: startAt, end: startAt + playDur });
      } catch {
        // ignore invalid intro audio
      }
    }

    if (settings.voiceoverClips) {
      for (const slot of timeline.moveSlots) {
        if (slot.chapterIndex !== 0 || coveredPlies.has(slot.ply)) continue;
        const b64 = settings.voiceoverClips[slot.ply];
        if (!b64) continue;
        try {
          const ab = decodeBase64AudioToArrayBuffer(b64);
          const decoded = await offline.decodeAudioData(ab);
          const startAt = Math.min(
            timeline.totalDuration - 0.2,
            slot.moveBeginSec + 0.08
          );
          const maxPlayDur = Math.max(0.4, timeline.totalDuration - startAt - 0.05);
          const playDur = Math.min(decoded.duration, maxPlayDur);

          const src = offline.createBufferSource();
          src.buffer = decoded;
          const vGain = offline.createGain();
          vGain.gain.value = voiceGainLevel;
          src.connect(vGain);
          vGain.connect(master);
          src.start(startAt, 0, playDur);

          duckWindows.push({ start: startAt, end: startAt + playDur });
          decodedClipCount++;
          if (decodedClipCount % 5 === 0) {
            await new Promise<void>((r) => setTimeout(r, 0));
          }
        } catch {
          // skip corrupted/empty clip safely
        }
      }
    }

    if (!hasOutroVoice && settings.outroAudioBase64) {
      try {
        const ab = decodeBase64AudioToArrayBuffer(settings.outroAudioBase64);
        const decoded = await offline.decodeAudioData(ab);
        const startAt = Math.min(Math.max(0, timeline.totalDuration - 0.2), timeline.movesEnd + 0.05);
        const maxPlayDur = Math.max(0.25, timeline.totalDuration - startAt - 0.03);
        const playDur = Math.min(decoded.duration, maxPlayDur);
        const src = offline.createBufferSource();
        src.buffer = decoded;
        const vGain = offline.createGain();
        vGain.gain.value = voiceGainLevel;
        src.connect(vGain);
        vGain.connect(master);
        src.start(startAt, 0, playDur);
        duckWindows.push({ start: startAt, end: startAt + playDur });
      } catch {
        // ignore invalid outro audio
      }
    }
  }

  await scheduleBackgroundMusic(
    offline,
    master,
    settings.musicTrack,
    timeline.totalDuration,
    settings.musicVolume,
    duckWindows,
    settings.musicEnabled !== false,
    settings.customMusicDataUrl
  );

  if (settings.soundEffects && settings.sfxVolume > 0.01) {
    const whooshOn = settings.transitionWhooshEnabled !== false;
    const subBassOn = settings.checkmateSubBassEnabled !== false;

    if (timeline.hookEnd > 0) {
      scheduleChapterChime(offline, master, 0.08, settings.sfxVolume * 0.9);
      if (whooshOn && timeline.hookEnd > 0.16 && timeline.hookEnd < timeline.totalDuration - 0.35) {
        scheduleTransitionWhoosh(offline, master, Math.max(0.01, timeline.hookEnd - 0.14), settings.sfxVolume * 0.85);
      }
    }

    if (whooshOn && timeline.introEnd - timeline.hookEnd > 0.25 && timeline.introEnd < timeline.totalDuration - 0.35) {
      scheduleTransitionWhoosh(offline, master, Math.max(0.01, timeline.introEnd - 0.16), settings.sfxVolume * 0.85);
    }

    for (const tr of timeline.chapterTransitions) {
      if (tr.startSec + 0.1 < timeline.totalDuration) {
        scheduleChapterChime(offline, master, tr.startSec + 0.08, settings.sfxVolume * 0.85);
        if (whooshOn) {
          scheduleTransitionWhoosh(offline, master, Math.max(0.01, tr.startSec + 0.02), settings.sfxVolume * 0.9);
        }
      }
    }

    for (const sc of timeline.standingsCards) {
      if (sc.startSec + 0.1 < timeline.totalDuration) {
        scheduleChapterChime(offline, master, sc.startSec + 0.06, settings.sfxVolume * 0.78);
        if (whooshOn) {
          scheduleTransitionWhoosh(offline, master, Math.max(0.01, sc.startSec + 0.01), settings.sfxVolume * 0.8);
        }
      }
    }

    for (let i = 0; i < timeline.moveSlots.length; i++) {
      const slot = timeline.moveSlots[i];
      const chapterGame = timeline.chapters[slot.chapterIndex]?.game || game;
      const move = chapterGame.moves[slot.plyIndex];
      if (!move) continue;

      if (slot.puzzleFreezeSec > 0) {
        const ticks = Math.floor(slot.puzzleFreezeSec);
        for (let t = 0; t < ticks; t++) {
          scheduleCountdownTick(
            offline,
            master,
            slot.startSec + t,
            settings.sfxVolume,
            t === ticks - 1
          );
        }
      }

      if (
        whooshOn &&
        (slot.isSlowMo ||
          (settings.autoCameraZoom &&
            (move.classification === 'brilliant' || move.classification === 'blunder' || move.isCheckmate))) &&
        slot.moveBeginSec > 0.12 &&
        slot.moveBeginSec < timeline.totalDuration - 0.3
      ) {
        scheduleTransitionWhoosh(offline, master, Math.max(0.02, slot.moveBeginSec - 0.06), settings.sfxVolume * 0.65);
      }

      const glideDuration = Math.max(0.06, slot.glideEndSec - slot.moveBeginSec);
      const landTime = Math.min(timeline.totalDuration - 0.08, slot.moveBeginSec + glideDuration * 0.92);
      scheduleMoveSfx(offline, master, landTime, move, settings.sfxVolume, subBassOn);

      if (slot.hypotheticalReplay?.steps && slot.hypotheticalReplay.steps.length > 0) {
        for (const step of slot.hypotheticalReplay.steps) {
          if (step.startSec + 0.05 < timeline.totalDuration) {
            scheduleGhostPing(offline, master, step.startSec + 0.04, settings.sfxVolume * 0.75);
          }
        }
      } else if (slot.ghostStartSec !== undefined && slot.ghostStartSec + 0.05 < timeline.totalDuration) {
        scheduleGhostPing(offline, master, slot.ghostStartSec, settings.sfxVolume);
      }
    }
  }

  return offline.startRendering();
}

export function audioBufferToWavArrayBuffer(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numSamples = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numSamples * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return arrayBuffer;
}
