import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileDown,
  FileText,
  Film,
  Flame,
  FlipVertical2,
  Gauge,
  Image as ImageIcon,
  Layers,
  Link as LinkIcon,
  ListOrdered,
  Mic,
  Monitor,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  Youtube,
} from 'lucide-react';
import { CURATED_GAMES } from '../data/masterGames';
import {
  BACKGROUNDS,
  BOARD_THEMES,
  GEMINI_VOICES,
  MUSIC_TRACKS,
  PIECE_THEMES,
  VIDEO_TEMPLATES,
  createSettingsFromTemplate,
  createUniqueYoutubeMixSettings,
  getGeminiVoicePersona,
  getOutputDimensions,
} from '../data/themesAndTemplates';
import { VIRAL_TRAPS, buildPlaylistFromTraps } from '../data/viralTraps';
import type { Translations } from '../i18n/translations';
import {
  canReachBackendApi,
  fetchAiServerStatus,
  isNativeAndroid,
  resolveApiBaseUrl,
  saveAndShareBlob,
  synthesizeSpeechClip,
  triggerHaptic,
} from '../services/androidNativeService';
import { importChessGameFromUrl } from '../services/chessDiscoveryService';
import {
  generateAiStoryScript,
  generateAiTournamentStoryScript,
  measureAudioDurationSec,
} from '../services/aiStoryService';
import { downloadAnnotatedPgn } from '../services/annotatedPgnService';
import {
  playLiveAudioTest,
  playLiveGhostPing,
  playLiveMoveSound,
  playVoiceoverClipBase64,
  startLiveBackgroundMusic,
  stopLiveBackgroundMusic,
  stopLiveVoiceover,
  updateLiveBackgroundMusicMix,
} from '../services/audioMixerService';
import {
  autoDirectPlaylistItems,
  generateAutoDirectorPlan,
  suggestBestClipRange,
} from '../services/autoDirectorService';
import { generateClimaxAnimatedGif } from '../services/gifExportService';
import { pickShortsHighlightByDuration } from '../services/matchDramaService';
import { parsePgnOrFen, splitMultiplePgns } from '../services/chessService';
import { detectOpeningNovelty } from '../services/openingNoveltyService';
import {
  CHESS_PLAYERS_COUNT,
  findLocalPlayerPortrait,
  isAutoMatchedPortraitUrl,
  resolvePlayerPortraitUrl,
} from '../services/playerPortraitService';
import { StockfishEngine, analyzeFullGameWithStockfish } from '../services/stockfishService';
import {
  deleteBrandPreset,
  getAllBrandPresets,
  saveBrandPreset,
} from '../services/storageService';
import { generateThumbnailDataUrl } from '../services/thumbnailService';
import { estimateVideoRenderMetrics, generateChessVideoMp4 } from '../services/videoEncoderService';
import {
  buildSmartYoutubeSeoPackage,
  buildSubtitleSrt,
  buildSubtitleVtt,
  buildYoutubeChapters,
  generateAiYoutubeSeoPackage,
} from '../services/youtubeExportService';
import {
  computeTimeline,
  preloadVideoAssets,
  renderVideoFrame,
  validateHypotheticalMovesInput,
  type LoadedVideoAssets,
} from '../services/videoFrameRenderer';
import { ObsLiveOverlayModal } from './ObsLiveOverlayModal';
import type {
  AmbientEffectStyle,
  AppSettings,
  ArrowColor,
  BatchRenderJob,
  BoardFrameStyle,
  BrandPreset,
  CaptionBgStyle,
  CommentaryStyleMode,
  GeminiVoiceId,
  IntroCardStyle,
  Language,
  MoveClassification,
  ParsedGame,
  PieceMotionStyle,
  PlaylistGameItem,
  RenderProgress,
  SquareTextureStyle,
  StoryNarrationSegment,
  ThumbnailPresetId,
  VideoMoveAnnotation,
  VideoProject,
  VideoSettings,
  VideoSquareHighlight,
  VideoTemplateId,
  YoutubeSeoPackage,
} from '../types/chess';

interface VideoStudioProps {
  t: Translations;
  lang: Language;
  game: ParsedGame;
  settings: VideoSettings;
  appSettings: AppSettings;
  autoRecapSignal?: number;
  batchSeedRequest?: { id: number; games: ParsedGame[]; title?: string } | null;
  onConsumeBatchSeed?: () => void;
  onGameChange: (game: ParsedGame) => void;
  onSettingsChange: (settings: VideoSettings) => void;
  onProjectSaved: (project: VideoProject) => void;
  onPreviewProject: (project: VideoProject) => void;
}

type StudioTab = 'game' | 'template' | 'style' | 'effects' | 'audio';

const ALL_SQUARES: string[] = Array.from({ length: 64 }, (_, i) => {
  const file = String.fromCharCode(97 + (i % 8));
  const rank = 8 - Math.floor(i / 8);
  return `${file}${rank}`;
});

const BADGE_CHOICES: Array<{ value: MoveClassification | 'auto' | 'none'; label: string; color: string }> = [
  { value: 'auto', label: 'Auto', color: '#9CA3AF' },
  { value: 'none', label: 'Off', color: '#6B7280' },
  { value: 'brilliant', label: '!!', color: '#06B6D4' },
  { value: 'great', label: '!', color: '#0EA5E9' },
  { value: 'strong_tactical', label: '⚡', color: '#D4A853' },
  { value: 'best', label: '★', color: '#10B981' },
  { value: 'excellent', label: '✓', color: '#14B8A6' },
  { value: 'only_move', label: '!1', color: '#6366F1' },
  { value: 'inaccuracy', label: '?!', color: '#F59E0B' },
  { value: 'mistake', label: '?', color: '#F97316' },
  { value: 'blunder', label: '??', color: '#EF4444' },
  { value: 'missed_win', label: '✕!', color: '#E11D48' },
];

export const VideoStudio: React.FC<VideoStudioProps> = ({
  t,
  lang,
  game,
  settings,
  appSettings,
  autoRecapSignal = 0,
  batchSeedRequest = null,
  onConsumeBatchSeed,
  onGameChange,
  onSettingsChange,
  onProjectSaved,
  onPreviewProject,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('template');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [assets, setAssets] = useState<LoadedVideoAssets>({
    bgImage: null,
    logoImage: null,
    whiteAvatar: null,
    blackAvatar: null,
  });

  // Move Director / FX editor state
  const [selectedEditPly, setSelectedEditPly] = useState<number>(game.moves.length > 0 ? 1 : 0);
  const [newArrowFrom, setNewArrowFrom] = useState<string>('e2');
  const [newArrowTo, setNewArrowTo] = useState<string>('e4');
  const [newArrowColor, setNewArrowColor] = useState<ArrowColor>('green');
  const [newArrowLabel, setNewArrowLabel] = useState<string>('');
  const [newHighlightSq, setNewHighlightSq] = useState<string>('e4');
  const [newHighlightColor, setNewHighlightColor] = useState<VideoSquareHighlight['color']>('gold');

  // Auto-Director, AI Story, Voiceover, Presets & Thumbnail state
  const [autoDirecting, setAutoDirecting] = useState(false);
  const [oneClickRecapping, setOneClickRecapping] = useState(false);
  const [oneClickRecapStatus, setOneClickRecapStatus] = useState('');
  const lastAutoRecapSignalRef = useRef<number>(0);
  const [analyzingStory, setAnalyzingStory] = useState(false);
  const [storyProgress, setStoryProgress] = useState('');
  const [storyError, setStoryError] = useState<string | null>(null);
  const [playingSegmentId, setPlayingSegmentId] = useState<string | null>(null);
  const [generatingVoice, setGeneratingVoice] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<GeminiVoiceId | null>(null);
  const [voiceProgress, setVoiceProgress] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceEngineUsed, setVoiceEngineUsed] = useState<'gemini-tts' | 'android-tts' | null>(null);
  const [aiServerStatus, setAiServerStatus] = useState<{
    checking: boolean;
    reachable: boolean;
    configured: boolean;
    keyCount: number;
  }>({ checking: false, reachable: true, configured: true, keyCount: 0 });
  const [recordingTargetKey, setRecordingTargetKey] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const [hypotheticalDraftText, setHypotheticalDraftText] = useState('');
  const [brandPresets, setBrandPresets] = useState<BrandPreset[]>([]);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [generatedThumbUrl, setGeneratedThumbUrl] = useState<string | null>(null);
  const [generatingThumb, setGeneratingThumb] = useState(false);
  const [thumbHeadline, setThumbHeadline] = useState('');
  const [thumbClimaxPly, setThumbClimaxPly] = useState<number | 'auto'>('auto');
  const [thumbAspect, setThumbAspect] = useState<'auto' | '16:9' | '9:16'>('auto');
  const [youtubeSeo, setYoutubeSeo] = useState<YoutubeSeoPackage | null>(null);
  const [generatingSeo, setGeneratingSeo] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Quick game import state inside studio
  const [pgnInput, setPgnInput] = useState(game.pgn);
  const [urlInput, setUrlInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [fetchingUrl, setFetchingUrl] = useState(false);

  // Stockfish enrichment for video
  const [analyzingEngine, setAnalyzingEngine] = useState(false);
  const [analysisPct, setAnalysisPct] = useState(0);
  const engineAbortRef = useRef<AbortController | null>(null);

  // MP4 Render state
  const [renderProgress, setRenderProgress] = useState<RenderProgress>({
    stage: 'idle',
    percent: 0,
    currentFrame: 0,
    totalFrames: 0,
    elapsedSec: 0,
    etaSec: 0,
    encoder: 'webcodecs',
    message: '',
  });
  const [renderedProject, setRenderedProject] = useState<VideoProject | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [saveStatusMsg, setSaveStatusMsg] = useState<string | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);

  // Dual Export (16:9 + 9:16), Batch Queue, GIF Climax, Novelty & OBS Overlay
  const [obsOverlayOpen, setObsOverlayOpen] = useState(false);
  const [gifExporting, setGifExporting] = useState(false);
  const [gifProgressPct, setGifProgressPct] = useState(0);
  const gifAbortRef = useRef<AbortController | null>(null);
  const [dualExporting, setDualExporting] = useState(false);
  const [dualExportStage, setDualExportStage] = useState('');
  const [dualProjects, setDualProjects] = useState<{ wide?: VideoProject; shorts?: VideoProject } | null>(null);
  const [batchQueue, setBatchQueue] = useState<BatchRenderJob[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const batchAbortRef = useRef<AbortController | null>(null);
  const lastBatchSeedIdRef = useRef<number>(0);
  const [playlistSortMode, setPlaylistSortMode] = useState<'order' | 'drama' | 'decisive'>('order');
  const [noveltyDetecting, setNoveltyDetecting] = useState(false);
  const [noveltyBanner, setNoveltyBanner] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSoundMoveIdxRef = useRef<string>('');
  const lastGhostStepKeyRef = useRef<string>('');
  const lastVoiceMoveIdxRef = useRef<string>('');

  const timeline = useMemo(() => computeTimeline(game, settings), [game, settings]);
  const renderEstimate = useMemo(() => estimateVideoRenderMetrics(game, settings), [game, settings]);
  const youtubeChapters = useMemo(() => buildYoutubeChapters(game, settings, lang), [game, settings, lang]);
  const previewDims = useMemo(() => {
    const out = getOutputDimensions(settings.resolution, settings.aspectRatio);
    const maxPreview = 960;
    const scale = Math.min(1, maxPreview / Math.max(out.width, out.height));
    return {
      width: Math.round(out.width * scale),
      height: Math.round(out.height * scale),
    };
  }, [settings.resolution, settings.aspectRatio]);

  useEffect(() => {
    setPgnInput(game.pgn);
    setSelectedEditPly((prev) => {
      if (game.moves.length === 0) return 0;
      return prev >= 1 && prev <= game.moves.length ? prev : 1;
    });
  }, [game.id, game.pgn, game.moves.length]);

  useEffect(() => {
    const ann = selectedEditPly ? settings.moveAnnotations?.[selectedEditPly] : undefined;
    setHypotheticalDraftText((ann?.hypotheticalMovesSan || []).join(' '));
  }, [selectedEditPly, game.id]);

  useEffect(() => {
    let active = true;
    preloadVideoAssets(settings).then((loaded) => {
      if (active) setAssets(loaded);
    });
    return () => {
      active = false;
    };
  }, [
    settings.backgroundId,
    settings.customBgDataUrl,
    settings.logoDataUrl,
    settings.whiteAvatarUrl,
    settings.blackAvatarUrl,
    settings.whiteName,
    settings.blackName,
    settings.playlist?.length,
  ]);

  // Background fallback portrait lookup for unlisted players / online usernames
  const latestSettingsRef = useRef(settings);
  latestSettingsRef.current = settings;
  const attemptedRemoteNamesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const wName = settings.whiteName.trim();
    const bName = settings.blackName.trim();
    const needWhite =
      wName.length >= 3 &&
      !settings.whiteAvatarUrl &&
      !findLocalPlayerPortrait(wName) &&
      !attemptedRemoteNamesRef.current.has(`w:${wName.toLowerCase()}`);
    const needBlack =
      bName.length >= 3 &&
      !settings.blackAvatarUrl &&
      !findLocalPlayerPortrait(bName) &&
      !attemptedRemoteNamesRef.current.has(`b:${bName.toLowerCase()}`);

    if (!needWhite && !needBlack) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (needWhite) attemptedRemoteNamesRef.current.add(`w:${wName.toLowerCase()}`);
      if (needBlack) attemptedRemoteNamesRef.current.add(`b:${bName.toLowerCase()}`);
      const [wUrl, bUrl] = await Promise.all([
        needWhite ? resolvePlayerPortraitUrl(wName) : Promise.resolve(null),
        needBlack ? resolvePlayerPortraitUrl(bName) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      const cur = latestSettingsRef.current;
      const patch: Partial<VideoSettings> = {};
      if (wUrl && cur.whiteName.trim() === wName && !cur.whiteAvatarUrl) {
        patch.whiteAvatarUrl = wUrl;
      }
      if (bUrl && cur.blackName.trim() === bName && !cur.blackAvatarUrl) {
        patch.blackAvatarUrl = bUrl;
      }
      if (Object.keys(patch).length > 0) {
        onSettingsChange({ ...cur, ...patch });
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [settings.whiteName, settings.blackName, settings.whiteAvatarUrl, settings.blackAvatarUrl]);

  useEffect(() => {
    getAllBrandPresets().then(setBrandPresets).catch(() => {});
  }, []);

  const refreshAiStatus = async () => {
    setAiServerStatus((prev) => ({ ...prev, checking: true }));
    const res = await fetchAiServerStatus();
    setAiServerStatus({
      checking: false,
      reachable: res.reachable,
      configured: res.configured,
      keyCount: res.keyCount,
    });
  };

  useEffect(() => {
    if (activeTab === 'audio') {
      void refreshAiStatus();
    }
  }, [activeTab]);

  useEffect(() => {
    if (
      batchSeedRequest &&
      batchSeedRequest.id > 0 &&
      batchSeedRequest.id !== lastBatchSeedIdRef.current &&
      batchSeedRequest.games.length > 0
    ) {
      lastBatchSeedIdRef.current = batchSeedRequest.id;
      const cur = latestSettingsRef.current;
      const newJobs: BatchRenderJob[] = batchSeedRequest.games.map((g, idx) => {
        const roundVal = g.headers.Round && g.headers.Round !== '?' ? ` [R${g.headers.Round}]` : '';
        return {
          id: `job_${batchSeedRequest.id}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          title: `${g.title}${roundVal} (${cur.aspectRatio})`,
          game: g,
          settings: {
            ...cur,
            playlist: undefined,
            moveAnnotations: {},
            videoTitle: `${g.title}${roundVal}`,
            whiteName: g.headers.White,
            blackName: g.headers.Black,
            whiteRating: g.headers.WhiteElo,
            blackRating: g.headers.BlackElo,
            tournamentName: batchSeedRequest.title || g.headers.Event,
            whiteAvatarUrl: findLocalPlayerPortrait(g.headers.White)?.imageUrl,
            blackAvatarUrl: findLocalPlayerPortrait(g.headers.Black)?.imageUrl,
            clipStartPly: undefined,
            clipEndPly: undefined,
          },
          status: 'queued',
          progressPct: 0,
        };
      });
      setBatchQueue((prev) => [...prev, ...newJobs]);
      onConsumeBatchSeed?.();
    }
  }, [batchSeedRequest]);

  // Draw preview frame whenever time, game, or settings change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderVideoFrame(ctx, previewDims.width, previewDims.height, currentTime, game, settings, assets);
  }, [currentTime, game, settings, assets, previewDims]);

  // Real-time background music during Live Preview (synced with toggle, custom MP3, and volume)
  const effectiveMusicOn = settings.musicEnabled !== false && settings.musicTrack !== 'none';
  useEffect(() => {
    if (!isPlaying || !effectiveMusicOn) {
      stopLiveBackgroundMusic();
      return;
    }
    startLiveBackgroundMusic(
      settings.musicTrack,
      settings.musicVolume,
      effectiveMusicOn,
      settings.customMusicDataUrl,
      currentTime
    );
    return () => {
      stopLiveBackgroundMusic();
    };
    // Re-sync live music stream only when play toggles or user changes track/file/toggle; volume ducks cleanly via ref/effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, effectiveMusicOn, settings.musicTrack, settings.customMusicDataUrl]);

  useEffect(() => {
    if (!isPlaying) return;
    updateLiveBackgroundMusicMix(settings.musicVolume, effectiveMusicOn, false);
  }, [isPlaying, settings.musicVolume, effectiveMusicOn]);

  // Live playback animation loop synced with dynamic moveSlots & AI storyAnchors + Mic audio + hypothetical SFX
  useEffect(() => {
    if (!isPlaying) {
      stopLiveVoiceover();
      return;
    }
    let rafId = 0;
    let lastTs = performance.now();
    const voiceVol = Math.max(0.1, Math.min(2.0, settings.voiceoverVolume ?? 1.05));

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      setCurrentTime((prev) => {
        const next = prev + dt;

        // Check synchronized AI Story Narration Anchors across Intro + Moves + Outro
        let triggeredAnchorAudio = false;
        let isVoiceSpeakingNow = false;
        if (settings.voiceoverEnabled && timeline.storyAnchors.length > 0 && next >= timeline.hookEnd) {
          for (let a = 0; a < timeline.storyAnchors.length; a++) {
            const anchor = timeline.storyAnchors[a];
            if (next >= anchor.startSec && next < anchor.endSec) {
              if (anchor.audioBase64) {
                triggeredAnchorAudio = true;
                isVoiceSpeakingNow =
                  next <= anchor.startSec + (anchor.audioDurationSec || anchor.endSec - anchor.startSec);
                const anchorKey = `story_${anchor.segmentId}`;
                if (lastVoiceMoveIdxRef.current !== anchorKey) {
                  lastVoiceMoveIdxRef.current = anchorKey;
                  playVoiceoverClipBase64(anchor.audioBase64, voiceVol);
                }
              }
              break;
            }
          }
        }

        // Direct Mic / Uploaded Intro audio
        if (
          !triggeredAnchorAudio &&
          settings.voiceoverEnabled &&
          settings.introAudioBase64 &&
          next >= timeline.hookEnd &&
          next < timeline.introEnd
        ) {
          isVoiceSpeakingNow = true;
          if (lastVoiceMoveIdxRef.current !== 'intro_direct') {
            lastVoiceMoveIdxRef.current = 'intro_direct';
            playVoiceoverClipBase64(settings.introAudioBase64, voiceVol);
          }
        }

        // Direct Mic / Uploaded Outro audio
        if (
          !triggeredAnchorAudio &&
          settings.voiceoverEnabled &&
          settings.outroAudioBase64 &&
          next >= timeline.movesEnd &&
          next < timeline.outroCardEnd
        ) {
          isVoiceSpeakingNow = true;
          if (lastVoiceMoveIdxRef.current !== 'outro_direct') {
            lastVoiceMoveIdxRef.current = 'outro_direct';
            playVoiceoverClipBase64(settings.outroAudioBase64, voiceVol);
          }
        }

        if (next >= timeline.introEnd && next < timeline.movesEnd) {
          for (let i = 0; i < timeline.moveSlots.length; i++) {
            const slot = timeline.moveSlots[i];
            if (next >= slot.startSec && next < slot.endSec) {
              const slotKey = `${slot.chapterIndex}_${slot.plyIndex}`;
              const slotGame = timeline.chapters[slot.chapterIndex]?.game || game;
              if (settings.soundEffects && next >= slot.moveBeginSec) {
                const triggerPoint =
                  slot.moveBeginSec + (slot.glideEndSec - slot.moveBeginSec) * 0.85;
                if (next >= triggerPoint && lastSoundMoveIdxRef.current !== slotKey) {
                  lastSoundMoveIdxRef.current = slotKey;
                  const mv = slotGame.moves[slot.plyIndex];
                  if (mv) playLiveMoveSound(mv, settings.sfxVolume);
                }
                if (slot.hypotheticalReplay?.steps && slot.hypotheticalReplay.steps.length > 0) {
                  for (let sIdx = 0; sIdx < slot.hypotheticalReplay.steps.length; sIdx++) {
                    const step = slot.hypotheticalReplay.steps[sIdx];
                    if (next >= step.startSec + 0.04 && next < step.endSec) {
                      const stepKey = `${slotKey}_gh_${sIdx}`;
                      if (lastGhostStepKeyRef.current !== stepKey) {
                        lastGhostStepKeyRef.current = stepKey;
                        playLiveGhostPing(settings.sfxVolume * 0.72);
                      }
                      break;
                    }
                  }
                }
              }
              if (
                !triggeredAnchorAudio &&
                slot.chapterIndex === 0 &&
                settings.voiceoverEnabled &&
                settings.voiceoverClips?.[slot.ply] &&
                next >= slot.moveBeginSec
              ) {
                isVoiceSpeakingNow = true;
                if (lastVoiceMoveIdxRef.current !== slotKey) {
                  lastVoiceMoveIdxRef.current = slotKey;
                  playVoiceoverClipBase64(settings.voiceoverClips[slot.ply], voiceVol);
                }
              }
              break;
            }
          }
        }

        if (effectiveMusicOn) {
          updateLiveBackgroundMusicMix(settings.musicVolume, true, isVoiceSpeakingNow);
        }

        if (next >= timeline.totalDuration) {
          setIsPlaying(false);
          stopLiveVoiceover();
          stopLiveBackgroundMusic();
          lastSoundMoveIdxRef.current = '';
          lastGhostStepKeyRef.current = '';
          lastVoiceMoveIdxRef.current = '';
          return timeline.totalDuration;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      stopLiveVoiceover();
    };
  }, [
    isPlaying,
    timeline,
    game.moves,
    settings.soundEffects,
    settings.sfxVolume,
    settings.voiceoverEnabled,
    settings.voiceoverVolume,
    settings.voiceoverClips,
    settings.introAudioBase64,
    settings.outroAudioBase64,
    settings.storySegments,
    settings.musicVolume,
    effectiveMusicOn,
  ]);

  const applyTemplate = (templateId: VideoTemplateId) => {
    const next = createSettingsFromTemplate(templateId, {
      videoTitle: settings.videoTitle,
      whiteName: settings.whiteName,
      blackName: settings.blackName,
      whiteRating: settings.whiteRating,
      blackRating: settings.blackRating,
      tournamentName: settings.tournamentName,
      resolution: settings.resolution,
      fps: settings.fps,
      channelWatermark: settings.channelWatermark,
      moveAnnotations: settings.moveAnnotations,
      showBoardBadges: settings.showBoardBadges,
      autoEngineArrows: settings.autoEngineArrows,
      autoImpactFx: settings.autoImpactFx,
      showOutroSummary: settings.showOutroSummary,
      captionPlacement: settings.captionPlacement,
      whiteAvatarUrl: settings.whiteAvatarUrl,
      blackAvatarUrl: settings.blackAvatarUrl,
      customBgDataUrl: settings.customBgDataUrl,
      musicEnabled: settings.musicEnabled,
      musicVolume: settings.musicVolume,
      customMusicDataUrl: settings.customMusicDataUrl,
      customMusicName: settings.customMusicName,
      ...(settings.musicEnabled === false || settings.customMusicDataUrl
        ? { musicTrack: settings.musicTrack }
        : {}),
      logoDataUrl: settings.logoDataUrl,
      logoMode: settings.logoMode,
      logoOpacity: settings.logoOpacity,
      logoSize: settings.logoSize,
      logoDriftSpeed: settings.logoDriftSpeed,
      showCapturedMaterial: settings.showCapturedMaterial,
      showClocks: settings.showClocks,
      showOpeningToast: settings.showOpeningToast,
      clipStartPly: settings.clipStartPly,
      clipEndPly: settings.clipEndPly,
      puzzleMode: settings.puzzleMode,
      puzzlePly: settings.puzzlePly,
      puzzleCountdownSec: settings.puzzleCountdownSec,
      puzzlePrompt: settings.puzzlePrompt,
      voiceoverEnabled: settings.voiceoverEnabled,
      voiceoverVoice: settings.voiceoverVoice,
      voiceoverVolume: settings.voiceoverVolume,
      voiceoverClips: settings.voiceoverClips,
      voiceoverClipDurations: settings.voiceoverClipDurations,
      introAudioBase64: settings.introAudioBase64,
      introAudioDurationSec: settings.introAudioDurationSec,
      outroAudioBase64: settings.outroAudioBase64,
      outroAudioDurationSec: settings.outroAudioDurationSec,
      commentaryStyleMode: settings.commentaryStyleMode,
      storySegments: settings.storySegments,
      exportQuality: settings.exportQuality,
      cleanFocusMode: settings.cleanFocusMode,
      playlist: settings.playlist,
      chapterDurationSec: settings.chapterDurationSec,
      viralHookEnabled: settings.viralHookEnabled,
      viralHookText: settings.viralHookText,
      viralHookDurationSec: settings.viralHookDurationSec,
      guessTheEloMode: settings.guessTheEloMode,
      guessTheEloChoices: settings.guessTheEloChoices,
      ghostReplayEnabled: settings.ghostReplayEnabled,
      ghostMaxMoves: settings.ghostMaxMoves,
      ghostStepSec: settings.ghostStepSec,
      ghostAnchorDefault: settings.ghostAnchorDefault,
      showHeartbeatMeter: settings.showHeartbeatMeter,
      showAttackHeatmap: settings.showAttackHeatmap,
      burnInCaptionsEnabled: settings.burnInCaptionsEnabled,
      burnInCaptionStyle: settings.burnInCaptionStyle,
      burnInCaptionPosition: settings.burnInCaptionPosition,
      burnInCaptionSize: settings.burnInCaptionSize,
      burnInCaptionSource: settings.burnInCaptionSource,
      showLiveEvalGraph: settings.showLiveEvalGraph,
      showWinPercentMeter: settings.showWinPercentMeter,
      dynamicTempoEnabled: settings.dynamicTempoEnabled,
      tempoOpeningMult: settings.tempoOpeningMult,
      tempoCriticalMult: settings.tempoCriticalMult,
      youtubeEndScreenEnabled: settings.youtubeEndScreenEnabled,
      endScreenDurationSec: settings.endScreenDurationSec,
      endScreenLeftLabel: settings.endScreenLeftLabel,
      endScreenRightLabel: settings.endScreenRightLabel,
      youtubeSubscribePrompt: settings.youtubeSubscribePrompt,
      youtubeSubscribeText: settings.youtubeSubscribeText,
      pieceShadowAndLift: settings.pieceShadowAndLift,
      pieceMotionTrail: settings.pieceMotionTrail,
      pieceTrailIntensity: settings.pieceTrailIntensity,
      cameraShakeIntensity: settings.cameraShakeIntensity,
      impactParticlesEnabled: settings.impactParticlesEnabled,
      checkmateBannerEnabled: settings.checkmateBannerEnabled,
      dramaticSlowMoEnabled: settings.dramaticSlowMoEnabled,
      dramaticSlowMoFactor: settings.dramaticSlowMoFactor,
      tacticalMotifCallouts: settings.tacticalMotifCallouts,
      retentionBarStyle: settings.retentionBarStyle,
      audioCompressorEnabled: settings.audioCompressorEnabled,
      transitionWhooshEnabled: settings.transitionWhooshEnabled,
      checkmateSubBassEnabled: settings.checkmateSubBassEnabled,
      showTournamentStandings: settings.showTournamentStandings,
      showLiveTournamentHud: settings.showLiveTournamentHud,
      postGameResultDurationSec: settings.postGameResultDurationSec,
      tournamentStandingsMode: settings.tournamentStandingsMode,
      tournamentPacingMode: settings.tournamentPacingMode,
      thumbnailPreset: settings.thumbnailPreset,
      activeBrandPresetId: settings.activeBrandPresetId,
    });
    onSettingsChange(next);
  };

  const handleUniqueYoutubeMix = (preserveAspectRatio = true) => {
    triggerHaptic('tap').catch(() => {});
    const mixed = createUniqueYoutubeMixSettings(settings, lang, preserveAspectRatio);
    onSettingsChange(mixed);
  };

  const handleCustomMusicUpload = (file: File) => {
    if (file.size > 18 * 1024 * 1024) {
      setVoiceError(
        lang === 'ar'
          ? 'حجم الملف الصوتي كبير جداً (الحد الأقصى 18 ميجابايت).'
          : 'Audio file is too large (max 18 MB).'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const nextTrack = settings.musicTrack === 'none' ? 'cinematic_tension' : settings.musicTrack;
      onSettingsChange({
        ...settings,
        musicEnabled: true,
        musicTrack: nextTrack,
        customMusicDataUrl: dataUrl,
        customMusicName: file.name,
      });
      playLiveAudioTest(nextTrack, settings.musicVolume, settings.sfxVolume, false, true, dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = (
    file: File,
    maxDim: number,
    preserveAlpha: boolean,
    onDone: (dataUrl: string) => void
  ) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const cw = Math.max(16, Math.round(img.width * ratio));
        const ch = Math.max(16, Math.round(img.height * ratio));
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const cx = c.getContext('2d');
        if (!cx) return;
        cx.drawImage(img, 0, 0, cw, ch);
        onDone(c.toDataURL(preserveAlpha ? 'image/png' : 'image/jpeg', 0.88));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const handleAutoDirect = async () => {
    if (autoDirecting) return;
    const hasPlaylist = Boolean(settings.playlist && settings.playlist.length > 0);
    if (!hasPlaylist && game.moves.length === 0) return;

    setAutoDirecting(true);
    try {
      if (hasPlaylist && settings.playlist) {
        const updatedPlaylist: PlaylistGameItem[] = [...settings.playlist];
        const needsEngine = updatedPlaylist.some(
          (item) => item.game.moves.length > 0 && !item.game.moves.some((m) => Boolean(m.analysis))
        );

        if (needsEngine) {
          setAnalyzingEngine(true);
          setAnalysisPct(0);
          const engine = new StockfishEngine();
          try {
            for (let i = 0; i < updatedPlaylist.length; i++) {
              const ch = updatedPlaylist[i];
              if (ch.game.moves.length > 0 && !ch.game.moves.some((m) => Boolean(m.analysis))) {
                const analyzedMoves = await analyzeFullGameWithStockfish(
                  engine,
                  ch.game.moves,
                  ch.game.initialFen,
                  Math.min(10, appSettings.stockfishDepth),
                  (ply, total) => {
                    const overall = ((i + ply / Math.max(1, total)) / updatedPlaylist.length) * 100;
                    setAnalysisPct(Math.round(overall));
                  }
                );
                updatedPlaylist[i] = { ...ch, game: { ...ch.game, moves: analyzedMoves } };
              }
            }
          } finally {
            engine.terminate();
            setAnalyzingEngine(false);
          }
        }

        const directedPlaylist = autoDirectPlaylistItems(updatedPlaylist, settings);
        const plan0 = generateAutoDirectorPlan(directedPlaylist[0].game, 'en', settings);
        onGameChange(directedPlaylist[0].game);
        onSettingsChange({
          ...settings,
          playlist: directedPlaylist,
          moveAnnotations: directedPlaylist[0].moveAnnotations,
          captionPlacement: 'panel',
          showBoardBadges: true,
          autoEngineArrows: true,
          autoCameraZoom: true,
          autoImpactFx: true,
          viralHookText: settings.viralHookText || plan0.suggestedViralHook,
        });
        const firstAnnotatedPly = Object.keys(directedPlaylist[0].moveAnnotations || {})
          .map(Number)
          .sort((a, b) => a - b)[0];
        if (firstAnnotatedPly) setSelectedEditPly(firstAnnotatedPly);
        return;
      }

      let workingGame = game;
      const hasAnalysis = game.moves.some((m) => Boolean(m.analysis));
      if (!hasAnalysis) {
        setAnalyzingEngine(true);
        setAnalysisPct(0);
        const engine = new StockfishEngine();
        try {
          const analyzed = await analyzeFullGameWithStockfish(
            engine,
            game.moves,
            game.initialFen,
            Math.min(10, appSettings.stockfishDepth),
            (ply, total, updatedMoves) => {
              setAnalysisPct(Math.round((ply / total) * 100));
              workingGame = { ...game, moves: updatedMoves };
              onGameChange(workingGame);
            }
          );
          workingGame = { ...game, moves: analyzed };
          onGameChange(workingGame);
        } finally {
          engine.terminate();
          setAnalyzingEngine(false);
        }
      }

      // English video copy as requested for viral chess videos
      const plan = generateAutoDirectorPlan(workingGame, 'en', settings);
      onSettingsChange({
        ...settings,
        captionPlacement: 'panel',
        showBoardBadges: true,
        autoEngineArrows: true,
        autoCameraZoom: true,
        autoImpactFx: true,
        moveAnnotations: plan.annotations,
        viralHookText: settings.viralHookText || plan.suggestedViralHook,
      });
      const firstAnnotatedPly = Object.keys(plan.annotations).map(Number).sort((a, b) => a - b)[0];
      if (firstAnnotatedPly) {
        setSelectedEditPly(firstAnnotatedPly);
      }
    } finally {
      setAutoDirecting(false);
    }
  };

  const handleOneClickMatchRecap = async () => {
    if (oneClickRecapping || game.moves.length === 0) return;
    setOneClickRecapping(true);
    setOneClickRecapStatus(lang === 'ar' ? '1/4 تحليل ستوكفيش...' : '1/4 Stockfish analysis...');
    try {
      let workingGame = game;
      const hasAnalysis = workingGame.moves.some((m) => Boolean(m.analysis));
      if (!hasAnalysis) {
        setAnalyzingEngine(true);
        setAnalysisPct(0);
        const engine = new StockfishEngine();
        try {
          const analyzed = await analyzeFullGameWithStockfish(
            engine,
            workingGame.moves,
            workingGame.initialFen,
            Math.min(8, appSettings.stockfishDepth),
            (ply, total, updatedMoves) => {
              const pct = Math.round((ply / Math.max(1, total)) * 100);
              setAnalysisPct(pct);
              setOneClickRecapStatus(`1/4 Stockfish ${pct}%`);
              workingGame = { ...workingGame, moves: updatedMoves };
              onGameChange(workingGame);
            }
          );
          workingGame = { ...workingGame, moves: analyzed };
          onGameChange(workingGame);
        } finally {
          engine.terminate();
          setAnalyzingEngine(false);
        }
      }

      setOneClickRecapStatus(lang === 'ar' ? '2/4 الإخراج التلقائي والمؤثرات...' : '2/4 Auto-Director & FX...');
      const curSettings = latestSettingsRef.current;
      const plan = generateAutoDirectorPlan(workingGame, 'en', curSettings);
      let nextAnnotations = { ...plan.annotations };

      // Quick Opening Novelty check (non-blocking if offline)
      if (!workingGame.noveltyPly && workingGame.moves.length >= 6) {
        try {
          const nov = await detectOpeningNovelty(workingGame, { lang, maxCheckPlies: 28 });
          if (nov.found && nov.noveltyPly) {
            workingGame = { ...workingGame, noveltyPly: nov.noveltyPly, noveltySan: nov.noveltySan };
            onGameChange(workingGame);
            const prevAnn = nextAnnotations[nov.noveltyPly] || {};
            nextAnnotations[nov.noveltyPly] = {
              ...prevAnn,
              badge: prevAnn.badge || 'great',
              spotlight: true,
              caption:
                prevAnn.caption ||
                `Opening Novelty! ${nov.noveltyMoveNumber}${nov.noveltyColor === 'w' ? '.' : '...'} ${nov.noveltySan}`,
            };
          }
        } catch {
          // skip offline
        }
      }

      let nextSettings: VideoSettings = {
        ...curSettings,
        captionPlacement: 'panel',
        showBoardBadges: true,
        autoEngineArrows: true,
        autoCameraZoom: true,
        autoImpactFx: true,
        viralHookEnabled: true,
        viralHookDurationSec: curSettings.viralHookDurationSec ?? 1.8,
        viralHookText: curSettings.viralHookText || plan.suggestedViralHook,
        moveAnnotations: nextAnnotations,
      };
      onSettingsChange(nextSettings);

      const firstAnnotatedPly = Object.keys(nextAnnotations).map(Number).sort((a, b) => a - b)[0];
      if (firstAnnotatedPly) {
        setSelectedEditPly(firstAnnotatedPly);
      }

      setOneClickRecapStatus(lang === 'ar' ? '3/4 صياغة القصة الذكية...' : '3/4 AI Story script...');
      try {
        const styleMode: CommentaryStyleMode = nextSettings.commentaryStyleMode || 'deep';
        const segments = await generateAiStoryScript(workingGame, nextSettings, lang, styleMode);
        if (segments.length > 0) {
          nextSettings = {
            ...nextSettings,
            commentaryStyleMode: styleMode,
            storySegments: segments,
          };
          onSettingsChange(nextSettings);
        }
      } catch {
        // Optional AI step: continue cleanly if Gemini API key is not configured
      }

      setOneClickRecapStatus(lang === 'ar' ? '4/4 تجهيز الصورة المصغرة وSEO...' : '4/4 Thumbnail & SEO...');
      const climaxMove =
        workingGame.moves.find((m) => m.classification === 'brilliant') ||
        workingGame.moves.find((m) => m.isCheckmate) ||
        workingGame.moves.find((m) => m.classification === 'blunder') ||
        workingGame.moves[Math.max(0, workingGame.moves.length - 1)];

      const thumbAspectResolved: '16:9' | '9:16' =
        thumbAspect === 'auto'
          ? nextSettings.aspectRatio === '9:16'
            ? '9:16'
            : '16:9'
          : thumbAspect;

      const thumbUrl = await generateThumbnailDataUrl(workingGame, nextSettings, lang, {
        highlightPly: climaxMove?.ply,
        headline: thumbHeadline.trim() || nextSettings.viralHookText || nextSettings.videoTitle,
        aspect: thumbAspectResolved,
      });
      setGeneratedThumbUrl(thumbUrl);
      setYoutubeSeo(buildSmartYoutubeSeoPackage(workingGame, nextSettings, lang));
      setCurrentTime(0);
      setIsPlaying(false);
      triggerHaptic('success').catch(() => {});
    } finally {
      setOneClickRecapping(false);
      setOneClickRecapStatus('');
    }
  };

  useEffect(() => {
    if (
      autoRecapSignal > 0 &&
      autoRecapSignal !== lastAutoRecapSignalRef.current &&
      game.moves.length > 0
    ) {
      lastAutoRecapSignalRef.current = autoRecapSignal;
      void handleOneClickMatchRecap();
    }
  }, [autoRecapSignal, game.id]);

  const runFullStoryScriptAnalysis = async (
    styleOverride?: CommentaryStyleMode
  ): Promise<{ segments: StoryNarrationSegment[]; nextAnnotations: Record<number, VideoMoveAnnotation> } | null> => {
    if (game.moves.length === 0) return null;
    setAnalyzingStory(true);
    setStoryError(null);
    setVoiceError(null);

    try {
      const playlistItems = settings.playlist || [];
      const isMultiTournament = playlistItems.length > 1;
      let workingGame = game;

      if (!isMultiTournament) {
        const hasAnalyzed = game.moves.some((m) => Boolean(m.analysis));
        if (!hasAnalyzed) {
          const engine = new StockfishEngine();
          try {
            const analyzed = await analyzeFullGameWithStockfish(
              engine,
              game.moves,
              game.initialFen,
              Math.min(8, appSettings.stockfishDepth),
              (ply, total, updatedMoves) => {
                const pct = Math.round((ply / Math.max(1, total)) * 100);
                setStoryProgress(`Stockfish ${pct}%`);
                workingGame = { ...game, moves: updatedMoves };
                onGameChange(workingGame);
              }
            );
            workingGame = { ...game, moves: analyzed };
            onGameChange(workingGame);
          } finally {
            engine.terminate();
          }
        }
      }

      const usingOfflineStory = !canReachBackendApi() || !aiServerStatus.reachable;
      setStoryProgress(
        isMultiTournament
          ? lang === 'ar'
            ? `إعداد سيناريو البطولة (${playlistItems.length} مباريات)...`
            : `${usingOfflineStory ? 'On-device' : 'AI'} tournament script (${playlistItems.length} games)...`
          : lang === 'ar'
          ? usingOfflineStory
            ? 'صياغة القصة من تحليل المحرك...'
            : 'تحليل وتقسيم جميني AI...'
          : usingOfflineStory
          ? 'Building on-device story script...'
          : 'Gemini AI segmenting...'
      );
      const styleMode: CommentaryStyleMode = styleOverride || settings.commentaryStyleMode || 'deep';
      const segments = isMultiTournament
        ? await generateAiTournamentStoryScript(playlistItems, settings, lang, styleMode)
        : await generateAiStoryScript(workingGame, settings, lang, styleMode);

      const nextAnnotations: Record<number, VideoMoveAnnotation> = {
        ...(settings.moveAnnotations || {}),
      };
      for (const seg of segments) {
        if ((seg.chapterIndex ?? 0) === 0 && seg.startPly >= 1 && seg.startPly === seg.endPly) {
          const existing = nextAnnotations[seg.startPly] || {};
          nextAnnotations[seg.startPly] = {
            ...existing,
            badge: existing.badge ?? seg.badge,
            zoomScale: existing.zoomScale ?? (seg.zoomScale && seg.zoomScale > 1 ? seg.zoomScale : undefined),
            highlights:
              existing.highlights && existing.highlights.length > 0
                ? existing.highlights
                : seg.highlightSq
                ? [{ square: seg.highlightSq, color: seg.badge === 'blunder' ? 'red' : 'gold' }]
                : existing.highlights,
          };
        }
      }

      onSettingsChange({
        ...settings,
        commentaryStyleMode: styleMode,
        storySegments: segments,
        moveAnnotations: nextAnnotations,
      });
      setIsPlaying(false);
      setCurrentTime(0);
      lastVoiceMoveIdxRef.current = '';
      triggerHaptic('tap').catch(() => {});
      return { segments, nextAnnotations };
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'AI story analysis failed');
      return null;
    } finally {
      setAnalyzingStory(false);
      setStoryProgress('');
    }
  };

  const handleGenerateVoiceovers = async () => {
    if (generatingVoice || analyzingStory || game.moves.length === 0) return;
    setVoiceError(null);
    setStoryError(null);

    let activeSegments = settings.storySegments ? [...settings.storySegments] : [];
    let latestAnnotations = settings.moveAnnotations || {};

    if (activeSegments.length === 0) {
      const analyzed = await runFullStoryScriptAnalysis();
      if (!analyzed) return;
      activeSegments = [...analyzed.segments];
      latestAnnotations = analyzed.nextAnnotations;
    }

    setGeneratingVoice(true);
    const selectedPersona = getGeminiVoicePersona(settings.voiceoverVoice, lang);
    const voiceStyle = lang === 'ar'
      ? `Spoken in clear Modern Standard Arabic. ${selectedPersona.styleEn}`
      : selectedPersona.styleEn;
    const updatedSegments = activeSegments.map((s) => ({ ...s }));

    try {
      let firstAudioB64: string | null = null;
      let latestSource: 'gemini-tts' | 'android-tts' | null = null;

      for (let i = 0; i < updatedSegments.length; i++) {
        const seg = updatedSegments[i];
        if (!seg.text.trim()) continue;
        setVoiceProgress(`${i + 1} / ${updatedSegments.length}`);
        const { audioBase64, source } = await synthesizeSpeechClip(seg.text, lang, {
          voiceName: selectedPersona.id,
          style: voiceStyle,
        });
        const durationSec = await measureAudioDurationSec(audioBase64);
        updatedSegments[i] = {
          ...seg,
          audioBase64,
          audioDurationSec: Number(durationSec.toFixed(2)),
        };
        latestSource = source;
        if (!firstAudioB64) firstAudioB64 = audioBase64;
      }

      setVoiceEngineUsed(latestSource);
      onSettingsChange({
        ...settings,
        moveAnnotations: latestAnnotations,
        voiceoverVoice: selectedPersona.id,
        voiceoverEnabled: true,
        storySegments: updatedSegments,
      });
      setIsPlaying(false);
      setCurrentTime(0);
      lastVoiceMoveIdxRef.current = '';
      triggerHaptic('success').catch(() => {});
      if (firstAudioB64) {
        playVoiceoverClipBase64(firstAudioB64);
      }
    } catch (err) {
      // Preserve any already-generated segments on partial failure
      if (updatedSegments.some((s) => Boolean(s.audioBase64))) {
        onSettingsChange({
          ...settings,
          moveAnnotations: latestAnnotations,
          voiceoverVoice: selectedPersona.id,
          voiceoverEnabled: true,
          storySegments: updatedSegments,
        });
      }
      setVoiceError(err instanceof Error ? err.message : 'TTS failed');
    } finally {
      setGeneratingVoice(false);
      setVoiceProgress('');
    }
  };

  const handlePlayOrSynthesizeSegment = async (seg: StoryNarrationSegment) => {
    if (playingSegmentId || generatingVoice || analyzingStory) return;
    setVoiceError(null);
    setPlayingSegmentId(seg.id);
    try {
      let audioToPlay = seg.audioBase64;
      if (!audioToPlay) {
        const selectedPersona = getGeminiVoicePersona(settings.voiceoverVoice, lang);
        const voiceStyle = lang === 'ar'
          ? `Spoken in clear Modern Standard Arabic. ${selectedPersona.styleEn}`
          : selectedPersona.styleEn;
        const { audioBase64, source } = await synthesizeSpeechClip(seg.text, lang, {
          voiceName: selectedPersona.id,
          style: voiceStyle,
        });
        const durationSec = await measureAudioDurationSec(audioBase64);
        audioToPlay = audioBase64;
        setVoiceEngineUsed(source);

        const nextSegs = (settings.storySegments || []).map((item) =>
          item.id === seg.id
            ? { ...item, audioBase64, audioDurationSec: Number(durationSec.toFixed(2)) }
            : item
        );
        onSettingsChange({
          ...settings,
          voiceoverVoice: selectedPersona.id,
          voiceoverEnabled: true,
          storySegments: nextSegs,
        });
      }
      const anchor = timeline.storyAnchors.find((a) => a.segmentId === seg.id);
      if (anchor) {
        setIsPlaying(false);
        setCurrentTime(Math.min(anchor.endSec - 0.05, anchor.startSec + 0.05));
      }
      if (audioToPlay) {
        playVoiceoverClipBase64(audioToPlay);
      }
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Segment playback failed');
    } finally {
      setPlayingSegmentId(null);
    }
  };

  const handleUpdateStorySegmentText = (segId: string, newText: string) => {
    const nextSegs = (settings.storySegments || []).map((item) =>
      item.id === segId
        ? { ...item, text: newText, audioBase64: undefined, audioDurationSec: undefined }
        : item
    );
    onSettingsChange({
      ...settings,
      storySegments: nextSegs,
    });
  };

  const handlePreviewGeminiVoice = async (voiceId: GeminiVoiceId) => {
    if (previewingVoiceId || generatingVoice) return;
    setVoiceError(null);
    setPreviewingVoiceId(voiceId);
    onSettingsChange({ ...settings, voiceoverVoice: voiceId });
    try {
      const persona = getGeminiVoicePersona(voiceId, lang);
      const sampleText = lang === 'ar' ? persona.sampleAr : persona.sampleEn;
      const sampleStyle = lang === 'ar'
        ? `Spoken in clear Modern Standard Arabic. ${persona.styleEn}`
        : persona.styleEn;
      const { audioBase64, source } = await synthesizeSpeechClip(sampleText, lang, {
        voiceName: persona.id,
        style: sampleStyle,
      });
      setVoiceEngineUsed(source);
      playVoiceoverClipBase64(audioBase64);
      triggerHaptic('tap').catch(() => {});
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setPreviewingVoiceId(null);
    }
  };

  const applyAudioClipToTarget = async (targetKey: string, b64: string) => {
    const durSec = Number((await measureAudioDurationSec(b64)).toFixed(2));
    const cur = latestSettingsRef.current;

    if (targetKey === 'intro') {
      onSettingsChange({
        ...cur,
        voiceoverEnabled: true,
        introAudioBase64: b64,
        introAudioDurationSec: durSec,
      });
    } else if (targetKey === 'outro') {
      onSettingsChange({
        ...cur,
        voiceoverEnabled: true,
        outroAudioBase64: b64,
        outroAudioDurationSec: durSec,
      });
    } else if (targetKey.startsWith('seg:')) {
      const segId = targetKey.slice(4);
      const nextSegs = (cur.storySegments || []).map((s) =>
        s.id === segId ? { ...s, audioBase64: b64, audioDurationSec: durSec } : s
      );
      onSettingsChange({
        ...cur,
        voiceoverEnabled: true,
        storySegments: nextSegs,
      });
    } else if (targetKey.startsWith('move:')) {
      const ply = Number(targetKey.slice(5));
      if (!Number.isNaN(ply) && ply > 0) {
        onSettingsChange({
          ...cur,
          voiceoverEnabled: true,
          voiceoverClips: { ...(cur.voiceoverClips || {}), [ply]: b64 },
          voiceoverClipDurations: { ...(cur.voiceoverClipDurations || {}), [ply]: durSec },
        });
      }
    }

    triggerHaptic('success').catch(() => {});
    playVoiceoverClipBase64(b64, Math.max(0.1, Math.min(2.0, cur.voiceoverVolume ?? 1.05)));
  };

  const toggleRecordVoiceTarget = async (targetKey: string) => {
    setVoiceError(null);
    if (recordingTargetKey === targetKey && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error(
          lang === 'ar'
            ? 'تسجيل الميكروفون غير مدعوم في هذا المتصفح.'
            : 'Microphone recording is not supported on this device.'
        );
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setRecordingTargetKey(null);

        if (chunks.length === 0) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const buf = await blob.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
        }
        const b64 = btoa(binary);
        await applyAudioClipToTarget(targetKey, b64);
      };

      setRecordingTargetKey(targetKey);
      recorder.start();
    } catch (err) {
      setRecordingTargetKey(null);
      setVoiceError(err instanceof Error ? err.message : 'Microphone permission denied');
    }
  };

  const handleUploadAudioTarget = async (targetKey: string, file: File) => {
    setVoiceError(null);
    if (file.size > 15 * 1024 * 1024) {
      setVoiceError(
        lang === 'ar'
          ? 'حجم المقطع الصوتي كبير جداً (الحد الأقصى 15 ميجابايت).'
          : 'Voice audio clip is too large (max 15 MB).'
      );
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
      }
      const b64 = btoa(binary);
      await applyAudioClipToTarget(targetKey, b64);
    } catch {
      setVoiceError(lang === 'ar' ? 'تعذر قراءة الملف الصوتي.' : 'Could not read audio file.');
    }
  };

  const handleSaveBrandPreset = async () => {
    const cleanName = presetNameInput.trim() || `${settings.templateId} (${new Date().toLocaleDateString()})`;
    const preset: BrandPreset = {
      id: `preset_${Date.now()}`,
      name: cleanName,
      createdAt: Date.now(),
      settings: {
        templateId: settings.templateId,
        boardTheme: settings.boardTheme,
        pieceTheme: settings.pieceTheme,
        backgroundId: settings.backgroundId,
        customBgDataUrl: settings.customBgDataUrl,
        musicEnabled: settings.musicEnabled,
        musicTrack: settings.musicTrack,
        musicVolume: settings.musicVolume,
        customMusicDataUrl: settings.customMusicDataUrl,
        customMusicName: settings.customMusicName,
        sfxVolume: settings.sfxVolume,
        channelWatermark: settings.channelWatermark,
        logoDataUrl: settings.logoDataUrl,
        logoMode: settings.logoMode,
        logoOpacity: settings.logoOpacity,
        logoSize: settings.logoSize,
        logoDriftSpeed: settings.logoDriftSpeed,
        captionPlacement: settings.captionPlacement,
        captionBgStyle: settings.captionBgStyle,
        boardFrameStyle: settings.boardFrameStyle,
        squareTexture: settings.squareTexture,
        ambientEffect: settings.ambientEffect,
        introStyle: settings.introStyle,
        pieceMotionStyle: settings.pieceMotionStyle,
        showMoveHistoryRibbon: settings.showMoveHistoryRibbon,
        youtubeSubscribePrompt: settings.youtubeSubscribePrompt,
        youtubeSubscribeText: settings.youtubeSubscribeText,
        burnInCaptionsEnabled: settings.burnInCaptionsEnabled,
        burnInCaptionStyle: settings.burnInCaptionStyle,
        burnInCaptionPosition: settings.burnInCaptionPosition,
        burnInCaptionSize: settings.burnInCaptionSize,
        burnInCaptionSource: settings.burnInCaptionSource,
        showLiveEvalGraph: settings.showLiveEvalGraph,
        showWinPercentMeter: settings.showWinPercentMeter,
        dynamicTempoEnabled: settings.dynamicTempoEnabled,
        tempoOpeningMult: settings.tempoOpeningMult,
        tempoCriticalMult: settings.tempoCriticalMult,
        youtubeEndScreenEnabled: settings.youtubeEndScreenEnabled,
        endScreenDurationSec: settings.endScreenDurationSec,
        endScreenLeftLabel: settings.endScreenLeftLabel,
        endScreenRightLabel: settings.endScreenRightLabel,
        ghostReplayEnabled: settings.ghostReplayEnabled,
        ghostMaxMoves: settings.ghostMaxMoves,
        ghostStepSec: settings.ghostStepSec,
        ghostAnchorDefault: settings.ghostAnchorDefault,
        exportQuality: settings.exportQuality,
        cleanFocusMode: settings.cleanFocusMode,
        voiceoverVoice: settings.voiceoverVoice,
        voiceoverVolume: settings.voiceoverVolume,
        commentaryStyleMode: settings.commentaryStyleMode,
        pieceShadowAndLift: settings.pieceShadowAndLift,
        pieceMotionTrail: settings.pieceMotionTrail,
        pieceTrailIntensity: settings.pieceTrailIntensity,
        cameraShakeIntensity: settings.cameraShakeIntensity,
        impactParticlesEnabled: settings.impactParticlesEnabled,
        checkmateBannerEnabled: settings.checkmateBannerEnabled,
        dramaticSlowMoEnabled: settings.dramaticSlowMoEnabled,
        dramaticSlowMoFactor: settings.dramaticSlowMoFactor,
        tacticalMotifCallouts: settings.tacticalMotifCallouts,
        retentionBarStyle: settings.retentionBarStyle,
        audioCompressorEnabled: settings.audioCompressorEnabled,
        transitionWhooshEnabled: settings.transitionWhooshEnabled,
        checkmateSubBassEnabled: settings.checkmateSubBassEnabled,
        showLiveTournamentHud: settings.showLiveTournamentHud,
        thumbnailPreset: settings.thumbnailPreset,
      },
    };
    await saveBrandPreset(preset);
    onSettingsChange({ ...settings, activeBrandPresetId: preset.id });
    setPresetNameInput('');
    setBrandPresets(await getAllBrandPresets());
  };

  const handleGenerateThumbnail = async () => {
    if (generatingThumb) return;
    setGeneratingThumb(true);
    try {
      const primaryGame = timeline.chapters[0]?.game || game;
      const resolvedAspect: '16:9' | '9:16' =
        thumbAspect === 'auto'
          ? settings.aspectRatio === '9:16'
            ? '9:16'
            : '16:9'
          : thumbAspect;
      const url = await generateThumbnailDataUrl(primaryGame, settings, lang, {
        highlightPly: thumbClimaxPly === 'auto' ? undefined : thumbClimaxPly,
        headline: thumbHeadline.trim() || undefined,
        aspect: resolvedAspect,
        preset: settings.thumbnailPreset || 'classic_climax',
      });
      setGeneratedThumbUrl(url);
    } finally {
      setGeneratingThumb(false);
    }
  };

  const handleCopyText = async (fieldId: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldId);
      setTimeout(() => {
        setCopiedField((prev) => (prev === fieldId ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleDownloadSubtitleFile = (format: 'srt' | 'vtt') => {
    const content =
      format === 'srt'
        ? buildSubtitleSrt(game, settings, lang)
        : buildSubtitleVtt(game, settings, lang);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (settings.videoTitle || 'silentmate_subtitles').replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_');
    a.href = url;
    a.download = `${safeName}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleGenerateYoutubeSeo = async (useAi: boolean) => {
    if (generatingSeo) return;
    setGeneratingSeo(true);
    try {
      const pkg = useAi
        ? await generateAiYoutubeSeoPackage(game, settings, lang)
        : buildSmartYoutubeSeoPackage(game, settings, lang);
      setYoutubeSeo(pkg);
    } finally {
      setGeneratingSeo(false);
    }
  };

  const loadPgnStringOrPlaylist = (rawText: string) => {
    setImportError(null);
    const chunks = splitMultiplePgns(rawText);
    if (chunks.length > 1) {
      const parsedGames: ParsedGame[] = [];
      for (const chunk of chunks) {
        const res = parsePgnOrFen(chunk);
        if (res.game && res.game.moves.length > 0) {
          parsedGames.push(res.game);
        }
      }
      if (parsedGames.length > 1) {
        const items: PlaylistGameItem[] = parsedGames.slice(0, 12).map((g, idx) => ({
          id: `${g.id}_${idx}`,
          title: g.title,
          game: g,
          chapterNote: g.openingName,
        }));
        const first = items[0].game;
        onGameChange(first);
        onSettingsChange({
          ...settings,
          playlist: items,
          storySegments: undefined,
          voiceoverClips: undefined,
          videoTitle: `${items.length}-Game Chess Compilation`,
          whiteName: first.headers.White,
          blackName: first.headers.Black,
          whiteRating: first.headers.WhiteElo,
          blackRating: first.headers.BlackElo,
          tournamentName: first.headers.Event,
          whiteAvatarUrl: findLocalPlayerPortrait(first.headers.White)?.imageUrl,
          blackAvatarUrl: findLocalPlayerPortrait(first.headers.Black)?.imageUrl,
        });
        setCurrentTime(0);
        setIsPlaying(false);
        return;
      }
    }

    const parsed = parsePgnOrFen(rawText);
    if (parsed.error || !parsed.game) {
      setImportError(parsed.error || 'Could not parse PGN');
      return;
    }
    const g = parsed.game;
    onGameChange(g);
    onSettingsChange({
      ...settings,
      playlist: undefined,
      storySegments: undefined,
      voiceoverClips: undefined,
      videoTitle: g.title,
      whiteName: g.headers.White,
      blackName: g.headers.Black,
      whiteRating: g.headers.WhiteElo,
      blackRating: g.headers.BlackElo,
      tournamentName: g.headers.Event,
      whiteAvatarUrl: findLocalPlayerPortrait(g.headers.White)?.imageUrl,
      blackAvatarUrl: findLocalPlayerPortrait(g.headers.Black)?.imageUrl,
    });
    setCurrentTime(0);
    setIsPlaying(false);
  };

  const handleLoadPgnText = () => {
    loadPgnStringOrPlaylist(pgnInput);
  };

  const handleFileUpload = async (file: File) => {
    const text = await file.text();
    setPgnInput(text);
    loadPgnStringOrPlaylist(text);
  };

  const handleFetchUrl = async () => {
    if (!urlInput.trim()) return;
    setFetchingUrl(true);
    setImportError(null);
    try {
      const pgn = await importChessGameFromUrl(urlInput.trim(), lang);
      setPgnInput(pgn);
      loadPgnStringOrPlaylist(pgn);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to fetch URL');
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleAnalyzeForVideo = async () => {
    if (analyzingEngine) {
      engineAbortRef.current?.abort();
      setAnalyzingEngine(false);
      return;
    }
    const hasPlaylist = Boolean(settings.playlist && settings.playlist.length > 0);
    if (!hasPlaylist && game.moves.length === 0) return;

    setAnalyzingEngine(true);
    setAnalysisPct(0);
    const controller = new AbortController();
    engineAbortRef.current = controller;
    const engine = new StockfishEngine();

    try {
      if (hasPlaylist && settings.playlist) {
        const updatedPlaylist: PlaylistGameItem[] = [...settings.playlist];
        for (let i = 0; i < updatedPlaylist.length; i++) {
          if (controller.signal.aborted) break;
          const ch = updatedPlaylist[i];
          if (ch.game.moves.length > 0) {
            const analyzedMoves = await analyzeFullGameWithStockfish(
              engine,
              ch.game.moves,
              ch.game.initialFen,
              Math.min(10, appSettings.stockfishDepth),
              (ply, total) => {
                const overall = ((i + ply / Math.max(1, total)) / updatedPlaylist.length) * 100;
                setAnalysisPct(Math.round(overall));
              },
              controller.signal
            );
            updatedPlaylist[i] = { ...ch, game: { ...ch.game, moves: analyzedMoves } };
          }
        }
        onGameChange(updatedPlaylist[0].game);
        onSettingsChange({ ...settings, playlist: updatedPlaylist });
      } else {
        const analyzedMoves = await analyzeFullGameWithStockfish(
          engine,
          game.moves,
          game.initialFen,
          Math.min(10, appSettings.stockfishDepth),
          (ply, total, updatedMoves) => {
            setAnalysisPct(Math.round((ply / total) * 100));
            onGameChange({ ...game, moves: updatedMoves });
          },
          controller.signal
        );
        onGameChange({ ...game, moves: analyzedMoves });
      }
    } catch {
      // ignore abort
    } finally {
      engine.terminate();
      setAnalyzingEngine(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (game.moves.length === 0 && !(settings.playlist && settings.playlist.length > 0)) {
      setRenderError(
        lang === 'ar'
          ? 'تحتاج المباراة إلى نقلة واحدة على الأقل لإنتاج فيديو.'
          : 'Please load a game with at least one move before generating a video.'
      );
      return;
    }

    setIsPlaying(false);
    setRenderError(null);
    setRenderedProject(null);
    const controller = new AbortController();
    renderAbortRef.current = controller;

    try {
      const result = await generateChessVideoMp4(
        game,
        settings,
        appSettings.encoderPreference,
        (prog) => setRenderProgress(prog),
        controller.signal
      );

      const now = Date.now();
      const project: VideoProject = {
        id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: settings.videoTitle || game.title,
        createdAt: now,
        updatedAt: now,
        game,
        settings,
        durationSec: result.durationSec,
        fileSizeBytes: result.mp4Blob.size,
        encoderUsed: result.encoderUsed,
        mimeType: result.mimeType,
        fileExtension: result.fileExtension,
        thumbnailDataUrl: result.thumbnailDataUrl,
        mp4Blob: result.mp4Blob,
      };

      onProjectSaved(project);
      setRenderedProject(project);
      setSaveStatusMsg(null);
      triggerHaptic('success').catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video generation failed.';
      if (msg !== 'Render cancelled') {
        setRenderError(msg);
      }
      setRenderProgress((p) => ({ ...p, stage: 'error', message: msg }));
    }
  };

  const handleDownloadMp4 = async (proj: VideoProject) => {
    if (!proj.mp4Blob) return;
    const ext = proj.fileExtension || 'mp4';
    const mime = proj.mimeType || 'video/mp4';
    setRenderError(null);
    setSaveStatusMsg(lang === 'ar' ? 'جاري حفظ الفيديو على الجهاز...' : 'Saving video file...');
    try {
      const res = await saveAndShareBlob({
        blob: proj.mp4Blob,
        filename: `${proj.name}.${ext}`,
        mimeType: mime,
        title: proj.name,
        shareImmediately: false,
        onProgress: (pct) => {
          setSaveStatusMsg(
            lang === 'ar' ? `جاري كتابة الملف... ${pct}%` : `Writing file... ${pct}%`
          );
        },
      });
      setSaveStatusMsg(
        res.method === 'native-saved'
          ? lang === 'ar'
            ? `✅ تم حفظ الفيديو في ${res.path}`
            : `✅ Saved video to ${res.path}`
          : lang === 'ar'
          ? '✅ تم بدء تنزيل الفيديو'
          : '✅ Video download started'
      );
      setTimeout(() => setSaveStatusMsg(null), 4000);
    } catch (err) {
      setSaveStatusMsg(null);
      setRenderError(err instanceof Error ? err.message : 'Failed to save video file.');
    }
  };

  const handleExportGifClimax = async () => {
    if (gifExporting || game.moves.length === 0) return;
    setGifExporting(true);
    setGifProgressPct(0);
    setRenderError(null);
    const controller = new AbortController();
    gifAbortRef.current = controller;
    try {
      const res = await generateClimaxAnimatedGif(game, settings, {
        onProgress: (pct) => setGifProgressPct(pct),
        signal: controller.signal,
      });
      const safeName = (settings.videoTitle || game.title || 'silentmate_climax')
        .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
        .slice(0, 54);
      await saveAndShareBlob({
        blob: res.blob,
        filename: `${safeName}_climax.gif`,
        mimeType: 'image/gif',
        title: `${settings.videoTitle || game.title} GIF`,
        shareImmediately: false,
      });
      triggerHaptic('success').catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GIF export failed';
      if (msg !== 'GIF export cancelled') {
        setRenderError(msg);
      }
    } finally {
      setGifExporting(false);
    }
  };

  const handleDualExport = async () => {
    if (dualExporting || isRendering) return;
    if (game.moves.length === 0 && !(settings.playlist && settings.playlist.length > 0)) return;
    setDualExporting(true);
    setIsPlaying(false);
    setRenderError(null);
    setDualProjects(null);

    const controller = new AbortController();
    renderAbortRef.current = controller;

    try {
      // 1) Wide 16:9 YouTube Master
      setDualExportStage(lang === 'ar' ? '1/2 إنتاج نسخة YouTube العريضة (16:9)...' : '1/2 Rendering 16:9 YouTube...');
      const wideSettings: VideoSettings = { ...settings, aspectRatio: '16:9' };
      const wideRes = await generateChessVideoMp4(
        game,
        wideSettings,
        appSettings.encoderPreference,
        (prog) => setRenderProgress(prog),
        controller.signal
      );
      const wideNow = Date.now();
      const wideProj: VideoProject = {
        id: `proj_${wideNow}_16x9`,
        name: `${settings.videoTitle || game.title} [16:9 YouTube]`,
        createdAt: wideNow,
        updatedAt: wideNow,
        game,
        settings: wideSettings,
        durationSec: wideRes.durationSec,
        fileSizeBytes: wideRes.mp4Blob.size,
        encoderUsed: wideRes.encoderUsed,
        mimeType: wideRes.mimeType,
        fileExtension: wideRes.fileExtension,
        thumbnailDataUrl: wideRes.thumbnailDataUrl,
        mp4Blob: wideRes.mp4Blob,
      };
      onProjectSaved(wideProj);

      // 2) Vertical 9:16 Shorts Climax Highlight
      setDualExportStage(lang === 'ar' ? '2/2 إنتاج نسخة Shorts العمودية (9:16)...' : '2/2 Rendering 9:16 Shorts...');
      const clipWindow = pickShortsHighlightByDuration(game, 30, settings.moveDurationSec);
      const shortsSettings: VideoSettings = {
        ...settings,
        playlist: undefined,
        aspectRatio: '9:16',
        clipStartPly: settings.clipStartPly ?? clipWindow.startPly,
        clipEndPly: settings.clipEndPly ?? clipWindow.endPly,
        viralHookEnabled: true,
        viralHookDurationSec: 1.5,
      };
      const shortsRes = await generateChessVideoMp4(
        game,
        shortsSettings,
        appSettings.encoderPreference,
        (prog) => setRenderProgress(prog),
        controller.signal
      );
      const shortsNow = Date.now();
      const shortsProj: VideoProject = {
        id: `proj_${shortsNow}_9x16`,
        name: `${settings.videoTitle || game.title} [9:16 Shorts]`,
        createdAt: shortsNow,
        updatedAt: shortsNow,
        game,
        settings: shortsSettings,
        durationSec: shortsRes.durationSec,
        fileSizeBytes: shortsRes.mp4Blob.size,
        encoderUsed: shortsRes.encoderUsed,
        mimeType: shortsRes.mimeType,
        fileExtension: shortsRes.fileExtension,
        thumbnailDataUrl: shortsRes.thumbnailDataUrl,
        mp4Blob: shortsRes.mp4Blob,
      };
      onProjectSaved(shortsProj);
      setDualProjects({ wide: wideProj, shorts: shortsProj });
      setRenderedProject(wideProj);
      triggerHaptic('success').catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Dual export failed.';
      if (msg !== 'Render cancelled') {
        setRenderError(msg);
      }
    } finally {
      setDualExporting(false);
      setDualExportStage('');
    }
  };

  const handleAddToBatchQueue = () => {
    if (game.moves.length === 0 && !(settings.playlist && settings.playlist.length > 0)) return;
    const job: BatchRenderJob = {
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${settings.videoTitle || game.title} (${settings.aspectRatio})`,
      game,
      settings: { ...settings },
      status: 'queued',
      progressPct: 0,
    };
    setBatchQueue((prev) => [...prev, job]);
    triggerHaptic('tap').catch(() => {});
  };

  const handleRunBatchQueue = async () => {
    if (batchRunning || isRendering) return;
    const pending = batchQueue.filter((j) => j.status === 'queued' || j.status === 'error');
    if (pending.length === 0) return;
    setBatchRunning(true);
    const controller = new AbortController();
    batchAbortRef.current = controller;

    try {
      for (const job of pending) {
        if (controller.signal.aborted) break;
        setBatchQueue((prev) =>
          prev.map((j) => (j.id === job.id ? { ...j, status: 'rendering', progressPct: 0, errorMessage: undefined } : j))
        );
        try {
          const res = await generateChessVideoMp4(
            job.game,
            job.settings,
            appSettings.encoderPreference,
            (prog) => {
              setRenderProgress(prog);
              setBatchQueue((prev) =>
                prev.map((j) => (j.id === job.id ? { ...j, progressPct: prog.percent } : j))
              );
            },
            controller.signal
          );
          const now = Date.now();
          const proj: VideoProject = {
            id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
            name: job.title,
            createdAt: now,
            updatedAt: now,
            game: job.game,
            settings: job.settings,
            durationSec: res.durationSec,
            fileSizeBytes: res.mp4Blob.size,
            encoderUsed: res.encoderUsed,
            mimeType: res.mimeType,
            fileExtension: res.fileExtension,
            thumbnailDataUrl: res.thumbnailDataUrl,
            mp4Blob: res.mp4Blob,
          };
          onProjectSaved(proj);
          setBatchQueue((prev) =>
            prev.map((j) =>
              j.id === job.id ? { ...j, status: 'done', progressPct: 100, project: proj } : j
            )
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Job failed';
          setBatchQueue((prev) =>
            prev.map((j) => (j.id === job.id ? { ...j, status: 'error', errorMessage: msg } : j))
          );
          if (msg === 'Render cancelled') break;
        }
      }
      triggerHaptic('success').catch(() => {});
    } finally {
      setBatchRunning(false);
    }
  };

  const handleDetectNoveltyInStudio = async () => {
    if (noveltyDetecting || game.moves.length < 4) return;
    setNoveltyDetecting(true);
    setNoveltyBanner(null);
    try {
      const res = await detectOpeningNovelty(game, { lang });
      setNoveltyBanner(lang === 'ar' ? res.summaryAr : res.summaryEn);
      if (res.found && res.noveltyPly) {
        onGameChange({
          ...game,
          noveltyPly: res.noveltyPly,
          noveltySan: res.noveltySan,
        });
        updateMoveAnnotation(res.noveltyPly, {
          badge: 'great',
          spotlight: true,
          caption: `Opening Novelty! ${res.noveltyMoveNumber}${res.noveltyColor === 'w' ? '.' : '...'} ${res.noveltySan}`,
        });
        jumpPreviewToPly(res.noveltyPly, false, 0);
      }
    } finally {
      setNoveltyDetecting(false);
    }
  };

  const buildSeededPlaylist = (): PlaylistGameItem[] => {
    if (settings.playlist && settings.playlist.length > 0) {
      return [...settings.playlist];
    }
    if (game.moves.length > 0) {
      return [
        {
          id: `${game.id}_0`,
          title: game.title,
          game,
          moveAnnotations: settings.moveAnnotations,
          clipStartPly: settings.clipStartPly,
          clipEndPly: settings.clipEndPly,
          chapterNote: game.openingName,
        },
      ];
    }
    return [];
  };

  const addGameToPlaylist = (g: ParsedGame, note?: string) => {
    const base = buildSeededPlaylist();
    const item: PlaylistGameItem = {
      id: `${g.id}_${Date.now().toString(36)}`,
      title: g.title,
      game: g,
      chapterNote: note || g.openingName,
    };
    const nextPlaylist = [...base, item];
    onSettingsChange({
      ...settings,
      playlist: nextPlaylist,
      videoTitle:
        nextPlaylist.length > 1
          ? `${nextPlaylist.length}-Game Chess Compilation`
          : settings.videoTitle || g.title,
    });
  };

  const movePlaylistItem = (index: number, delta: -1 | 1) => {
    if (!settings.playlist) return;
    const target = index + delta;
    if (target < 0 || target >= settings.playlist.length) return;
    const next = [...settings.playlist];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onSettingsChange({ ...settings, playlist: next });
    setCurrentTime(0);
  };

  const removePlaylistItem = (index: number) => {
    if (!settings.playlist) return;
    const next = settings.playlist.filter((_, idx) => idx !== index);
    onSettingsChange({
      ...settings,
      playlist: next.length > 0 ? next : undefined,
    });
    setCurrentTime(0);
  };

  const togglePlaylistItemTrim = (index: number) => {
    if (!settings.playlist || !settings.playlist[index]) return;
    const item = settings.playlist[index];
    const isTrimmed = item.clipStartPly !== undefined || item.clipEndPly !== undefined;
    const next = settings.playlist.map((it, idx) => {
      if (idx !== index) return it;
      if (isTrimmed) {
        return { ...it, clipStartPly: undefined, clipEndPly: undefined };
      }
      const clip = pickShortsHighlightByDuration(it.game, 30, settings.moveDurationSec);
      return { ...it, clipStartPly: clip.startPly, clipEndPly: clip.endPly };
    });
    onSettingsChange({ ...settings, playlist: next });
    setCurrentTime(0);
  };

  const handleTrimAllPlaylistToClimax = () => {
    const base = buildSeededPlaylist();
    if (base.length === 0) return;
    const next = base.map((it) => {
      const clip = pickShortsHighlightByDuration(it.game, 30, settings.moveDurationSec);
      return { ...it, clipStartPly: clip.startPly, clipEndPly: clip.endPly };
    });
    onSettingsChange({
      ...settings,
      playlist: next,
      tournamentPacingMode: 'climax',
      showTournamentStandings: settings.showTournamentStandings ?? true,
    });
    setCurrentTime(0);
  };

  const handleRestoreAllPlaylistFull = () => {
    if (!settings.playlist) return;
    const next = settings.playlist.map((it) => ({
      ...it,
      clipStartPly: undefined,
      clipEndPly: undefined,
    }));
    onSettingsChange({
      ...settings,
      playlist: next,
      tournamentPacingMode: settings.tournamentPacingMode === 'climax' ? 'fast_opening' : settings.tournamentPacingMode,
    });
    setCurrentTime(0);
  };

  const handleSortPlaylist = (mode: 'order' | 'drama' | 'decisive') => {
    setPlaylistSortMode(mode);
    if (!settings.playlist || settings.playlist.length <= 1) return;
    const next = [...settings.playlist];
    const scoreItem = (g: ParsedGame) =>
      g.moves.reduce(
        (acc, m) =>
          acc +
          (m.isCheckmate ? 10 : 0) +
          (m.isCheck ? 2 : 0) +
          (m.captured ? 1.5 : 0) +
          (m.classification === 'brilliant' ? 6 : m.classification === 'blunder' ? 5 : 0),
        0
      ) + (g.result === '1-0' || g.result === '0-1' ? 8 : 0);

    if (mode === 'drama') {
      next.sort((a, b) => scoreItem(b.game) - scoreItem(a.game));
    } else if (mode === 'decisive') {
      next.sort((a, b) => {
        const aDec = a.game.result === '1-0' || a.game.result === '0-1' ? 1 : 0;
        const bDec = b.game.result === '1-0' || b.game.result === '0-1' ? 1 : 0;
        if (bDec !== aDec) return bDec - aDec;
        return scoreItem(b.game) - scoreItem(a.game);
      });
    } else {
      next.sort((a, b) => {
        const ra = parseInt(a.roundLabel || a.game.headers.Round || '999', 10) || 999;
        const rb = parseInt(b.roundLabel || b.game.headers.Round || '999', 10) || 999;
        return ra - rb;
      });
    }
    onSettingsChange({ ...settings, playlist: next });
    setCurrentTime(0);
  };

  const handleMultiPgnPlaylistUpload = async (file: File) => {
    try {
      const txt = await file.text();
      const chunks = splitMultiplePgns(txt);
      const parsedGames: ParsedGame[] = [];
      for (const ch of chunks.slice(0, 24)) {
        const res = parsePgnOrFen(ch);
        if (res.game) parsedGames.push(res.game);
      }
      if (parsedGames.length === 0) {
        setImportError(lang === 'ar' ? 'تعذر استخراج مباريات PGN صالحة من الملف.' : 'No valid PGN games found in file.');
        return;
      }
      const existing = buildSeededPlaylist();
      const added: PlaylistGameItem[] = parsedGames.map((g, idx) => {
        const rv = g.headers.Round && g.headers.Round !== '?' ? g.headers.Round : undefined;
        return {
          id: `${g.id}_up_${Date.now().toString(36)}_${idx}`,
          title: g.title,
          roundLabel: rv,
          game: g,
          chapterNote: `${g.headers.Event}${rv ? ` · R${rv}` : ''} · ${g.result}`,
        };
      });
      const combined = [...existing, ...added].slice(0, 24);
      onSettingsChange({
        ...settings,
        playlist: combined,
        showTournamentStandings: true,
        postGameResultDurationSec: settings.postGameResultDurationSec ?? 2.8,
        videoTitle:
          combined.length > 1
            ? `${parsedGames[0].headers.Event || file.name.replace(/\.pgn$/i, '')} (${combined.length} Games)`
            : settings.videoTitle || parsedGames[0].title,
      });
      setImportError(null);
    } catch {
      setImportError(lang === 'ar' ? 'فشل قراءة ملف PGN.' : 'Failed to read PGN file.');
    }
  };

  const handleSplitPlaylistToBatchQueue = () => {
    const source = buildSeededPlaylist();
    if (source.length === 0) return;
    const jobs: BatchRenderJob[] = source.map((item, idx) => ({
      id: `split_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${item.title}${item.roundLabel ? ` [R${item.roundLabel}]` : ''} (${settings.aspectRatio})`,
      game: item.game,
      settings: {
        ...settings,
        playlist: undefined,
        moveAnnotations: item.moveAnnotations || {},
        clipStartPly: item.clipStartPly,
        clipEndPly: item.clipEndPly,
        videoTitle: item.title,
        whiteName: item.game.headers.White,
        blackName: item.game.headers.Black,
        whiteRating: item.game.headers.WhiteElo,
        blackRating: item.game.headers.BlackElo,
        tournamentName: item.game.headers.Event || settings.tournamentName,
        whiteAvatarUrl: findLocalPlayerPortrait(item.game.headers.White)?.imageUrl,
        blackAvatarUrl: findLocalPlayerPortrait(item.game.headers.Black)?.imageUrl,
      },
      status: 'queued',
      progressPct: 0,
    }));
    setBatchQueue((prev) => [...prev, ...jobs]);
    triggerHaptic('tap').catch(() => {});
  };

  const handleLoadThreeTrapsPack = () => {
    const { items } = buildPlaylistFromTraps(['legals_trap', 'stafford_gambit', 'englund_gambit']);
    if (items.length === 0) return;
    const directed = autoDirectPlaylistItems(items, settings);
    const first = directed[0].game;
    onGameChange(first);
    onSettingsChange({
      ...settings,
      playlist: directed,
      moveAnnotations: directed[0].moveAnnotations,
      videoTitle: 'Top 3 Deadliest Chess Traps',
      whiteName: first.headers.White,
      blackName: first.headers.Black,
      whiteRating: first.headers.WhiteElo,
      blackRating: first.headers.BlackElo,
      tournamentName: 'Viral Chess Traps Pack',
      whiteAvatarUrl: findLocalPlayerPortrait(first.headers.White)?.imageUrl,
      blackAvatarUrl: findLocalPlayerPortrait(first.headers.Black)?.imageUrl,
      viralHookEnabled: true,
      viralHookText: '3 CHESS TRAPS THAT END THE GAME IN 8 MOVES!!',
      ghostReplayEnabled: true,
      showHeartbeatMeter: true,
      captionPlacement: 'panel',
    });
    setCurrentTime(0);
    setIsPlaying(false);
  };

  const jumpPreviewToPly = (ply: number, playSfx = false, chapterIndex = 0) => {
    setIsPlaying(false);
    const slot =
      timeline.moveSlots.find((s) => s.chapterIndex === chapterIndex && s.ply === ply) ||
      timeline.moveSlots.find((s) => s.ply === ply);
    if (!slot) return;
    const landPreviewTime = Math.min(
      slot.endSec - 0.02,
      slot.glideEndSec + Math.max(0.04, (slot.endSec - slot.glideEndSec) * 0.35)
    );
    setCurrentTime(landPreviewTime);
    setSelectedEditPly(ply);
    const slotGame = timeline.chapters[slot.chapterIndex]?.game || game;
    const move = slotGame.moves[slot.plyIndex];
    if (move) {
      setNewArrowFrom(move.from);
      setNewArrowTo(move.to);
      setNewHighlightSq(move.to);
      if (playSfx && settings.soundEffects) {
        playLiveMoveSound(move, settings.sfxVolume);
      }
    }
  };

  const updateMoveAnnotation = (ply: number, patch: Partial<VideoMoveAnnotation>) => {
    const prevAll = settings.moveAnnotations || {};
    const prevAnn = prevAll[ply] || {};
    const merged: VideoMoveAnnotation = { ...prevAnn, ...patch };
    const nextPlaylist =
      settings.playlist && settings.playlist.length > 0
        ? settings.playlist.map((item, idx) =>
            idx === 0
              ? { ...item, moveAnnotations: { ...(item.moveAnnotations || {}), [ply]: merged } }
              : item
          )
        : settings.playlist;
    onSettingsChange({
      ...settings,
      playlist: nextPlaylist,
      moveAnnotations: {
        ...prevAll,
        [ply]: merged,
      },
    });
  };

  const clearMoveAnnotation = (ply: number) => {
    const prevAll = { ...(settings.moveAnnotations || {}) };
    delete prevAll[ply];
    const nextPlaylist =
      settings.playlist && settings.playlist.length > 0
        ? settings.playlist.map((item, idx) =>
            idx === 0 ? { ...item, moveAnnotations: prevAll } : item
          )
        : settings.playlist;
    onSettingsChange({
      ...settings,
      playlist: nextPlaylist,
      moveAnnotations: prevAll,
    });
  };

  const stepMove = (delta: number) => {
    setIsPlaying(false);
    const slots = timeline.moveSlots;
    if (slots.length === 0) return;
    let currentSlotIdx = -1;
    if (currentTime >= timeline.movesEnd) {
      currentSlotIdx = slots.length - 1;
    } else if (currentTime >= timeline.introEnd) {
      const idx = slots.findIndex((s) => currentTime >= s.startSec && currentTime < s.endSec);
      if (idx >= 0) {
        currentSlotIdx = idx;
      } else {
        // Between chapters (chapter slate): find next slot after currentTime
        const nextIdx = slots.findIndex((s) => s.startSec >= currentTime);
        currentSlotIdx = nextIdx > 0 ? nextIdx - 1 : -1;
      }
    }
    const targetSlotIdx = Math.max(-1, Math.min(slots.length - 1, currentSlotIdx + delta));
    if (targetSlotIdx < 0) {
      setCurrentTime(0);
    } else {
      const targetSlot = slots[targetSlotIdx];
      jumpPreviewToPly(targetSlot.ply, true, targetSlot.chapterIndex);
    }
  };

  const isRendering =
    renderProgress.stage === 'preparing' ||
    renderProgress.stage === 'audio' ||
    renderProgress.stage === 'frames' ||
    renderProgress.stage === 'encoding' ||
    renderProgress.stage === 'saving';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 pb-10 min-w-0">
      {/* Left/Main Preview & Render Stage */}
      <div className="xl:col-span-7 min-w-0 space-y-4">
        <div className="rounded-2xl border border-white/10 bg-[#12151C] p-3.5 sm:p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white truncate">{t.studio.title}</h1>
              <p className="text-[11px] sm:text-xs text-gray-400 font-mono tabular-nums mt-0.5 break-words">
                {settings.aspectRatio} · {settings.resolution} · {settings.fps} fps · {t.studio.estimatedDuration}:{' '}
                {timeline.totalDuration.toFixed(1)}s · ~{renderEstimate.estimatedSizeMb} MB
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => downloadAnnotatedPgn(game, { lang, annotations: settings.moveAnnotations }).catch(() => {})}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-semibold text-emerald-300 transition-colors cursor-pointer"
                title={lang === 'ar' ? 'تصدير PGN مُعلَّق بالأسهم والتقييمات' : 'Export Annotated PGN'}
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'PGN مُعلَّق' : 'Annotated PGN'}</span>
              </button>
              <button
                type="button"
                onClick={() => setObsOverlayOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 transition-colors cursor-pointer"
                title={lang === 'ar' ? 'فتح نافذة البث المباشر OBS' : 'Open OBS Broadcast Overlay'}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>OBS</span>
              </button>
              <button
                type="button"
                onClick={() => onSettingsChange({ ...settings, boardFlipped: !settings.boardFlipped })}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs font-medium text-gray-200 transition-colors cursor-pointer"
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
                <span>{t.actions.flipBoard}</span>
              </button>
            </div>
          </div>

          {/* Live Video Canvas Viewport */}
          <div className="w-full overflow-hidden rounded-xl bg-[#080A0E] border border-white/8 p-2 sm:p-3 flex items-center justify-center min-h-[240px] sm:min-h-[320px] max-h-[540px]">
            <canvas
              ref={canvasRef}
              width={previewDims.width}
              height={previewDims.height}
              className="max-w-full max-h-[420px] sm:max-h-[490px] w-auto h-auto rounded-lg shadow-2xl"
            />
          </div>

          {/* Playback Controls */}
          <div className="space-y-3 min-w-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <span className="text-xs font-mono tabular-nums text-gray-400 w-10 sm:w-12 shrink-0">
                {currentTime.toFixed(1)}s
              </span>
              <input
                type="range"
                min={0}
                max={timeline.totalDuration}
                step={0.05}
                value={currentTime}
                onChange={(e) => {
                  setIsPlaying(false);
                  setCurrentTime(Number(e.target.value));
                }}
                aria-label="Video Timeline Scrubber"
                className="flex-1 min-w-0 w-full accent-[#D4A853] cursor-pointer"
              />
              <span className="text-xs font-mono tabular-nums text-gray-400 w-10 sm:w-12 text-end shrink-0">
                {timeline.totalDuration.toFixed(1)}s
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setCurrentTime(0);
                    lastSoundMoveIdxRef.current = '';
                    lastVoiceMoveIdxRef.current = '';
                  }}
                  aria-label={t.actions.reset}
                  className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-gray-200 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepMove(-1)}
                  aria-label="Previous Move"
                  className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-gray-200 transition-colors cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (currentTime >= timeline.totalDuration - 0.05) {
                      setCurrentTime(0);
                      lastSoundMoveIdxRef.current = '';
                      lastVoiceMoveIdxRef.current = '';
                    }
                    setIsPlaying((p) => !p);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/12 hover:bg-white/20 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? 'Pause' : t.actions.preview}</span>
                </button>
                <button
                  type="button"
                  onClick={() => stepMove(1)}
                  aria-label="Next Move"
                  className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-gray-200 transition-colors cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {!isRendering ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddToBatchQueue}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-gray-100 whitespace-nowrap cursor-pointer"
                    title={lang === 'ar' ? 'إضافة لطابور الإنتاج المتسلسل' : 'Add to Batch Render Queue'}
                  >
                    <ListOrdered className="w-3.5 h-3.5 text-[#D4A853]" />
                    <span>{lang === 'ar' ? '+ للطابور' : '+ Queue'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={gifExporting}
                    onClick={handleExportGifClimax}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>
                      {gifExporting
                        ? `GIF ${gifProgressPct}%`
                        : lang === 'ar'
                        ? 'GIF اللقطة'
                        : 'Climax GIF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={dualExporting}
                    onClick={handleDualExport}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'مزدوج 16:9 + 9:16' : 'Dual 16:9 + 9:16'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateVideo}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="w-4 h-4" />
                    <span>{t.actions.generateVideo}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    renderAbortRef.current?.abort();
                    batchAbortRef.current?.abort();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{t.actions.cancelRender}</span>
                </button>
              )}
            </div>

            {/* Quick Move Speed & Pacing Control right below preview */}
            <div className="rounded-xl bg-[#0B0D11] border border-white/8 px-3.5 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-200">
                  <Gauge className="w-3.5 h-3.5 text-[#D4A853]" />
                  <span>{lang === 'ar' ? 'سرعة النقلات في الفيديو' : 'Video Move Speed'}</span>
                  <span className="font-mono tabular-nums text-[#D4A853]">
                    ({(settings.moveDurationSec / Math.max(0.25, settings.animationSpeed)).toFixed(2)}s / {lang === 'ar' ? 'نقلة' : 'move'})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { labelAr: 'بطيء جداً', labelEn: 'Very Slow', sec: 2.5, spd: 1.0 },
                      { labelAr: 'هادئ', labelEn: 'Calm', sec: 1.65, spd: 1.0 },
                      { labelAr: 'متوازن', labelEn: 'Normal', sec: 1.15, spd: 1.0 },
                      { labelAr: 'سريع', labelEn: 'Fast', sec: 0.72, spd: 1.15 },
                    ] as const
                  ).map((preset) => {
                    const effective = settings.moveDurationSec / Math.max(0.25, settings.animationSpeed);
                    const target = preset.sec / preset.spd;
                    const active = Math.abs(effective - target) < 0.08;
                    return (
                      <button
                        key={preset.labelEn}
                        type="button"
                        onClick={() =>
                          onSettingsChange({
                            ...settings,
                            moveDurationSec: preset.sec,
                            animationSpeed: preset.spd,
                          })
                        }
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D4A853] text-[#0B0D11] font-bold'
                            : 'bg-white/6 hover:bg-white/12 text-gray-300'
                        }`}
                      >
                        {lang === 'ar' ? preset.labelAr : preset.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <span className="text-[11px] text-gray-400 whitespace-nowrap shrink-0">
                  {lang === 'ar' ? 'أسرع' : 'Faster'}
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={5.0}
                  step={0.05}
                  value={settings.moveDurationSec}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, moveDurationSec: Number(e.target.value) })
                  }
                  aria-label={t.studio.moveDuration}
                  className="flex-1 min-w-0 w-full accent-[#D4A853] cursor-pointer"
                />
                <span className="text-[11px] text-gray-400 whitespace-nowrap shrink-0">
                  {lang === 'ar' ? 'أبطأ' : 'Slower'}
                </span>
              </div>
            </div>
          </div>

          {/* Long Tournament Export Safeguard & Estimator */}
          {!isRendering && renderEstimate.riskLevel !== 'low' && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-2 ${
                renderEstimate.riskLevel === 'high'
                  ? 'border-amber-500/45 bg-amber-950/25 text-amber-100'
                  : 'border-white/12 bg-[#0E1117] text-gray-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[11px]">
                  {lang === 'ar'
                    ? `⚠️ تقدير التصدير: ~${renderEstimate.estimatedSizeMb} MB · ذاكرة ~${renderEstimate.estimatedPeakRamMb} MB RAM`
                    : `⚠️ Render Estimate: ~${renderEstimate.estimatedSizeMb} MB · Peak ~${renderEstimate.estimatedPeakRamMb} MB RAM`}
                </span>
                <span className="font-mono text-[10px] text-amber-300">
                  {renderEstimate.totalFrames} frames
                </span>
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                {lang === 'ar' ? renderEstimate.warningsAr[0] : renderEstimate.warningsEn[0]}
              </p>
              {renderEstimate.riskLevel === 'high' && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      onSettingsChange({
                        ...settings,
                        resolution: '720p',
                        exportQuality: 'standard',
                        tournamentPacingMode:
                          (settings.playlist?.length || 0) > 1 ? 'fast_opening' : settings.tournamentPacingMode,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[10px] font-bold cursor-pointer"
                  >
                    {lang === 'ar'
                      ? 'تحسين للأجهزة (720p + تسريع الافتتاح)'
                      : 'Optimize for Mobile (720p + Fast Opening)'}
                  </button>
                  {(settings.playlist?.length || 0) > 1 && (
                    <button
                      type="button"
                      onClick={handleSplitPlaylistToBatchQueue}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/40 text-indigo-100 text-[10px] font-bold cursor-pointer"
                    >
                      {lang === 'ar' ? 'تقسيم لطابور منفصل' : 'Split to Batch Queue'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Real Render Progress */}
          {isRendering && (
            <div className="rounded-xl border border-[#D4A853]/30 bg-[#171C26] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">{renderProgress.message}</span>
                <span className="font-mono tabular-nums text-[#D4A853]">
                  {renderProgress.percent}% · {renderProgress.encoder.toUpperCase()}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden">
                <div
                  className="h-full bg-[#D4A853] transition-all duration-150"
                  style={{ width: `${renderProgress.percent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-gray-400">
                <span>
                  Frames: {renderProgress.currentFrame} / {renderProgress.totalFrames}
                </span>
                <span>
                  Elapsed: {renderProgress.elapsedSec.toFixed(1)}s
                  {renderProgress.etaSec > 0 ? ` · ETA: ${renderProgress.etaSec.toFixed(1)}s` : ''}
                </span>
              </div>
            </div>
          )}

          {renderError && (
            <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-3.5 text-xs text-red-200">
              {renderError}
            </div>
          )}

          {saveStatusMsg && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-200">
              {saveStatusMsg}
            </div>
          )}

          {/* Rendered MP4 Ready Banner */}
          {renderedProject && !isRendering && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">{t.studio.renderComplete}</p>
                  <p className="text-xs text-gray-300 font-mono tabular-nums">
                    {renderedProject.settings.resolution} · {renderedProject.settings.aspectRatio} ·{' '}
                    {((renderedProject.fileSizeBytes || 0) / (1024 * 1024)).toFixed(2)} MB ·{' '}
                    {renderedProject.encoderUsed?.toUpperCase()}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPreviewProject(renderedProject)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/12 hover:bg-white/20 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t.studio.playRenderedVideo}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadMp4(renderedProject)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-xs font-bold text-[#0B0D11] whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.actions.downloadMp4}</span>
                </button>
              </div>
            </div>
          )}

          {/* Dual Export Progress & Outputs */}
          {dualExporting && dualExportStage && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-2.5 text-xs font-semibold text-emerald-300">
              {dualExportStage}
            </div>
          )}

          {dualProjects && !dualExporting && !isRendering && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4 space-y-2.5">
              <p className="text-xs font-bold text-emerald-300">
                {lang === 'ar'
                  ? '✅ اكتمل التصدير المزدوج (YouTube 16:9 + Shorts 9:16)'
                  : '✅ Dual Export Ready (YouTube 16:9 + Shorts 9:16)'}
              </p>
              <div className="flex flex-wrap gap-2">
                {dualProjects.wide && (
                  <button
                    type="button"
                    onClick={() => handleDownloadMp4(dualProjects.wide!)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download 16:9 MP4</span>
                  </button>
                )}
                {dualProjects.shorts && (
                  <button
                    type="button"
                    onClick={() => handleDownloadMp4(dualProjects.shorts!)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#0B0D11] text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download 9:16 Shorts MP4</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Sequential Batch Render Queue */}
          {batchQueue.length > 0 && (
            <div className="rounded-xl border border-white/12 bg-[#12151C] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <ListOrdered className="w-4 h-4 text-[#D4A853]" />
                  <span>
                    {lang === 'ar'
                      ? `طابور الإنتاج المتسلسل (${batchQueue.length})`
                      : `Batch Render Queue (${batchQueue.length})`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {!batchRunning ? (
                    <button
                      type="button"
                      disabled={isRendering || !batchQueue.some((j) => j.status === 'queued' || j.status === 'error')}
                      onClick={handleRunBatchQueue}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer disabled:opacity-45"
                    >
                      <Play className="w-3 h-3" />
                      <span>{lang === 'ar' ? 'بدء الطابور' : 'Render Queue'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => batchAbortRef.current?.abort()}
                      className="px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-500/40 text-red-300 text-xs font-bold cursor-pointer"
                    >
                      {lang === 'ar' ? 'إيقاف الطابور' : 'Stop Queue'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={batchRunning}
                    onClick={() => setBatchQueue([])}
                    className="px-2.5 py-1.5 rounded-lg bg-white/8 text-xs text-gray-300 hover:text-white cursor-pointer disabled:opacity-45"
                  >
                    {lang === 'ar' ? 'تفريغ' : 'Clear'}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {batchQueue.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#0B0D11] border border-white/8 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-white truncate">{job.title}</p>
                      <p className="text-[10px] font-mono text-gray-400">
                        {job.status === 'rendering'
                          ? `${lang === 'ar' ? 'جاري الإنتاج' : 'Rendering'} ${job.progressPct || 0}%`
                          : job.status === 'done'
                          ? lang === 'ar'
                            ? 'مكتمل ✅'
                            : 'Ready ✅'
                          : job.status === 'error'
                          ? job.errorMessage || 'Error'
                          : lang === 'ar'
                          ? 'في الانتظار...'
                          : 'Queued'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {job.project && (
                        <button
                          type="button"
                          onClick={() => handleDownloadMp4(job.project!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 text-[11px] font-bold cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>MP4</span>
                        </button>
                      )}
                      {job.status !== 'rendering' && (
                        <button
                          type="button"
                          onClick={() =>
                            setBatchQueue((prev) => prev.filter((item) => item.id !== job.id))
                          }
                          className="p-1 text-gray-400 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Studio Customization Inspector */}
      <div className="xl:col-span-5 min-w-0">
        <div className="rounded-2xl border border-white/10 bg-[#12151C] overflow-hidden min-w-0">
          {/* 1-Click Multi-Channel Brand Kit Switcher */}
          {brandPresets.length > 0 && (
            <div className="px-3 py-2 border-b border-white/8 bg-[#0B0D11]/90 flex items-center gap-2 overflow-x-auto">
              <span className="text-[10px] font-bold text-[#D4A853] whitespace-nowrap shrink-0 flex items-center gap-1">
                <Bookmark className="w-3 h-3" />
                <span>{lang === 'ar' ? 'هويات القناة:' : 'Brand Kits:'}</span>
              </span>
              {brandPresets.map((bp) => {
                const isActiveKit = settings.activeBrandPresetId === bp.id;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() =>
                      onSettingsChange({
                        ...settings,
                        ...bp.settings,
                        activeBrandPresetId: bp.id,
                      })
                    }
                    className={`px-2.5 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                      isActiveKit
                        ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0D11] font-bold'
                        : 'bg-[#141821] border-white/10 text-gray-300 hover:border-[#D4A853]/50'
                    }`}
                  >
                    {bp.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Segmented Studio Tabs */}
          <div className="grid grid-cols-5 border-b border-white/8 bg-[#0E1117]">
            {(
              [
                ['template', t.studio.tabs.template],
                ['game', t.studio.tabs.game],
                ['style', t.studio.tabs.style],
                ['effects', t.studio.tabs.effects],
                ['audio', t.studio.tabs.audio],
              ] as Array<[StudioTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`min-w-0 py-3 px-1 text-[10px] sm:text-xs font-semibold transition-colors whitespace-nowrap truncate cursor-pointer border-b-2 ${
                  activeTab === id
                    ? 'border-[#D4A853] text-[#D4A853] bg-[#141821]'
                    : 'border-transparent text-gray-400 hover:text-gray-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="p-3.5 sm:p-5 max-h-[680px] overflow-y-auto overflow-x-hidden space-y-5 min-w-0">
            {/* TAB 1: TEMPLATES */}
            {activeTab === 'template' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-[#D4A853]/35 bg-gradient-to-br from-[#D4A853]/12 to-[#0E1117] p-3.5 space-y-2">
                  <button
                    type="button"
                    onClick={() => handleUniqueYoutubeMix(false)}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-extrabold transition-colors cursor-pointer"
                  >
                    <Shuffle className="w-4 h-4" />
                    <span>{t.studio.uniqueMixBtn}</span>
                  </button>
                  <p className="text-[11px] text-gray-300 leading-relaxed">
                    {t.studio.uniqueMixDesc}
                  </p>
                </div>

                <p className="text-xs text-gray-400">
                  {lang === 'ar'
                    ? `اختر من بين ${VIDEO_TEMPLATES.length} قالباً احترافياً لضبط التصميم ونسبة العرض والموسيقى والمؤثرات تلقائياً.`
                    : `Select any of the ${VIDEO_TEMPLATES.length} production templates to configure layout, pacing, lighting FX, and visual identity.`}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {VIDEO_TEMPLATES.map((tpl) => {
                    const selected = settings.templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplate(tpl.id)}
                        className={`text-start p-3.5 rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#1A202C] border-[#D4A853]'
                            : 'bg-[#0E1117] border-white/8 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-bold text-white truncate">
                            {lang === 'ar' ? tpl.nameAr : tpl.nameEn}
                          </span>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: tpl.accentColor }}
                          />
                        </div>
                        <p className="text-[11px] font-mono text-gray-400">
                          {lang === 'ar' ? tpl.categoryAr : tpl.categoryEn}
                        </p>
                        <p className="text-[11px] text-gray-400 mt-1.5 line-clamp-2">
                          {lang === 'ar' ? tpl.descriptionAr : tpl.descriptionEn}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: GAME, PLAYLIST & STOCKFISH */}
            {activeTab === 'game' && (
              <div className="space-y-4">
                {/* Multi-Game Tournament & Multitasking Control Deck */}
                <div className="rounded-xl border border-[#D4A853]/35 bg-gradient-to-br from-[#D4A853]/12 to-[#0E1117] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-white">
                      <Trophy className="w-4 h-4 text-[#D4A853]" />
                      <span>
                        {lang === 'ar'
                          ? 'مدير البطولة والسلسلة المتكامل'
                          : 'Tournament & Multi-Game Director'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {timeline.finalStandings.length > 0 && (settings.playlist?.length || 0) > 1 && (
                        <span className="px-2 py-0.5 rounded bg-[#D4A853]/20 text-[#FDE68A] text-[10px] font-mono font-bold">
                          ★ {timeline.finalStandings[0].name.split(',')[0].slice(0, 14)} ({timeline.finalStandings[0].points})
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-[#D4A853] font-bold">
                        {settings.playlist?.length || 0} {lang === 'ar' ? 'مباريات' : 'Games'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={game.moves.length === 0}
                      onClick={() => addGameToPlaylist(game)}
                      className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg bg-white/10 hover:bg-white/16 text-white text-[10px] font-semibold cursor-pointer disabled:opacity-45"
                    >
                      <Plus className="w-3 h-3 text-[#D4A853]" />
                      <span className="truncate">{t.studio.playlistAddCurrent}</span>
                    </button>
                    <label className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg bg-white/10 hover:bg-white/16 text-white text-[10px] font-semibold cursor-pointer">
                      <Upload className="w-3 h-3 text-emerald-400" />
                      <span className="truncate">{lang === 'ar' ? 'رفع PGN بطولة' : 'Upload Multi PGN'}</span>
                      <input
                        type="file"
                        accept=".pgn,.txt"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleMultiPgnPlaylistUpload(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleLoadThreeTrapsPack}
                      className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[10px] font-bold cursor-pointer"
                    >
                      <Flame className="w-3 h-3" />
                      <span className="truncate">{t.studio.playlistAddTraps}</span>
                    </button>
                  </div>

                  <div>
                    <select
                      value=""
                      onChange={(e) => {
                        const trap = VIRAL_TRAPS.find((tr) => tr.id === e.target.value);
                        if (!trap) return;
                        const parsed = parsePgnOrFen(trap.pgn);
                        if (parsed.game) {
                          addGameToPlaylist({ ...parsed.game, title: trap.title }, trap.tagline);
                        }
                      }}
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-2.5 py-1.5 text-xs text-gray-200 focus:border-[#D4A853] focus:outline-none"
                    >
                      <option value="">
                        {lang === 'ar' ? '+ أضف فخاً فيروسياً للقائمة...' : '+ Add a Viral Chess Trap to Playlist...'}
                      </option>
                      {VIRAL_TRAPS.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.title} ({Math.ceil(tr.pliesCount / 2)}m)
                        </option>
                      ))}
                    </select>
                  </div>

                  {(!settings.playlist || settings.playlist.length === 0) ? (
                    <p className="text-[11px] text-gray-400 leading-relaxed">
                      {t.studio.playlistEmptyHint}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {/* Sort & Quick Multitask Batch Tools */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              ['order', lang === 'ar' ? 'الترتيب الأصلي' : 'Round Order'],
                              ['drama', lang === 'ar' ? 'الأكثر إثارة 🔥' : 'Most Dramatic 🔥'],
                              ['decisive', lang === 'ar' ? 'الحاسمة أولاً' : 'Decisive First'],
                            ] as const
                          ).map(([sVal, sLab]) => (
                            <button
                              key={sVal}
                              type="button"
                              onClick={() => handleSortPlaylist(sVal)}
                              className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                                playlistSortMode === sVal
                                  ? 'bg-[#D4A853]/25 border border-[#D4A853] text-[#FDE68A]'
                                  : 'bg-[#0B0D11] border border-white/10 text-gray-300 hover:border-white/25'
                              }`}
                            >
                              {sLab}
                            </button>
                          ))}
                        </div>
                        <span className="text-[10px] font-mono text-gray-400">
                          ⏱ {timeline.totalDuration.toFixed(0)}s
                        </span>
                      </div>

                      {/* Games List with per-item Climax Trim & Jump */}
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                        {settings.playlist.map((item, idx) => {
                          const chInfo = timeline.chapters[idx];
                          const isTrimmed = item.clipStartPly !== undefined || item.clipEndPly !== undefined;
                          return (
                            <div
                              key={item.id}
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0D11] border border-white/10 text-xs"
                            >
                              <span className="font-mono text-[11px] font-bold text-[#D4A853] w-5 shrink-0">
                                #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsPlaying(false);
                                  onGameChange(item.game);
                                  if (chInfo) setCurrentTime(chInfo.startSec);
                                }}
                                className="flex-1 min-w-0 text-start truncate text-gray-200 hover:text-white font-medium cursor-pointer"
                              >
                                {item.title}
                              </button>
                              <button
                                type="button"
                                onClick={() => togglePlaylistItemTrim(idx)}
                                className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer shrink-0 ${
                                  isTrimmed
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                    : 'bg-white/6 text-gray-400 hover:text-white'
                                }`}
                                title={lang === 'ar' ? 'تبديل بين الذروة وكل النقلات' : 'Toggle Climax vs Full Game'}
                              >
                                {isTrimmed
                                  ? `${item.clipStartPly ?? 1}–${item.clipEndPly ?? item.game.moves.length}`
                                  : lang === 'ar'
                                  ? 'كامل'
                                  : 'Full'}
                              </button>
                              <span className="text-[10px] font-mono text-gray-400 shrink-0">
                                {item.game.result}
                              </span>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => movePlaylistItem(idx, -1)}
                                aria-label="Move Up"
                                className="p-1 text-gray-400 hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === settings.playlist!.length - 1}
                                onClick={() => movePlaylistItem(idx, 1)}
                                aria-label="Move Down"
                                className="p-1 text-gray-400 hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removePlaylistItem(idx)}
                                aria-label="Remove"
                                className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Post-Game Result & Standings Card Controls */}
                      <div className="rounded-lg bg-[#0B0D11]/90 border border-white/10 p-2.5 space-y-2.5">
                        <label className="flex items-center justify-between gap-2 text-[11px] font-semibold text-gray-200 cursor-pointer">
                          <span>
                            {lang === 'ar'
                              ? '📊 عرض النتائج والترتيب التلقائي بعد كل مباراة'
                              : '📊 Show Result & Live Standings After Each Game'}
                          </span>
                          <input
                            type="checkbox"
                            checked={settings.showTournamentStandings !== false}
                            onChange={(e) =>
                              onSettingsChange({
                                ...settings,
                                showTournamentStandings: e.target.checked,
                              })
                            }
                            className="accent-[#D4A853]"
                          />
                        </label>

                        <label className="flex items-center justify-between gap-2 text-[11px] font-medium text-gray-300 cursor-pointer">
                          <span>
                            {lang === 'ar'
                              ? '📍 شريط الترتيب المصغر أثناء عرض المباريات'
                              : '📍 Live Mini Scoreboard HUD During Play'}
                          </span>
                          <input
                            type="checkbox"
                            checked={settings.showLiveTournamentHud !== false}
                            onChange={(e) =>
                              onSettingsChange({
                                ...settings,
                                showLiveTournamentHud: e.target.checked,
                              })
                            }
                            className="accent-[#D4A853]"
                          />
                        </label>

                        {settings.showTournamentStandings !== false && (
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                ['auto', lang === 'ar' ? 'تلقائي' : 'Auto'],
                                ['match_duel', lang === 'ar' ? 'مواجهة ثنائية' : '2-Player Duel'],
                                ['leaderboard', lang === 'ar' ? 'جدول الترتيب' : 'Leaderboard'],
                              ] as const
                            ).map(([mVal, mLab]) => (
                              <button
                                key={mVal}
                                type="button"
                                onClick={() =>
                                  onSettingsChange({ ...settings, tournamentStandingsMode: mVal })
                                }
                                className={`py-1 px-1.5 rounded text-[10px] font-semibold cursor-pointer ${
                                  (settings.tournamentStandingsMode || 'auto') === mVal
                                    ? 'bg-[#D4A853] text-[#0B0D11] font-bold'
                                    : 'bg-white/6 text-gray-300 hover:bg-white/12'
                                }`}
                              >
                                {mLab}
                              </button>
                            ))}
                          </div>
                        )}

                        {timeline.finalStandings.length > 0 && (
                          <div className="rounded-lg bg-[#12151C] border border-white/8 p-2 space-y-1">
                            <span className="block text-[10px] font-bold text-[#D4A853]">
                              {lang === 'ar' ? 'الترتيب المباشر المتوقع:' : 'Live Tournament Standings:'}
                            </span>
                            {timeline.finalStandings.slice(0, 4).map((row, rIdx) => (
                              <div
                                key={row.key}
                                className="flex items-center justify-between gap-2 text-[10px] text-gray-200"
                              >
                                <span className="truncate">
                                  {rIdx === 0 ? '★ ' : `${rIdx + 1}. `}
                                  {row.name.split(',')[0]}
                                </span>
                                <span className="font-mono text-gray-400 shrink-0">
                                  {row.wins}W-{row.draws}D-{row.losses}L ·{' '}
                                  <strong className="text-[#D4A853]">{row.points}</strong>
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <div className="flex justify-between text-[10px] text-gray-300 mb-0.5">
                              <span>{lang === 'ar' ? 'مدة بطاقة النتائج' : 'Result Card'}</span>
                              <span className="font-mono text-[#D4A853]">
                                {(settings.postGameResultDurationSec ?? 2.8).toFixed(1)}s
                              </span>
                            </div>
                            <input
                              type="range"
                              min={1.0}
                              max={6.0}
                              step={0.2}
                              value={settings.postGameResultDurationSec ?? 2.8}
                              onChange={(e) =>
                                onSettingsChange({
                                  ...settings,
                                  postGameResultDurationSec: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[#D4A853]"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-gray-300 mb-0.5">
                              <span>{lang === 'ar' ? 'بطاقة المباراة التالية' : 'Next Slate'}</span>
                              <span className="font-mono text-[#D4A853]">
                                {(settings.chapterDurationSec ?? 1.0).toFixed(1)}s
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={4.5}
                              step={0.2}
                              value={settings.chapterDurationSec ?? 1.0}
                              onChange={(e) =>
                                onSettingsChange({
                                  ...settings,
                                  chapterDurationSec: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[#D4A853]"
                            />
                          </div>
                        </div>

                        {/* Tournament Pacing Modes */}
                        <div className="space-y-1">
                          <span className="block text-[10px] text-gray-400">
                            {lang === 'ar' ? 'إيقاع عرض المباريات:' : 'Tournament Pacing:'}
                          </span>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                ['full', lang === 'ar' ? 'كل النقلات' : 'Full Tempo'],
                                ['fast_opening', lang === 'ar' ? 'تسريع الافتتاح ⏩' : 'Fast Opening ⏩'],
                                ['climax', lang === 'ar' ? 'ذروة كل مباراة ✂️' : 'Climax Cut ✂️'],
                              ] as const
                            ).map(([pVal, pLab]) => (
                              <button
                                key={pVal}
                                type="button"
                                onClick={() => {
                                  if (pVal === 'climax') {
                                    handleTrimAllPlaylistToClimax();
                                  } else {
                                    onSettingsChange({ ...settings, tournamentPacingMode: pVal });
                                  }
                                }}
                                className={`py-1.5 px-1.5 rounded text-[10px] font-semibold cursor-pointer ${
                                  (settings.tournamentPacingMode || 'full') === pVal
                                    ? 'bg-emerald-500/25 border border-emerald-400/60 text-emerald-200 font-bold'
                                    : 'bg-white/6 text-gray-300 hover:bg-white/12'
                                }`}
                              >
                                {pLab}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Rich Multitasking Toolbar for Full Tournament */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={handleTrimAllPlaylistToClimax}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10px] font-bold cursor-pointer"
                        >
                          <Scissors className="w-3 h-3" />
                          <span>{lang === 'ar' ? 'قص ذروة كل المباريات' : 'Climax All Games'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleRestoreAllPlaylistFull}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-white/8 hover:bg-white/14 text-gray-200 text-[10px] font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{lang === 'ar' ? 'استعادة كل النقلات' : 'Restore Full Moves'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={autoDirecting}
                          onClick={handleAutoDirect}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-[#D4A853]/20 hover:bg-[#D4A853]/30 border border-[#D4A853]/40 text-[#FDE68A] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Wand2 className={`w-3 h-3 ${autoDirecting ? 'animate-spin' : ''}`} />
                          <span>
                            {autoDirecting
                              ? `${analysisPct}%`
                              : lang === 'ar'
                              ? 'تحليل وإخراج البطولة'
                              : 'Auto-Direct All'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSplitPlaylistToBatchQueue}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/35 text-indigo-200 text-[10px] font-bold cursor-pointer"
                        >
                          <ListOrdered className="w-3 h-3" />
                          <span>{lang === 'ar' ? 'تحويل لفيديوهات منفصلة' : 'Split to Batch Queue'}</span>
                        </button>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            onSettingsChange({ ...settings, playlist: undefined });
                            setCurrentTime(0);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 text-[10px] font-semibold cursor-pointer"
                        >
                          {lang === 'ar' ? 'مسح قائمة البطولة' : 'Clear Playlist'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    {t.importCenter.database}
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const entry = CURATED_GAMES.find((g) => g.id === e.target.value);
                      if (!entry) return;
                      setPgnInput(entry.pgn);
                      const parsed = parsePgnOrFen(entry.pgn);
                      if (parsed.game) {
                        onGameChange(parsed.game);
                        onSettingsChange({
                          ...settings,
                          playlist: undefined,
                          videoTitle: parsed.game.title,
                          whiteName: parsed.game.headers.White,
                          blackName: parsed.game.headers.Black,
                          whiteRating: parsed.game.headers.WhiteElo,
                          blackRating: parsed.game.headers.BlackElo,
                          tournamentName: parsed.game.headers.Event,
                          whiteAvatarUrl: findLocalPlayerPortrait(parsed.game.headers.White)?.imageUrl,
                          blackAvatarUrl: findLocalPlayerPortrait(parsed.game.headers.Black)?.imageUrl,
                        });
                        setCurrentTime(0);
                      }
                    }}
                    className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs text-gray-100 focus:border-[#D4A853] focus:outline-none"
                  >
                    <option value="">
                      {lang === 'ar' ? '— اختر مباراة كلاسيكية —' : '— Select a Master Game —'}
                    </option>
                    {CURATED_GAMES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {lang === 'ar' ? g.titleAr : g.titleEn}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Stockfish Pre-Evaluation & Opening Novelty */}
                <div className="rounded-xl border border-white/10 bg-[#0E1117] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Cpu className="w-4 h-4 text-[#34D399]" />
                      <span>{t.studio.runEngineForVideo}</span>
                    </div>
                    {analyzingEngine && (
                      <span className="text-xs font-mono text-[#34D399] tabular-nums">{analysisPct}%</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleAnalyzeForVideo}
                      className="py-2 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {analyzingEngine ? t.actions.stopAnalysis : t.actions.analyzeFullGame}
                    </button>
                    <button
                      type="button"
                      disabled={noveltyDetecting || game.moves.length < 4}
                      onClick={handleDetectNoveltyInStudio}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {noveltyDetecting
                          ? '...'
                          : lang === 'ar'
                          ? 'كشف النقلة الجديدة (TN)'
                          : 'Detect Opening Novelty'}
                      </span>
                    </button>
                  </div>
                  {noveltyBanner && (
                    <p className="text-[11px] text-[#D4A853] leading-relaxed">{noveltyBanner}</p>
                  )}
                </div>

                {/* URL Importer */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-gray-300">
                    {t.importCenter.importUrl} (Lichess / Chess.com)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://lichess.org/..."
                      className="flex-1 rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs text-gray-100 focus:border-[#D4A853] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={fetchingUrl}
                      onClick={handleFetchUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-medium text-white shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <LinkIcon className="w-3.5 h-3.5" />
                      <span>{fetchingUrl ? '...' : t.actions.fetchUrl}</span>
                    </button>
                  </div>
                </div>

                {/* PGN Text & Upload */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-gray-300">{t.importCenter.pastePgn}</label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#D4A853] hover:underline cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t.importCenter.uploadFile}</span>
                      <input
                        type="file"
                        accept=".pgn,.txt"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload(file);
                        }}
                      />
                    </label>
                  </div>
                  <textarea
                    rows={5}
                    value={pgnInput}
                    onChange={(e) => setPgnInput(e.target.value)}
                    dir="ltr"
                    className="w-full rounded-lg bg-[#0B0D11] border border-white/12 p-3 text-xs font-mono text-gray-200 focus:border-[#D4A853] focus:outline-none"
                  />
                  {importError && <p className="text-xs text-red-400">{importError}</p>}
                  <button
                    type="button"
                    onClick={handleLoadPgnText}
                    className="w-full py-2 px-4 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold transition-colors cursor-pointer"
                  >
                    {t.actions.loadGame}
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: VISUALS & METADATA */}
            {activeTab === 'style' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1">{t.studio.videoTitle}</label>
                  <input
                    type="text"
                    value={settings.videoTitle}
                    onChange={(e) => onSettingsChange({ ...settings, videoTitle: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 min-w-0">
                  <div className="col-span-2 min-w-0">
                    <label className="block text-xs font-medium text-gray-300 mb-1 truncate">{t.studio.whitePlayer}</label>
                    <input
                      type="text"
                      value={settings.whiteName}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        const matched = findLocalPlayerPortrait(nextName);
                        onSettingsChange({
                          ...settings,
                          whiteName: nextName,
                          ...(isAutoMatchedPortraitUrl(settings.whiteAvatarUrl)
                            ? { whiteAvatarUrl: matched?.imageUrl }
                            : {}),
                        });
                      }}
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-gray-300 mb-1 truncate">{t.studio.rating}</label>
                    <input
                      type="text"
                      value={settings.whiteRating}
                      onChange={(e) => onSettingsChange({ ...settings, whiteRating: e.target.value })}
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs font-mono text-white focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 min-w-0">
                  <div className="col-span-2 min-w-0">
                    <label className="block text-xs font-medium text-gray-300 mb-1 truncate">{t.studio.blackPlayer}</label>
                    <input
                      type="text"
                      value={settings.blackName}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        const matched = findLocalPlayerPortrait(nextName);
                        onSettingsChange({
                          ...settings,
                          blackName: nextName,
                          ...(isAutoMatchedPortraitUrl(settings.blackAvatarUrl)
                            ? { blackAvatarUrl: matched?.imageUrl }
                            : {}),
                        });
                      }}
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-gray-300 mb-1 truncate">{t.studio.rating}</label>
                    <input
                      type="text"
                      value={settings.blackRating}
                      onChange={(e) => onSettingsChange({ ...settings, blackRating: e.target.value })}
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs font-mono text-white focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1">{t.studio.tournament}</label>
                  <input
                    type="text"
                    value={settings.tournamentName}
                    onChange={(e) => onSettingsChange({ ...settings, tournamentName: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">{t.studio.boardTheme}</label>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.values(BOARD_THEMES).map((bt) => (
                      <button
                        key={bt.id}
                        type="button"
                        onClick={() => onSettingsChange({ ...settings, boardTheme: bt.id })}
                        className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs cursor-pointer ${
                          settings.boardTheme === bt.id
                            ? 'border-[#D4A853] bg-[#1A202C] text-white'
                            : 'border-white/8 bg-[#0B0D11] text-gray-300'
                        }`}
                      >
                        <span className="flex w-5 h-5 rounded overflow-hidden shrink-0 border border-white/15">
                          <span className="w-1/2 h-full" style={{ backgroundColor: bt.lightSquare }} />
                          <span className="w-1/2 h-full" style={{ backgroundColor: bt.darkSquare }} />
                        </span>
                        <span className="truncate">{lang === 'ar' ? bt.nameAr : bt.nameEn}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1">{t.studio.pieceDesign}</label>
                    <select
                      value={settings.pieceTheme}
                      onChange={(e) =>
                        onSettingsChange({ ...settings, pieceTheme: e.target.value as VideoSettings['pieceTheme'] })
                      }
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-2.5 py-2 text-xs text-white"
                    >
                      {Object.values(PIECE_THEMES).map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {lang === 'ar' ? pt.nameAr : pt.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1">{t.studio.background}</label>
                    <select
                      value={settings.backgroundId}
                      onChange={(e) =>
                        onSettingsChange({ ...settings, backgroundId: e.target.value as VideoSettings['backgroundId'] })
                      }
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-2.5 py-2 text-xs text-white"
                    >
                      {Object.values(BACKGROUNDS).map((bg) => (
                        <option key={bg.id} value={bg.id}>
                          {lang === 'ar' ? bg.nameAr : bg.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Editable Custom Video Wallpaper */}
                <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={settings.customBgDataUrl || '/src/assets/images/silentmate_wallpaper_1796292746838.jpg'}
                      alt={t.studio.customBgTitle}
                      className="w-14 h-9 rounded-lg object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{t.studio.customBgTitle}</p>
                      <p className="text-[10px] text-gray-400 truncate">
                        {settings.customBgDataUrl
                          ? lang === 'ar'
                            ? 'صورة مخصصة نشطة'
                            : 'Custom image active'
                          : lang === 'ar'
                          ? 'خلفية SilentMate الافتراضية'
                          : 'SilentMate default backdrop'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {settings.customBgDataUrl && (
                      <button
                        type="button"
                        onClick={() => onSettingsChange({ ...settings, customBgDataUrl: undefined })}
                        className="text-[11px] text-red-400 hover:underline cursor-pointer"
                      >
                        {t.studio.removeLogo}
                      </button>
                    )}
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-white text-[11px] font-semibold cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{t.studio.uploadCustomBg}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            handleImageUpload(file, 1920, false, (dataUrl) => {
                              onSettingsChange({ ...settings, customBgDataUrl: dataUrl });
                            });
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                  {(
                    [
                      ['showCoordinates', t.studio.showCoordinates, settings.showCoordinates],
                      ['showEvalBar', t.studio.showEvalBar, settings.showEvalBar],
                      ['showMoveBanner', t.studio.showMoveBanner, settings.showMoveBanner],
                      ['showCapturedMaterial', t.studio.showCapturedMaterial, settings.showCapturedMaterial !== false],
                      ['showClocks', t.studio.showClocks, settings.showClocks !== false],
                      ['showOpeningToast', t.studio.showOpeningToast, settings.showOpeningToast !== false],
                      ['showWinPercentMeter', t.studio.showWinPercentMeter, Boolean(settings.showWinPercentMeter)],
                      ['showLiveEvalGraph', t.studio.showLiveEvalGraph, Boolean(settings.showLiveEvalGraph)],
                    ] as const
                  ).map(([key, label, checked]) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 p-2 rounded-lg bg-[#0B0D11] border border-white/8 text-[11px] text-gray-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => onSettingsChange({ ...settings, [key]: e.target.checked })}
                        className="accent-[#D4A853]"
                      />
                      <span className="truncate">{label}</span>
                    </label>
                  ))}
                </div>

                {/* YouTube Originality & Variety Pack */}
                <div className="rounded-xl bg-gradient-to-br from-[#D4A853]/10 to-[#0B0D11] border border-[#D4A853]/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-white">
                      <Youtube className="w-4 h-4 text-red-400 shrink-0" />
                      <span>{t.studio.youtubePackTitle}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUniqueYoutubeMix(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>{lang === 'ar' ? 'تشكيلة جديدة' : 'New Mix'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-gray-300 mb-1">
                        {t.studio.boardFrameStyleLabel}
                      </label>
                      <select
                        value={settings.boardFrameStyle || 'classic'}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            boardFrameStyle: e.target.value as BoardFrameStyle,
                          })
                        }
                        className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="classic">{lang === 'ar' ? 'إطار كلاسيكي' : 'Classic Matte'}</option>
                        <option value="beveled_gold">{lang === 'ar' ? 'إطار ذهبي بارز' : 'Beveled Gold'}</option>
                        <option value="neon_glow">{lang === 'ar' ? 'توهج نيون ساطع' : 'Neon Glow'}</option>
                        <option value="double_inlay">{lang === 'ar' ? 'تطعيم مزدوج فاخر' : 'Double Inlay'}</option>
                        <option value="minimal_border">{lang === 'ar' ? 'حد رفيع عصري' : 'Minimal Crisp'}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-gray-300 mb-1">
                        {t.studio.squareTextureLabel}
                      </label>
                      <select
                        value={settings.squareTexture || 'flat'}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            squareTexture: e.target.value as SquareTextureStyle,
                          })
                        }
                        className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="flat">{lang === 'ar' ? 'مسطّح ناعم' : 'Smooth Clean'}</option>
                        <option value="wood_grain">{lang === 'ar' ? 'عروق خشب طبيعي' : 'Wood Grain'}</option>
                        <option value="marble_vein">{lang === 'ar' ? 'عروق رخام فاخر' : 'Marble Veins'}</option>
                        <option value="subtle_grid">{lang === 'ar' ? 'شبكة تقنية دقيقة' : 'Subtle Tech Grid'}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-gray-300 mb-1">
                        {t.studio.ambientEffectLabel}
                      </label>
                      <select
                        value={settings.ambientEffect || 'none'}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            ambientEffect: e.target.value as AmbientEffectStyle,
                          })
                        }
                        className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="none">{lang === 'ar' ? 'بدون إضاءة إضافية' : 'Clean Studio'}</option>
                        <option value="floating_embers">{lang === 'ar' ? 'شرارات ذهبية متطايرة' : 'Floating Embers'}</option>
                        <option value="spotlight_sweep">{lang === 'ar' ? 'كشاف إضاءة متحرك' : 'Spotlight Sweep'}</option>
                        <option value="starfield">{lang === 'ar' ? 'نجوم فضائية متلألئة' : 'Deep Starfield'}</option>
                        <option value="cinema_scanlines">{lang === 'ar' ? 'خطوط بث سينمائية' : 'Cinema Scanlines'}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-gray-300 mb-1">
                        {t.studio.introStyleLabel}
                      </label>
                      <select
                        value={settings.introStyle || 'classic'}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            introStyle: e.target.value as IntroCardStyle,
                          })
                        }
                        className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="classic">{lang === 'ar' ? 'مقدمة البث الكلاسيكية' : 'Classic Title Slate'}</option>
                        <option value="vs_poster">{lang === 'ar' ? 'بوستر مواجهة VS' : 'VS Clash Poster'}</option>
                        <option value="breaking_news">{lang === 'ar' ? 'شريط عاجل إخباري' : 'Breaking News Banner'}</option>
                        <option value="minimal_card">{lang === 'ar' ? 'بطاقة بيضاء/بسيطة' : 'Editorial Minimal Card'}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-gray-300 mb-1">
                        {t.studio.pieceMotionLabel}
                      </label>
                      <select
                        value={settings.pieceMotionStyle || 'smooth'}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            pieceMotionStyle: e.target.value as PieceMotionStyle,
                          })
                        }
                        className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="smooth">{lang === 'ar' ? 'انسيابي ناعم' : 'Smooth Ease'}</option>
                        <option value="snappy">{lang === 'ar' ? 'سريع وحاسم' : 'Snappy Tournament'}</option>
                        <option value="elastic">{lang === 'ar' ? 'ارتداد ديناميكي' : 'Dynamic Bounce'}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-gray-300 mb-1">
                        {t.studio.captionStyle}
                      </label>
                      <select
                        value={settings.captionBgStyle || 'dark'}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            captionBgStyle: e.target.value as CaptionBgStyle,
                          })
                        }
                        className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="dark">{lang === 'ar' ? 'داكن احترافي' : 'Obsidian Dark'}</option>
                        <option value="gold">{lang === 'ar' ? 'ذهبي ملكي' : 'Royal Gold'}</option>
                        <option value="crimson">{lang === 'ar' ? 'أحمر درامي' : 'Crimson Drama'}</option>
                        <option value="emerald">{lang === 'ar' ? 'زمردي تحليلي' : 'Emerald Study'}</option>
                        <option value="neon">{lang === 'ar' ? 'نيون سيبراني' : 'Cyber Neon'}</option>
                        <option value="glass">{lang === 'ar' ? 'زجاجي أزرق' : 'Ice Glass'}</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 p-2 rounded-lg bg-[#12151C] border border-white/8 text-[11px] text-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.showMoveHistoryRibbon)}
                        onChange={(e) =>
                          onSettingsChange({ ...settings, showMoveHistoryRibbon: e.target.checked })
                        }
                        className="accent-[#D4A853]"
                      />
                      <span className="truncate">{t.studio.showMoveHistoryRibbon}</span>
                    </label>
                    <label className="flex items-center gap-2 p-2 rounded-lg bg-[#12151C] border border-white/8 text-[11px] text-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.youtubeSubscribePrompt)}
                        onChange={(e) =>
                          onSettingsChange({ ...settings, youtubeSubscribePrompt: e.target.checked })
                        }
                        className="accent-red-500"
                      />
                      <span className="truncate">{t.studio.youtubeSubscribePrompt}</span>
                    </label>
                  </div>

                  {settings.youtubeSubscribePrompt && (
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-1">
                        {t.studio.youtubeSubscribeTextLabel}
                      </label>
                      <input
                        type="text"
                        value={settings.youtubeSubscribeText || ''}
                        onChange={(e) =>
                          onSettingsChange({ ...settings, youtubeSubscribeText: e.target.value })
                        }
                        placeholder={t.studio.youtubeSubscribePlaceholder}
                        className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Custom YouTube End Screen Slate (2 Video Slots + Subscribe Ring) */}
                  <div className="pt-2 border-t border-white/8 space-y-2">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#12151C] border border-white/10 text-[11px] font-semibold text-white cursor-pointer">
                      <span>{t.studio.endScreenToggle}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.youtubeEndScreenEnabled)}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            youtubeEndScreenEnabled: e.target.checked,
                            endScreenDurationSec: settings.endScreenDurationSec ?? 6,
                          })
                        }
                        className="accent-red-500"
                      />
                    </label>

                    {settings.youtubeEndScreenEnabled && (
                      <div className="space-y-2 pl-1">
                        <div>
                          <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                            <span>{t.studio.endScreenDurationLabel}</span>
                            <span className="font-mono text-[#D4A853]">
                              {(settings.endScreenDurationSec ?? 6).toFixed(1)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={3.5}
                            max={14}
                            step={0.5}
                            value={settings.endScreenDurationSec ?? 6}
                            onChange={(e) =>
                              onSettingsChange({ ...settings, endScreenDurationSec: Number(e.target.value) })
                            }
                            className="w-full accent-[#D4A853]"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={settings.endScreenLeftLabel || ''}
                            onChange={(e) =>
                              onSettingsChange({ ...settings, endScreenLeftLabel: e.target.value })
                            }
                            placeholder={t.studio.endScreenLeftPlaceholder}
                            className="rounded-lg bg-[#12151C] border border-white/12 px-2 py-1.5 text-[11px] text-white focus:border-[#D4A853] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={settings.endScreenRightLabel || ''}
                            onChange={(e) =>
                              onSettingsChange({ ...settings, endScreenRightLabel: e.target.value })
                            }
                            placeholder={t.studio.endScreenRightPlaceholder}
                            className="rounded-lg bg-[#12151C] border border-white/12 px-2 py-1.5 text-[11px] text-white focus:border-[#D4A853] focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Player Portrait Photos */}
                <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold text-white">
                        <Camera className="w-3.5 h-3.5 text-[#D4A853]" />
                        <span>{t.studio.playerAvatarsTitle}</span>
                      </div>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {lang === 'ar'
                          ? `قاعدة بيانات ${CHESS_PLAYERS_COUNT} لاعب شطرنج عالمي تتعرف على الاسم تلقائياً`
                          : `${CHESS_PLAYERS_COUNT}+ grandmasters & champions matched automatically`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const [wUrl, bUrl] = await Promise.all([
                          resolvePlayerPortraitUrl(settings.whiteName),
                          resolvePlayerPortraitUrl(settings.blackName),
                        ]);
                        onSettingsChange({
                          ...settings,
                          whiteAvatarUrl: wUrl ?? undefined,
                          blackAvatarUrl: bUrl ?? undefined,
                        });
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#D4A853]/15 hover:bg-[#D4A853]/25 border border-[#D4A853]/35 text-[10px] font-semibold text-[#D4A853] shrink-0 cursor-pointer"
                    >
                      {t.studio.playerAvatarsAutoBtn}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        ['whiteAvatarUrl', t.studio.uploadWhitePhoto, settings.whiteAvatarUrl, settings.whiteName],
                        ['blackAvatarUrl', t.studio.uploadBlackPhoto, settings.blackAvatarUrl, settings.blackName],
                      ] as const
                    ).map(([fieldKey, btnLabel, previewUrl, playerName]) => {
                      const localHit = findLocalPlayerPortrait(playerName);
                      const isAuto = Boolean(previewUrl && !previewUrl.startsWith('data:'));
                      return (
                        <div key={fieldKey} className="flex items-center gap-2 p-2 rounded-lg bg-[#12151C] border border-white/8">
                          {previewUrl ? (
                            <img
                              src={previewUrl}
                              alt={btnLabel}
                              className="w-9 h-9 rounded-full object-cover border border-[#D4A853] shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-white/8 flex items-center justify-center text-gray-400 shrink-0">
                              <Camera className="w-4 h-4" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <label className="block text-[11px] font-semibold text-[#D4A853] hover:underline cursor-pointer truncate">
                              <span>{btnLabel}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    handleImageUpload(file, 256, false, (dataUrl) => {
                                      onSettingsChange({ ...settings, [fieldKey]: dataUrl });
                                    });
                                  }
                                }}
                              />
                            </label>
                            {isAuto && (
                              <p className="text-[9px] text-emerald-400 truncate">
                                {localHit ? localHit.name : t.studio.playerAvatarsMatched}
                              </p>
                            )}
                            {previewUrl && (
                              <button
                                type="button"
                                onClick={() => onSettingsChange({ ...settings, [fieldKey]: undefined })}
                                className="text-[10px] text-red-400 hover:underline cursor-pointer"
                              >
                                {t.studio.removeLogo}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Channel Brand Presets */}
                <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Bookmark className="w-3.5 h-3.5 text-[#D4A853]" />
                    <span>{t.studio.brandPresetsTitle}</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={presetNameInput}
                      onChange={(e) => setPresetNameInput(e.target.value)}
                      placeholder={t.studio.presetNamePlaceholder}
                      className="flex-1 rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveBrandPreset}
                      className="px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      {t.studio.savePreset}
                    </button>
                  </div>
                  {brandPresets.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {brandPresets.map((bp) => (
                        <div
                          key={bp.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#12151C] border border-white/12 text-[11px]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onSettingsChange({
                                ...settings,
                                ...bp.settings,
                                activeBrandPresetId: bp.id,
                              })
                            }
                            className="text-gray-200 hover:text-[#D4A853] font-semibold cursor-pointer"
                          >
                            {bp.name}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteBrandPreset(bp.id);
                              setBrandPresets(await getAllBrandPresets());
                            }}
                            className="text-red-400 hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: FX, ANNOTATIONS, ZOOM, CAPTIONS & ARROWS */}
            {activeTab === 'effects' && (() => {
              const selectedMove = game.moves.find((m) => m.ply === selectedEditPly) || game.moves[0];
              const currentAnn = selectedMove ? settings.moveAnnotations?.[selectedMove.ply] || {} : {};
              const annotatedCount = Object.keys(settings.moveAnnotations || {}).length;
              const currentBadgeChoice: MoveClassification | 'auto' | 'none' =
                currentAnn.badge === undefined ? 'auto' : currentAnn.badge;

              return (
                <div className="space-y-4">
                  {/* 1-Click Auto-Director AI & Match Recap */}
                  <div className="rounded-xl bg-gradient-to-br from-[#D4A853]/12 to-[#12151C] border border-[#D4A853]/35 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D4A853]">
                        <Wand2 className="w-4 h-4" />
                        <span>{t.studio.autoDirectorTitle}</span>
                      </span>
                      {(analyzingEngine || oneClickRecapStatus) && (
                        <span className="text-[11px] font-mono text-emerald-400">
                          {oneClickRecapStatus || `${analysisPct}%`}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-300 leading-relaxed">{t.studio.autoDirectorDesc}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={autoDirecting || oneClickRecapping || (game.moves.length === 0 && !(settings.playlist?.length))}
                        onClick={handleAutoDirect}
                        className="w-full py-2 px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {autoDirecting ? `${t.actions.analyzeFullGame} (${analysisPct}%)` : t.studio.autoDirectorBtn}
                      </button>
                      <button
                        type="button"
                        disabled={oneClickRecapping || autoDirecting || game.moves.length === 0}
                        onClick={handleOneClickMatchRecap}
                        className="w-full py-2 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${oneClickRecapping ? 'animate-spin' : ''}`} />
                        <span>
                          {oneClickRecapping
                            ? (lang === 'ar' ? 'جاري الإنتاج...' : 'Building Recap...')
                            : (lang === 'ar' ? 'ملخص بضغطة واحدة (1-Click)' : '1-Click Match Recap')}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Viral Video Production Suite */}
                  <div className="rounded-xl bg-[#0B0D11] border border-orange-500/30 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-orange-300">
                      <Flame className="w-4 h-4 text-orange-400" />
                      <span>{t.studio.viralSuiteTitle}</span>
                    </div>

                    <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/8 text-xs text-gray-200 cursor-pointer">
                      <span>{t.studio.viralHookToggle}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.viralHookEnabled)}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            viralHookEnabled: e.target.checked,
                            viralHookDurationSec: settings.viralHookDurationSec ?? 1.8,
                          })
                        }
                        className="accent-[#D4A853]"
                      />
                    </label>
                    {settings.viralHookEnabled && (
                      <input
                        type="text"
                        value={settings.viralHookText || ''}
                        onChange={(e) =>
                          onSettingsChange({ ...settings, viralHookText: e.target.value })
                        }
                        placeholder={t.studio.viralHookPlaceholder}
                        dir="ltr"
                        className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                      />
                    )}

                    <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/8 text-xs text-gray-200 cursor-pointer">
                      <span>{t.studio.guessEloToggle}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.guessTheEloMode)}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            guessTheEloMode: e.target.checked,
                            guessTheEloChoices: settings.guessTheEloChoices || '800 · 1500 · 2400',
                          })
                        }
                        className="accent-[#D4A853]"
                      />
                    </label>
                    {settings.guessTheEloMode && (
                      <div>
                        <label className="block text-[10px] text-gray-400 mb-1">
                          {t.studio.guessEloChoicesLabel}
                        </label>
                        <input
                          type="text"
                          value={settings.guessTheEloChoices || '800 · 1500 · 2400'}
                          onChange={(e) =>
                            onSettingsChange({ ...settings, guessTheEloChoices: e.target.value })
                          }
                          dir="ltr"
                          className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs font-mono text-white"
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      {(
                        [
                          ['ghostReplayEnabled', settings.ghostReplayEnabled !== false, t.studio.ghostReplayToggle],
                          ['showHeartbeatMeter', settings.showHeartbeatMeter !== false, t.studio.heartbeatMeterToggle],
                          ['showAttackHeatmap', Boolean(settings.showAttackHeatmap), t.studio.attackHeatmapToggle],
                          ['showLiveEvalGraph', Boolean(settings.showLiveEvalGraph), t.studio.showLiveEvalGraph],
                          ['showWinPercentMeter', Boolean(settings.showWinPercentMeter), t.studio.showWinPercentMeter],
                        ] as const
                      ).map(([field, checked, label]) => (
                        <label
                          key={field}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/8 text-xs text-gray-200 cursor-pointer"
                        >
                          <span>{label}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              onSettingsChange({ ...settings, [field]: e.target.checked })
                            }
                            className="accent-[#D4A853]"
                          />
                        </label>
                      ))}
                    </div>

                    {/* Global Hypothetical What-If Defaults (1..6 moves, speed, branch origin) */}
                    {settings.ghostReplayEnabled !== false && (
                      <div className="rounded-lg bg-[#12151C] border border-emerald-500/25 p-2.5 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="flex justify-between text-[10px] text-gray-300 mb-1">
                              <span>{t.studio.ghostMaxMovesLabel}</span>
                              <span className="font-mono text-emerald-300">{settings.ghostMaxMoves ?? 2}</span>
                            </div>
                            <div className="grid grid-cols-6 gap-1">
                              {[1, 2, 3, 4, 5, 6].map((cnt) => (
                                <button
                                  key={cnt}
                                  type="button"
                                  onClick={() => onSettingsChange({ ...settings, ghostMaxMoves: cnt })}
                                  className={`py-1 rounded text-[10px] font-mono font-bold cursor-pointer ${
                                    (settings.ghostMaxMoves ?? 2) === cnt
                                      ? 'bg-emerald-500 text-[#0B0D11]'
                                      : 'bg-[#0B0D11] text-gray-300 border border-white/10'
                                  }`}
                                >
                                  {cnt}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-gray-300 mb-1">
                              <span>{t.studio.ghostStepSecLabel}</span>
                              <span className="font-mono text-emerald-300">
                                {(settings.ghostStepSec ?? 1.15).toFixed(2)}s
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.55}
                              max={3.5}
                              step={0.05}
                              value={settings.ghostStepSec ?? 1.15}
                              onChange={(e) =>
                                onSettingsChange({ ...settings, ghostStepSec: Number(e.target.value) })
                              }
                              className="w-full accent-emerald-400"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] text-gray-400 mb-1">
                            {t.studio.ghostAnchorLabel}
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(
                              [
                                ['before', t.studio.anchorBefore],
                                ['after', t.studio.anchorAfter],
                              ] as const
                            ).map(([anc, lbl]) => (
                              <button
                                key={anc}
                                type="button"
                                onClick={() => onSettingsChange({ ...settings, ghostAnchorDefault: anc })}
                                className={`py-1 px-2 rounded text-[10px] font-semibold cursor-pointer ${
                                  (settings.ghostAnchorDefault || 'before') === anc
                                    ? 'bg-emerald-500/20 border border-emerald-400 text-emerald-200'
                                    : 'bg-[#0B0D11] border border-white/10 text-gray-400'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Burn-In Kinetic Subtitles */}
                    <div className="rounded-lg bg-[#12151C] border border-[#D4A853]/25 p-2.5 space-y-2">
                      <label className="flex items-center justify-between gap-2 text-xs font-semibold text-white cursor-pointer">
                        <span>{t.studio.burnInCaptionsToggle}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(settings.burnInCaptionsEnabled)}
                          onChange={(e) =>
                            onSettingsChange({
                              ...settings,
                              burnInCaptionsEnabled: e.target.checked,
                              burnInCaptionStyle: settings.burnInCaptionStyle || 'karaoke_gold',
                              burnInCaptionPosition: settings.burnInCaptionPosition || 'bottom',
                              burnInCaptionSize: settings.burnInCaptionSize || 'md',
                            })
                          }
                          className="accent-[#D4A853]"
                        />
                      </label>
                      {settings.burnInCaptionsEnabled && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div>
                            <label className="block text-[10px] text-gray-400 mb-1">
                              {t.studio.burnInStyleLabel}
                            </label>
                            <select
                              value={settings.burnInCaptionStyle || 'karaoke_gold'}
                              onChange={(e) =>
                                onSettingsChange({
                                  ...settings,
                                  burnInCaptionStyle: e.target.value as VideoSettings['burnInCaptionStyle'],
                                })
                              }
                              className="w-full rounded bg-[#0B0D11] border border-white/12 px-2 py-1 text-[11px] text-white"
                            >
                              <option value="karaoke_gold">{lang === 'ar' ? 'كاريوكي ذهبي' : 'Karaoke Gold'}</option>
                              <option value="pop_box">{lang === 'ar' ? 'صندوق تفاعلي بارز' : 'Pop Box Highlight'}</option>
                              <option value="minimal_sub">{lang === 'ar' ? 'ترجمة سينمائية بسيطة' : 'Clean Cinema Sub'}</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-gray-400 mb-1">
                              {t.studio.burnInPositionLabel}
                            </label>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  ['bottom', lang === 'ar' ? 'أسفل' : 'Bot'],
                                  ['middle', lang === 'ar' ? 'وسط' : 'Mid'],
                                  ['top', lang === 'ar' ? 'أعلى' : 'Top'],
                                ] as const
                              ).map(([pos, lbl]) => (
                                <button
                                  key={pos}
                                  type="button"
                                  onClick={() =>
                                    onSettingsChange({ ...settings, burnInCaptionPosition: pos })
                                  }
                                  className={`py-1 rounded text-[10px] font-semibold cursor-pointer ${
                                    (settings.burnInCaptionPosition || 'bottom') === pos
                                      ? 'bg-[#D4A853] text-[#0B0D11]'
                                      : 'bg-[#0B0D11] border border-white/10 text-gray-300'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="block text-[10px] text-gray-400 mb-1">
                              {t.studio.burnInSizeLabel}
                            </label>
                            <div className="grid grid-cols-3 gap-1">
                              {(['sm', 'md', 'lg'] as const).map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() =>
                                    onSettingsChange({ ...settings, burnInCaptionSize: sz })
                                  }
                                  className={`py-1 rounded text-[10px] font-mono font-bold uppercase cursor-pointer ${
                                    (settings.burnInCaptionSize || 'md') === sz
                                      ? 'bg-[#D4A853] text-[#0B0D11]'
                                      : 'bg-[#0B0D11] border border-white/10 text-gray-300'
                                  }`}
                                >
                                  {sz}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="block text-[10px] text-gray-400 mb-1">
                              {t.studio.burnInSourceLabel}
                            </label>
                            <select
                              value={settings.burnInCaptionSource || 'story_and_captions'}
                              onChange={(e) =>
                                onSettingsChange({
                                  ...settings,
                                  burnInCaptionSource: e.target.value as VideoSettings['burnInCaptionSource'],
                                })
                              }
                              className="w-full rounded bg-[#0B0D11] border border-white/12 px-2 py-1 text-[11px] text-white"
                            >
                              <option value="story_and_captions">
                                {lang === 'ar' ? 'القصة والتعليقات اليدوية' : 'Story + Captions'}
                              </option>
                              <option value="include_engine">
                                {lang === 'ar' ? '+ أفكار ستوكفيش التلقائية' : '+ Auto Engine Ideas'}
                              </option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Smart Dynamic Tempo */}
                    <div className="rounded-lg bg-[#12151C] border border-sky-500/25 p-2.5 space-y-2">
                      <label className="flex items-center justify-between gap-2 text-xs font-semibold text-white cursor-pointer">
                        <span>{t.studio.dynamicTempoToggle}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(settings.dynamicTempoEnabled)}
                          onChange={(e) =>
                            onSettingsChange({
                              ...settings,
                              dynamicTempoEnabled: e.target.checked,
                              tempoOpeningMult: settings.tempoOpeningMult ?? 0.75,
                              tempoCriticalMult: settings.tempoCriticalMult ?? 1.55,
                            })
                          }
                          className="accent-sky-400"
                        />
                      </label>
                      {settings.dynamicTempoEnabled && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div>
                            <div className="flex justify-between text-[10px] text-gray-300 mb-1">
                              <span>{t.studio.tempoOpeningMultLabel}</span>
                              <span className="font-mono text-sky-300">
                                {(settings.tempoOpeningMult ?? 0.75).toFixed(2)}x
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.45}
                              max={1.2}
                              step={0.05}
                              value={settings.tempoOpeningMult ?? 0.75}
                              onChange={(e) =>
                                onSettingsChange({ ...settings, tempoOpeningMult: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-gray-300 mb-1">
                              <span>{t.studio.tempoCriticalMultLabel}</span>
                              <span className="font-mono text-amber-300">
                                {(settings.tempoCriticalMult ?? 1.55).toFixed(2)}x
                              </span>
                            </div>
                            <input
                              type="range"
                              min={1.0}
                              max={2.8}
                              step={0.05}
                              value={settings.tempoCriticalMult ?? 1.55}
                              onChange={(e) =>
                                onSettingsChange({ ...settings, tempoCriticalMult: Number(e.target.value) })
                              }
                              className="w-full accent-amber-400"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Custom Translucent Floating Logo Over Board */}
                  <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        <ImageIcon className="w-3.5 h-3.5 text-[#D4A853]" />
                        <span>{t.studio.logoTitle}</span>
                      </span>
                      {settings.logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => onSettingsChange({ ...settings, logoDataUrl: undefined })}
                          className="text-[11px] text-red-400 hover:underline cursor-pointer"
                        >
                          {t.studio.removeLogo}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      {settings.logoDataUrl && (
                        <img
                          src={
                            settings.logoDataUrl.includes('silentmate_logo_1796292746838.jpg')
                              ? '/src/assets/images/silentmate_logo_transparent.png'
                              : settings.logoDataUrl
                          }
                          alt="Logo"
                          className="w-11 h-11 rounded-lg object-contain p-1 border border-white/15"
                        />
                      )}
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-white text-xs font-semibold cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{t.studio.uploadLogo}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              handleImageUpload(file, 420, true, (dataUrl) => {
                                onSettingsChange({
                                  ...settings,
                                  logoDataUrl: dataUrl,
                                  logoMode: settings.logoMode === 'off' ? 'floating' : settings.logoMode || 'floating',
                                });
                              });
                            }
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        value={settings.channelWatermark || ''}
                        onChange={(e) => onSettingsChange({ ...settings, channelWatermark: e.target.value })}
                        placeholder={t.studio.watermarkPlaceholder}
                        className="flex-1 rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-gray-400 mb-1">{t.studio.logoModeLabel}</label>
                        <select
                          value={settings.logoMode || 'floating'}
                          onChange={(e) =>
                            onSettingsChange({
                              ...settings,
                              logoMode: e.target.value as VideoSettings['logoMode'],
                            })
                          }
                          className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2 py-1.5 text-xs text-white"
                        >
                          <option value="floating">{t.studio.logoFloating}</option>
                          <option value="top_right">{t.studio.logoTopRight}</option>
                          <option value="top_left">{t.studio.logoTopLeft}</option>
                          <option value="bottom_right">{t.studio.logoBottomRight}</option>
                          <option value="off">{t.studio.logoOff}</option>
                        </select>
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                          <span>{t.studio.logoOpacity}</span>
                          <span className="font-mono text-[#D4A853]">
                            {Math.round((settings.logoOpacity ?? 0.52) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={settings.logoOpacity ?? 0.52}
                          onChange={(e) =>
                            onSettingsChange({ ...settings, logoOpacity: Number(e.target.value) })
                          }
                          className="w-full accent-[#D4A853]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                          <span>{t.studio.logoSize}</span>
                          <span className="font-mono text-[#D4A853]">{settings.logoSize ?? 80}px</span>
                        </div>
                        <input
                          type="range"
                          min={36}
                          max={180}
                          step={4}
                          value={settings.logoSize ?? 80}
                          onChange={(e) => onSettingsChange({ ...settings, logoSize: Number(e.target.value) })}
                          className="w-full accent-[#D4A853]"
                        />
                      </div>
                      {(settings.logoMode || 'floating') === 'floating' && (
                        <div>
                          <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                            <span>{t.studio.logoDriftSpeed}</span>
                            <span className="font-mono text-[#D4A853]">
                              {(settings.logoDriftSpeed ?? 0.9).toFixed(1)}x
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.2}
                            max={2.4}
                            step={0.1}
                            value={settings.logoDriftSpeed ?? 0.9}
                            onChange={(e) =>
                              onSettingsChange({ ...settings, logoDriftSpeed: Number(e.target.value) })
                            }
                            className="w-full accent-[#D4A853]"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Shorts Clipper & Puzzle Hook Mode */}
                  <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        <Scissors className="w-3.5 h-3.5 text-[#D4A853]" />
                        <span>{t.studio.shortsClipTitle}</span>
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {([15, 30, 45] as const).map((durSec) => (
                          <button
                            key={durSec}
                            type="button"
                            disabled={game.moves.length === 0}
                            onClick={() => {
                              const clip = pickShortsHighlightByDuration(game, durSec, settings.moveDurationSec);
                              onSettingsChange({
                                ...settings,
                                clipStartPly: clip.startPly,
                                clipEndPly: clip.endPly,
                                puzzlePly: clip.peakPly,
                              });
                              setCurrentTime(0);
                            }}
                            className="px-2 py-1 rounded bg-white/8 hover:bg-[#D4A853]/25 border border-white/12 text-[#D4A853] text-[10px] font-mono font-bold cursor-pointer disabled:opacity-40"
                          >
                            {durSec}s
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const clip = suggestBestClipRange(game, 18);
                            onSettingsChange({
                              ...settings,
                              clipStartPly: clip.startPly,
                              clipEndPly: clip.endPly,
                              puzzlePly: clip.peakPly,
                            });
                            setCurrentTime(0);
                          }}
                          className="px-2 py-1 rounded bg-[#D4A853]/20 text-[#D4A853] hover:bg-[#D4A853]/30 text-[10px] font-bold cursor-pointer"
                        >
                          {t.studio.autoClipBest}
                        </button>
                        {(settings.clipStartPly || settings.clipEndPly) && (
                          <button
                            type="button"
                            onClick={() => {
                              onSettingsChange({
                                ...settings,
                                clipStartPly: undefined,
                                clipEndPly: undefined,
                              });
                              setCurrentTime(0);
                            }}
                            className="px-2 py-1 rounded bg-white/8 text-gray-300 text-[10px] font-semibold cursor-pointer"
                          >
                            {t.studio.fullGameClip}
                          </button>
                        )}
                      </div>
                    </div>

                    {game.moves.length > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-gray-400 mb-1">
                            {t.studio.clipStart} ({settings.clipStartPly ?? 1})
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={game.moves.length}
                            value={settings.clipStartPly ?? 1}
                            onChange={(e) =>
                              onSettingsChange({
                                ...settings,
                                clipStartPly: Math.max(1, Math.min(game.moves.length, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-full rounded bg-[#12151C] border border-white/12 px-2 py-1 text-xs font-mono text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-gray-400 mb-1">
                            {t.studio.clipEnd} ({settings.clipEndPly ?? game.moves.length})
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={game.moves.length}
                            value={settings.clipEndPly ?? game.moves.length}
                            onChange={(e) =>
                              onSettingsChange({
                                ...settings,
                                clipEndPly: Math.max(
                                  settings.clipStartPly ?? 1,
                                  Math.min(game.moves.length, Number(e.target.value) || game.moves.length)
                                ),
                              })
                            }
                            className="w-full rounded bg-[#12151C] border border-white/12 px-2 py-1 text-xs font-mono text-white"
                          />
                        </div>
                      </div>
                    )}

                    <label className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/8 text-xs text-gray-200 cursor-pointer">
                      <span>{t.studio.puzzleMode}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.puzzleMode)}
                        onChange={(e) =>
                          onSettingsChange({
                            ...settings,
                            puzzleMode: e.target.checked,
                            puzzlePly:
                              settings.puzzlePly ||
                              selectedEditPly ||
                              game.moves[game.moves.length - 1]?.ply,
                          })
                        }
                        className="accent-[#D4A853]"
                      />
                    </label>

                    {settings.puzzleMode && game.moves.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-gray-400 mb-1">{t.studio.puzzlePly}</label>
                            <select
                              value={settings.puzzlePly ?? game.moves[game.moves.length - 1]?.ply}
                              onChange={(e) =>
                                onSettingsChange({ ...settings, puzzlePly: Number(e.target.value) })
                              }
                              className="w-full rounded bg-[#12151C] border border-white/12 px-2 py-1 text-xs font-mono text-white"
                            >
                              {game.moves.map((m) => (
                                <option key={m.ply} value={m.ply}>
                                  {m.moveNumber}
                                  {m.color === 'w' ? '.' : '...'} {m.san}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-gray-400 mb-1">
                              {t.studio.puzzleCountdown}: {settings.puzzleCountdownSec ?? 3}s
                            </label>
                            <input
                              type="range"
                              min={2}
                              max={6}
                              step={1}
                              value={settings.puzzleCountdownSec ?? 3}
                              onChange={(e) =>
                                onSettingsChange({ ...settings, puzzleCountdownSec: Number(e.target.value) })
                              }
                              className="w-full accent-[#D4A853]"
                            />
                          </div>
                        </div>
                        <input
                          type="text"
                          value={settings.puzzlePrompt || ''}
                          onChange={(e) =>
                            onSettingsChange({ ...settings, puzzlePrompt: e.target.value })
                          }
                          placeholder={
                            lang === 'ar'
                              ? 'هل يمكنك إيجاد النقلة القاضية هنا؟'
                              : 'Can you find the winning move?'
                          }
                          className="w-full rounded-lg bg-[#12151C] border border-white/12 px-3 py-1.5 text-xs text-white"
                        />
                      </div>
                    )}
                  </div>

                  {/* Global FX & Dedicated Panel Placement */}
                  <div className="space-y-3 rounded-xl bg-[#0B0D11] border border-white/8 p-3.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#D4A853]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t.studio.effectsTitle}</span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                        {t.studio.captionPlacementLabel}
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            ['panel', t.studio.captionPlacementPanel],
                            ['overlay', t.studio.captionPlacementOverlay],
                          ] as const
                        ).map(([modeId, lbl]) => (
                          <button
                            key={modeId}
                            type="button"
                            onClick={() => onSettingsChange({ ...settings, captionPlacement: modeId })}
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              (settings.captionPlacement || 'panel') === modeId
                                ? 'bg-[#D4A853] text-[#0B0D11]'
                                : 'bg-[#12151C] border border-white/10 text-gray-300'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {(
                        [
                          ['showBoardBadges', settings.showBoardBadges !== false, t.studio.showBoardBadges],
                          ['autoEngineArrows', settings.autoEngineArrows !== false, t.studio.autoEngineArrows],
                          ['autoCameraZoom', Boolean(settings.autoCameraZoom), t.studio.autoCameraZoom],
                          ['autoImpactFx', settings.autoImpactFx !== false, t.studio.autoImpactFx],
                          ['showOutroSummary', settings.showOutroSummary !== false, t.studio.showOutroSummary],
                        ] as const
                      ).map(([key, checked, label]) => (
                        <label
                          key={key}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/6 text-xs text-gray-200 cursor-pointer"
                        >
                          <span>{label}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => onSettingsChange({ ...settings, [key]: e.target.checked })}
                            className="accent-[#D4A853]"
                          />
                        </label>
                      ))}
                    </div>

                    {!game.moves.some((m) => Boolean(m.classification)) && game.moves.length > 0 && (
                      <button
                        type="button"
                        onClick={handleAnalyzeForVideo}
                        className="w-full py-2 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold cursor-pointer"
                      >
                        {analyzingEngine
                          ? `${t.actions.stopAnalysis} (${analysisPct}%)`
                          : t.studio.runEngineForVideo}
                      </button>
                    )}
                  </div>

                  {/* Granular Cinematic Director & Physics FX */}
                  <div className="space-y-3 rounded-xl bg-[#0B0D11] border border-white/10 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#D4A853]">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'تأثيرات الإخراج السينمائي' : 'Cinematic Director FX'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onSettingsChange({
                              ...settings,
                              pieceShadowAndLift: true,
                              pieceMotionTrail: true,
                              pieceTrailIntensity: settings.pieceTrailIntensity ?? 0.65,
                              cameraShakeIntensity: settings.cameraShakeIntensity && settings.cameraShakeIntensity > 0 ? settings.cameraShakeIntensity : 1,
                              impactParticlesEnabled: true,
                              checkmateBannerEnabled: true,
                              dramaticSlowMoEnabled: true,
                              dramaticSlowMoFactor: settings.dramaticSlowMoFactor ?? 1.45,
                              tacticalMotifCallouts: true,
                              retentionBarStyle: settings.retentionBarStyle && settings.retentionBarStyle !== 'off' ? settings.retentionBarStyle : 'markers',
                            })
                          }
                          className="px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold cursor-pointer"
                        >
                          {lang === 'ar' ? 'تفعيل الكل' : 'Enable All'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSettingsChange({
                              ...settings,
                              pieceShadowAndLift: false,
                              pieceMotionTrail: false,
                              cameraShakeIntensity: 0,
                              impactParticlesEnabled: false,
                              checkmateBannerEnabled: false,
                              dramaticSlowMoEnabled: false,
                              tacticalMotifCallouts: false,
                              retentionBarStyle: 'off',
                            })
                          }
                          className="px-2 py-1 rounded-md bg-white/8 hover:bg-white/14 border border-white/10 text-gray-300 text-[10px] font-semibold cursor-pointer"
                        >
                          {lang === 'ar' ? 'إيقاف الكل' : 'Disable All'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/6 text-xs text-gray-200 cursor-pointer">
                        <span>{lang === 'ar' ? 'رفع القطع ثلاثي الأبعاد وظل الحركة' : '3D Piece Lift & Drop Shadow'}</span>
                        <input
                          type="checkbox"
                          checked={settings.pieceShadowAndLift !== false}
                          onChange={(e) => onSettingsChange({ ...settings, pieceShadowAndLift: e.target.checked })}
                          className="accent-[#D4A853]"
                        />
                      </label>

                      <div className="rounded-lg bg-[#12151C] border border-white/6 px-2.5 py-2 space-y-2">
                        <label className="flex items-center justify-between gap-2 text-xs text-gray-200 cursor-pointer">
                          <span>{lang === 'ar' ? 'أثر حركة طيفي للقطع السريعة' : 'Piece Motion Ghost Trail'}</span>
                          <input
                            type="checkbox"
                            checked={settings.pieceMotionTrail !== false}
                            onChange={(e) => onSettingsChange({ ...settings, pieceMotionTrail: e.target.checked })}
                            className="accent-[#D4A853]"
                          />
                        </label>
                        {settings.pieceMotionTrail !== false && (
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                              <span>{lang === 'ar' ? 'قوة أثر الحركة' : 'Trail Intensity'}</span>
                              <span className="font-mono text-[#D4A853]">
                                {Math.round((settings.pieceTrailIntensity ?? 0.65) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.2}
                              max={1.0}
                              step={0.05}
                              value={settings.pieceTrailIntensity ?? 0.65}
                              onChange={(e) =>
                                onSettingsChange({ ...settings, pieceTrailIntensity: Number(e.target.value) })
                              }
                              className="w-full accent-[#D4A853]"
                            />
                          </div>
                        )}
                      </div>

                      <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/6 text-xs text-gray-200 cursor-pointer">
                        <span>{lang === 'ar' ? 'شرارات وموجة تصادم للقطات القوية' : 'Impact Burst Particles & Shockwave'}</span>
                        <input
                          type="checkbox"
                          checked={settings.impactParticlesEnabled !== false}
                          onChange={(e) => onSettingsChange({ ...settings, impactParticlesEnabled: e.target.checked })}
                          className="accent-[#D4A853]"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/6 text-xs text-gray-200 cursor-pointer">
                        <span>{lang === 'ar' ? 'إطار وراية الكش مات الختامية' : 'Checkmate Flash Banner'}</span>
                        <input
                          type="checkbox"
                          checked={settings.checkmateBannerEnabled !== false}
                          onChange={(e) => onSettingsChange({ ...settings, checkmateBannerEnabled: e.target.checked })}
                          className="accent-[#D4A853]"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#12151C] border border-white/6 text-xs text-gray-200 cursor-pointer">
                        <span>{lang === 'ar' ? 'وسوم التكتيك التلقائية (شوكة / تضحية / ترقية)' : 'Smart Tactical Callouts (Fork / Sacrifice)'}</span>
                        <input
                          type="checkbox"
                          checked={settings.tacticalMotifCallouts !== false}
                          onChange={(e) => onSettingsChange({ ...settings, tacticalMotifCallouts: e.target.checked })}
                          className="accent-[#D4A853]"
                        />
                      </label>

                      <div className="rounded-lg bg-[#12151C] border border-white/6 px-2.5 py-2 space-y-2">
                        <label className="flex items-center justify-between gap-2 text-xs text-gray-200 cursor-pointer">
                          <span>{lang === 'ar' ? 'سلو موشن درامي وخط التهديد للنقلات الحاسمة' : 'Dramatic Slow-Mo & Threat Sightline'}</span>
                          <input
                            type="checkbox"
                            checked={settings.dramaticSlowMoEnabled !== false}
                            onChange={(e) => onSettingsChange({ ...settings, dramaticSlowMoEnabled: e.target.checked })}
                            className="accent-[#D4A853]"
                          />
                        </label>
                        {settings.dramaticSlowMoEnabled !== false && (
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                              <span>{lang === 'ar' ? 'مقدار التباطؤ' : 'Slow-Mo Factor'}</span>
                              <span className="font-mono text-[#D4A853]">
                                {(settings.dramaticSlowMoFactor ?? 1.45).toFixed(2)}x
                              </span>
                            </div>
                            <input
                              type="range"
                              min={1.1}
                              max={2.2}
                              step={0.05}
                              value={settings.dramaticSlowMoFactor ?? 1.45}
                              onChange={(e) =>
                                onSettingsChange({ ...settings, dramaticSlowMoFactor: Number(e.target.value) })
                              }
                              className="w-full accent-[#D4A853]"
                            />
                          </div>
                        )}
                      </div>

                      <div className="rounded-lg bg-[#12151C] border border-white/6 px-2.5 py-2">
                        <div className="flex justify-between text-xs text-gray-200 mb-1">
                          <span>{lang === 'ar' ? 'شدة اهتزاز الكاميرا عند الصدمة' : 'Camera Shake Intensity'}</span>
                          <span className="font-mono text-[#D4A853]">
                            {(settings.cameraShakeIntensity ?? 1) === 0
                              ? lang === 'ar'
                                ? 'مطفأ'
                                : 'Off'
                              : `${Math.round((settings.cameraShakeIntensity ?? 1) * 100)}%`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={2}
                          step={0.1}
                          value={settings.cameraShakeIntensity ?? 1}
                          onChange={(e) =>
                            onSettingsChange({ ...settings, cameraShakeIntensity: Number(e.target.value) })
                          }
                          className="w-full accent-[#D4A853]"
                        />
                      </div>

                      <div className="rounded-lg bg-[#12151C] border border-white/6 px-2.5 py-2 space-y-1.5">
                        <label className="block text-[11px] font-semibold text-gray-300">
                          {lang === 'ar' ? 'شريط التقدم وعلامات اللحظات السفلية' : 'Bottom Retention & Moment Bar'}
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              ['markers', lang === 'ar' ? 'مع علامات' : 'Markers'],
                              ['minimal', lang === 'ar' ? 'بسيط' : 'Minimal'],
                              ['off', lang === 'ar' ? 'إخفاء' : 'Off'],
                            ] as const
                          ).map(([modeId, lbl]) => (
                            <button
                              key={modeId}
                              type="button"
                              onClick={() => onSettingsChange({ ...settings, retentionBarStyle: modeId })}
                              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                (settings.retentionBarStyle || 'markers') === modeId
                                  ? 'bg-[#D4A853] text-[#0B0D11]'
                                  : 'bg-[#0B0D11] border border-white/10 text-gray-300'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Per-Move Director */}
                  {selectedMove && (
                    <div className="space-y-3.5 rounded-xl bg-[#0B0D11] border border-white/10 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{t.studio.moveEditorTitle}</span>
                        <span className="text-[11px] font-mono text-gray-400">
                          {annotatedCount} {lang === 'ar' ? 'نقلات مخصصة' : 'custom'}
                        </span>
                      </div>

                      {/* Move Selector */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            selectedMove.ply > 1 && jumpPreviewToPly(selectedMove.ply - 1, true)
                          }
                          disabled={selectedMove.ply <= 1}
                          className="p-2 rounded-lg bg-white/8 hover:bg-white/14 disabled:opacity-35 text-white cursor-pointer"
                        >
                          <SkipBack className="w-3.5 h-3.5" />
                        </button>
                        <select
                          value={selectedMove.ply}
                          onChange={(e) => jumpPreviewToPly(Number(e.target.value), true)}
                          aria-label={t.studio.selectMoveToEdit}
                          className="flex-1 rounded-lg bg-[#12151C] border border-white/15 px-3 py-2 text-xs font-mono text-white focus:border-[#D4A853]"
                        >
                          {game.moves.map((m) => {
                            const hasCustom = Boolean(settings.moveAnnotations?.[m.ply]);
                            return (
                              <option key={m.ply} value={m.ply}>
                                {m.moveNumber}
                                {m.color === 'w' ? '.' : '...'} {m.san}
                                {hasCustom ? ' ★' : ''}
                              </option>
                            );
                          })}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            selectedMove.ply < game.moves.length &&
                            jumpPreviewToPly(selectedMove.ply + 1, true)
                          }
                          disabled={selectedMove.ply >= game.moves.length}
                          className="p-2 rounded-lg bg-white/8 hover:bg-white/14 disabled:opacity-35 text-white cursor-pointer"
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Quick On-Board Badge Stamps (!! / ! / ?? / ? / ★) */}
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold text-gray-400">
                          {t.studio.manualBadge}
                        </label>
                        <div className="grid grid-cols-6 gap-1.5">
                          {BADGE_CHOICES.map((choice) => {
                            const active = currentBadgeChoice === choice.value;
                            const labelText =
                              choice.value === 'auto'
                                ? t.studio.badgeAuto
                                : choice.value === 'none'
                                ? t.studio.badgeNone
                                : choice.label;
                            return (
                              <button
                                key={choice.value}
                                type="button"
                                onClick={() => {
                                  updateMoveAnnotation(selectedMove.ply, {
                                    badge: choice.value === 'auto' ? undefined : choice.value,
                                  });
                                  jumpPreviewToPly(selectedMove.ply);
                                }}
                                className={`py-1.5 rounded-lg border text-xs font-mono font-bold cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-white/15 border-[#D4A853] text-white'
                                    : 'bg-[#12151C] border-white/8 hover:border-white/25'
                                }`}
                                style={{
                                  color:
                                    choice.value === 'auto' || choice.value === 'none'
                                      ? active
                                        ? '#FFFFFF'
                                        : '#9CA3AF'
                                      : choice.color,
                                }}
                              >
                                {labelText}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Custom Caption & Voice Clip (Mic / Upload) */}
                      <div className="space-y-2 pt-1 border-t border-white/8">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="block text-[11px] font-semibold text-gray-400">
                            {t.studio.customCaption}
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleRecordVoiceTarget(`move:${selectedMove.ply}`)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                                recordingTargetKey === `move:${selectedMove.ply}`
                                  ? 'bg-red-500/25 text-red-300 border border-red-400/40 animate-pulse'
                                  : 'bg-white/8 hover:bg-white/15 text-gray-200'
                              }`}
                            >
                              <Mic className="w-3 h-3" />
                              <span>
                                {recordingTargetKey === `move:${selectedMove.ply}`
                                  ? t.studio.stopRecBtn
                                  : t.studio.recordMicBtn}
                              </span>
                            </button>
                            <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/8 hover:bg-white/15 text-[10px] font-semibold text-gray-200 cursor-pointer">
                              <Upload className="w-3 h-3 text-[#D4A853]" />
                              <span>{t.studio.uploadAudioBtn}</span>
                              <input
                                type="file"
                                accept="audio/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleUploadAudioTarget(`move:${selectedMove.ply}`, f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {settings.voiceoverClips?.[selectedMove.ply] && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    playVoiceoverClipBase64(
                                      settings.voiceoverClips![selectedMove.ply],
                                      settings.voiceoverVolume ?? 1.05
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-[10px] text-indigo-300 hover:underline cursor-pointer"
                                >
                                  <Volume2 className="w-3 h-3" />
                                  <span>{lang === 'ar' ? 'سماع' : 'Hear'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextClips = { ...(settings.voiceoverClips || {}) };
                                    const nextDurs = { ...(settings.voiceoverClipDurations || {}) };
                                    delete nextClips[selectedMove.ply];
                                    delete nextDurs[selectedMove.ply];
                                    onSettingsChange({
                                      ...settings,
                                      voiceoverClips: nextClips,
                                      voiceoverClipDurations: nextDurs,
                                    });
                                  }}
                                  className="text-red-400 hover:text-red-300 cursor-pointer"
                                  title={t.actions.delete}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        <input
                          type="text"
                          value={currentAnn.caption || ''}
                          onChange={(e) => {
                            updateMoveAnnotation(selectedMove.ply, { caption: e.target.value });
                            jumpPreviewToPly(selectedMove.ply);
                          }}
                          placeholder={t.studio.captionPlaceholder}
                          className="w-full rounded-lg bg-[#12151C] border border-white/12 px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                        />

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-gray-400 mb-1">
                              {t.studio.captionPosition}
                            </label>
                            <div className="grid grid-cols-2 gap-1">
                              {(['bottom', 'top'] as const).map((pos) => (
                                <button
                                  key={pos}
                                  type="button"
                                  onClick={() => {
                                    updateMoveAnnotation(selectedMove.ply, { captionPosition: pos });
                                    jumpPreviewToPly(selectedMove.ply);
                                  }}
                                  className={`py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                    (currentAnn.captionPosition || 'bottom') === pos
                                      ? 'bg-[#D4A853] text-[#0B0D11]'
                                      : 'bg-[#12151C] text-gray-300 border border-white/8'
                                  }`}
                                >
                                  {pos === 'top'
                                    ? lang === 'ar'
                                      ? 'أعلى'
                                      : 'Top'
                                    : lang === 'ar'
                                    ? 'أسفل'
                                    : 'Bottom'}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] text-gray-400 mb-1">
                              {t.studio.captionStyle}
                            </label>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  ['dark', lang === 'ar' ? 'داكن' : 'Dark'],
                                  ['gold', lang === 'ar' ? 'ذهبي' : 'Gold'],
                                  ['crimson', lang === 'ar' ? 'أحمر' : 'Red'],
                                  ['emerald', lang === 'ar' ? 'زمردي' : 'Green'],
                                  ['neon', lang === 'ar' ? 'نيون' : 'Neon'],
                                  ['glass', lang === 'ar' ? 'زجاجي' : 'Glass'],
                                ] as const
                              ).map(([st, label]) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => {
                                    onSettingsChange({ ...settings, captionBgStyle: st });
                                    jumpPreviewToPly(selectedMove.ply);
                                  }}
                                  className={`py-1 rounded text-[10px] font-semibold cursor-pointer ${
                                    (settings.captionBgStyle || 'dark') === st
                                      ? 'bg-[#D4A853] text-[#0B0D11]'
                                      : 'bg-[#12151C] text-gray-300 border border-white/8'
                                  }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Zoom, Pause, Spotlight & Impact */}
                      <div className="space-y-2.5 pt-2 border-t border-white/8">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <div className="flex justify-between text-[11px] text-gray-300 mb-1">
                              <span>{t.studio.cameraZoom}</span>
                              <span className="font-mono text-[#D4A853]">
                                {(currentAnn.zoomScale ?? 1).toFixed(2)}x
                              </span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={1.8}
                              step={0.05}
                              value={currentAnn.zoomScale ?? 1}
                              onChange={(e) => {
                                updateMoveAnnotation(selectedMove.ply, {
                                  zoomScale: Number(e.target.value),
                                });
                                jumpPreviewToPly(selectedMove.ply);
                              }}
                              className="w-full accent-[#D4A853]"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-[11px] text-gray-300 mb-1">
                              <span>{t.studio.dramaticPause}</span>
                              <span className="font-mono text-[#D4A853]">
                                {(currentAnn.pauseSec ?? 0).toFixed(1)}s
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={2.5}
                              step={0.1}
                              value={currentAnn.pauseSec ?? 0}
                              onChange={(e) => {
                                updateMoveAnnotation(selectedMove.ply, {
                                  pauseSec: Number(e.target.value),
                                });
                                jumpPreviewToPly(selectedMove.ply);
                              }}
                              className="w-full accent-[#D4A853]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#12151C] border border-white/8 text-[11px] text-gray-200 cursor-pointer">
                            <span>{t.studio.spotlightFocus}</span>
                            <input
                              type="checkbox"
                              checked={Boolean(currentAnn.spotlight)}
                              onChange={(e) => {
                                updateMoveAnnotation(selectedMove.ply, { spotlight: e.target.checked });
                                jumpPreviewToPly(selectedMove.ply);
                              }}
                              className="accent-[#D4A853]"
                            />
                          </label>
                          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#12151C] border border-white/8 text-[11px] text-gray-200 cursor-pointer">
                            <span>{t.studio.impactShake}</span>
                            <input
                              type="checkbox"
                              checked={Boolean(currentAnn.impactFx)}
                              onChange={(e) => {
                                updateMoveAnnotation(selectedMove.ply, { impactFx: e.target.checked });
                                jumpPreviewToPly(selectedMove.ply);
                              }}
                              className="accent-[#D4A853]"
                            />
                          </label>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[10px] text-gray-400">
                            {lang === 'ar' ? 'سلو موشن لهذه النقلة' : 'Per-Move Slow-Mo Override'}
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                [undefined, lang === 'ar' ? 'تلقائي' : 'Auto'],
                                [true, lang === 'ar' ? 'تفعيل' : 'Force On'],
                                [false, lang === 'ar' ? 'تعطيل' : 'Force Off'],
                              ] as const
                            ).map(([val, lbl]) => {
                              const active = currentAnn.slowMo === val;
                              return (
                                <button
                                  key={String(val)}
                                  type="button"
                                  onClick={() => {
                                    updateMoveAnnotation(selectedMove.ply, { slowMo: val });
                                    jumpPreviewToPly(selectedMove.ply);
                                  }}
                                  className={`py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                    active
                                      ? 'bg-[#D4A853] text-[#0B0D11]'
                                      : 'bg-[#12151C] text-gray-300 border border-white/8'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Complete Hypothetical Line / Variation Replay Builder (1, 2 or Custom Branch) */}
                      {(() => {
                        const hMode = currentAnn.hypotheticalMode || 'auto';
                        const hAnchor = currentAnn.hypotheticalAnchor ?? settings.ghostAnchorDefault ?? 'before';
                        const hBaseFen = hAnchor === 'after' ? selectedMove.afterFen : selectedMove.beforeFen;
                        const hVal = validateHypotheticalMovesInput(hBaseFen, hypotheticalDraftText);
                        const engineSans =
                          hAnchor === 'before'
                            ? selectedMove.analysis?.bestContinuationSan?.length
                              ? selectedMove.analysis.bestContinuationSan
                              : selectedMove.analysis?.bestMoveSan
                              ? [selectedMove.analysis.bestMoveSan]
                              : []
                            : selectedMove.analysis?.opponentReplySan?.length
                            ? selectedMove.analysis.opponentReplySan
                            : selectedMove.analysis?.alternativeContinuationSan || [];
                        const activeSlot = timeline.moveSlots.find(
                          (sl) => sl.chapterIndex === 0 && sl.ply === selectedMove.ply
                        );

                        return (
                          <div className="space-y-2.5 pt-2.5 border-t border-emerald-500/25">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-emerald-300">
                                {t.studio.hypotheticalDirectorTitle}
                              </span>
                              {activeSlot?.hypotheticalReplay && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsPlaying(false);
                                    setCurrentTime(activeSlot.hypotheticalReplay!.startSec + 0.12);
                                  }}
                                  className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-[10px] font-bold text-emerald-200 cursor-pointer"
                                >
                                  {lang === 'ar' ? 'معاينة التفريع' : 'Preview Branch'}
                                </button>
                              )}
                            </div>

                            {/* Mode: Auto / Off / Custom */}
                            <div className="grid grid-cols-3 gap-1.5">
                              {(
                                [
                                  ['auto', t.studio.hypotheticalModeAuto],
                                  ['off', t.studio.hypotheticalModeOff],
                                  ['custom', t.studio.hypotheticalModeCustom],
                                ] as const
                              ).map(([mVal, mLbl]) => (
                                <button
                                  key={mVal}
                                  type="button"
                                  onClick={() => {
                                    updateMoveAnnotation(selectedMove.ply, { hypotheticalMode: mVal });
                                  }}
                                  className={`py-1 px-2 rounded text-[11px] font-semibold cursor-pointer ${
                                    hMode === mVal
                                      ? mVal === 'off'
                                        ? 'bg-red-500/25 border border-red-400 text-red-200'
                                        : 'bg-emerald-500 text-[#0B0D11]'
                                      : 'bg-[#12151C] border border-white/10 text-gray-300'
                                  }`}
                                >
                                  {mLbl}
                                </button>
                              ))}
                            </div>

                            {hMode !== 'off' && (
                              <div className="space-y-2 p-2.5 rounded-lg bg-[#12151C] border border-white/8">
                                {/* Anchor Before / After */}
                                <div className="grid grid-cols-2 gap-1.5">
                                  {(
                                    [
                                      ['before', t.studio.anchorBefore],
                                      ['after', t.studio.anchorAfter],
                                    ] as const
                                  ).map(([ancVal, ancLbl]) => (
                                    <button
                                      key={ancVal}
                                      type="button"
                                      onClick={() =>
                                        updateMoveAnnotation(selectedMove.ply, {
                                          hypotheticalMode: currentAnn.hypotheticalMode || 'custom',
                                          hypotheticalAnchor: ancVal,
                                        })
                                      }
                                      className={`py-1 px-1.5 rounded text-[10px] font-semibold cursor-pointer ${
                                        hAnchor === ancVal
                                          ? 'bg-emerald-500/20 border border-emerald-400 text-emerald-200'
                                          : 'bg-[#0B0D11] border border-white/10 text-gray-400'
                                      }`}
                                    >
                                      {ancLbl}
                                    </button>
                                  ))}
                                </div>

                                {/* Count 1..6 & Step Duration */}
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                                      <span>{t.studio.ghostMaxMovesLabel}</span>
                                      <span className="font-mono text-emerald-300">
                                        {currentAnn.hypotheticalCount ?? settings.ghostMaxMoves ?? 2}
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-6 gap-1">
                                      {[1, 2, 3, 4, 5, 6].map((cnt) => {
                                        const activeCnt = currentAnn.hypotheticalCount;
                                        return (
                                          <button
                                            key={cnt}
                                            type="button"
                                            onClick={() =>
                                              updateMoveAnnotation(selectedMove.ply, {
                                                hypotheticalMode:
                                                  currentAnn.hypotheticalMode === 'custom' ? 'custom' : 'auto',
                                                hypotheticalCount: cnt,
                                              })
                                            }
                                            className={`py-1 rounded text-[10px] font-mono font-bold cursor-pointer ${
                                              activeCnt === cnt
                                                ? 'bg-emerald-500 text-[#0B0D11]'
                                                : 'bg-[#0B0D11] border border-white/10 text-gray-300'
                                            }`}
                                          >
                                            {cnt}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div>
                                    <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                                      <span>{t.studio.ghostStepSecLabel}</span>
                                      <span className="font-mono text-emerald-300">
                                        {(currentAnn.hypotheticalStepSec ?? settings.ghostStepSec ?? 1.15).toFixed(2)}s
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      min={0.55}
                                      max={3.5}
                                      step={0.05}
                                      value={currentAnn.hypotheticalStepSec ?? settings.ghostStepSec ?? 1.15}
                                      onChange={(e) =>
                                        updateMoveAnnotation(selectedMove.ply, {
                                          hypotheticalStepSec: Number(e.target.value),
                                        })
                                      }
                                      className="w-full accent-emerald-400"
                                    />
                                  </div>
                                </div>

                                {/* Custom SAN Input + Fill from Engine */}
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <label className="text-[10px] text-gray-400">
                                      {t.studio.hypotheticalMovesLabel}
                                    </label>
                                    {engineSans.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const maxTake = currentAnn.hypotheticalCount ?? settings.ghostMaxMoves ?? 3;
                                          const slice = engineSans.slice(0, maxTake);
                                          const txt = slice.join(' ');
                                          setHypotheticalDraftText(txt);
                                          updateMoveAnnotation(selectedMove.ply, {
                                            hypotheticalMode: 'custom',
                                            hypotheticalMovesSan: slice,
                                          });
                                        }}
                                        className="text-[10px] font-semibold text-[#D4A853] hover:underline cursor-pointer"
                                      >
                                        {t.studio.hypotheticalUseEngineBtn}
                                      </button>
                                    )}
                                  </div>
                                  <input
                                    type="text"
                                    dir="ltr"
                                    value={hypotheticalDraftText}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setHypotheticalDraftText(val);
                                      const check = validateHypotheticalMovesInput(hBaseFen, val);
                                      updateMoveAnnotation(selectedMove.ply, {
                                        hypotheticalMode: check.validSans.length > 0 ? 'custom' : currentAnn.hypotheticalMode,
                                        hypotheticalMovesSan: check.validSans.length > 0 ? check.validSans : undefined,
                                        ...(check.validSans.length > 0
                                          ? { hypotheticalCount: Math.min(6, Math.max(1, check.validSans.length)) }
                                          : {}),
                                      });
                                    }}
                                    placeholder={
                                      engineSans.length > 0
                                        ? engineSans.slice(0, 3).join(' ')
                                        : 'e.g. Nxf7+ Kxf7 Qf3+'
                                    }
                                    className="w-full rounded bg-[#0B0D11] border border-white/12 px-2.5 py-1.5 text-xs font-mono text-white focus:border-emerald-400 focus:outline-none"
                                  />
                                  {(hVal.validSans.length > 0 || hVal.invalidToken) && (
                                    <div className="flex flex-wrap items-center gap-1 pt-0.5" dir="ltr">
                                      {hVal.validSans.map((san, idx) => (
                                        <span
                                          key={`${san}-${idx}`}
                                          className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/35 text-[10px] font-mono font-bold text-emerald-200"
                                        >
                                          {idx + 1}. {san}
                                        </span>
                                      ))}
                                      {hVal.invalidToken && (
                                        <span className="px-1.5 py-0.5 rounded bg-red-500/20 border border-red-400/40 text-[10px] font-mono text-red-300">
                                          ? {hVal.invalidToken}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Custom Arrows on Video Board */}
                      <div className="space-y-2 pt-2 border-t border-white/8">
                        <label className="block text-[11px] font-semibold text-gray-400">
                          {t.studio.addArrow}
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
                          <select
                            value={newArrowFrom}
                            onChange={(e) => setNewArrowFrom(e.target.value)}
                            className="rounded bg-[#12151C] border border-white/12 px-2 py-1 text-xs font-mono text-white"
                          >
                            {ALL_SQUARES.map((sq) => (
                              <option key={sq} value={sq}>
                                {sq}
                              </option>
                            ))}
                          </select>
                          <ArrowRight className="w-3.5 h-3.5 text-gray-400" />
                          <select
                            value={newArrowTo}
                            onChange={(e) => setNewArrowTo(e.target.value)}
                            className="rounded bg-[#12151C] border border-white/12 px-2 py-1 text-xs font-mono text-white"
                          >
                            {ALL_SQUARES.map((sq) => (
                              <option key={sq} value={sq}>
                                {sq}
                              </option>
                            ))}
                          </select>
                          <select
                            value={newArrowColor}
                            onChange={(e) => setNewArrowColor(e.target.value as ArrowColor)}
                            className="rounded bg-[#12151C] border border-white/12 px-2 py-1 text-xs text-white"
                          >
                            <option value="green">Green</option>
                            <option value="red">Red</option>
                            <option value="cyan">Cyan</option>
                            <option value="yellow">Yellow</option>
                            <option value="blue">Blue</option>
                            <option value="orange">Orange</option>
                          </select>
                          <input
                            type="text"
                            maxLength={2}
                            value={newArrowLabel}
                            onChange={(e) => setNewArrowLabel(e.target.value)}
                            placeholder="#"
                            className="w-10 rounded bg-[#12151C] border border-white/12 px-1.5 py-1 text-xs font-mono text-center text-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextArrows = [
                                ...(currentAnn.arrows || []),
                                {
                                  from: newArrowFrom,
                                  to: newArrowTo,
                                  color: newArrowColor,
                                  label: newArrowLabel.trim() || undefined,
                                },
                              ];
                              updateMoveAnnotation(selectedMove.ply, { arrows: nextArrows });
                              jumpPreviewToPly(selectedMove.ply);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {currentAnn.arrows && currentAnn.arrows.length > 0 && (
                          <div className="flex flex-wrap gap-1.5" dir="ltr">
                            {currentAnn.arrows.map((arr, idx) => (
                              <span
                                key={`${arr.from}-${arr.to}-${idx}`}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#12151C] border border-white/12 text-[11px] font-mono text-gray-200"
                              >
                                {arr.from}→{arr.to} ({arr.color})
                                <button
                                  type="button"
                                  onClick={() => {
                                    const filtered = (currentAnn.arrows || []).filter((_, i) => i !== idx);
                                    updateMoveAnnotation(selectedMove.ply, { arrows: filtered });
                                  }}
                                  className="text-red-400 hover:text-red-300 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Square Highlights */}
                      <div className="space-y-2 pt-2 border-t border-white/8">
                        <label className="block text-[11px] font-semibold text-gray-400">
                          {t.studio.addHighlight}
                        </label>
                        <div className="flex items-center gap-1.5" dir="ltr">
                          <select
                            value={newHighlightSq}
                            onChange={(e) => setNewHighlightSq(e.target.value)}
                            className="rounded bg-[#12151C] border border-white/12 px-2 py-1 text-xs font-mono text-white"
                          >
                            {ALL_SQUARES.map((sq) => (
                              <option key={sq} value={sq}>
                                {sq}
                              </option>
                            ))}
                          </select>
                          <select
                            value={newHighlightColor}
                            onChange={(e) =>
                              setNewHighlightColor(e.target.value as VideoSquareHighlight['color'])
                            }
                            className="rounded bg-[#12151C] border border-white/12 px-2 py-1 text-xs text-white"
                          >
                            <option value="gold">Gold</option>
                            <option value="red">Red</option>
                            <option value="green">Green</option>
                            <option value="cyan">Cyan</option>
                            <option value="blue">Blue</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const nextHl = [
                                ...(currentAnn.highlights || []),
                                { square: newHighlightSq, color: newHighlightColor },
                              ];
                              updateMoveAnnotation(selectedMove.ply, { highlights: nextHl });
                              jumpPreviewToPly(selectedMove.ply);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/12 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>

                          {settings.moveAnnotations?.[selectedMove.ply] && (
                            <button
                              type="button"
                              onClick={() => clearMoveAnnotation(selectedMove.ply)}
                              className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 text-[11px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{t.studio.clearMoveFx}</span>
                            </button>
                          )}
                        </div>

                        {currentAnn.highlights && currentAnn.highlights.length > 0 && (
                          <div className="flex flex-wrap gap-1.5" dir="ltr">
                            {currentAnn.highlights.map((hl, idx) => (
                              <span
                                key={`${hl.square}-${idx}`}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#12151C] border border-white/12 text-[11px] font-mono text-gray-200"
                              >
                                {hl.square} ({hl.color})
                                <button
                                  type="button"
                                  onClick={() => {
                                    const filtered = (currentAnn.highlights || []).filter(
                                      (_, i) => i !== idx
                                    );
                                    updateMoveAnnotation(selectedMove.ply, { highlights: filtered });
                                  }}
                                  className="text-red-400 hover:text-red-300 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* TAB 5: AUDIO, PACING & EXPORT FORMAT */}
            {activeTab === 'audio' && (
              <div className="space-y-4">
                {/* Optional Background Music Card */}
                <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {effectiveMusicOn ? (
                        <Music className="w-4 h-4 text-[#D4A853] shrink-0" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-gray-500 shrink-0" />
                      )}
                      <span className="text-xs font-bold text-white truncate">
                        {t.studio.musicOptionalTitle}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const turningOn = !effectiveMusicOn;
                        onSettingsChange({
                          ...settings,
                          musicEnabled: turningOn,
                          musicTrack:
                            turningOn && settings.musicTrack === 'none'
                              ? 'cinematic_tension'
                              : settings.musicTrack,
                        });
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors shrink-0 ${
                        effectiveMusicOn
                          ? 'bg-[#D4A853]/18 border-[#D4A853]/50 text-[#F6D38B]'
                          : 'bg-[#12151C] border-white/12 text-gray-400'
                      }`}
                    >
                      {effectiveMusicOn ? t.studio.musicToggleOn : t.studio.musicToggleOff}
                    </button>
                  </div>

                  {effectiveMusicOn && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-gray-400 mb-1">
                          {t.studio.musicTrack}
                        </label>
                        <select
                          value={settings.musicTrack}
                          onChange={(e) => {
                            const val = e.target.value as VideoSettings['musicTrack'];
                            onSettingsChange({
                              ...settings,
                              musicEnabled: val !== 'none',
                              musicTrack: val,
                              customMusicDataUrl: undefined,
                              customMusicName: undefined,
                            });
                          }}
                          className="w-full rounded-lg bg-[#12151C] border border-white/12 px-3 py-2 text-xs text-white"
                        >
                          {MUSIC_TRACKS.filter((m) => m.id !== 'none').map((m) => (
                            <option key={m.id} value={m.id}>
                              {lang === 'ar' ? `${m.nameAr} (${m.moodAr})` : `${m.nameEn} — ${m.moodEn}`}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Custom MP3 / Audio Upload */}
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12151C] hover:bg-white/10 border border-white/12 text-[11px] font-semibold text-gray-200 cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[#D4A853]" />
                          <span>{t.studio.musicUploadCustom}</span>
                          <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleCustomMusicUpload(file);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        {settings.customMusicDataUrl && (
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D4A853]/12 border border-[#D4A853]/35 text-[11px] text-[#F6D38B] max-w-full">
                            <span className="truncate max-w-[150px]">
                              {settings.customMusicName || 'Custom Audio'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onSettingsChange({
                                  ...settings,
                                  customMusicDataUrl: undefined,
                                  customMusicName: undefined,
                                })
                              }
                              title={t.studio.musicRemoveCustom}
                              className="text-red-300 hover:text-red-200 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex justify-between text-xs text-gray-300 mb-1">
                          <span className="flex items-center gap-1">
                            <Volume2 className="w-3.5 h-3.5" />
                            {t.studio.musicVolume}
                          </span>
                          <span className="font-mono tabular-nums">{Math.round(settings.musicVolume * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={settings.musicVolume}
                          onChange={(e) => onSettingsChange({ ...settings, musicVolume: Number(e.target.value) })}
                          className="w-full accent-[#D4A853]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Sound Effects & Quick Audio Test */}
                <div className="space-y-2">
                  <div>
                    <div className="flex justify-between text-xs text-gray-300 mb-1">
                      <span>{t.studio.sfxVolume}</span>
                      <span className="font-mono tabular-nums">{Math.round(settings.sfxVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.sfxVolume}
                      onChange={(e) => onSettingsChange({ ...settings, sfxVolume: Number(e.target.value) })}
                      className="w-full accent-[#D4A853]"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex-1 flex items-center justify-between p-2.5 rounded-lg bg-[#0B0D11] border border-white/8 text-xs text-gray-200 cursor-pointer">
                      <span>{t.studio.soundEffects}</span>
                      <input
                        type="checkbox"
                        checked={settings.soundEffects}
                        onChange={(e) => onSettingsChange({ ...settings, soundEffects: e.target.checked })}
                        className="accent-[#D4A853]"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        playLiveAudioTest(
                          settings.musicTrack,
                          settings.musicVolume,
                          settings.sfxVolume,
                          settings.soundEffects,
                          effectiveMusicOn,
                          settings.customMusicDataUrl
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#D4A853]/15 hover:bg-[#D4A853]/25 border border-[#D4A853]/35 text-[#D4A853] text-xs font-semibold cursor-pointer shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'تجربة الصوت' : 'Test Sound'}</span>
                    </button>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    {(
                      [
                        [
                          'audioCompressorEnabled',
                          settings.audioCompressorEnabled !== false,
                          lang === 'ar' ? 'موازن الصوت للبث (Compressor)' : 'Broadcast Audio Compressor',
                        ],
                        [
                          'transitionWhooshEnabled',
                          settings.transitionWhooshEnabled !== false,
                          lang === 'ar' ? 'صوت انتقال وزوم ناعم (Whoosh)' : 'Transition & Zoom Whooshes',
                        ],
                        [
                          'checkmateSubBassEnabled',
                          settings.checkmateSubBassEnabled !== false,
                          lang === 'ar' ? 'ضربة باس عميقة للكش مات (Sub-Bass)' : 'Checkmate Sub-Bass Drop',
                        ],
                      ] as const
                    ).map(([key, checked, label]) => (
                      <label
                        key={key}
                        className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#0B0D11] border border-white/8 text-xs text-gray-200 cursor-pointer"
                      >
                        <span>{label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => onSettingsChange({ ...settings, [key]: e.target.checked })}
                          className="accent-[#D4A853]"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Unified Gemini AI Story Segmentation & Synced Voiceover Studio */}
                <div className="rounded-xl bg-[#0B0D11] border border-[#D4A853]/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles className="w-4 h-4 text-[#D4A853] shrink-0" />
                      <span className="text-xs font-bold text-white truncate">{t.studio.aiStoryTitle}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {settings.storySegments && settings.storySegments.length > 0 && (
                        <span className="text-[10px] font-mono text-[#D4A853]">
                          {settings.storySegments.filter((s) => Boolean(s.audioBase64)).length}/
                          {settings.storySegments.length} {t.studio.aiStorySegmentsCount}
                        </span>
                      )}
                      <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#12151C] border border-white/10 text-[11px] text-gray-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(settings.voiceoverEnabled)}
                          onChange={(e) =>
                            onSettingsChange({ ...settings, voiceoverEnabled: e.target.checked })
                          }
                          className="accent-[#D4A853]"
                        />
                        <span>{lang === 'ar' ? 'تفعيل' : 'On'}</span>
                      </label>
                    </div>
                  </div>

                  <p className="text-[11px] text-gray-400 leading-relaxed">{t.studio.aiStoryDesc}</p>

                  {/* Live Voice Mode & Backend Status Banner */}
                  {(() => {
                    const standaloneAndroid = isNativeAndroid() && !resolveApiBaseUrl();
                    const positiveMode =
                      standaloneAndroid || (aiServerStatus.reachable && aiServerStatus.configured);
                    return (
                      <div
                        className={`rounded-lg border px-2.5 py-2 flex items-start justify-between gap-2 text-[11px] ${
                          positiveMode
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                            : !aiServerStatus.reachable
                            ? 'bg-sky-500/10 border-sky-400/30 text-sky-200'
                            : 'bg-amber-500/12 border-amber-400/35 text-amber-200'
                        }`}
                      >
                        <div className="min-w-0 leading-relaxed">
                          {standaloneAndroid ? (
                            <span>
                              {lang === 'ar'
                                ? 'وضع الأندرويد المستقل (بدون خادم): تقسيم القصة بالمحرك والنطق الصوتي المدمج على جهازك يعملان مباشرة 100% بدون سيرفر.'
                                : 'Standalone Android Mode (No Server): On-device story scripting and native Android voiceover work 100% without a server.'}
                            </span>
                          ) : !aiServerStatus.reachable ? (
                            <span>
                              {lang === 'ar'
                                ? 'وضع العمل المباشر بدون خادم: التحليل، تقسيم القصة، وتصدير الفيديو، وتسجيل المايك ورفع الصوت تعمل كلها مباشرة. (ربط خادم اختياري في الإعدادات لتشغيل أصوات Gemini السحابية)'
                                : 'Serverless Mode: Engine analysis, story scripting, video export, and mic/audio recording work directly without a server. (Optional server URL in Settings unlocks Gemini cloud voices)'}
                            </span>
                          ) : !aiServerStatus.configured ? (
                            <span>
                              {lang === 'ar'
                                ? 'الخادم متصل، لكن مفتاح GEMINI_API_KEY غير مضاف في الخادم. يمكنك متابعة التقسيم أو استخدام النطق على الأندرويد / المايكروفون.'
                                : 'Server is online, but GEMINI_API_KEY is not active on the server. Device TTS / Mic recording remain ready.'}
                            </span>
                          ) : (
                            <span>
                              {lang === 'ar'
                                ? 'خادم الصوت الذكي Gemini AI متصل وجاهز.'
                                : 'Gemini AI Voice server connected and ready.'}
                            </span>
                          )}
                        </div>
                        {!standaloneAndroid && (
                          <button
                            type="button"
                            disabled={aiServerStatus.checking}
                            onClick={() => refreshAiStatus()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/18 text-[10px] font-semibold text-white shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${aiServerStatus.checking ? 'animate-spin' : ''}`} />
                            <span>{lang === 'ar' ? 'فحص' : 'Check'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  {/* Master Voiceover Volume Slider */}
                  <div>
                    <div className="flex justify-between text-[11px] text-gray-300 mb-1">
                      <span>{t.studio.voiceVolumeLabel}</span>
                      <span className="font-mono tabular-nums text-[#D4A853]">
                        {Math.round((settings.voiceoverVolume ?? 1.05) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1.6}
                      step={0.05}
                      value={settings.voiceoverVolume ?? 1.05}
                      onChange={(e) =>
                        onSettingsChange({ ...settings, voiceoverVolume: Number(e.target.value) })
                      }
                      className="w-full accent-[#D4A853]"
                    />
                  </div>

                  {/* Direct Human Microphone & Audio File Studio for Intro & Outro */}
                  <div className="rounded-lg bg-[#12151C] border border-emerald-500/25 p-2.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                      <Mic className="w-3.5 h-3.5" />
                      <span>{t.studio.micStudioTitle}</span>
                    </div>
                    {(
                      [
                        {
                          key: 'intro',
                          label: t.studio.introAudioLabel,
                          audio: settings.introAudioBase64,
                          dur: settings.introAudioDurationSec,
                          onClear: () =>
                            onSettingsChange({
                              ...settings,
                              introAudioBase64: undefined,
                              introAudioDurationSec: undefined,
                            }),
                        },
                        {
                          key: 'outro',
                          label: t.studio.outroAudioLabel,
                          audio: settings.outroAudioBase64,
                          dur: settings.outroAudioDurationSec,
                          onClear: () =>
                            onSettingsChange({
                              ...settings,
                              outroAudioBase64: undefined,
                              outroAudioDurationSec: undefined,
                            }),
                        },
                      ] as const
                    ).map((slotRow) => {
                      const isRec = recordingTargetKey === slotRow.key;
                      return (
                        <div
                          key={slotRow.key}
                          className="flex flex-wrap items-center justify-between gap-2 p-2 rounded bg-[#0B0D11] border border-white/8"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-gray-200">{slotRow.label}</span>
                            {slotRow.dur && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-mono">
                                {slotRow.dur.toFixed(1)}s
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleRecordVoiceTarget(slotRow.key)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                                isRec
                                  ? 'bg-red-500/25 text-red-300 border border-red-400/40 animate-pulse'
                                  : 'bg-white/8 hover:bg-white/15 text-gray-200'
                              }`}
                            >
                              <Mic className="w-3 h-3" />
                              <span>{isRec ? t.studio.stopRecBtn : t.studio.recordMicBtn}</span>
                            </button>
                            <label className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/8 hover:bg-white/15 text-[10px] font-semibold text-gray-200 cursor-pointer">
                              <Upload className="w-3 h-3 text-[#D4A853]" />
                              <span>{t.studio.uploadAudioBtn}</span>
                              <input
                                type="file"
                                accept="audio/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleUploadAudioTarget(slotRow.key, f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {slotRow.audio && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    playVoiceoverClipBase64(slotRow.audio!, settings.voiceoverVolume ?? 1.05)
                                  }
                                  className="p-1 rounded bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 cursor-pointer"
                                  title={t.studio.aiStoryPlaySeg}
                                >
                                  <Play className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={slotRow.onClear}
                                  className="p-1 rounded bg-red-500/15 text-red-400 hover:bg-red-500/25 cursor-pointer"
                                  title={t.actions.delete}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Style Mode Toggle (Fast Shorts vs Deep Analysis) */}
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['shorts', `⚡ ${t.studio.aiStoryModeShorts}`],
                        ['deep', `🎓 ${t.studio.aiStoryModeDeep}`],
                      ] as const
                    ).map(([modeVal, modeLabel]) => {
                      const activeMode = settings.commentaryStyleMode || 'deep';
                      const isSel = activeMode === modeVal;
                      return (
                        <button
                          key={modeVal}
                          type="button"
                          disabled={analyzingStory || generatingVoice}
                          onClick={() =>
                            onSettingsChange({ ...settings, commentaryStyleMode: modeVal })
                          }
                          className={`py-2 px-2 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                            isSel
                              ? 'bg-[#D4A853]/18 border-[#D4A853] text-[#F6D38B]'
                              : 'bg-[#12151C] border-white/10 text-gray-300 hover:border-white/25'
                          }`}
                        >
                          {modeLabel}
                        </button>
                      );
                    })}
                  </div>

                  {/* 5 Gemini Speaker Personas */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-gray-400">
                      <span>{t.studio.voiceoverSelectSpeaker}</span>
                      {voiceEngineUsed && (
                        <span className="text-[10px] text-[#D4A853]">
                          {voiceEngineUsed === 'gemini-tts'
                            ? 'Gemini AI'
                            : lang === 'ar'
                            ? 'صوت الهاتف (بدون خادم)'
                            : 'Device TTS (Offline)'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {GEMINI_VOICES.map((persona) => {
                        const activeVoiceId = settings.voiceoverVoice || (lang === 'ar' ? 'Charon' : 'Fenrir');
                        const isSelected = activeVoiceId === persona.id;
                        const isSampling = previewingVoiceId === persona.id;
                        return (
                          <div
                            key={persona.id}
                            className={`flex items-center justify-between gap-2 p-2 rounded-lg border transition-colors ${
                              isSelected
                                ? 'bg-[#D4A853]/12 border-[#D4A853]/50'
                                : 'bg-[#12151C] border-white/8 hover:border-white/18'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSettingsChange({ ...settings, voiceoverVoice: persona.id })}
                              className="flex-1 flex items-center gap-2.5 text-start cursor-pointer min-w-0"
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: persona.badgeColor }}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {lang === 'ar' ? persona.nameAr : persona.nameEn}
                                </div>
                                <div className="text-[10px] text-gray-400 truncate">
                                  {lang === 'ar' ? persona.roleAr : persona.roleEn}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(previewingVoiceId) || generatingVoice || analyzingStory}
                              onClick={() => handlePreviewGeminiVoice(persona.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/8 hover:bg-white/15 border border-white/10 text-[11px] font-medium text-gray-100 cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              <Volume2 className={`w-3 h-3 text-[#D4A853] ${isSampling ? 'animate-pulse' : ''}`} />
                              <span>{isSampling ? '...' : t.studio.voiceoverPreviewBtn}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Two-Step or One-Click Story Analysis & Synced Audio Generation */}
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={analyzingStory || generatingVoice || Boolean(previewingVoiceId) || game.moves.length === 0}
                      onClick={() => runFullStoryScriptAnalysis()}
                      className="w-full py-2.5 px-3 rounded-lg bg-[#12151C] hover:bg-[#191E29] border border-[#D4A853]/35 text-[#F3F4F6] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Wand2 className={`w-3.5 h-3.5 text-[#D4A853] ${analyzingStory ? 'animate-spin' : ''}`} />
                      <span>
                        {analyzingStory
                          ? `${t.studio.aiStoryAnalyzing} ${storyProgress}`
                          : (settings.playlist?.length || 0) > 1
                          ? lang === 'ar'
                            ? `تحليل وتقسيم البطولة كاملة (${settings.playlist?.length} مباريات)`
                            : `Analyze Full Tournament (${settings.playlist?.length} Games)`
                          : t.studio.aiStoryAnalyzeBtn}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={generatingVoice || analyzingStory || Boolean(previewingVoiceId) || game.moves.length === 0}
                        onClick={handleGenerateVoiceovers}
                        className="flex-1 py-2.5 px-3 rounded-lg bg-[#D4A853]/25 hover:bg-[#D4A853]/35 border border-[#D4A853]/55 text-[#F6D38B] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <Mic className={`w-3.5 h-3.5 ${generatingVoice ? 'animate-pulse' : ''}`} />
                        <span>
                          {generatingVoice
                            ? `${t.studio.generateVoiceover} (${voiceProgress})`
                            : t.studio.aiStorySyncVoiceBtn}
                        </span>
                      </button>

                      {((settings.storySegments && settings.storySegments.length > 0) ||
                        Object.keys(settings.voiceoverClips || {}).length > 0) && (
                        <button
                          type="button"
                          disabled={generatingVoice || analyzingStory}
                          onClick={() => {
                            stopLiveVoiceover();
                            onSettingsChange({
                              ...settings,
                              storySegments: undefined,
                              voiceoverClips: {},
                              voiceoverClipDurations: undefined,
                              voiceoverEnabled: false,
                            });
                          }}
                          className="px-3 py-2.5 rounded-lg bg-[#12151C] hover:bg-red-500/15 border border-white/10 hover:border-red-400/30 text-[11px] text-gray-300 hover:text-red-300 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          {t.studio.aiStoryClearBtn}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Interactive Synced Storyboard Segments List */}
                  {settings.storySegments && settings.storySegments.length > 0 && (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1 pt-1 border-t border-white/8">
                      {settings.storySegments.map((seg) => {
                        const chPrefix =
                          (settings.playlist?.length || 0) > 1 && seg.chapterIndex !== undefined && seg.phase !== 'intro' && seg.phase !== 'outro'
                            ? `G${seg.chapterIndex + 1} · `
                            : '';
                        const plyBadge =
                          seg.phase === 'intro'
                            ? lang === 'ar'
                              ? 'المقدمة'
                              : 'Intro'
                            : seg.phase === 'standings'
                            ? `${chPrefix}${lang === 'ar' ? 'النتيجة والترتيب' : 'Standings'}`
                            : seg.phase === 'outro'
                            ? lang === 'ar'
                              ? 'الخاتمة'
                              : 'Outro'
                            : seg.startPly === seg.endPly
                            ? `${chPrefix}${lang === 'ar' ? `نقلة #${seg.startPly}` : `Ply #${seg.startPly}`}`
                            : `${chPrefix}${lang === 'ar' ? `نقلات ${seg.startPly}–${seg.endPly}` : `Plies ${seg.startPly}–${seg.endPly}`}`;

                        const isSegPlaying = playingSegmentId === seg.id;
                        const isSegRecording = recordingTargetKey === `seg:${seg.id}`;
                        return (
                          <div
                            key={seg.id}
                            className={`p-2.5 rounded-lg border space-y-1.5 ${
                              seg.phase === 'standings'
                                ? 'bg-emerald-500/10 border-emerald-500/35'
                                : seg.phase === 'tactic'
                                ? 'bg-[#D4A853]/8 border-[#D4A853]/35'
                                : 'bg-[#12151C] border-white/8'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="px-1.5 py-0.5 rounded bg-white/8 text-[10px] font-mono font-bold text-[#D4A853] shrink-0">
                                  {plyBadge}
                                </span>
                                <span className="text-[11px] font-semibold text-white truncate">
                                  {seg.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {seg.audioDurationSec ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-mono">
                                    {seg.audioDurationSec.toFixed(1)}s
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-gray-500">
                                    {lang === 'ar' ? 'بلا صوت' : 'No audio'}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => toggleRecordVoiceTarget(`seg:${seg.id}`)}
                                  className={`p-1 rounded border text-[10px] cursor-pointer ${
                                    isSegRecording
                                      ? 'bg-red-500/25 border-red-400 text-red-300 animate-pulse'
                                      : 'bg-white/8 hover:bg-white/15 border-white/10 text-gray-200'
                                  }`}
                                  title={isSegRecording ? t.studio.stopRecBtn : t.studio.recordMicBtn}
                                >
                                  <Mic className="w-2.5 h-2.5" />
                                </button>
                                <label
                                  className="p-1 rounded bg-white/8 hover:bg-white/15 border border-white/10 text-gray-200 cursor-pointer"
                                  title={t.studio.uploadAudioBtn}
                                >
                                  <Upload className="w-2.5 h-2.5 text-[#D4A853]" />
                                  <input
                                    type="file"
                                    accept="audio/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleUploadAudioTarget(`seg:${seg.id}`, f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                {seg.audioBase64 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextSegs = (settings.storySegments || []).map((item) =>
                                        item.id === seg.id
                                          ? { ...item, audioBase64: undefined, audioDurationSec: undefined }
                                          : item
                                      );
                                      onSettingsChange({ ...settings, storySegments: nextSegs });
                                    }}
                                    className="p-1 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-400/25 text-red-400 cursor-pointer"
                                    title={t.actions.delete}
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={generatingVoice || analyzingStory || Boolean(playingSegmentId)}
                                  onClick={() => handlePlayOrSynthesizeSegment(seg)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/8 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-white cursor-pointer disabled:opacity-50"
                                >
                                  <Play className={`w-2.5 h-2.5 text-[#D4A853] ${isSegPlaying ? 'animate-pulse' : ''}`} />
                                  <span>{isSegPlaying ? '...' : t.studio.aiStoryPlaySeg}</span>
                                </button>
                              </div>
                            </div>
                            <textarea
                              rows={2}
                              value={seg.text}
                              onChange={(e) => handleUpdateStorySegmentText(seg.id, e.target.value)}
                              className="w-full rounded bg-[#0B0D11] border border-white/10 px-2 py-1.5 text-[11px] text-gray-200 leading-relaxed resize-none focus:outline-none focus:border-[#D4A853]/50"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {storyError && <p className="text-[11px] text-red-400">{storyError}</p>}
                  {voiceError && <p className="text-[11px] text-red-400">{voiceError}</p>}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-xs text-gray-300 mb-1">
                      <span>{t.studio.animationSpeed}</span>
                      <span className="font-mono tabular-nums">{settings.animationSpeed.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={3.0}
                      step={0.05}
                      value={settings.animationSpeed}
                      onChange={(e) => onSettingsChange({ ...settings, animationSpeed: Number(e.target.value) })}
                      className="w-full accent-[#D4A853]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-gray-300 mb-1">
                      <span>{t.studio.moveDuration}</span>
                      <span className="font-mono tabular-nums">{settings.moveDurationSec.toFixed(2)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={5.0}
                      step={0.05}
                      value={settings.moveDurationSec}
                      onChange={(e) => onSettingsChange({ ...settings, moveDurationSec: Number(e.target.value) })}
                      className="w-full accent-[#D4A853]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-xs text-gray-300 mb-1">
                      <span>{t.studio.introDuration}</span>
                      <span className="font-mono tabular-nums">{settings.introDurationSec.toFixed(1)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      step={0.2}
                      value={settings.introDurationSec}
                      onChange={(e) => onSettingsChange({ ...settings, introDurationSec: Number(e.target.value) })}
                      className="w-full accent-[#D4A853]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-gray-300 mb-1">
                      <span>{t.studio.outroDuration}</span>
                      <span className="font-mono tabular-nums">{settings.outroDurationSec.toFixed(1)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={0.2}
                      value={settings.outroDurationSec}
                      onChange={(e) => onSettingsChange({ ...settings, outroDurationSec: Number(e.target.value) })}
                      className="w-full accent-[#D4A853]"
                    />
                  </div>
                </div>

                {/* Aspect Ratio, Resolution, FPS */}
                <div className="space-y-3 pt-2 border-t border-white/8">
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1.5">
                      {t.studio.aspectRatio}
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['16:9', '9:16', '1:1'] as const).map((ar) => (
                        <button
                          key={ar}
                          type="button"
                          onClick={() => onSettingsChange({ ...settings, aspectRatio: ar })}
                          className={`py-2 rounded-lg border text-xs font-mono font-semibold cursor-pointer ${
                            settings.aspectRatio === ar
                              ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                              : 'border-white/10 bg-[#0B0D11] text-gray-300'
                          }`}
                        >
                          {ar}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-300 mb-1.5">
                        {t.studio.resolution}
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['720p', '1080p'] as const).map((res) => (
                          <button
                            key={res}
                            type="button"
                            onClick={() => onSettingsChange({ ...settings, resolution: res })}
                            className={`py-2 rounded-lg border text-xs font-mono font-semibold cursor-pointer ${
                              settings.resolution === res
                                ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                                : 'border-white/10 bg-[#0B0D11] text-gray-300'
                            }`}
                          >
                            {res}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-gray-300 mb-1.5">
                        {t.studio.frameRate}
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {([30, 60] as const).map((fpsVal) => (
                          <button
                            key={fpsVal}
                            type="button"
                            onClick={() => onSettingsChange({ ...settings, fps: fpsVal })}
                            className={`py-2 rounded-lg border text-xs font-mono font-semibold cursor-pointer ${
                              settings.fps === fpsVal
                                ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                                : 'border-white/10 bg-[#0B0D11] text-gray-300'
                            }`}
                          >
                            {fpsVal} fps
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Export Quality & Locked Clean Focus Mode */}
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1.5">
                      {t.studio.exportQualityLabel}
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ['fast', t.studio.qualityFast],
                          ['standard', t.studio.qualityStandard],
                          ['high', t.studio.qualityHigh],
                        ] as const
                      ).map(([qVal, qLabel]) => (
                        <button
                          key={qVal}
                          type="button"
                          onClick={() => onSettingsChange({ ...settings, exportQuality: qVal })}
                          className={`py-2 px-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            (settings.exportQuality || 'standard') === qVal
                              ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#D4A853]'
                              : 'border-white/10 bg-[#0B0D11] text-gray-300'
                          }`}
                        >
                          {qLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0D11] border border-white/10 text-xs text-gray-200 cursor-pointer">
                    <span>{t.studio.cleanFocusMode}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.cleanFocusMode)}
                      onChange={(e) => onSettingsChange({ ...settings, cleanFocusMode: e.target.checked })}
                      className="accent-[#D4A853]"
                    />
                  </label>

                  {/* Auto Thumbnail Generator Studio Pro */}
                  <div className="pt-2 border-t border-white/8 space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-gray-300 mb-1.5">
                        {lang === 'ar' ? 'قالب الصورة المصغرة (Thumbnail Studio Pro)' : 'Thumbnail Studio Layout'}
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            ['classic_climax', lang === 'ar' ? 'ذروة كلاسيكية' : 'Classic Climax'],
                            ['shockwave_blunder', lang === 'ar' ? 'صدمة وبلندر ?!' : 'Shockwave ?!'],
                            ['tournament_trophy', lang === 'ar' ? 'كأس وترتيب ★' : 'Trophy Table ★'],
                          ] as Array<[ThumbnailPresetId, string]>
                        ).map(([pVal, pLab]) => (
                          <button
                            key={pVal}
                            type="button"
                            onClick={() => onSettingsChange({ ...settings, thumbnailPreset: pVal })}
                            className={`py-1.5 px-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              (settings.thumbnailPreset || 'classic_climax') === pVal
                                ? 'bg-[#D4A853] border-[#D4A853] text-[#0B0D11]'
                                : 'bg-[#0B0D11] border-white/10 text-gray-300 hover:border-white/25'
                            }`}
                          >
                            {pLab}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-gray-300 mb-1">
                        {t.studio.thumbnailHeadlineLabel}
                      </label>
                      <input
                        type="text"
                        value={thumbHeadline}
                        onChange={(e) => setThumbHeadline(e.target.value)}
                        placeholder={t.studio.thumbnailHeadlinePlaceholder}
                        className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-2.5 py-1.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-gray-400 mb-1">
                          {lang === 'ar' ? 'لقطة الذروة' : 'Climax Move'}
                        </label>
                        <select
                          value={thumbClimaxPly}
                          onChange={(e) =>
                            setThumbClimaxPly(e.target.value === 'auto' ? 'auto' : Number(e.target.value))
                          }
                          className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-2 py-1.5 text-[11px] text-white"
                        >
                          <option value="auto">
                            {lang === 'ar' ? 'تلقائي (أفضل لقطة)' : 'Auto (Best Climax)'}
                          </option>
                          {game.moves.map((m) => (
                            <option key={m.ply} value={m.ply}>
                              {m.moveNumber}
                              {m.color === 'w' ? '.' : '...'} {m.san}
                              {m.isCheckmate ? ' #' : m.classification ? ` (${m.classification})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-gray-400 mb-1">
                          {lang === 'ar' ? 'مقاس الصورة' : 'Thumb Format'}
                        </label>
                        <select
                          value={thumbAspect}
                          onChange={(e) =>
                            setThumbAspect(e.target.value as 'auto' | '16:9' | '9:16')
                          }
                          className="w-full rounded-lg bg-[#0B0D11] border border-white/12 px-2 py-1.5 text-[11px] text-white"
                        >
                          <option value="auto">{lang === 'ar' ? 'مطابق للفيديو' : 'Match Video'}</option>
                          <option value="16:9">16:9 YouTube</option>
                          <option value="9:16">9:16 Shorts</option>
                        </select>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={generatingThumb || game.moves.length === 0}
                      onClick={handleGenerateThumbnail}
                      className="w-full py-2.5 px-3 rounded-lg bg-white/10 hover:bg-white/16 border border-white/12 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <ImageIcon className="w-4 h-4 text-[#D4A853]" />
                      <span>{generatingThumb ? '...' : t.studio.generateThumbnail}</span>
                    </button>

                    {generatedThumbUrl && (
                      <div className="rounded-xl bg-[#0B0D11] border border-[#D4A853]/35 p-2.5 space-y-2">
                        <img
                          src={generatedThumbUrl}
                          alt="Video Thumbnail"
                          className="w-full rounded-lg border border-white/10"
                        />
                        <a
                          href={generatedThumbUrl}
                          download={`${(settings.videoTitle || 'silentmate_thumbnail').replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')}.png`}
                          className="w-full py-2 px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t.studio.downloadThumbnail}</span>
                        </a>
                      </div>
                    )}
                  </div>

                  {/* YouTube Upload Pack: SEO Titles, Description, Chapters & SRT/VTT Subtitles */}
                  <div className="rounded-xl bg-[#0B0D11] border border-[#D4A853]/30 p-3.5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-white">
                      <Youtube className="w-4 h-4 text-red-400 shrink-0" />
                      <span>{t.studio.youtubeSeoTitle}</span>
                    </div>
                    <p className="text-[11px] text-gray-400 leading-relaxed">
                      {t.studio.subtitlesHint}
                    </p>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={generatingSeo || game.moves.length === 0}
                        onClick={() => handleGenerateYoutubeSeo(true)}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${generatingSeo ? 'animate-spin' : ''}`} />
                        <span>{generatingSeo ? '...' : t.studio.youtubeSeoAiBtn}</span>
                      </button>
                      <button
                        type="button"
                        disabled={generatingSeo || game.moves.length === 0}
                        onClick={() => handleGenerateYoutubeSeo(false)}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-white/10 hover:bg-white/16 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#D4A853]" />
                        <span>{t.studio.youtubeSeoQuickBtn}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={game.moves.length === 0}
                        onClick={() => handleDownloadSubtitleFile('srt')}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-[#12151C] hover:bg-white/10 border border-white/12 text-gray-200 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{t.studio.downloadSrtBtn}</span>
                      </button>
                      <button
                        type="button"
                        disabled={game.moves.length === 0}
                        onClick={() => handleDownloadSubtitleFile('vtt')}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-[#12151C] hover:bg-white/10 border border-white/12 text-gray-200 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5 text-sky-400" />
                        <span>{t.studio.downloadVttBtn}</span>
                      </button>
                    </div>

                    {youtubeChapters.length > 0 && (
                      <div className="rounded-lg bg-[#12151C] border border-white/10 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-gray-200">
                            {lang === 'ar'
                              ? `فصول يوتيوب التلقائية (${youtubeChapters.length})`
                              : `YouTube Chapters (${youtubeChapters.length})`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                'chapters',
                                youtubeChapters.map((c) => `${c.timestamp} ${c.label}`).join('\n')
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D4A853]/20 hover:bg-[#D4A853]/30 text-[#FDE68A] text-[10px] font-bold cursor-pointer"
                          >
                            {copiedField === 'chapters' ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-400">{t.studio.copiedText}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>{lang === 'ar' ? 'نسخ الفصول' : 'Copy Chapters'}</span>
                              </>
                            )}
                          </button>
                        </div>
                        <pre
                          dir="auto"
                          className="text-[10px] font-mono text-gray-300 max-h-28 overflow-y-auto whitespace-pre-wrap leading-relaxed"
                        >
                          {youtubeChapters.map((c) => `${c.timestamp} ${c.label}`).join('\n')}
                        </pre>
                      </div>
                    )}

                    {youtubeSeo && (
                      <div className="space-y-3 pt-2 border-t border-white/8">
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-gray-300">
                            {t.studio.youtubeSeoTitlesLabel}
                          </span>
                          <div className="space-y-1.5">
                            {youtubeSeo.titles.map((titleOpt, idx) => (
                              <div
                                key={`${idx}-${titleOpt.slice(0, 12)}`}
                                className="flex items-center gap-2 p-2 rounded-lg bg-[#12151C] border border-white/8"
                              >
                                <button
                                  type="button"
                                  onClick={() => onSettingsChange({ ...settings, videoTitle: titleOpt })}
                                  className="flex-1 text-start text-[11px] text-gray-100 hover:text-[#D4A853] leading-snug cursor-pointer"
                                >
                                  {titleOpt}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(`title_${idx}`, titleOpt)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/8 hover:bg-white/15 text-[10px] font-semibold text-gray-200 shrink-0 cursor-pointer"
                                >
                                  {copiedField === `title_${idx}` ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-400" />
                                      <span className="text-emerald-400">{t.studio.copiedText}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>{t.studio.copyText}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] font-semibold text-gray-300">
                              {t.studio.youtubeSeoDescLabel}
                            </label>
                            <button
                              type="button"
                              onClick={() => handleCopyText('desc', youtubeSeo.description)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/8 hover:bg-white/15 text-[10px] font-semibold text-gray-200 cursor-pointer"
                            >
                              {copiedField === 'desc' ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  <span className="text-emerald-400">{t.studio.copiedText}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>{t.studio.copyText}</span>
                                </>
                              )}
                            </button>
                          </div>
                          <textarea
                            rows={5}
                            value={youtubeSeo.description}
                            onChange={(e) =>
                              setYoutubeSeo({ ...youtubeSeo, description: e.target.value })
                            }
                            className="w-full rounded-lg bg-[#12151C] border border-white/12 p-2.5 text-[11px] text-gray-200 leading-relaxed focus:border-[#D4A853] focus:outline-none"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] font-semibold text-gray-300">
                              {t.studio.youtubeSeoTagsLabel}
                            </label>
                            <button
                              type="button"
                              onClick={() => handleCopyText('tags', youtubeSeo.tags)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/8 hover:bg-white/15 text-[10px] font-semibold text-gray-200 cursor-pointer"
                            >
                              {copiedField === 'tags' ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  <span className="text-emerald-400">{t.studio.copiedText}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>{t.studio.copyText}</span>
                                </>
                              )}
                            </button>
                          </div>
                          <input
                            type="text"
                            value={youtubeSeo.tags}
                            onChange={(e) => setYoutubeSeo({ ...youtubeSeo, tags: e.target.value })}
                            className="w-full rounded-lg bg-[#12151C] border border-white/12 px-2.5 py-1.5 text-[11px] text-gray-200 focus:border-[#D4A853] focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Clean OBS Live Broadcast Overlay Modal */}
      <ObsLiveOverlayModal
        open={obsOverlayOpen}
        onClose={() => setObsOverlayOpen(false)}
        lang={lang}
        game={game}
        boardTheme={settings.boardTheme}
        pieceTheme={settings.pieceTheme}
        initialFlipped={settings.boardFlipped}
      />
    </div>
  );
};
