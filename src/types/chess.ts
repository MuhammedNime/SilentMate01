export type Language = 'en' | 'ar';

export type NavSection =
  | 'dashboard'
  | 'studio'
  | 'analyze'
  | 'bots'
  | 'import'
  | 'templates'
  | 'videos'
  | 'games'
  | 'tools'
  | 'settings';

export type BotPlayStyle =
  | 'chaotic'
  | 'aggressive'
  | 'gambit'
  | 'positional'
  | 'tactical'
  | 'balanced'
  | 'grandmaster';

export type BotTier = 'beginner' | 'casual' | 'club' | 'master' | 'grandmaster';

export interface BotProfile {
  id: string;
  nameEn: string;
  nameAr: string;
  title: string;
  elo: number;
  tier: BotTier;
  style: BotPlayStyle;
  depth: number;
  blunderChance: number;
  inaccuracyChance: number;
  styleBias: number;
  accentColor: string;
  monogram: string;
  taglineEn: string;
  taglineAr: string;
  portraitLookup?: string;
}

export interface OpeningPreset {
  id: string;
  category: 'standard' | 'opening' | 'gambit' | 'endgame';
  eco: string;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  fen: string;
  introMovesSan?: string[];
}

export interface TimeControlSpec {
  id: string;
  labelEn: string;
  labelAr: string;
  baseSec: number;
  incrementSec: number;
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'missed_win'
  | 'forced'
  | 'only_move'
  | 'strong_tactical';

export type ArrowColor = 'green' | 'red' | 'yellow' | 'blue' | 'cyan' | 'orange';

export interface BoardArrow {
  from: string;
  to: string;
  color: ArrowColor;
  label?: string;
  dashed?: boolean;
}

export interface ArrowDisplayOptions {
  showBestMove: boolean;
  showPlayedThreat: boolean;
  showAlternatives: boolean;
  showContinuation: boolean;
  showSequenceNumbers: boolean;
}

export interface MoveAnalysisDetail {
  evalBeforeCp?: number;
  evalBeforeMate?: number;
  evalAfterCp?: number;
  evalAfterMate?: number;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  depth: number;
  bestMoveSan: string;
  bestMoveUci: string;
  bestContinuationSan: string[];
  bestContinuationUci: string[];
  opponentReplySan: string[];
  opponentReplyUci: string[];
  alternativeMoveSan?: string;
  alternativeMoveUci?: string;
  alternativeContinuationSan?: string[];
  alternativeContinuationUci?: string[];
  isSacrifice: boolean;
  isCriticalMoment: boolean;
  tacticalTag?: string;
  explanationEn: string;
  explanationAr: string;
  tacticalIdeaEn: string;
  tacticalIdeaAr: string;
}

export interface GameMove {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  captured?: 'p' | 'n' | 'b' | 'r' | 'q';
  promotion?: 'q' | 'r' | 'b' | 'n';
  flags: string;
  beforeFen: string;
  afterFen: string;
  isCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
  isCastleKingside: boolean;
  isCastleQueenside: boolean;
  isEnPassant: boolean;
  evalCp?: number;
  evalMate?: number;
  bestMoveSan?: string;
  bestMoveUci?: string;
  pvSan?: string[];
  cpLoss?: number;
  classification?: MoveClassification;
  analysis?: MoveAnalysisDetail;
  clockText?: string;
}

export interface GameHeaders {
  Event: string;
  Site: string;
  Date: string;
  Round: string;
  White: string;
  Black: string;
  WhiteElo: string;
  BlackElo: string;
  Result: string;
  ECO?: string;
  Opening?: string;
  FEN?: string;
}

export interface ParsedGame {
  id: string;
  title: string;
  headers: GameHeaders;
  initialFen: string;
  moves: GameMove[];
  pgn: string;
  openingName: string;
  eco: string;
  totalPlies: number;
  result: string;
  noveltyPly?: number;
  noveltySan?: string;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  cp?: number;
  mate?: number;
  nps: number;
  nodes: number;
  pvUci: string[];
  pvSan: string[];
  bestMoveUci: string;
  bestMoveSan: string;
}

export interface SideAccuracyCounts {
  accuracy: number;
  brilliant: number;
  great: number;
  best: number;
  excellent: number;
  good: number;
  book: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
  missed_win: number;
  forced: number;
  only_move: number;
  strong_tactical: number;
}

export interface GameAnalysisSummary {
  white: SideAccuracyCounts;
  black: SideAccuracyCounts;
  bestMoveOfGame?: GameMove;
  biggestMistake?: GameMove;
  mostCriticalMoment?: GameMove;
  openingName: string;
  eco: string;
  result: string;
  summaryEn: string;
  summaryAr: string;
}

export type BoardThemeId =
  | 'obsidian_gold'
  | 'tournament_walnut'
  | 'emerald_club'
  | 'midnight_slate'
  | 'marble_ivory'
  | 'warm_bronze'
  | 'royal_amethyst'
  | 'crimson_velvet'
  | 'nordic_frost'
  | 'cyber_neon'
  | 'rosewood_classic'
  | 'arctic_steel'
  | 'desert_dune'
  | 'sunset_coral'
  | 'monochrome_ink'
  | 'tournament_green_pro';

export type PieceThemeId =
  | 'classic_staunton'
  | 'neo_geometric'
  | 'royal_woodcut'
  | 'minimal_flat'
  | 'gold_obsidian'
  | 'cyber_cyan'
  | 'ivory_tournament'
  | 'crimson_imperial'
  | 'emerald_jade'
  | 'ruby_amber';

export type BackgroundId =
  | 'obsidian_stage'
  | 'charcoal_radial'
  | 'walnut_gradient'
  | 'midnight_arena'
  | 'crimson_spotlight'
  | 'studio_obsidian_img'
  | 'walnut_arena_img'
  | 'aurora_arena'
  | 'royal_velvet'
  | 'cyber_grid'
  | 'nordic_ice'
  | 'sunset_horizon'
  | 'emerald_vault'
  | 'carbon_fiber';

export type MusicTrackId =
  | 'cinematic_tension'
  | 'grandmaster_piano'
  | 'electronic_pulse'
  | 'minimal_strings'
  | 'epic_orchestral'
  | 'lofi_chill_chess'
  | 'arabesque_oud_pulse'
  | 'dark_suspense_bass'
  | 'none';

export type VideoTemplateId =
  | 'cinematic_chess'
  | 'professional_tournament'
  | 'grandmaster_analysis'
  | 'minimal_chess'
  | 'youtube_chess'
  | 'youtube_shorts'
  | 'instagram_reels'
  | 'tiktok_chess'
  | 'dramatic_checkmate'
  | 'chess_highlights'
  | 'youtube_storyteller'
  | 'youtube_arabic_majlis'
  | 'youtube_puzzle_challenge'
  | 'youtube_trap_alert'
  | 'youtube_speedrun_blitz'
  | 'neon_cyber_arena'
  | 'classic_newspaper_editorial'
  | 'gotham_thriller'
  | 'luxury_championship'
  | 'square_masterclass';

export type BoardFrameStyle =
  | 'classic'
  | 'beveled_gold'
  | 'neon_glow'
  | 'minimal_border'
  | 'double_inlay';

export type SquareTextureStyle = 'flat' | 'wood_grain' | 'marble_vein' | 'subtle_grid';

export type AmbientEffectStyle =
  | 'none'
  | 'floating_embers'
  | 'spotlight_sweep'
  | 'cinema_scanlines'
  | 'starfield';

export type IntroCardStyle = 'classic' | 'vs_poster' | 'minimal_card' | 'breaking_news';

export type PieceMotionStyle = 'smooth' | 'snappy' | 'elastic';

export type CaptionBgStyle = 'dark' | 'gold' | 'crimson' | 'emerald' | 'neon' | 'glass';

export type AspectRatio = '16:9' | '9:16' | '1:1';
export type VideoResolution = '720p' | '1080p';
export type EncoderPreference = 'auto' | 'webcodecs' | 'mediarecorder' | 'ffmpeg';
export type GeminiVoiceId = 'Fenrir' | 'Charon' | 'Kore' | 'Puck' | 'Zephyr';
export type CommentaryStyleMode = 'shorts' | 'deep';

export type ThumbnailPresetId = 'classic_climax' | 'shockwave_blunder' | 'tournament_trophy';

export interface StoryNarrationSegment {
  id: string;
  phase: 'intro' | 'opening' | 'middlegame' | 'tactic' | 'endgame' | 'standings' | 'outro';
  chapterIndex?: number;
  title: string;
  startPly: number;
  endPly: number;
  text: string;
  highlightSq?: string;
  zoomScale?: number;
  badge?: MoveClassification;
  audioBase64?: string;
  audioDurationSec?: number;
}

export interface VideoSquareHighlight {
  square: string;
  color: 'red' | 'green' | 'gold' | 'blue' | 'cyan';
}

export interface VideoMoveAnnotation {
  badge?: MoveClassification | 'none';
  caption?: string;
  captionPosition?: 'top' | 'bottom';
  zoomScale?: number;
  zoomTarget?: string;
  spotlight?: boolean;
  pauseSec?: number;
  impactFx?: boolean;
  arrows?: BoardArrow[];
  highlights?: VideoSquareHighlight[];
  hypotheticalMode?: 'auto' | 'off' | 'custom';
  hypotheticalAnchor?: 'before' | 'after';
  hypotheticalCount?: number;
  hypotheticalMovesSan?: string[];
  hypotheticalStepSec?: number;
  slowMo?: boolean;
}

export interface PlaylistGameItem {
  id: string;
  title: string;
  game: ParsedGame;
  moveAnnotations?: Record<number, VideoMoveAnnotation>;
  clipStartPly?: number;
  clipEndPly?: number;
  chapterNote?: string;
  roundLabel?: string;
}

export interface VideoSettings {
  templateId: VideoTemplateId;
  videoTitle: string;
  whiteName: string;
  blackName: string;
  whiteRating: string;
  blackRating: string;
  tournamentName: string;
  boardTheme: BoardThemeId;
  pieceTheme: PieceThemeId;
  backgroundId: BackgroundId;
  customBgDataUrl?: string;
  musicEnabled?: boolean;
  musicTrack: MusicTrackId;
  musicVolume: number;
  customMusicDataUrl?: string;
  customMusicName?: string;
  soundEffects: boolean;
  sfxVolume: number;
  animationSpeed: number;
  moveDurationSec: number;
  introDurationSec: number;
  outroDurationSec: number;
  resolution: VideoResolution;
  aspectRatio: AspectRatio;
  fps: 30 | 60;
  showCoordinates: boolean;
  showEvalBar: boolean;
  showMoveBanner: boolean;
  boardFlipped: boolean;
  showBoardBadges?: boolean;
  autoEngineArrows?: boolean;
  autoCameraZoom?: boolean;
  autoImpactFx?: boolean;
  showOutroSummary?: boolean;
  channelWatermark?: string;
  captionBgStyle?: CaptionBgStyle;
  captionPlacement?: 'panel' | 'overlay';
  whiteAvatarUrl?: string;
  blackAvatarUrl?: string;
  logoDataUrl?: string;
  logoMode?: 'floating' | 'top_right' | 'top_left' | 'bottom_right' | 'off';
  logoOpacity?: number;
  logoSize?: number;
  logoDriftSpeed?: number;
  showCapturedMaterial?: boolean;
  showClocks?: boolean;
  showOpeningToast?: boolean;
  clipStartPly?: number;
  clipEndPly?: number;
  puzzleMode?: boolean;
  puzzlePly?: number;
  puzzleCountdownSec?: number;
  puzzlePrompt?: string;
  voiceoverEnabled?: boolean;
  voiceoverVoice?: GeminiVoiceId;
  voiceoverVolume?: number;
  voiceoverClips?: Record<number, string>;
  voiceoverClipDurations?: Record<number, number>;
  introAudioBase64?: string;
  introAudioDurationSec?: number;
  outroAudioBase64?: string;
  outroAudioDurationSec?: number;
  commentaryStyleMode?: CommentaryStyleMode;
  storySegments?: StoryNarrationSegment[];
  exportQuality?: 'fast' | 'standard' | 'high';
  cleanFocusMode?: boolean;
  moveAnnotations?: Record<number, VideoMoveAnnotation>;
  // Multi-Game & Full Tournament Compilation
  playlist?: PlaylistGameItem[];
  chapterDurationSec?: number;
  showTournamentStandings?: boolean;
  showLiveTournamentHud?: boolean;
  postGameResultDurationSec?: number;
  tournamentStandingsMode?: 'auto' | 'match_duel' | 'leaderboard';
  tournamentPacingMode?: 'full' | 'climax' | 'fast_opening';
  // Creator Studio Tools
  thumbnailPreset?: ThumbnailPresetId;
  activeBrandPresetId?: string;
  // Viral Video Production Suite
  viralHookEnabled?: boolean;
  viralHookText?: string;
  viralHookDurationSec?: number;
  guessTheEloMode?: boolean;
  guessTheEloChoices?: string;
  ghostReplayEnabled?: boolean;
  ghostMaxMoves?: number;
  ghostStepSec?: number;
  ghostAnchorDefault?: 'before' | 'after';
  showHeartbeatMeter?: boolean;
  showAttackHeatmap?: boolean;
  // Burn-in Kinetic Subtitles, Telemetry & Smart Tempo
  burnInCaptionsEnabled?: boolean;
  burnInCaptionStyle?: 'karaoke_gold' | 'pop_box' | 'minimal_sub';
  burnInCaptionPosition?: 'bottom' | 'top' | 'middle';
  burnInCaptionSize?: 'sm' | 'md' | 'lg';
  burnInCaptionSource?: 'story_and_captions' | 'include_engine';
  showLiveEvalGraph?: boolean;
  showWinPercentMeter?: boolean;
  dynamicTempoEnabled?: boolean;
  tempoOpeningMult?: number;
  tempoCriticalMult?: number;
  // Custom YouTube End Screen
  youtubeEndScreenEnabled?: boolean;
  endScreenDurationSec?: number;
  endScreenLeftLabel?: string;
  endScreenRightLabel?: string;
  // YouTube Originality & Differentiation Pack
  boardFrameStyle?: BoardFrameStyle;
  squareTexture?: SquareTextureStyle;
  ambientEffect?: AmbientEffectStyle;
  introStyle?: IntroCardStyle;
  pieceMotionStyle?: PieceMotionStyle;
  youtubeSubscribePrompt?: boolean;
  youtubeSubscribeText?: string;
  showMoveHistoryRibbon?: boolean;
  // Granular Cinematic Director & Physics FX (all user-controllable)
  pieceShadowAndLift?: boolean;
  pieceMotionTrail?: boolean;
  pieceTrailIntensity?: number;
  cameraShakeIntensity?: number;
  impactParticlesEnabled?: boolean;
  checkmateBannerEnabled?: boolean;
  dramaticSlowMoEnabled?: boolean;
  dramaticSlowMoFactor?: number;
  tacticalMotifCallouts?: boolean;
  retentionBarStyle?: 'markers' | 'minimal' | 'off';
  audioCompressorEnabled?: boolean;
  transitionWhooshEnabled?: boolean;
  checkmateSubBassEnabled?: boolean;
}

export interface BrandPreset {
  id: string;
  name: string;
  createdAt: number;
  settings: Partial<VideoSettings>;
}

export interface VideoProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  game: ParsedGame;
  settings: VideoSettings;
  durationSec: number;
  fileSizeBytes?: number;
  encoderUsed?: 'webcodecs' | 'mediarecorder' | 'ffmpeg';
  mimeType?: string;
  fileExtension?: 'mp4' | 'webm';
  thumbnailDataUrl?: string;
  mp4Blob?: Blob;
}

export type GameSourceType =
  | 'lichess_broadcast'
  | 'lichess_player'
  | 'chesscom_player'
  | 'masters_db'
  | 'manual'
  | 'bot_arena';

export type GameEraType = 'modern' | 'classic';

export interface SavedGame {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  game: ParsedGame;
  tags: string[];
  whiteElo?: number;
  blackElo?: number;
  avgElo?: number;
  year?: number;
  source?: GameSourceType;
  era?: GameEraType;
  externalUrl?: string;
  syncedToCloud?: boolean;
}

export interface CloudUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  autoSyncOnBoot: boolean;
  lastSyncAt?: number;
}

export interface PlayerWatchlistItem {
  id: string;
  platform: 'lichess' | 'chesscom';
  username: string;
  displayName: string;
  latestRating: number;
  avatarUrl?: string;
  autoSync: boolean;
  lastSyncedAt?: number;
}

export interface SyncedPlayerProfile {
  id: string;
  name: string;
  platform: 'lichess' | 'chesscom' | 'fide';
  username?: string;
  title?: string;
  blitzRating: number;
  rapidRating: number;
  bulletRating: number;
  classicalRating: number;
  fideRating: number;
  avatarUrl?: string;
  updatedAt?: number;
}

export interface LiveBroadcastRound {
  id: string;
  name: string;
  ongoing?: boolean;
  finished?: boolean;
  startsAt?: number;
  url?: string;
}

export interface LiveBroadcastTournament {
  id: string;
  name: string;
  slug?: string;
  tier?: number;
  description?: string;
  url?: string;
  ongoing: boolean;
  rounds: LiveBroadcastRound[];
}

export interface DiscoveredGameResult {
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
  source: GameSourceType;
  era: GameEraType;
  url?: string;
  pgn: string;
  tags: string[];
  dramaScore?: number;
  dramaBadges?: string[];
  finishedAt?: number;
}

export interface MatchAlertItem {
  id: string;
  game: DiscoveredGameResult;
  dramaScore: number;
  dramaBadges: string[];
  reason: string;
  createdAt: number;
  seen: boolean;
}

export interface SmartSearchRequest {
  query: string;
  era?: 'all' | 'modern' | 'classic';
  minElo?: number;
  maxPlies?: number;
  sourceFilter?: 'all' | 'broadcasts' | 'masters' | 'players';
  watchlist?: Array<{ platform: 'lichess' | 'chesscom'; username: string }>;
}

export interface AppSettings {
  language: Language;
  defaultResolution: VideoResolution;
  defaultAspectRatio: AspectRatio;
  defaultBoardTheme: BoardThemeId;
  defaultPieceTheme: PieceThemeId;
  stockfishDepth: number;
  stockfishMultiPv: number;
  encoderPreference: EncoderPreference;
  hapticsEnabled?: boolean;
  autoCloudSyncOnBoot?: boolean;
  matchAlertsEnabled?: boolean;
  matchAlertsMinElo?: number;
  matchAlertsSkipQuietDraws?: boolean;
  matchAlertPlayers?: string;
  matchRadarIntervalMin?: number;
  backgroundRadarSyncEnabled?: boolean;
  defaultChannelWatermark?: string;
  defaultYoutubeSubscribePrompt?: boolean;
  defaultYoutubeSubscribeText?: string;
  defaultShowMoveHistoryRibbon?: boolean;
  cloudServerUrl?: string;
}

export interface BatchRenderJob {
  id: string;
  title: string;
  game: ParsedGame;
  settings: VideoSettings;
  status: 'queued' | 'rendering' | 'done' | 'error';
  progressPct?: number;
  errorMessage?: string;
  project?: VideoProject;
}

export interface YoutubeSeoPackage {
  titles: string[];
  description: string;
  chaptersText: string;
  tags: string;
  source: 'gemini' | 'smart';
}

export interface RenderProgress {
  stage: 'idle' | 'preparing' | 'audio' | 'frames' | 'encoding' | 'saving' | 'done' | 'error';
  percent: number;
  currentFrame: number;
  totalFrames: number;
  elapsedSec: number;
  etaSec: number;
  encoder: 'webcodecs' | 'mediarecorder' | 'ffmpeg';
  message: string;
}
