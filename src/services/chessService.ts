import { Chess } from 'chess.js';
import type { GameHeaders, GameMove, ParsedGame } from '../types/chess';

const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface OpeningEntry {
  eco: string;
  name: string;
  moves: string[];
}

const OPENING_BOOK: OpeningEntry[] = [
  { eco: 'B90', name: 'Sicilian Defense: Najdorf Variation', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },
  { eco: 'B20', name: 'Sicilian Defense', moves: ['e4', 'c5'] },
  { eco: 'C65', name: 'Ruy Lopez: Berlin Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'] },
  { eco: 'C60', name: 'Ruy Lopez (Spanish Opening)', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'C52', name: 'Evans Gambit', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4'] },
  { eco: 'C55', name: 'Italian Game: Two Knights Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] },
  { eco: 'C50', name: 'Italian Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { eco: 'C41', name: 'Philidor Defense', moves: ['e4', 'e5', 'Nf3', 'd6'] },
  { eco: 'C30', name: "King's Gambit", moves: ['e4', 'e5', 'f4'] },
  { eco: 'C00', name: 'French Defense', moves: ['e4', 'e6'] },
  { eco: 'B12', name: 'Caro-Kann Defense', moves: ['e4', 'c6'] },
  { eco: 'B07', name: 'Pirc Defense', moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3'] },
  { eco: 'D97', name: 'Grunfeld Defense', moves: ['Nf3', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'd4', 'O-O'] },
  { eco: 'D30', name: "Queen's Gambit Declined", moves: ['d4', 'd5', 'c4', 'e6'] },
  { eco: 'D20', name: "Queen's Gambit Accepted", moves: ['d4', 'd5', 'c4', 'dxc4'] },
  { eco: 'D06', name: "Queen's Gambit", moves: ['d4', 'd5', 'c4'] },
  { eco: 'D02', name: 'London System', moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'] },
  { eco: 'E60', name: "King's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'g6'] },
  { eco: 'E18', name: "Queen's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'] },
  { eco: 'E20', name: 'Nimzo-Indian Defense', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { eco: 'A10', name: 'English Opening', moves: ['c4'] },
  { eco: 'A04', name: 'Reti Opening', moves: ['Nf3'] },
  { eco: 'C40', name: "King's Pawn Opening", moves: ['e4', 'e5'] },
  { eco: 'D00', name: "Queen's Pawn Game", moves: ['d4', 'd5'] },
];

export function detectOpening(movesSan: string[]): { eco: string; name: string } {
  let best: OpeningEntry | null = null;
  for (const entry of OPENING_BOOK) {
    if (entry.moves.length <= movesSan.length) {
      let match = true;
      for (let i = 0; i < entry.moves.length; i++) {
        if (entry.moves[i] !== movesSan[i]) {
          match = false;
          break;
        }
      }
      if (match && (!best || entry.moves.length > best.moves.length)) {
        best = entry;
      }
    }
  }
  return best ? { eco: best.eco, name: best.name } : { eco: 'A00', name: 'Custom / Irregular Opening' };
}

export function splitMultiplePgns(pgnText: string): string[] {
  const normalized = pgnText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  // Split when a [Event tag starts after a blank line or game result
  const chunks = normalized.split(/\n(?=\[Event\s+")/g).map((c) => c.trim()).filter(Boolean);
  return chunks.length > 0 ? chunks : [normalized];
}

export function isValidFen(fen: string): { valid: boolean; error?: string } {
  try {
    new Chess(fen.trim());
    return { valid: true };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid FEN string' };
  }
}

export function parsePgnOrFen(input: string): { game?: ParsedGame; error?: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { error: 'Please enter a PGN or FEN position.' };
  }

  // Check if input looks like a FEN string (no move numbers / brackets, 4-6 space-separated parts with slashes)
  const firstLine = trimmed.split('\n')[0].trim();
  const looksLikeFen =
    !trimmed.startsWith('[') &&
    firstLine.includes('/') &&
    firstLine.split(/\s+/).length >= 4 &&
    firstLine.split('/').length === 8;

  if (looksLikeFen) {
    try {
      const chess = new Chess(trimmed);
      const headers: GameHeaders = {
        Event: 'Custom FEN Position',
        Site: 'SilentMate Studio',
        Date: new Date().toISOString().slice(0, 10),
        Round: '-',
        White: 'White',
        Black: 'Black',
        WhiteElo: '-',
        BlackElo: '-',
        Result: '*',
        FEN: chess.fen(),
      };
      return {
        game: {
          id: `game_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title: 'FEN Position Study',
          headers,
          initialFen: chess.fen(),
          moves: [],
          pgn: chess.pgn(),
          openingName: 'Custom Position',
          eco: 'FEN',
          totalPlies: 0,
          result: '*',
        },
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Invalid FEN position.' };
    }
  }

  // Parse as PGN
  try {
    const loader = new Chess();
    loader.loadPgn(trimmed, { strict: false });

    const rawHeaders = loader.getHeaders();
    const initialFen = rawHeaders.FEN || STANDARD_START_FEN;
    const headers: GameHeaders = {
      Event: rawHeaders.Event || 'Chess Game',
      Site: rawHeaders.Site || 'SilentMate Studio',
      Date: rawHeaders.Date || new Date().toISOString().slice(0, 10),
      Round: rawHeaders.Round || '-',
      White: rawHeaders.White || 'White',
      Black: rawHeaders.Black || 'Black',
      WhiteElo: rawHeaders.WhiteElo || '—',
      BlackElo: rawHeaders.BlackElo || '—',
      Result: rawHeaders.Result || '*',
      ECO: rawHeaders.ECO,
      Opening: rawHeaders.Opening,
      FEN: rawHeaders.FEN,
    };

    const rawComments = typeof loader.getComments === 'function' ? loader.getComments() : [];
    const clockByFen = new Map<string, string>();
    for (const c of rawComments) {
      const m = c.comment?.match(/\[%clk\s+([^\]]+)\]/);
      if (m?.[1]) {
        // Normalize e.g. 0:09:42 -> 9:42, keep hours if >= 1h
        const rawClk = m[1].trim().replace(/\.\d+$/, '');
        const normalized = rawClk.startsWith('0:') ? rawClk.slice(2) : rawClk;
        clockByFen.set(c.fen, normalized);
      }
    }

    const verboseHistory = loader.history({ verbose: true });
    const replay = new Chess(initialFen);
    const moves: GameMove[] = [];
    const sanList: string[] = [];

    for (let i = 0; i < verboseHistory.length; i++) {
      const h = verboseHistory[i];
      const beforeFen = replay.fen();
      const moved = replay.move({
        from: h.from,
        to: h.to,
        promotion: h.promotion,
      });
      const afterFen = replay.fen();
      sanList.push(moved.san);

      moves.push({
        ply: i + 1,
        moveNumber: Math.floor(i / 2) + 1,
        color: moved.color,
        san: moved.san,
        uci: `${moved.from}${moved.to}${moved.promotion || ''}`,
        from: moved.from,
        to: moved.to,
        piece: moved.piece,
        captured: moved.captured as GameMove['captured'],
        promotion: moved.promotion as GameMove['promotion'],
        flags: moved.flags,
        beforeFen,
        afterFen,
        isCheck: replay.inCheck(),
        isCheckmate: replay.isCheckmate(),
        isStalemate: replay.isStalemate(),
        isDraw: replay.isDraw(),
        isCastleKingside: moved.flags.includes('k'),
        isCastleQueenside: moved.flags.includes('q'),
        isEnPassant: moved.flags.includes('e'),
        clockText: clockByFen.get(afterFen),
      });
    }

    const detected = detectOpening(sanList);
    const title = `${headers.White} vs ${headers.Black}`;
    const result =
      moves.length > 0 && moves[moves.length - 1].isCheckmate
        ? moves[moves.length - 1].color === 'w'
          ? '1-0'
          : '0-1'
        : headers.Result;

    return {
      game: {
        id: `game_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title,
        headers: { ...headers, Result: result },
        initialFen,
        moves,
        pgn: loader.pgn(),
        openingName: headers.Opening || detected.name,
        eco: headers.ECO || detected.eco,
        totalPlies: moves.length,
        result,
      },
    };
  } catch (err) {
    return {
      error:
        err instanceof Error
          ? `Invalid PGN: ${err.message}`
          : 'Could not parse PGN. Please verify move notation.',
    };
  }
}

export function buildParsedGameFromMoves(
  movesVerbose: Array<{ from: string; to: string; promotion?: string }>,
  initialFen = STANDARD_START_FEN,
  headersPartial?: Partial<GameHeaders>
): ParsedGame {
  const replay = new Chess(initialFen);
  const moves: GameMove[] = [];
  const sanList: string[] = [];

  for (let i = 0; i < movesVerbose.length; i++) {
    const m = movesVerbose[i];
    const beforeFen = replay.fen();
    const moved = replay.move(m);
    const afterFen = replay.fen();
    sanList.push(moved.san);
    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: moved.color,
      san: moved.san,
      uci: `${moved.from}${moved.to}${moved.promotion || ''}`,
      from: moved.from,
      to: moved.to,
      piece: moved.piece,
      captured: moved.captured as GameMove['captured'],
      promotion: moved.promotion as GameMove['promotion'],
      flags: moved.flags,
      beforeFen,
      afterFen,
      isCheck: replay.inCheck(),
      isCheckmate: replay.isCheckmate(),
      isStalemate: replay.isStalemate(),
      isDraw: replay.isDraw(),
      isCastleKingside: moved.flags.includes('k'),
      isCastleQueenside: moved.flags.includes('q'),
      isEnPassant: moved.flags.includes('e'),
    });
  }

  let result = headersPartial?.Result || '*';
  if (replay.isCheckmate()) {
    result = replay.turn() === 'b' ? '1-0' : '0-1';
  } else if (replay.isDraw() || replay.isStalemate()) {
    result = '1/2-1/2';
  }

  const detected = detectOpening(sanList);
  const openingName = headersPartial?.Opening || detected.name;
  const ecoCode = headersPartial?.ECO || detected.eco;
  const headers: GameHeaders = {
    Event: headersPartial?.Event || 'Interactive Board Game',
    Site: headersPartial?.Site || 'SilentMate Studio',
    Date: headersPartial?.Date || new Date().toISOString().slice(0, 10),
    Round: headersPartial?.Round || '-',
    White: headersPartial?.White || 'White',
    Black: headersPartial?.Black || 'Black',
    WhiteElo: headersPartial?.WhiteElo || '—',
    BlackElo: headersPartial?.BlackElo || '—',
    Result: result,
    ECO: ecoCode,
    Opening: openingName,
    ...(initialFen !== STANDARD_START_FEN ? { FEN: initialFen } : {}),
  };

  replay.setHeader('Event', headers.Event);
  replay.setHeader('Site', headers.Site);
  replay.setHeader('Date', headers.Date);
  replay.setHeader('White', headers.White);
  replay.setHeader('Black', headers.Black);
  if (headers.WhiteElo && headers.WhiteElo !== '—') replay.setHeader('WhiteElo', headers.WhiteElo);
  if (headers.BlackElo && headers.BlackElo !== '—') replay.setHeader('BlackElo', headers.BlackElo);
  replay.setHeader('ECO', ecoCode);
  replay.setHeader('Opening', openingName);
  replay.setHeader('Result', headers.Result);

  return {
    id: `game_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: `${headers.White} vs ${headers.Black}`,
    headers,
    initialFen,
    moves,
    pgn: replay.pgn(),
    openingName,
    eco: ecoCode,
    totalPlies: moves.length,
    result,
  };
}

export function formatEval(cp?: number, mate?: number): string {
  if (mate !== undefined) {
    return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (cp === undefined) return '0.0';
  const val = cp / 100;
  return val >= 0 ? `+${val.toFixed(1)}` : val.toFixed(1);
}

/**
 * Returns White's winning probability [0, 100] from centipawn/mate evaluation.
 */
export function evalToWhitePercent(cp?: number, mate?: number): number {
  if (mate !== undefined) {
    return mate > 0 ? 99 : 1;
  }
  if (cp === undefined) return 50;
  // Standard Lichess logistic curve: 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
  const clamped = Math.max(-2000, Math.min(2000, cp));
  const win = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
  return Math.max(2, Math.min(98, win));
}

export type MaterialSymbol = 'q' | 'r' | 'b' | 'n' | 'p';

const STARTING_COUNTS: Record<MaterialSymbol, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const PIECE_VALUES: Record<MaterialSymbol, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

export function computeCapturedAndMaterial(fen: string): {
  capturedByWhite: MaterialSymbol[];
  capturedByBlack: MaterialSymbol[];
  whiteAdv: number;
  blackAdv: number;
} {
  const whiteBoard: Record<MaterialSymbol, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const blackBoard: Record<MaterialSymbol, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const boardPart = (fen || '').split(' ')[0] || '';
  for (const ch of boardPart) {
    const low = ch.toLowerCase();
    if (low === 'q' || low === 'r' || low === 'b' || low === 'n' || low === 'p') {
      if (ch === ch.toUpperCase()) whiteBoard[low] += 1;
      else blackBoard[low] += 1;
    }
  }

  const order: MaterialSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: MaterialSymbol[] = [];
  const capturedByBlack: MaterialSymbol[] = [];
  let whiteMat = 0;
  let blackMat = 0;

  for (const sym of order) {
    whiteMat += whiteBoard[sym] * PIECE_VALUES[sym];
    blackMat += blackBoard[sym] * PIECE_VALUES[sym];
    const missingBlack = Math.max(0, STARTING_COUNTS[sym] - blackBoard[sym]);
    const missingWhite = Math.max(0, STARTING_COUNTS[sym] - whiteBoard[sym]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(sym);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(sym);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdv: Math.max(0, whiteMat - blackMat),
    blackAdv: Math.max(0, blackMat - whiteMat),
  };
}

