import type {
  BackgroundId,
  BoardThemeId,
  GeminiVoiceId,
  Language,
  MusicTrackId,
  PieceThemeId,
  VideoSettings,
  VideoTemplateId,
} from '../types/chess';

export interface GeminiVoicePersona {
  id: GeminiVoiceId;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  styleEn: string;
  styleAr: string;
  sampleEn: string;
  sampleAr: string;
  badgeColor: string;
}

export const GEMINI_VOICES: GeminiVoicePersona[] = [
  {
    id: 'Fenrir',
    nameEn: 'Fenrir',
    nameAr: 'فينرير (Fenrir)',
    roleEn: 'Arena Hype Commentator',
    roleAr: 'معلّق حماس البطولات',
    styleEn: 'Bold, energetic chess arena commentator with dramatic emphasis on tactics and checkmates',
    styleAr: 'معلّق شطرنج عربي حماسي وقوي النبرة يبرز التكتيكات والكشات بدقة ووضوح',
    sampleEn: 'What a fearless queen sacrifice! Black has no defense against the checkmate threat!',
    sampleAr: 'يا لها من تضحية جريئة بالوزير! الأسود لا يملك أي دفاع أمام هذا الهجوم الخاطف!',
    badgeColor: '#F59E0B',
  },
  {
    id: 'Charon',
    nameEn: 'Charon',
    nameAr: 'شارون (Charon)',
    roleEn: 'Grandmaster Analyst',
    roleAr: 'الخبير الاستراتيجي',
    styleEn: 'Deep, authoritative grandmaster analyst explaining positional ideas with calm precision',
    styleAr: 'محلل شطرنج استراتيجي رزين وعميق يشرح الأفكار التكتيكية بهدوء ودقة احترافية',
    sampleEn: 'Notice how this quiet pawn push locks the dark squares and wins total control.',
    sampleAr: 'لاحظ كيف تغلق هذه النقلة الهادئة المربعات السوداء وتمنح الأبيض سيطرة كاملة على الرقعة.',
    badgeColor: '#38BDF8',
  },
  {
    id: 'Kore',
    nameEn: 'Kore',
    nameAr: 'كوري (Kore)',
    roleEn: 'Broadcast Studio Host',
    roleAr: 'مذيعة الاستوديو',
    styleEn: 'Warm, crystal-clear studio broadcast host with balanced documentary pacing',
    styleAr: 'مذيعة استوديو واضحة وهادئة بأسلوب تقديم احترافي وممتع لمتابعي الشطرنج',
    sampleEn: 'Welcome to the showcase! Both players are fighting fiercely for the center.',
    sampleAr: 'أهلاً بكم في هذه المواجهة المثيرة، صراع قوي منذ البداية على مربعات الوسط.',
    badgeColor: '#EC4899',
  },
  {
    id: 'Puck',
    nameEn: 'Puck',
    nameAr: 'باك (Puck)',
    roleEn: 'Viral Shorts Narrator',
    roleAr: 'راوي اللقطات السريعة',
    styleEn: 'Fast-paced, charismatic YouTube Shorts chess storyteller full of energy and hooks',
    styleAr: 'راوي شطرنج سريع الإيقاع ومليء بالحيوية مناسب لفيديوهات الشورتس والريلز',
    sampleEn: 'Wait for it... one mistake here and the entire position explodes in three moves!',
    sampleAr: 'انتظر لحظة! غلطة واحدة هنا تقلب المباراة رأساً على عقب في ثلاث نقلات فقط!',
    badgeColor: '#A855F7',
  },
  {
    id: 'Zephyr',
    nameEn: 'Zephyr',
    nameAr: 'زيفير (Zephyr)',
    roleEn: 'Cinematic Storyteller',
    roleAr: 'الراوي السينمائي',
    styleEn: 'Smooth, atmospheric cinematic narrator building tension move after move',
    styleAr: 'راوٍ سينمائي سلس يبني التشويق والتوتر خطوة بعد خطوة حتى لحظة الحسم',
    sampleEn: 'Under the spotlight, the knight leaps forward to seal a timeless masterpiece.',
    sampleAr: 'تحت الأضواء، يقفز الحصان إلى قلب المعركة ليحسم تحفة شطرنجية خالدة.',
    badgeColor: '#10B981',
  },
];

export function getGeminiVoicePersona(id?: GeminiVoiceId, lang: Language = 'en'): GeminiVoicePersona {
  const found = GEMINI_VOICES.find((v) => v.id === id);
  if (found) return found;
  return lang === 'ar'
    ? GEMINI_VOICES.find((v) => v.id === 'Charon') || GEMINI_VOICES[0]
    : GEMINI_VOICES[0];
}

export interface BoardThemeSpec {
  id: BoardThemeId;
  nameEn: string;
  nameAr: string;
  lightSquare: string;
  darkSquare: string;
  frameColor: string;
  highlightFrom: string;
  highlightTo: string;
  coordLight: string;
  coordDark: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardThemeSpec> = {
  obsidian_gold: {
    id: 'obsidian_gold',
    nameEn: 'Obsidian Gold',
    nameAr: 'السبج الذهبي',
    lightSquare: '#E6D7B9',
    darkSquare: '#473B2D',
    frameColor: '#1B1814',
    highlightFrom: 'rgba(212, 168, 83, 0.42)',
    highlightTo: 'rgba(212, 168, 83, 0.58)',
    coordLight: '#473B2D',
    coordDark: '#E6D7B9',
  },
  tournament_walnut: {
    id: 'tournament_walnut',
    nameEn: 'Tournament Walnut',
    nameAr: 'خشب الجوز',
    lightSquare: '#E8D5B5',
    darkSquare: '#7C4D30',
    frameColor: '#2A1A10',
    highlightFrom: 'rgba(245, 196, 81, 0.40)',
    highlightTo: 'rgba(245, 196, 81, 0.56)',
    coordLight: '#7C4D30',
    coordDark: '#E8D5B5',
  },
  emerald_club: {
    id: 'emerald_club',
    nameEn: 'Emerald Club',
    nameAr: 'النادي الزمردي',
    lightSquare: '#EAEBD8',
    darkSquare: '#4A7757',
    frameColor: '#15251B',
    highlightFrom: 'rgba(234, 212, 74, 0.45)',
    highlightTo: 'rgba(234, 212, 74, 0.62)',
    coordLight: '#4A7757',
    coordDark: '#EAEBD8',
  },
  midnight_slate: {
    id: 'midnight_slate',
    nameEn: 'Midnight Slate',
    nameAr: 'الأردواز الليلي',
    lightSquare: '#CBD5E1',
    darkSquare: '#3B4D63',
    frameColor: '#111824',
    highlightFrom: 'rgba(96, 165, 250, 0.38)',
    highlightTo: 'rgba(96, 165, 250, 0.55)',
    coordLight: '#3B4D63',
    coordDark: '#CBD5E1',
  },
  marble_ivory: {
    id: 'marble_ivory',
    nameEn: 'Marble Ivory',
    nameAr: 'الرخام العاجي',
    lightSquare: '#F4F1EA',
    darkSquare: '#6E747E',
    frameColor: '#1F2227',
    highlightFrom: 'rgba(212, 168, 83, 0.42)',
    highlightTo: 'rgba(212, 168, 83, 0.58)',
    coordLight: '#6E747E',
    coordDark: '#F4F1EA',
  },
  warm_bronze: {
    id: 'warm_bronze',
    nameEn: 'Warm Bronze',
    nameAr: 'البرونز الدافئ',
    lightSquare: '#E7D1BA',
    darkSquare: '#8B5E3C',
    frameColor: '#25170F',
    highlightFrom: 'rgba(251, 191, 36, 0.38)',
    highlightTo: 'rgba(251, 191, 36, 0.56)',
    coordLight: '#8B5E3C',
    coordDark: '#E7D1BA',
  },
};

export interface PieceThemeSpec {
  id: PieceThemeId;
  nameEn: string;
  nameAr: string;
  whiteFill: string;
  whiteStroke: string;
  blackFill: string;
  blackStroke: string;
  accentStroke: string;
}

export const PIECE_THEMES: Record<PieceThemeId, PieceThemeSpec> = {
  classic_staunton: {
    id: 'classic_staunton',
    nameEn: 'Classic Staunton',
    nameAr: 'ستاونتون الكلاسيكي',
    whiteFill: '#FBF8F1',
    whiteStroke: '#1D1B18',
    blackFill: '#242220',
    blackStroke: '#0A0A0B',
    accentStroke: '#C8A96A',
  },
  neo_geometric: {
    id: 'neo_geometric',
    nameEn: 'Neo Geometric',
    nameAr: 'هندسي حديث',
    whiteFill: '#F3F4F6',
    whiteStroke: '#111827',
    blackFill: '#1E293B',
    blackStroke: '#090D16',
    accentStroke: '#60A5FA',
  },
  royal_woodcut: {
    id: 'royal_woodcut',
    nameEn: 'Royal Boxwood',
    nameAr: 'الخشب الملكي',
    whiteFill: '#F2DEC0',
    whiteStroke: '#3A2312',
    blackFill: '#452817',
    blackStroke: '#1A0E07',
    accentStroke: '#E2B466',
  },
  minimal_flat: {
    id: 'minimal_flat',
    nameEn: 'Minimalist Pro',
    nameAr: 'بسيط احترافي',
    whiteFill: '#FFFFFF',
    whiteStroke: '#27272A',
    blackFill: '#18181B',
    blackStroke: '#09090B',
    accentStroke: '#A1A1AA',
  },
};

export interface BackgroundSpec {
  id: BackgroundId;
  nameEn: string;
  nameAr: string;
  primaryColor: string;
  secondaryColor: string;
  accentGlow: string;
  imageUrl?: string;
}

export const BACKGROUNDS: Record<BackgroundId, BackgroundSpec> = {
  obsidian_stage: {
    id: 'obsidian_stage',
    nameEn: 'Obsidian Studio Stage',
    nameAr: 'منصة الاستوديو الداكنة',
    primaryColor: '#0B0D11',
    secondaryColor: '#171B24',
    accentGlow: 'rgba(212, 168, 83, 0.20)',
    imageUrl: '/src/assets/images/silentmate_wallpaper_1796292746838.jpg',
  },
  charcoal_radial: {
    id: 'charcoal_radial',
    nameEn: 'Charcoal Vignette',
    nameAr: 'فحم متدرج',
    primaryColor: '#0D0F14',
    secondaryColor: '#1E2330',
    accentGlow: 'rgba(148, 163, 184, 0.14)',
  },
  walnut_gradient: {
    id: 'walnut_gradient',
    nameEn: 'Smoked Walnut',
    nameAr: 'خشب الجوز المدخن',
    primaryColor: '#120D0A',
    secondaryColor: '#2A1B12',
    accentGlow: 'rgba(217, 152, 74, 0.22)',
  },
  midnight_arena: {
    id: 'midnight_arena',
    nameEn: 'Midnight Arena',
    nameAr: 'ساحة منتصف الليل',
    primaryColor: '#080D1A',
    secondaryColor: '#13203A',
    accentGlow: 'rgba(56, 189, 248, 0.18)',
  },
  crimson_spotlight: {
    id: 'crimson_spotlight',
    nameEn: 'Crimson Spotlight',
    nameAr: 'إضاءة قرمزية درامية',
    primaryColor: '#12090C',
    secondaryColor: '#2A1016',
    accentGlow: 'rgba(220, 38, 38, 0.24)',
  },
};

export interface MusicTrackSpec {
  id: MusicTrackId;
  nameEn: string;
  nameAr: string;
  bpm: number;
  moodEn: string;
  moodAr: string;
}

export const MUSIC_TRACKS: MusicTrackSpec[] = [
  {
    id: 'cinematic_tension',
    nameEn: 'Obsidian Pulse (Cinematic)',
    nameAr: 'نبض سينمائي متصاعد',
    bpm: 88,
    moodEn: 'Deep strings & warm sub-bass',
    moodAr: 'وتريات عميقة وإيقاع متزن',
  },
  {
    id: 'grandmaster_piano',
    nameEn: 'Grandmaster Nocturne (Piano)',
    nameAr: 'بيانو الأستاذ الكبير',
    bpm: 76,
    moodEn: 'Warm felt piano arpeggios',
    moodAr: 'مقطوعة بيانو دافئة',
  },
  {
    id: 'electronic_pulse',
    nameEn: 'Tactical Clockwork (Synth)',
    nameAr: 'إيقاع تكتيكي إلكتروني',
    bpm: 112,
    moodEn: 'Crisp rhythmic pulse for Shorts',
    moodAr: 'إيقاع سريع للمقاطع القصيرة',
  },
  {
    id: 'minimal_strings',
    nameEn: 'Studio Ambient (Minimal)',
    nameAr: 'أجواء استوديو هادئة',
    bpm: 70,
    moodEn: 'Subtle atmospheric pads',
    moodAr: 'خلفية موسيقية هادئة',
  },
  {
    id: 'none',
    nameEn: 'Sound Effects Only',
    nameAr: 'مؤثرات صوتية فقط',
    bpm: 0,
    moodEn: 'Pure board acoustics',
    moodAr: 'أصوات النقلات فقط',
  },
];

export interface VideoTemplateSpec {
  id: VideoTemplateId;
  nameEn: string;
  nameAr: string;
  categoryEn: string;
  categoryAr: string;
  descriptionEn: string;
  descriptionAr: string;
  defaultAspectRatio: '16:9' | '9:16' | '1:1';
  accentColor: string;
  boardTheme: BoardThemeId;
  pieceTheme: PieceThemeId;
  backgroundId: BackgroundId;
  musicTrack: MusicTrackId;
  showEvalBar: boolean;
  showMoveBanner: boolean;
  showCoordinates: boolean;
  moveDurationSec: number;
  animationSpeed: number;
  introDurationSec: number;
  outroDurationSec: number;
  boardCornerRadius: number;
  layoutStyle: 'cinema' | 'broadcast' | 'analysis' | 'minimal' | 'creator' | 'vertical' | 'checkmate' | 'highlights';
}

export const VIDEO_TEMPLATES: VideoTemplateSpec[] = [
  {
    id: 'cinematic_chess',
    nameEn: 'Cinematic Chess',
    nameAr: 'الشطرنج السينمائي',
    categoryEn: 'Widescreen · 16:9',
    categoryAr: 'شاشة عريضة · 16:9',
    descriptionEn: 'Theatrical obsidian stage, championship gold framing, smooth glide, and dramatic checkmate hold.',
    descriptionAr: 'منصة داكنة فاخرة بإطار ذهبي وحركة قطع انسيابية ومشهد ختامي سينمائي.',
    defaultAspectRatio: '16:9',
    accentColor: '#D4A853',
    boardTheme: 'obsidian_gold',
    pieceTheme: 'classic_staunton',
    backgroundId: 'obsidian_stage',
    musicTrack: 'cinematic_tension',
    showEvalBar: true,
    showMoveBanner: true,
    showCoordinates: true,
    moveDurationSec: 1.05,
    animationSpeed: 1.0,
    introDurationSec: 2.2,
    outroDurationSec: 2.8,
    boardCornerRadius: 10,
    layoutStyle: 'cinema',
  },
  {
    id: 'professional_tournament',
    nameEn: 'Professional Tournament',
    nameAr: 'البطولات الاحترافية',
    categoryEn: 'Broadcast · 16:9',
    categoryAr: 'بث مباشر · 16:9',
    descriptionEn: 'Clean championship broadcast layout with player Elo placards, tournament header, and live move ticker.',
    descriptionAr: 'تصميم بث بطولات رسمي مع بطاقات التصنيف واسم البطولة وشريط النقلات.',
    defaultAspectRatio: '16:9',
    accentColor: '#38BDF8',
    boardTheme: 'emerald_club',
    pieceTheme: 'classic_staunton',
    backgroundId: 'midnight_arena',
    musicTrack: 'minimal_strings',
    showEvalBar: true,
    showMoveBanner: true,
    showCoordinates: true,
    moveDurationSec: 0.95,
    animationSpeed: 1.15,
    introDurationSec: 1.8,
    outroDurationSec: 2.4,
    boardCornerRadius: 6,
    layoutStyle: 'broadcast',
  },
  {
    id: 'grandmaster_analysis',
    nameEn: 'Grandmaster Analysis',
    nameAr: 'تحليل الأستاذ الكبير',
    categoryEn: 'Telemetry · 16:9',
    categoryAr: 'تحليل متقدم · 16:9',
    descriptionEn: 'Renders Stockfish centipawn evaluation curve, tactical move badges, and principal variation notes on screen.',
    descriptionAr: 'يعرض منحنى تقييم ستوكفيش وشارات جودة النقلات وأفضل تفريع على الشاشة.',
    defaultAspectRatio: '16:9',
    accentColor: '#34D399',
    boardTheme: 'midnight_slate',
    pieceTheme: 'neo_geometric',
    backgroundId: 'charcoal_radial',
    musicTrack: 'grandmaster_piano',
    showEvalBar: true,
    showMoveBanner: true,
    showCoordinates: true,
    moveDurationSec: 1.25,
    animationSpeed: 1.0,
    introDurationSec: 1.6,
    outroDurationSec: 2.5,
    boardCornerRadius: 8,
    layoutStyle: 'analysis',
  },
  {
    id: 'minimal_chess',
    nameEn: 'Minimal Chess',
    nameAr: 'الشطرنج البسيط',
    categoryEn: 'Editorial · 1:1',
    categoryAr: 'مربع أنيق · 1:1',
    descriptionEn: 'Uncluttered Swiss editorial framing with quiet typography, soft matte board, and zero visual noise.',
    descriptionAr: 'إطار تحريري هادئ بخطوط أنيقة ورقعة مطفأة خالية من المشتتات.',
    defaultAspectRatio: '1:1',
    accentColor: '#E5E7EB',
    boardTheme: 'marble_ivory',
    pieceTheme: 'minimal_flat',
    backgroundId: 'charcoal_radial',
    musicTrack: 'grandmaster_piano',
    showEvalBar: false,
    showMoveBanner: true,
    showCoordinates: false,
    moveDurationSec: 1.0,
    animationSpeed: 1.0,
    introDurationSec: 1.4,
    outroDurationSec: 2.0,
    boardCornerRadius: 12,
    layoutStyle: 'minimal',
  },
  {
    id: 'youtube_chess',
    nameEn: 'YouTube Chess Video',
    nameAr: 'فيديو يوتيوب احترافي',
    categoryEn: 'Creator · 16:9',
    categoryAr: 'صناع المحتوى · 16:9',
    descriptionEn: 'Creator-tuned 16:9 scene with bold move callouts, progress timeline bar, and crisp player cards.',
    descriptionAr: 'تصميم مخصص ليوتيوب مع إبراز النقلات التكتيكية وشريط تقدم المباراة.',
    defaultAspectRatio: '16:9',
    accentColor: '#F59E0B',
    boardTheme: 'tournament_walnut',
    pieceTheme: 'classic_staunton',
    backgroundId: 'walnut_gradient',
    musicTrack: 'cinematic_tension',
    showEvalBar: true,
    showMoveBanner: true,
    showCoordinates: true,
    moveDurationSec: 0.9,
    animationSpeed: 1.25,
    introDurationSec: 2.0,
    outroDurationSec: 3.0,
    boardCornerRadius: 10,
    layoutStyle: 'creator',
  },
  {
    id: 'youtube_shorts',
    nameEn: 'YouTube Shorts',
    nameAr: 'يوتيوب شورتس',
    categoryEn: 'Vertical · 9:16',
    categoryAr: 'عمودي · 9:16',
    descriptionEn: 'High-retention 9:16 vertical stage engineered for mobile feeds with large top title and crisp eval bar.',
    descriptionAr: 'تصميم عمودي 9:16 مخصص للهواتف مع عنوان بارز وشريط تقييم واضح.',
    defaultAspectRatio: '9:16',
    accentColor: '#EF4444',
    boardTheme: 'obsidian_gold',
    pieceTheme: 'classic_staunton',
    backgroundId: 'obsidian_stage',
    musicTrack: 'electronic_pulse',
    showEvalBar: true,
    showMoveBanner: true,
    showCoordinates: true,
    moveDurationSec: 0.72,
    animationSpeed: 1.45,
    introDurationSec: 1.2,
    outroDurationSec: 1.8,
    boardCornerRadius: 12,
    layoutStyle: 'vertical',
  },
  {
    id: 'instagram_reels',
    nameEn: 'Instagram Reels',
    nameAr: 'إنستغرام ريلز',
    categoryEn: 'Vertical · 9:16',
    categoryAr: 'عمودي · 9:16',
    descriptionEn: 'Warm bronze & walnut vertical aesthetic with rounded board framing and smooth studio transitions.',
    descriptionAr: 'طابع برونزي دافئ بتصميم عمودي أنيق وحواف رقعة دائرية ناعمة.',
    defaultAspectRatio: '9:16',
    accentColor: '#EAB308',
    boardTheme: 'warm_bronze',
    pieceTheme: 'royal_woodcut',
    backgroundId: 'walnut_gradient',
    musicTrack: 'grandmaster_piano',
    showEvalBar: false,
    showMoveBanner: true,
    showCoordinates: false,
    moveDurationSec: 0.8,
    animationSpeed: 1.3,
    introDurationSec: 1.4,
    outroDurationSec: 2.0,
    boardCornerRadius: 16,
    layoutStyle: 'vertical',
  },
  {
    id: 'tiktok_chess',
    nameEn: 'TikTok Chess',
    nameAr: 'تيك توك شطرنج',
    categoryEn: 'Vertical · 9:16',
    categoryAr: 'عمودي · 9:16',
    descriptionEn: 'Fast-cut vertical pacing with kinetic move callouts, capture impact flashes, and energetic synth pulse.',
    descriptionAr: 'إيقاع سريع ومؤثرات بصرية بارزة عند الأسر والكش لإبهار المشاهدين.',
    defaultAspectRatio: '9:16',
    accentColor: '#22D3EE',
    boardTheme: 'midnight_slate',
    pieceTheme: 'neo_geometric',
    backgroundId: 'midnight_arena',
    musicTrack: 'electronic_pulse',
    showEvalBar: true,
    showMoveBanner: true,
    showCoordinates: true,
    moveDurationSec: 0.65,
    animationSpeed: 1.6,
    introDurationSec: 1.0,
    outroDurationSec: 1.6,
    boardCornerRadius: 12,
    layoutStyle: 'vertical',
  },
  {
    id: 'dramatic_checkmate',
    nameEn: 'Dramatic Checkmate',
    nameAr: 'كش مات الدرامي',
    categoryEn: 'Spotlight · 16:9',
    categoryAr: 'إضاءة درامية · 16:9',
    descriptionEn: 'Deep crimson stage lighting with king-check danger pulse and slow-motion emphasis on the final blow.',
    descriptionAr: 'إضاءة مسرحية قرمزية مع نبض تحذيري على الملك وتباطؤ درامي عند الضربة القاضية.',
    defaultAspectRatio: '16:9',
    accentColor: '#F87171',
    boardTheme: 'obsidian_gold',
    pieceTheme: 'royal_woodcut',
    backgroundId: 'crimson_spotlight',
    musicTrack: 'cinematic_tension',
    showEvalBar: true,
    showMoveBanner: true,
    showCoordinates: true,
    moveDurationSec: 1.15,
    animationSpeed: 0.95,
    introDurationSec: 2.0,
    outroDurationSec: 3.4,
    boardCornerRadius: 10,
    layoutStyle: 'checkmate',
  },
  {
    id: 'chess_highlights',
    nameEn: 'Chess Highlights',
    nameAr: 'أبرز لقطات الشطرنج',
    categoryEn: 'Square · 1:1',
    categoryAr: 'ملخص تكتيكي · 1:1',
    descriptionEn: 'Punchy square highlight format showcasing sacrifices, checks, and winning combinations at brisk tempo.',
    descriptionAr: 'تنسيق مربع سريع يبرز التضحيات والكشات والتركيبات الفائزة.',
    defaultAspectRatio: '1:1',
    accentColor: '#A78BFA',
    boardTheme: 'emerald_club',
    pieceTheme: 'neo_geometric',
    backgroundId: 'obsidian_stage',
    musicTrack: 'electronic_pulse',
    showEvalBar: true,
    showMoveBanner: true,
    showCoordinates: true,
    moveDurationSec: 0.78,
    animationSpeed: 1.35,
    introDurationSec: 1.2,
    outroDurationSec: 2.0,
    boardCornerRadius: 12,
    layoutStyle: 'highlights',
  },
];

export function createSettingsFromTemplate(
  templateId: VideoTemplateId,
  overrides?: Partial<VideoSettings>
): VideoSettings {
  const tpl = VIDEO_TEMPLATES.find((t) => t.id === templateId) || VIDEO_TEMPLATES[0];
  return {
    templateId: tpl.id,
    videoTitle: 'Championship Masterclass',
    whiteName: 'White',
    blackName: 'Black',
    whiteRating: '2750',
    blackRating: '2720',
    tournamentName: 'SilentMate Showcase',
    boardTheme: tpl.boardTheme,
    pieceTheme: tpl.pieceTheme,
    backgroundId: tpl.backgroundId,
    musicEnabled: tpl.musicTrack !== 'none',
    musicTrack: tpl.musicTrack,
    musicVolume: 0.35,
    soundEffects: true,
    sfxVolume: 0.85,
    animationSpeed: tpl.animationSpeed,
    moveDurationSec: tpl.moveDurationSec,
    introDurationSec: tpl.introDurationSec,
    outroDurationSec: tpl.outroDurationSec,
    resolution: '720p',
    aspectRatio: tpl.defaultAspectRatio,
    fps: 30,
    showCoordinates: tpl.showCoordinates,
    showEvalBar: tpl.showEvalBar,
    showMoveBanner: tpl.showMoveBanner,
    boardFlipped: false,
    showBoardBadges: true,
    autoEngineArrows: true,
    autoCameraZoom: tpl.layoutStyle === 'checkmate' || tpl.layoutStyle === 'highlights',
    autoImpactFx: true,
    showOutroSummary: true,
    channelWatermark: '@SilentMate',
    captionBgStyle: 'dark',
    captionPlacement: 'panel',
    logoDataUrl: '/src/assets/images/silentmate_logo_transparent.png',
    logoMode: 'floating',
    logoOpacity: 0.52,
    logoSize: 80,
    logoDriftSpeed: 0.9,
    showCapturedMaterial: true,
    showClocks: true,
    showOpeningToast: true,
    puzzleCountdownSec: 3,
    exportQuality: 'standard',
    cleanFocusMode: false,
    chapterDurationSec: 2.2,
    viralHookEnabled: false,
    viralHookDurationSec: 1.8,
    guessTheEloMode: false,
    guessTheEloChoices: '800 · 1500 · 2400',
    ghostReplayEnabled: true,
    showHeartbeatMeter: false,
    showAttackHeatmap: false,
    voiceoverVoice: 'Fenrir',
    commentaryStyleMode: 'deep',
    moveAnnotations: {},
    ...overrides,
  };
}

export function getOutputDimensions(
  resolution: '720p' | '1080p',
  aspectRatio: '16:9' | '9:16' | '1:1'
): { width: number; height: number } {
  const is1080 = resolution === '1080p';
  if (aspectRatio === '16:9') {
    return is1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  }
  if (aspectRatio === '9:16') {
    return is1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  return is1080 ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
}
