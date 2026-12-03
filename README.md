# ZIGRAX — Autonomous Chess Video Creation Studio

ZIGRAX is a full-stack chess video production and analysis studio built with React 19, TypeScript, Tailwind CSS v4, Express, `chess.js`, Stockfish 19 WASM, Web Audio API, WebCodecs (`mp4-muxer`), and FFmpeg (`libx264` + `aac`).

## Key Features
- **Autonomous Chess Video Studio**: Import any PGN/FEN/URL, choose from 10 original video templates (`Cinematic Chess`, `Professional Tournament`, `Grandmaster Analysis`, `Minimal Chess`, `YouTube Chess Video`, `YouTube Shorts`, `Instagram Reels`, `TikTok Chess`, `Dramatic Checkmate`, `Chess Highlights`), customize visuals/audio/pacing, preview live, and export playable `.mp4` videos (`720p`/`1080p`, `16:9`/`9:16`/`1:1`, `30`/`60 fps`).
- **Dual MP4 Encoding Pipeline**: Uses browser WebCodecs (`VideoEncoder` H.264 + `AudioEncoder` AAC + `mp4-muxer`) with automatic server-side FFmpeg (`/usr/bin/ffmpeg`) fallback via `/api/video/session/*`.
- **Genuine Stockfish 19 Engine**: Runs Stockfish 19 WASM (`public/stockfish/stockfish-19-lite-single.js`) in a dedicated Web Worker for real-time MultiPV position analysis, best move arrows, full-game centipawn loss calculation, and blunder/mistake/inaccuracy detection.
- **Interactive Chessboard**: Drag-and-drop and tap-to-move with legal move indicators, castling, en passant, pawn promotion dialog, undo/redo, board orientation flip, 6 board themes, and 4 vector piece designs.
- **Bilingual English & Arabic (RTL)**: Full Arabic translation and automatic `dir="rtl"` layout switching.
- **Local Persistence**: Video projects (including MP4 blobs and thumbnails), saved PGN games, and preferences are persisted locally in IndexedDB.

## Setup & Development
```bash
npm install
npm run dev
```
The Express + Vite server runs on `http://localhost:3000`.

## Build & Production Deployment
```bash
npm run lint
npm run build
NODE_ENV=production npm start
```
Ensure `/usr/bin/ffmpeg` is available on the host for server-side FFmpeg fallback encoding.
