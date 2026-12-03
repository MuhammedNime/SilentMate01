import type { Language } from '../types/chess';

export interface Translations {
  appName: string;
  tagline: string;
  nav: {
    dashboard: string;
    studio: string;
    analyze: string;
    bots: string;
    import: string;
    templates: string;
    videos: string;
    games: string;
    tools: string;
    settings: string;
  };
  actions: {
    createVideo: string;
    analyzeGame: string;
    importPgn: string;
    generateVideo: string;
    exportMp4: string;
    cancelRender: string;
    saveGame: string;
    openInStudio: string;
    openInAnalyzer: string;
    downloadPgn: string;
    downloadMp4: string;
    preview: string;
    rename: string;
    delete: string;
    share: string;
    reopen: string;
    flipBoard: string;
    undo: string;
    redo: string;
    reset: string;
    copyFen: string;
    copyPgn: string;
    useTemplate: string;
    analyzeFullGame: string;
    stopAnalysis: string;
    loadGame: string;
    fetchUrl: string;
    close: string;
    confirm: string;
    cancel: string;
  };
  dashboard: {
    heroTitle: string;
    heroSubtitle: string;
    quickModules: string;
    recentVideos: string;
    noRecentVideos: string;
    featuredGames: string;
    createFirstVideo: string;
  };
  studio: {
    title: string;
    tabs: {
      game: string;
      template: string;
      style: string;
      effects: string;
      audio: string;
    };
    livePreview: string;
    videoTitle: string;
    whitePlayer: string;
    blackPlayer: string;
    rating: string;
    tournament: string;
    boardTheme: string;
    pieceDesign: string;
    background: string;
    musicTrack: string;
    musicVolume: string;
    musicOptionalTitle: string;
    musicToggleOn: string;
    musicToggleOff: string;
    musicUploadCustom: string;
    musicRemoveCustom: string;
    soundEffects: string;
    sfxVolume: string;
    animationSpeed: string;
    moveDuration: string;
    introDuration: string;
    outroDuration: string;
    resolution: string;
    aspectRatio: string;
    frameRate: string;
    showCoordinates: string;
    showEvalBar: string;
    showMoveBanner: string;
    runEngineForVideo: string;
    estimatedDuration: string;
    renderComplete: string;
    playRenderedVideo: string;
    effectsTitle: string;
    showBoardBadges: string;
    autoEngineArrows: string;
    autoCameraZoom: string;
    autoImpactFx: string;
    showOutroSummary: string;
    channelWatermark: string;
    watermarkPlaceholder: string;
    moveEditorTitle: string;
    selectMoveToEdit: string;
    manualBadge: string;
    badgeAuto: string;
    badgeNone: string;
    customCaption: string;
    captionPlaceholder: string;
    captionPosition: string;
    captionStyle: string;
    cameraZoom: string;
    dramaticPause: string;
    spotlightFocus: string;
    impactShake: string;
    addArrow: string;
    addHighlight: string;
    clearMoveFx: string;
    autoDirectorTitle: string;
    autoDirectorBtn: string;
    autoDirectorDesc: string;
    shortsClipTitle: string;
    autoClipBest: string;
    fullGameClip: string;
    clipStart: string;
    clipEnd: string;
    puzzleMode: string;
    puzzlePly: string;
    puzzleCountdown: string;
    puzzlePromptLabel: string;
    broadcastHudTitle: string;
    showCapturedMaterial: string;
    showClocks: string;
    showOpeningToast: string;
    captionPlacementLabel: string;
    captionPlacementPanel: string;
    captionPlacementOverlay: string;
    logoTitle: string;
    uploadLogo: string;
    removeLogo: string;
    logoModeLabel: string;
    logoFloating: string;
    logoTopRight: string;
    logoTopLeft: string;
    logoBottomRight: string;
    logoOff: string;
    logoOpacity: string;
    logoSize: string;
    logoDriftSpeed: string;
    playerAvatarsTitle: string;
    playerAvatarsAutoHint: string;
    playerAvatarsAutoBtn: string;
    playerAvatarsMatched: string;
    uploadWhitePhoto: string;
    uploadBlackPhoto: string;
    voiceoverTitle: string;
    enableVoiceover: string;
    generateVoiceover: string;
    voiceoverReady: string;
    voiceoverSelectSpeaker: string;
    voiceoverPreviewBtn: string;
    voiceoverClearClips: string;
    aiStoryTitle: string;
    aiStoryDesc: string;
    aiStoryModeShorts: string;
    aiStoryModeDeep: string;
    aiStoryAnalyzeBtn: string;
    aiStoryAnalyzing: string;
    aiStorySyncVoiceBtn: string;
    aiStoryClearBtn: string;
    aiStorySegmentsCount: string;
    aiStoryPlaySeg: string;
    brandPresetsTitle: string;
    savePreset: string;
    presetNamePlaceholder: string;
    exportQualityLabel: string;
    qualityFast: string;
    qualityStandard: string;
    qualityHigh: string;
    cleanFocusMode: string;
    generateThumbnail: string;
    downloadThumbnail: string;
    playlistTitle: string;
    playlistAddCurrent: string;
    playlistAddTraps: string;
    playlistChapterDuration: string;
    playlistEmptyHint: string;
    viralSuiteTitle: string;
    viralHookToggle: string;
    viralHookPlaceholder: string;
    guessEloToggle: string;
    guessEloChoicesLabel: string;
    ghostReplayToggle: string;
    heartbeatMeterToggle: string;
    attackHeatmapToggle: string;
    viralTrapsTab: string;
    customBgTitle: string;
    uploadCustomBg: string;
    uniqueMixBtn: string;
    uniqueMixDesc: string;
    youtubePackTitle: string;
    boardFrameStyleLabel: string;
    squareTextureLabel: string;
    ambientEffectLabel: string;
    introStyleLabel: string;
    pieceMotionLabel: string;
    showMoveHistoryRibbon: string;
    youtubeSubscribePrompt: string;
    youtubeSubscribeTextLabel: string;
    youtubeSubscribePlaceholder: string;
    thumbnailHeadlineLabel: string;
    thumbnailHeadlinePlaceholder: string;
    youtubeSeoTitle: string;
    youtubeSeoAiBtn: string;
    youtubeSeoQuickBtn: string;
    youtubeSeoTitlesLabel: string;
    youtubeSeoDescLabel: string;
    youtubeSeoTagsLabel: string;
    copyText: string;
    copiedText: string;
    downloadSrtBtn: string;
    downloadVttBtn: string;
    subtitlesHint: string;
    ghostMaxMovesLabel: string;
    ghostStepSecLabel: string;
    ghostAnchorLabel: string;
    anchorBefore: string;
    anchorAfter: string;
    hypotheticalDirectorTitle: string;
    hypotheticalModeAuto: string;
    hypotheticalModeOff: string;
    hypotheticalModeCustom: string;
    hypotheticalMovesLabel: string;
    hypotheticalUseEngineBtn: string;
    burnInCaptionsTitle: string;
    burnInCaptionsToggle: string;
    burnInStyleLabel: string;
    burnInPositionLabel: string;
    burnInSizeLabel: string;
    burnInSourceLabel: string;
    telemetryTitle: string;
    showLiveEvalGraph: string;
    showWinPercentMeter: string;
    dynamicTempoTitle: string;
    dynamicTempoToggle: string;
    tempoOpeningMultLabel: string;
    tempoCriticalMultLabel: string;
    endScreenTitle: string;
    endScreenToggle: string;
    endScreenDurationLabel: string;
    endScreenLeftPlaceholder: string;
    endScreenRightPlaceholder: string;
    voiceVolumeLabel: string;
    micStudioTitle: string;
    introAudioLabel: string;
    outroAudioLabel: string;
    recordMicBtn: string;
    stopRecBtn: string;
    uploadAudioBtn: string;
  };
  analyze: {
    title: string;
    engineTitle: string;
    engineRunning: string;
    enginePaused: string;
    depth: string;
    bestMove: string;
    evalGraph: string;
    moveHistory: string;
    blunders: string;
    mistakes: string;
    inaccuracies: string;
    bestMoves: string;
    choosePromotion: string;
    arrowsTitle: string;
    arrowBest: string;
    arrowThreat: string;
    arrowAlt: string;
    arrowSequence: string;
    arrowNumbers: string;
    comparePlayedVsBest: string;
    exploreVariation: string;
    returnToGame: string;
    variationMode: string;
    moveAnalysisTitle: string;
    evalLabel: string;
    tacticalIdea: string;
    bestContinuation: string;
    alternativeContinuation: string;
    summaryReport: string;
    accuracy: string;
    bestMoveOfGame: string;
    biggestMistake: string;
    mostCriticalMoment: string;
    openingLabel: string;
    resultLabel: string;
  };
  importCenter: {
    title: string;
    subtitle: string;
    uploadFile: string;
    pastePgn: string;
    pasteFen: string;
    importUrl: string;
    importProfile: string;
    database: string;
    dropHint: string;
    urlPlaceholder: string;
    profilePlaceholder: string;
    fetchProfileBtn: string;
    pgnPlaceholder: string;
    fenPlaceholder: string;
    multiGameFound: string;
    validGameReady: string;
  };
  libraries: {
    videosTitle: string;
    videosEmpty: string;
    gamesTitle: string;
    gamesEmpty: string;
    searchPlaceholder: string;
    renamePrompt: string;
  };
  tools: {
    title: string;
    fenBuilder: string;
    pgnFormatter: string;
    videoEstimator: string;
    sideToMove: string;
    whiteToMove: string;
    blackToMove: string;
    clearBoard: string;
    startingPos: string;
  };
  settings: {
    title: string;
    language: string;
    defaults: string;
    engineConfig: string;
    encoderConfig: string;
    storageTitle: string;
    clearStorage: string;
    savedNotice: string;
    channelDefaultsTitle: string;
    channelDefaultsHint: string;
  };
  bots: {
    title: string;
    subtitle: string;
    humanVsBot: string;
    botVsBot: string;
    positionDesignerBtn: string;
    chooseBot: string;
    playAs: string;
    timeControl: string;
    newMatch: string;
    hint: string;
    resign: string;
    rematch: string;
    turnIntoVideo: string;
    startBattle: string;
    pauseBattle: string;
    resumeBattle: string;
    stepMove: string;
    speed: string;
    thinking: string;
    showEval: string;
    hideEval: string;
    returnToLive: string;
    hvbEmptyHint: string;
    bvbEmptyHint: string;
    designerTitle: string;
    designerSubtitle: string;
    presetsTab: string;
    customDesignerTab: string;
    useCurrentLoadedGame: string;
    customOpeningMovesLabel: string;
    applyAndPlay: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    appName: 'SilentMate',
    tagline: 'Autonomous Chess Video Studio',
    nav: {
      dashboard: 'Dashboard',
      studio: 'Create Video',
      analyze: 'Analyze',
      bots: 'Play vs Bots',
      import: 'Import PGN',
      templates: 'Templates',
      videos: 'My Videos',
      games: 'My Games',
      tools: 'Chess Tools',
      settings: 'Settings',
    },
    actions: {
      createVideo: 'Create Chess Video',
      analyzeGame: 'Analyze Chess Game',
      importPgn: 'Import PGN',
      generateVideo: 'Generate MP4 Video',
      exportMp4: 'Export MP4',
      cancelRender: 'Cancel Render',
      saveGame: 'Save to My Games',
      openInStudio: 'Open in Video Studio',
      openInAnalyzer: 'Open in Analyzer',
      downloadPgn: 'Download PGN',
      downloadMp4: 'Download MP4',
      preview: 'Preview',
      rename: 'Rename',
      delete: 'Delete',
      share: 'Share',
      reopen: 'Reopen Project',
      flipBoard: 'Flip Board',
      undo: 'Undo',
      redo: 'Redo',
      reset: 'Reset',
      copyFen: 'Copy FEN',
      copyPgn: 'Copy PGN',
      useTemplate: 'Use Template',
      analyzeFullGame: 'Analyze Full Game',
      stopAnalysis: 'Stop Analysis',
      loadGame: 'Load into Studio',
      fetchUrl: 'Import from URL',
      close: 'Close',
      confirm: 'Confirm',
      cancel: 'Cancel',
    },
    dashboard: {
      heroTitle: 'Turn Any Chess Game Into a Broadcast-Ready Video',
      heroSubtitle:
        'Import PGNs, analyze every move with Stockfish 19, select a studio template, and render a synchronized MP4 automatically.',
      quickModules: 'Studio Workspace',
      recentVideos: 'Recent Video Projects',
      noRecentVideos: 'No rendered videos yet. Launch the Video Studio to produce your first MP4.',
      featuredGames: 'Classic Games Ready to Render',
      createFirstVideo: 'Open Video Studio',
    },
    studio: {
      title: 'Autonomous Video Studio',
      tabs: {
        game: 'Game',
        template: 'Templates',
        style: 'Visuals',
        effects: 'FX & Text',
        audio: 'Audio & Export',
      },
      livePreview: 'Live Scene Preview',
      videoTitle: 'Video Title',
      whitePlayer: 'White Player',
      blackPlayer: 'Black Player',
      rating: 'Rating',
      tournament: 'Tournament / Event',
      boardTheme: 'Chessboard Theme',
      pieceDesign: 'Piece Design',
      background: 'Studio Background',
      musicTrack: 'Music Track',
      musicVolume: 'Music Volume',
      musicOptionalTitle: 'Background Music (Optional)',
      musicToggleOn: 'Music On',
      musicToggleOff: 'No Music (Muted)',
      musicUploadCustom: 'Upload Your Own MP3 / Audio',
      musicRemoveCustom: 'Use Built-in Track',
      soundEffects: 'Synchronized Sound Effects',
      sfxVolume: 'SFX Volume',
      animationSpeed: 'Animation Speed',
      moveDuration: 'Seconds Per Move',
      introDuration: 'Intro Slate (sec)',
      outroDuration: 'Outro Card (sec)',
      resolution: 'Resolution',
      aspectRatio: 'Aspect Ratio',
      frameRate: 'Frame Rate',
      showCoordinates: 'Board Coordinates',
      showEvalBar: 'Stockfish Eval Bar',
      showMoveBanner: 'Move Callout Banner',
      runEngineForVideo: 'Compute Stockfish Evals for Video',
      estimatedDuration: 'Estimated Duration',
      renderComplete: 'MP4 Video Rendered Successfully',
      playRenderedVideo: 'Play Final MP4',
      effectsTitle: 'Global Video Overlays & Effects',
      showBoardBadges: 'On-Board Move Badges (!! / ?? / ★)',
      autoEngineArrows: 'Auto Tactical Arrows from Engine',
      autoCameraZoom: 'Auto Cinematic Zoom on Key Moves',
      autoImpactFx: 'Impact Shake & Flash on Brilliant / Blunder / Mate',
      showOutroSummary: 'Accuracy Summary on Outro Card',
      channelWatermark: 'Channel Name / Watermark',
      watermarkPlaceholder: '@SilentMate',
      moveEditorTitle: 'Per-Move Director & Annotations',
      selectMoveToEdit: 'Select Move to Annotate',
      manualBadge: 'Move Corner Badge',
      badgeAuto: 'Auto',
      badgeNone: 'Hide',
      customCaption: 'On-Screen Caption Text',
      captionPlaceholder: 'e.g. Unbelievable queen sacrifice!!',
      captionPosition: 'Caption Position',
      captionStyle: 'Caption Style',
      cameraZoom: 'Board Zoom',
      dramaticPause: 'Dramatic Pause Hold',
      spotlightFocus: 'Spotlight Dimming',
      impactShake: 'Impact Shake FX',
      addArrow: 'Add Video Arrow',
      addHighlight: 'Highlight Square',
      clearMoveFx: 'Clear Move FX',
      autoDirectorTitle: 'Auto-Director AI',
      autoDirectorBtn: 'Auto-Direct Entire Game',
      autoDirectorDesc: 'Detects turning points & auto-adds badges, commentary, zooms, pauses, and arrows.',
      shortsClipTitle: 'Shorts Clipper & Puzzle Hook',
      autoClipBest: 'Auto-Clip Best 30s',
      fullGameClip: 'Full Game',
      clipStart: 'Start Ply',
      clipEnd: 'End Ply',
      puzzleMode: 'Enable Puzzle Countdown Hook',
      puzzlePly: 'Target Solution Ply',
      puzzleCountdown: 'Countdown (sec)',
      puzzlePromptLabel: 'Puzzle Question',
      broadcastHudTitle: 'Broadcast HUD & Clean Panel Placement',
      showCapturedMaterial: 'Captured Pieces & Material (+3)',
      showClocks: 'Chess Clocks (from PGN)',
      showOpeningToast: 'Animated Opening Callout',
      captionPlacementLabel: 'Commentary Location',
      captionPlacementPanel: 'Dedicated Panel (Clean Board)',
      captionPlacementOverlay: 'Overlay on Board',
      logoTitle: 'Custom Logo (Floating Full Video or Pinned)',
      uploadLogo: 'Upload Logo',
      removeLogo: 'Remove',
      logoModeLabel: 'Logo Placement',
      logoFloating: 'Floating Across Full Video',
      logoTopRight: 'Top Right',
      logoTopLeft: 'Top Left',
      logoBottomRight: 'Bottom Right',
      logoOff: 'Hidden',
      logoOpacity: 'Transparency',
      logoSize: 'Size',
      logoDriftSpeed: 'Float Speed',
      playerAvatarsTitle: 'Player Portrait Photos',
      playerAvatarsAutoHint: 'Auto-matches 660+ world champions & GMs from name',
      playerAvatarsAutoBtn: 'Auto-Match',
      playerAvatarsMatched: 'Auto-matched',
      uploadWhitePhoto: 'White Photo',
      uploadBlackPhoto: 'Black Photo',
      voiceoverTitle: 'Gemini AI Voiceover Studio',
      enableVoiceover: 'Bake Voiceover into Video',
      generateVoiceover: 'Generate Gemini Voiceovers',
      voiceoverReady: 'clips ready',
      voiceoverSelectSpeaker: 'Choose Gemini Speaker Persona',
      voiceoverPreviewBtn: 'Sample',
      voiceoverClearClips: 'Clear Clips',
      aiStoryTitle: 'Full-Game AI Story & Exact Audio Sync',
      aiStoryDesc: 'Splits the entire game into sequential scenes (Intro, Openings, Critical Tactics, Outro) and locks move pacing to every spoken sentence.',
      aiStoryModeShorts: 'Fast Shorts',
      aiStoryModeDeep: 'Deep Analysis',
      aiStoryAnalyzeBtn: 'Analyze & Segment Full Game',
      aiStoryAnalyzing: 'Analyzing...',
      aiStorySyncVoiceBtn: 'Generate Full Synced Voiceover',
      aiStoryClearBtn: 'Clear Story',
      aiStorySegmentsCount: 'scenes',
      aiStoryPlaySeg: 'Play',
      brandPresetsTitle: 'Channel Brand Presets',
      savePreset: 'Save Preset',
      presetNamePlaceholder: 'e.g. My Gold Channel Style',
      exportQualityLabel: 'Export Quality & Encoding',
      qualityFast: 'Fast Draft',
      qualityStandard: 'Standard HD',
      qualityHigh: 'Broadcast High',
      cleanFocusMode: 'Locked Focus Export (Clean Minimal)',
      generateThumbnail: 'Generate Thumbnail',
      downloadThumbnail: 'Download Thumbnail PNG',
      playlistTitle: 'Multi-Game Video Playlist',
      playlistAddCurrent: 'Add Current Game',
      playlistAddTraps: 'Load 3 Viral Traps Pack',
      playlistChapterDuration: 'Game Chapter Card (sec)',
      playlistEmptyHint: 'Single game mode. Add another game to merge multiple games into ONE video!',
      viralSuiteTitle: 'Viral Video Production Suite',
      viralHookToggle: '3-Second Shock Hook Opener',
      viralHookPlaceholder: 'e.g. HE SACRIFICED THE QUEEN ON MOVE 5!!',
      guessEloToggle: 'Guess the Elo Mode (Hide & Reveal)',
      guessEloChoicesLabel: 'Elo Options Shown in Panel',
      ghostReplayToggle: 'What-If Ghost Replay on Blunders',
      heartbeatMeterToggle: 'Heartbeat BPM & Momentum Meter',
      attackHeatmapToggle: 'X-Ray King Attack Heatmap',
      viralTrapsTab: 'Viral Traps',
      customBgTitle: 'Custom Video Wallpaper',
      uploadCustomBg: 'Upload Wallpaper',
      uniqueMixBtn: 'Unique YouTube Style Mix',
      uniqueMixDesc: 'Generates a fresh, non-repeating combo of template, board, pieces, frame, backdrop, lighting FX & music for every upload.',
      youtubePackTitle: 'YouTube Originality & Variety Pack',
      boardFrameStyleLabel: 'Board Frame',
      squareTextureLabel: 'Square Texture',
      ambientEffectLabel: 'Studio Lighting FX',
      introStyleLabel: 'Intro Card Layout',
      pieceMotionLabel: 'Piece Motion Feel',
      showMoveHistoryRibbon: 'Live Move History Ribbon',
      youtubeSubscribePrompt: 'YouTube Subscribe CTA on Outro',
      youtubeSubscribeTextLabel: 'Subscribe CTA Text',
      youtubeSubscribePlaceholder: 'SUBSCRIBE FOR MORE CHESS',
      thumbnailHeadlineLabel: 'Thumbnail Headline (Optional)',
      thumbnailHeadlinePlaceholder: 'e.g. UNBELIEVABLE QUEEN SACRIFICE!!',
      youtubeSeoTitle: 'YouTube Upload Pack (SEO, Chapters & Subtitles)',
      youtubeSeoAiBtn: 'Generate with AI',
      youtubeSeoQuickBtn: 'Quick Generate',
      youtubeSeoTitlesLabel: 'Clickable Title Suggestions',
      youtubeSeoDescLabel: 'Description & Timestamp Chapters',
      youtubeSeoTagsLabel: 'YouTube Tags',
      copyText: 'Copy',
      copiedText: 'Copied!',
      downloadSrtBtn: 'Download .SRT Subtitles',
      downloadVttBtn: 'Download .VTT',
      subtitlesHint: 'Exact video-synced closed captions & YouTube timestamp chapters ready for upload.',
      ghostMaxMovesLabel: 'Max What-If Moves',
      ghostStepSecLabel: 'Sec Per Hypothetical Move',
      ghostAnchorLabel: 'Default What-If Branch',
      anchorBefore: 'Alternative (Before Move)',
      anchorAfter: 'Reply / Refutation (After)',
      hypotheticalDirectorTitle: 'What-If Hypothetical Line (1, 2 or Full Branch)',
      hypotheticalModeAuto: 'Auto',
      hypotheticalModeOff: 'Off',
      hypotheticalModeCustom: 'Custom Branch',
      hypotheticalMovesLabel: 'Enter Moves (SAN, space-separated)',
      hypotheticalUseEngineBtn: 'Fill Engine Line',
      burnInCaptionsTitle: 'Burn-In Kinetic Subtitles',
      burnInCaptionsToggle: 'Burn Animated Captions into Video',
      burnInStyleLabel: 'Caption Style',
      burnInPositionLabel: 'Position',
      burnInSizeLabel: 'Font Size',
      burnInSourceLabel: 'Caption Source',
      telemetryTitle: 'Live Eval Graph & Win % Bar',
      showLiveEvalGraph: 'Show Live Eval Advantage Graph',
      showWinPercentMeter: 'Show Winning % Split Meter',
      dynamicTempoTitle: 'Smart Dynamic Tempo',
      dynamicTempoToggle: 'Auto-Speed Calm Openings & Slow Critical Moments',
      tempoOpeningMultLabel: 'Opening Pace',
      tempoCriticalMultLabel: 'Critical Slowdown',
      endScreenTitle: 'Custom YouTube End Screen Slate',
      endScreenToggle: 'Add End Screen (Subscribe + 2 Video Cards)',
      endScreenDurationLabel: 'End Screen Duration (sec)',
      endScreenLeftPlaceholder: 'Left Card Label (e.g. Watch Next)',
      endScreenRightPlaceholder: 'Right Card Label (e.g. Best Game)',
      voiceVolumeLabel: 'Voiceover Volume',
      micStudioTitle: 'Human Mic & Uploaded Audio Studio',
      introAudioLabel: 'Intro Voice Clip',
      outroAudioLabel: 'Outro Voice Clip',
      recordMicBtn: 'Record Mic',
      stopRecBtn: 'Stop Rec',
      uploadAudioBtn: 'Upload Audio',
    },
    analyze: {
      title: 'Stockfish 19 Game Analyzer',
      engineTitle: 'Stockfish 19 Engine',
      engineRunning: 'Engine Active',
      enginePaused: 'Engine Paused',
      depth: 'Depth',
      bestMove: 'Best Move',
      evalGraph: 'Evaluation Timeline',
      moveHistory: 'Move Notation',
      blunders: 'Blunders',
      mistakes: 'Mistakes',
      inaccuracies: 'Inaccuracies',
      bestMoves: 'Best / Book',
      choosePromotion: 'Choose Promotion Piece',
      arrowsTitle: 'Board Arrows',
      arrowBest: 'Best',
      arrowThreat: 'Threat / Blunder',
      arrowAlt: 'Alternative',
      arrowSequence: 'Continuation',
      arrowNumbers: 'Step #',
      comparePlayedVsBest: 'Compare Played vs Best',
      exploreVariation: 'Play Variation',
      returnToGame: 'Return to Game',
      variationMode: 'Exploring Variation',
      moveAnalysisTitle: 'Move Analysis & Explanation',
      evalLabel: 'Evaluation',
      tacticalIdea: 'Tactical Idea',
      bestContinuation: 'Best Continuation',
      alternativeContinuation: 'Alternative Line',
      summaryReport: 'Game Analysis Report',
      accuracy: 'Accuracy',
      bestMoveOfGame: 'Best Move of the Game',
      biggestMistake: 'Biggest Mistake',
      mostCriticalMoment: 'Most Critical Moment',
      openingLabel: 'Opening',
      resultLabel: 'Result',
    },
    importCenter: {
      title: 'Import Chess Game',
      subtitle: 'Load from PGN files, pasted notation, FEN positions, Lichess / Chess.com URLs, or master database.',
      uploadFile: 'Upload .PGN File',
      pastePgn: 'Paste PGN',
      pasteFen: 'FEN Position',
      importUrl: 'Game URL',
      importProfile: 'Player Profile',
      database: 'Game Database',
      dropHint: 'Drag and drop a .pgn file here, or click to browse',
      urlPlaceholder: 'https://lichess.org/abcdefgh or https://www.chess.com/game/live/123456',
      profilePlaceholder: 'Username (e.g. Hikaru, MagnusCarlsen, DrNykterstein)',
      fetchProfileBtn: 'Fetch Games',
      pgnPlaceholder: '[Event "Championship"]\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...',
      fenPlaceholder: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      multiGameFound: 'Multiple games detected in file — select one to load:',
      validGameReady: 'Game Validated',
    },
    libraries: {
      videosTitle: 'My Videos & Projects',
      videosEmpty: 'Your rendered MP4 videos and saved studio projects will appear here.',
      gamesTitle: 'My Saved Games',
      gamesEmpty: 'Save analyzed or imported games here for instant access.',
      searchPlaceholder: 'Search by player, opening, or title...',
      renamePrompt: 'Project Name',
    },
    tools: {
      title: 'Chess Utilities & Calculators',
      fenBuilder: 'FEN Inspector & Editor',
      pgnFormatter: 'PGN Cleaner & Validator',
      videoEstimator: 'Video Render Estimator',
      sideToMove: 'Side to Move',
      whiteToMove: 'White',
      blackToMove: 'Black',
      clearBoard: 'Clear Pieces',
      startingPos: 'Starting Position',
    },
    settings: {
      title: 'Studio Preferences',
      language: 'Interface Language',
      defaults: 'Default Export & Board Settings',
      engineConfig: 'Stockfish Engine Settings',
      encoderConfig: 'MP4 Video Encoder Pipeline',
      storageTitle: 'Local Project Storage',
      clearStorage: 'Clear Local Projects & Games',
      savedNotice: 'Settings saved locally',
      channelDefaultsTitle: 'YouTube Channel Branding Defaults',
      channelDefaultsHint: 'Automatically applied when creating or importing new chess games.',
    },
    bots: {
      title: 'Play vs Bots & AI Arena',
      subtitle: 'Challenge 20 rated bots from 250 to 3100 Elo, watch Bot vs Bot battles, or play from custom openings.',
      humanVsBot: 'Human vs Bot',
      botVsBot: 'Bot vs Bot',
      positionDesignerBtn: 'Position & Opening Setup',
      chooseBot: 'Choose Bot Opponent',
      playAs: 'Play As',
      timeControl: 'Time Control',
      newMatch: 'New Match',
      hint: 'Hint',
      resign: 'Resign',
      rematch: 'Rematch',
      turnIntoVideo: 'Turn Match into Video',
      startBattle: 'Start Battle',
      pauseBattle: 'Pause',
      resumeBattle: 'Resume',
      stepMove: 'Step',
      speed: 'Speed',
      thinking: 'Thinking...',
      showEval: 'Eval Bar',
      hideEval: 'Hide Eval',
      returnToLive: 'Return to Live Position',
      hvbEmptyHint: 'Make a move on the board to begin playing against the selected bot.',
      bvbEmptyHint: 'Press Start Battle to watch both bots play each other automatically.',
      designerTitle: 'Design Position or Opening',
      designerSubtitle: 'Start from famous openings, endgames, or design your own custom chess board.',
      presetsTab: 'Openings & Challenges',
      customDesignerTab: 'Custom Board Designer',
      useCurrentLoadedGame: 'Play from Active Studio Game Position',
      customOpeningMovesLabel: 'Or Enter Starting Moves (SAN / PGN)',
      applyAndPlay: 'Apply & Start Match',
    },
  },
  ar: {
    appName: 'SilentMate',
    tagline: 'استوديو إنتاج فيديوهات الشطرنج الآلي',
    nav: {
      dashboard: 'الرئيسية',
      studio: 'إنشاء فيديو',
      analyze: 'تحليل المباراة',
      bots: 'العب ضد البوت',
      import: 'استيراد PGN',
      templates: 'القوالب',
      videos: 'فيديوهاتي',
      games: 'مبارياتي',
      tools: 'أدوات الشطرنج',
      settings: 'الإعدادات',
    },
    actions: {
      createVideo: 'إنشاء فيديو شطرنج',
      analyzeGame: 'تحليل مباراة شطرنج',
      importPgn: 'استيراد PGN',
      generateVideo: 'إنتاج فيديو MP4',
      exportMp4: 'تصدير MP4',
      cancelRender: 'إلغاء المعالجة',
      saveGame: 'حفظ في مبارياتي',
      openInStudio: 'فتح في استوديو الفيديو',
      openInAnalyzer: 'فتح في المحلل',
      downloadPgn: 'تنزيل PGN',
      downloadMp4: 'تنزيل MP4',
      preview: 'معاينة',
      rename: 'إعادة تسمية',
      delete: 'حذف',
      share: 'مشاركة',
      reopen: 'إعادة فتح المشروع',
      flipBoard: 'قلب الرقعة',
      undo: 'تراجع',
      redo: 'إعادة',
      reset: 'إعادة ضبط',
      copyFen: 'نسخ FEN',
      copyPgn: 'نسخ PGN',
      useTemplate: 'استخدام القالب',
      analyzeFullGame: 'تحليل المباراة بالكامل',
      stopAnalysis: 'إيقاف التحليل',
      loadGame: 'تحميل في الاستوديو',
      fetchUrl: 'استيراد من الرابط',
      close: 'إغلاق',
      confirm: 'تأكيد',
      cancel: 'إلغاء',
    },
    dashboard: {
      heroTitle: 'حوّل أي مباراة شطرنج إلى فيديو احترافي جاهز للنشر',
      heroSubtitle:
        'استورد ملفات PGN، حلّل النقلات بمحرك Stockfish 19، اختر قالباً سينمائياً، وأنتج فيديو MP4 متزامن الصوت تلقائياً.',
      quickModules: 'أدوات الاستوديو',
      recentVideos: 'أحدث مشاريع الفيديو',
      noRecentVideos: 'لا توجد فيديوهات منتجة بعد. افتح استوديو الفيديو لإنتاج أول فيديو MP4.',
      featuredGames: 'مباريات كلاسيكية جاهزة للإنتاج',
      createFirstVideo: 'فتح استوديو الفيديو',
    },
    studio: {
      title: 'استوديو الفيديو التلقائي',
      tabs: {
        game: 'المباراة',
        template: 'القوالب',
        style: 'المظهر',
        effects: 'المؤثرات والشرح',
        audio: 'الصوت والتصدير',
      },
      livePreview: 'معاينة المشهد المباشرة',
      videoTitle: 'عنوان الفيديو',
      whitePlayer: 'اللاعب بالأبيض',
      blackPlayer: 'اللاعب بالأسود',
      rating: 'التصنيف',
      tournament: 'البطولة / الحدث',
      boardTheme: 'تصميم الرقعة',
      pieceDesign: 'تصميم القطع',
      background: 'خلفية الاستوديو',
      musicTrack: 'الموسيقى الخلفية',
      musicVolume: 'مستوى الموسيقى',
      musicOptionalTitle: 'موسيقى الخلفية (اختيارية)',
      musicToggleOn: 'موسيقى مفعّلة',
      musicToggleOff: 'بدون موسيقى',
      musicUploadCustom: 'رفع ملف موسيقى من جهازك (MP3)',
      musicRemoveCustom: 'الرجوع للموسيقى الجاهزة',
      soundEffects: 'المؤثرات الصوتية المتزامنة',
      sfxVolume: 'مستوى المؤثرات',
      animationSpeed: 'سرعة الحركة',
      moveDuration: 'مدة كل نقلة (ثانية)',
      introDuration: 'مدة المقدمة (ثانية)',
      outroDuration: 'مدة الخاتمة (ثانية)',
      resolution: 'الدقة',
      aspectRatio: 'نسبة العرض',
      frameRate: 'معدل الإطارات',
      showCoordinates: 'إحداثيات الرقعة',
      showEvalBar: 'شريط تقييم ستوكفيش',
      showMoveBanner: 'لافتة النقلة الحالية',
      runEngineForVideo: 'حساب تقييمات ستوكفيش للفيديو',
      estimatedDuration: 'المدة المقدرة',
      renderComplete: 'تم إنتاج فيديو MP4 بنجاح',
      playRenderedVideo: 'تشغيل الفيديو النهائي',
      effectsTitle: 'المؤثرات والكتابات العامة للفيديو',
      showBoardBadges: 'شارات النقلات فوق الرقعة (!! / ?? / ★)',
      autoEngineArrows: 'أسهم تكتيكية تلقائية من المحرك',
      autoCameraZoom: 'زوم سينمائي تلقائي عند اللقطات الحاسمة',
      autoImpactFx: 'اهتزاز ووميض عند البلندر والعبقرية والمات',
      showOutroSummary: 'ملخص الدقة والتصنيفات في الخاتمة',
      channelWatermark: 'اسم القناة / العلامة المائية',
      watermarkPlaceholder: '@SilentMate',
      moveEditorTitle: 'مخرج النقلات (تخصيص كل نقلة)',
      selectMoveToEdit: 'اختر النقلة لتعديلها',
      manualBadge: 'شارة الزاوية فوق المربع',
      badgeAuto: 'تلقائي',
      badgeNone: 'إخفاء',
      customCaption: 'نص / تعليق على الشاشة',
      captionPlaceholder: 'مثال: تضحية عبقرية بالوزير!!',
      captionPosition: 'موقع النص',
      captionStyle: 'تصميم النص',
      cameraZoom: 'نسبة الزوم والتقريب',
      dramaticPause: 'وقفة درامية على النقلة',
      spotlightFocus: 'تعتيم وتركيز الإضاءة',
      impactShake: 'اهتزاز التأثير',
      addArrow: 'إضافة سهم على الرقعة',
      addHighlight: 'تلوين مربع',
      clearMoveFx: 'مسح مؤثرات النقلة',
      autoDirectorTitle: 'المخرج الآلي الذكي',
      autoDirectorBtn: 'إخراج المباراة تلقائياً بضغطة زر',
      autoDirectorDesc: 'يحلل المباراة ويضيف الشارات والشرح الجانبي والزوم والوقفات والأسهم تلقائياً.',
      shortsClipTitle: 'مقص الشورتس ولغز الجمهور',
      autoClipBest: 'قص أفضل ٣٠ ثانية تلقائياً',
      fullGameClip: 'كامل المباراة',
      clipStart: 'من النقلة',
      clipEnd: 'إلى النقلة',
      puzzleMode: 'تفعيل وضع اللغز مع عدّاد زمني',
      puzzlePly: 'نقلة الحل',
      puzzleCountdown: 'مدة العد التنازلي (ث)',
      puzzlePromptLabel: 'سؤال اللغز للمشاهد',
      broadcastHudTitle: 'إحصائيات البث ومكان الشرح',
      showCapturedMaterial: 'القطع المأسورة وفارق المادة (+3)',
      showClocks: 'ساعات اللاعبين (من ملف PGN)',
      showOpeningToast: 'بطاقة اسم الافتتاح المتحركة',
      captionPlacementLabel: 'مكان نصوص الشرح',
      captionPlacementPanel: 'المكان المخصص على الجانب (رقعة صافية)',
      captionPlacementOverlay: 'فوق الرقعة مباشرة',
      logoTitle: 'شعارك المخصص (متجول في كامل الفيديو أو ثابت)',
      uploadLogo: 'رفع صورة الشعار',
      removeLogo: 'إزالة',
      logoModeLabel: 'حركة وموضع الشعار',
      logoFloating: 'يتجول بشفافية في كامل الفيديو',
      logoTopRight: 'أعلى اليمين',
      logoTopLeft: 'أعلى اليسار',
      logoBottomRight: 'أسفل اليمين',
      logoOff: 'مخفي',
      logoOpacity: 'درجة الشفافية',
      logoSize: 'حجم الشعار',
      logoDriftSpeed: 'سرعة التجول',
      playerAvatarsTitle: 'صور اللاعبين الشخصية',
      playerAvatarsAutoHint: 'تعرّف تلقائي على +660 لاعب عالمي حسب الاسم',
      playerAvatarsAutoBtn: 'تطابق تلقائي',
      playerAvatarsMatched: 'صورة تلقائية',
      uploadWhitePhoto: 'صورة الأبيض',
      uploadBlackPhoto: 'صورة الأسود',
      voiceoverTitle: 'استوديو التعليق الصوتي من جميني AI',
      enableVoiceover: 'دمج التعليق الصوتي في الفيديو',
      generateVoiceover: 'توليد التعليق بصوت جميني',
      voiceoverReady: 'مقاطع جاهزة',
      voiceoverSelectSpeaker: 'اختر شخصية المعلّق الصوتي',
      voiceoverPreviewBtn: 'معاينة',
      voiceoverClearClips: 'مسح المقاطع',
      aiStoryTitle: 'تحليل المباراة الكامل وتقسيم القصة صوتياً',
      aiStoryDesc: 'يقسم الذكاء الاصطناعي المباراة كاملة (مقدمة، افتتاح، لقطات حاسمة، خاتمة) ويضبط سرعة النقلات تلقائياً مع طول كل مقطع صوتي.',
      aiStoryModeShorts: 'سريع للشورتس',
      aiStoryModeDeep: 'تحليل معمّق ومفصّل',
      aiStoryAnalyzeBtn: 'تحليل وتقسيم المباراة كاملة',
      aiStoryAnalyzing: 'جاري التحليل...',
      aiStorySyncVoiceBtn: 'توليد الصوت الكامل المتزامن',
      aiStoryClearBtn: 'مسح القصة',
      aiStorySegmentsCount: 'فقرة',
      aiStoryPlaySeg: 'تشغيل',
      brandPresetsTitle: 'قوالب هوية قناتك المحفوظة',
      savePreset: 'حفظ الهوية',
      presetNamePlaceholder: 'مثال: هوية قناتي الذهبية',
      exportQualityLabel: 'جودة التصدير والترميز',
      qualityFast: 'سريع (مسودة)',
      qualityStandard: 'قياسي احترافي',
      qualityHigh: 'فائق الجودة (بث)',
      cleanFocusMode: 'تصدير بتركيز هادئ (وحدة مغلقة نظيفة)',
      generateThumbnail: 'توليد صورة مصغرة',
      downloadThumbnail: 'تنزيل الصورة المصغرة PNG',
      playlistTitle: 'قائمة تجميع عدة مباريات في فيديو واحد',
      playlistAddCurrent: 'إضافة المباراة الحالية',
      playlistAddTraps: 'تجميع 3 أفخاخ فيروسية',
      playlistChapterDuration: 'بطاقة الانتقال بين المباريات (ث)',
      playlistEmptyHint: 'وضع مباراة واحدة. أضف مباراة أخرى لعرض عدة مباريات متتالية في فيديو واحد!',
      viralSuiteTitle: 'ميزات الفيديو الفيروسي والانتشار',
      viralHookToggle: 'مقدمة صادمة أول ثانيتين (Hook)',
      viralHookPlaceholder: 'مثال: HE SACRIFICED THE QUEEN ON MOVE 5!!',
      guessEloToggle: 'تحدي خمن التصنيف (Guess the Elo)',
      guessEloChoicesLabel: 'خيارات التصنيف المعروضة',
      ghostReplayToggle: 'إعادة الشبح لأفضل نقلة بعد البلندر',
      heartbeatMeterToggle: 'عداد نبضات القلب وتصاعد الإثارة BPM',
      attackHeatmapToggle: 'خريطة الأشعة السينية لهجوم الملك',
      viralTrapsTab: 'أفخاخ شطرنجية',
      customBgTitle: 'خلفية فيديو مخصصة',
      uploadCustomBg: 'تغيير الخلفية',
      uniqueMixBtn: 'خلطة يوتيوب فريدة بضغطة زر',
      uniqueMixDesc: 'يولّد تركيبة متكاملة ومختلفة في كل مرة (قالب، رقعة، قطع، إطار، خلفية، إضاءة، وموسيقى) لقبول القناة وتميّز فيديوهاتك.',
      youtubePackTitle: 'حزمة التميّز وقبول قنوات يوتيوب',
      boardFrameStyleLabel: 'إطار الرقعة',
      squareTextureLabel: 'خامة المربعات',
      ambientEffectLabel: 'مؤثرات الإضاءة والجو',
      introStyleLabel: 'تصميم بطاقة المقدمة',
      pieceMotionLabel: 'أسلوب حركة القطع',
      showMoveHistoryRibbon: 'شريط سجل النقلات المباشر',
      youtubeSubscribePrompt: 'شعار الاشتراك في الخاتمة (Subscribe)',
      youtubeSubscribeTextLabel: 'نص زر الاشتراك',
      youtubeSubscribePlaceholder: 'اشترك في القناة للمزيد من الشطرنج',
      thumbnailHeadlineLabel: 'عنوان الصورة المصغرة (اختياري)',
      thumbnailHeadlinePlaceholder: 'مثال: تضحية أسطورية لا تُصدق!!',
      youtubeSeoTitle: 'حزمة النشر ليوتيوب (العنوان، الوصف، الفصول والترجمة)',
      youtubeSeoAiBtn: 'توليد ذكي بـ Gemini',
      youtubeSeoQuickBtn: 'توليد فوري',
      youtubeSeoTitlesLabel: 'عناوين مقترحة جذابة (اضغط للنسخ أو التطبيق)',
      youtubeSeoDescLabel: 'الوصف وفصول التوقيت (Chapters)',
      youtubeSeoTagsLabel: 'الوسوم والكلمات المفتاحية (Tags)',
      copyText: 'نسخ',
      copiedText: 'تم النسخ',
      downloadSrtBtn: 'تنزيل ترجمة .SRT',
      downloadVttBtn: 'تنزيل .VTT',
      subtitlesHint: 'ملف ترجمة متزامن مع توقيت الفيديو بالمللي ثانية وفصول توقيت جاهزة للرفع على يوتيوب.',
      ghostMaxMovesLabel: 'أقصى عدد نقلات تخيلية',
      ghostStepSecLabel: 'مدة كل نقلة تخيلية (ث)',
      ghostAnchorLabel: 'نقطة انطلاق التفريع الافتراضية',
      anchorBefore: 'بديل قبل النقلة',
      anchorAfter: 'رد أو تفريع بعد النقلة',
      hypotheticalDirectorTitle: 'النقلات التخيلية والتفريعات (نقلة أو نقلتين أو تفريع)',
      hypotheticalModeAuto: 'تلقائي',
      hypotheticalModeOff: 'إيقاف',
      hypotheticalModeCustom: 'تخصيص كامل',
      hypotheticalMovesLabel: 'اكتب النقلات التخيلية (مثال: Nxf7+ Kxf7 Qf3+)',
      hypotheticalUseEngineBtn: 'جلب تفريع المحرك',
      burnInCaptionsTitle: 'ترجمة تفاعلية مدمجة داخل الفيديو',
      burnInCaptionsToggle: 'حرق الترجمة المتزامنة كلمة بكلمة في الفيديو',
      burnInStyleLabel: 'تصميم الترجمة',
      burnInPositionLabel: 'موقع الظهور',
      burnInSizeLabel: 'حجم الخط',
      burnInSourceLabel: 'مصدر النص',
      telemetryTitle: 'منحنى الأفضلية ومقياس نسبة الفوز',
      showLiveEvalGraph: 'عرض منحنى التقييم المباشر (Eval Graph)',
      showWinPercentMeter: 'عرض شريط احتمالية الفوز %',
      dynamicTempoTitle: 'سرعة ديناميكية ذكية (Dynamic Tempo)',
      dynamicTempoToggle: 'تسريع الافتتاحيات الهادئة وإبطاء اللقطات الحاسمة تلقائياً',
      tempoOpeningMultLabel: 'سرعة الافتتاح الهادئ',
      tempoCriticalMultLabel: 'تمديد اللقطات الحاسمة',
      endScreenTitle: 'شاشة نهاية يوتيوب مخصصة (End Screen)',
      endScreenToggle: 'إضافة شاشة نهاية (زر اشتراك + بطاقتي فيديو)',
      endScreenDurationLabel: 'مدة شاشة النهاية (ث)',
      endScreenLeftPlaceholder: 'عنوان البطاقة اليسرى (مثال: شاهد التالي)',
      endScreenRightPlaceholder: 'عنوان البطاقة اليمنى (مثال: أفضل مباراة)',
      voiceVolumeLabel: 'مستوى صوت المعلّق',
      micStudioTitle: 'استوديو الميكروفون ورفع صوتك البشري',
      introAudioLabel: 'صوت المقدمة',
      outroAudioLabel: 'صوت الخاتمة',
      recordMicBtn: 'تسجيل مايك',
      stopRecBtn: 'إيقاف التسجيل',
      uploadAudioBtn: 'رفع صوت',
    },
    analyze: {
      title: 'محلل الشطرنج — Stockfish 19',
      engineTitle: 'محرك Stockfish 19',
      engineRunning: 'المحرك يعمل',
      enginePaused: 'المحرك متوقف',
      depth: 'العمق',
      bestMove: 'أفضل نقلة',
      evalGraph: 'مخطط التقييم',
      moveHistory: 'سجل النقلات',
      blunders: 'أخطاء فادحة',
      mistakes: 'أخطاء',
      inaccuracies: 'عدم دقة',
      bestMoves: 'نقلات مثالية',
      choosePromotion: 'اختر قطعة الترقية',
      arrowsTitle: 'أسهم التحليل',
      arrowBest: 'الأفضل',
      arrowThreat: 'تهديد / خطأ',
      arrowAlt: 'بديل',
      arrowSequence: 'التفريع',
      arrowNumbers: 'الترقيم',
      comparePlayedVsBest: 'مقارنة الملعوب بالأفضل',
      exploreVariation: 'تجربة التفريع',
      returnToGame: 'العودة للمباراة',
      variationMode: 'استعراض تفريع المحرك',
      moveAnalysisTitle: 'تحليل وشرح النقلة',
      evalLabel: 'التقييم',
      tacticalIdea: 'الفكرة التكتيكية',
      bestContinuation: 'أفضل تكملة',
      alternativeContinuation: 'تفريع بديل',
      summaryReport: 'تقرير تحليل المباراة',
      accuracy: 'الدقة',
      bestMoveOfGame: 'أفضل نقلة في المباراة',
      biggestMistake: 'أكبر خطأ',
      mostCriticalMoment: 'أهم لحظة حاسمة',
      openingLabel: 'الافتتاح',
      resultLabel: 'النتيجة',
    },
    importCenter: {
      title: 'استيراد مباراة شطرنج',
      subtitle: 'حمّل من ملفات PGN أو النص المباشر أو وضعية FEN أو روابط Lichess / Chess.com أو قاعدة البيانات.',
      uploadFile: 'رفع ملف PGN',
      pastePgn: 'لصق PGN',
      pasteFen: 'وضعية FEN',
      importUrl: 'رابط المباراة',
      importProfile: 'حساب لاعب',
      database: 'قاعدة المباريات',
      dropHint: 'اسحب وأفلت ملف .pgn هنا أو انقر للاختيار',
      urlPlaceholder: 'https://lichess.org/abcdefgh أو https://www.chess.com/game/live/123456',
      profilePlaceholder: 'اسم المستخدم (مثل: Hikaru أو MagnusCarlsen)',
      fetchProfileBtn: 'جلب المباريات',
      pgnPlaceholder: '[Event "Championship"]\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...',
      fenPlaceholder: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      multiGameFound: 'تم العثور على عدة مباريات في الملف — اختر واحدة للتحميل:',
      validGameReady: 'المباراة صالحة وجاهزة',
    },
    libraries: {
      videosTitle: 'فيديوهاتي ومشاريعي',
      videosEmpty: 'ستظهر هنا فيديوهات MP4 المنتجة ومشاريع الاستوديو المحفوظة.',
      gamesTitle: 'مبارياتي المحفوظة',
      gamesEmpty: 'احفظ المباريات المستوردة أو المحللة هنا للوصول السريع.',
      searchPlaceholder: 'ابحث باسم اللاعب أو الافتتاح أو العنوان...',
      renamePrompt: 'اسم المشروع',
    },
    tools: {
      title: 'أدوات وحاسبات الشطرنج',
      fenBuilder: 'فاحص ومعدل FEN',
      pgnFormatter: 'منسق وفاحص PGN',
      videoEstimator: 'حاسبة مدة وحجم الفيديو',
      sideToMove: 'الدور للعب',
      whiteToMove: 'الأبيض',
      blackToMove: 'الأسود',
      clearBoard: 'إفراغ الرقعة',
      startingPos: 'الوضعية الابتدائية',
    },
    settings: {
      title: 'تفضيلات الاستوديو',
      language: 'لغة الواجهة',
      defaults: 'الإعدادات الافتراضية للتصدير والرقعة',
      engineConfig: 'إعدادات محرك Stockfish',
      encoderConfig: 'محرك ترميز فيديو MP4',
      storageTitle: 'التخزين المحلي للمشاريع',
      clearStorage: 'مسح المشاريع والمباريات المحلية',
      savedNotice: 'تم حفظ الإعدادات محلياً',
      channelDefaultsTitle: 'إعدادات هوية قناتك الافتراضية على يوتيوب',
      channelDefaultsHint: 'تُطبّق تلقائياً عند فتح أو استيراد أي مباراة جديدة في الاستوديو.',
    },
    bots: {
      title: 'حلبة البوتات — العب ضد الذكاء الاصطناعي',
      subtitle: 'تحدَّ 20 بوت بتصنيفات من 250 إلى 3100، شاهد معارك البوتات مع بعضها، أو العب من موقف وافتتاح من تصميمك.',
      humanVsBot: 'أنت ضد البوت',
      botVsBot: 'بوت ضد بوت',
      positionDesignerBtn: 'تصميم الموقف والافتتاح',
      chooseBot: 'اختر البوت',
      playAs: 'العب بـ',
      timeControl: 'الوقت',
      newMatch: 'مباراة جديدة',
      hint: 'تلميح',
      resign: 'استسلام',
      rematch: 'إعادة المواجهة',
      turnIntoVideo: 'حوّل المباراة إلى فيديو',
      startBattle: 'بدء المعركة',
      pauseBattle: 'إيقاف مؤقت',
      resumeBattle: 'استئناف',
      stepMove: 'نقلة واحدة',
      speed: 'السرعة',
      thinking: 'يفكّر...',
      showEval: 'شريط التقييم',
      hideEval: 'إخفاء التقييم',
      returnToLive: 'العودة للوضعية المباشرة',
      hvbEmptyHint: 'حرّك أي قطعة على الرقعة لبدء المباراة ضد البوت.',
      bvbEmptyHint: 'اضغط بدء المعركة لمشاهدة البوتين يلعبان تلقائياً ضد بعضهما.',
      designerTitle: 'تصميم موقف أو افتتاحية مخصصة',
      designerSubtitle: 'ابدأ من افتتاحيات عالمية، نهايات أدوار، أو رتب القطع بنفسك.',
      presetsTab: 'افتتاحيات وتحديات جاهزة',
      customDesignerTab: 'تصميم رقعة مخصصة',
      useCurrentLoadedGame: 'اللعب من موقف المباراة المحمّلة حالياً',
      customOpeningMovesLabel: 'أو اكتب نقلات الافتتاحية للبدء منها (اختياري)',
      applyAndPlay: 'تطبيق وبدء اللعب',
    },
  },
};
