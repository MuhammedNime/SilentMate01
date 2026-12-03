import { parsePgnOrFen } from '../services/chessService';
import type { ParsedGame, PlaylistGameItem } from '../types/chess';

export interface ViralTrapSpec {
  id: string;
  title: string;
  hookText: string;
  tagline: string;
  difficulty: 'Beginner' | 'Club' | 'Master';
  pliesCount: number;
  pgn: string;
}

export const VIRAL_TRAPS: ViralTrapSpec[] = [
  {
    id: 'legals_trap',
    title: "Legal's Mate (Sacrifice the Queen!)",
    hookText: 'HE GAVE AWAY HIS QUEEN ON MOVE 5!!',
    tagline: '7 Moves · Classic Queen Sacrifice Checkmate',
    difficulty: 'Club',
    pliesCount: 13,
    pgn: `[Event "Viral Chess Traps"]
[Site "Paris Cafe"]
[Date "1750.01.01"]
[Round "1"]
[White "Sire de Legal"]
[Black "Saint Brie"]
[WhiteElo "2150"]
[BlackElo "1800"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0`,
  },
  {
    id: 'stafford_gambit',
    title: 'Stafford Gambit — Oh No My Queen!',
    hookText: 'CALL AN AMBULANCE... BUT NOT FOR BLACK!',
    tagline: '8 Moves · Deadly King Hunt Checkmate',
    difficulty: 'Club',
    pliesCount: 16,
    pgn: `[Event "Viral Chess Traps"]
[Site "Online Blitz"]
[Date "2024.05.12"]
[Round "2"]
[White "Greedy White"]
[Black "Stafford Assassin"]
[WhiteElo "1650"]
[BlackElo "1980"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nc6 4. Nxc6 dxc6 5. d3 Bc5 6. Bg5 Nxe4 7. Bxd8 Bxf2+ 8. Ke2 Bg4# 0-1`,
  },
  {
    id: 'englund_gambit',
    title: 'Englund Gambit — Back-Rank Queen Snipe',
    hookText: '90% OF PLAYERS FALL FOR THIS TRAP!',
    tagline: '8 Moves · Tricky Queen Trap Mate',
    difficulty: 'Beginner',
    pliesCount: 16,
    pgn: `[Event "Viral Chess Traps"]
[Site "Online Bullet"]
[Date "2024.08.04"]
[Round "3"]
[White "London Player"]
[Black "Englund Trapper"]
[WhiteElo "1420"]
[BlackElo "1550"]
[Result "0-1"]

1. d4 e5 2. dxe5 Nc6 3. Nf3 Qe7 4. Bf4 Qb4+ 5. Bd2 Qxb2 6. Bc3 Bb4 7. Qd2 Bxc3 8. Qxc3 Qc1# 0-1`,
  },
  {
    id: 'blackburne_shilling',
    title: 'Blackburne Shilling Smothered Mate',
    hookText: 'THE DISRESPECTFUL KNIGHT CHECKMATE!!',
    tagline: '7 Moves · Pinned Bishop Smothered Mate',
    difficulty: 'Beginner',
    pliesCount: 14,
    pgn: `[Event "Viral Chess Traps"]
[Site "London Club"]
[Date "1898.03.10"]
[Round "4"]
[White "Amateur"]
[Black "J. Blackburne"]
[WhiteElo "1350"]
[BlackElo "2450"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1`,
  },
  {
    id: 'kieninger_trap',
    title: 'Kieninger Trap (6-Move Budapest Mate)',
    hookText: 'PINNED PAWN = INSTANT KNIGHT MATE!',
    tagline: '8 Moves · Smothered Knight Knock-Out',
    difficulty: 'Club',
    pliesCount: 16,
    pgn: `[Event "Viral Chess Traps"]
[Site "Vienna"]
[Date "1925.06.01"]
[Round "5"]
[White "D4 Grinder"]
[Black "Budapest Tactician"]
[WhiteElo "1750"]
[BlackElo "1890"]
[Result "0-1"]

1. d4 Nf6 2. c4 e5 3. dxe5 Ng4 4. Bf4 Nc6 5. Nf3 Bb4+ 6. Nbd2 Qe7 7. a3 Ngxe5 8. axb4 Nd3# 0-1`,
  },
  {
    id: 'caro_smothered',
    title: 'Caro-Kann 6-Move Smothered Trap',
    hookText: 'CHECKMATE IN 6 MOVES?! WATCH THIS!',
    tagline: '6 Moves · Ultra-Fast Queen Pin Checkmate',
    difficulty: 'Beginner',
    pliesCount: 11,
    pgn: `[Event "Viral Chess Traps"]
[Site "Arena Blitz"]
[Date "2024.09.18"]
[Round "6"]
[White "Caro Crusher"]
[Black "Unprepared"]
[WhiteElo "1900"]
[BlackElo "1520"]
[Result "1-0"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Qe2 Ngf6 6. Nd6# 1-0`,
  },
  {
    id: 'halosar_trap',
    title: 'Halosar Trap (Blackmar-Diemer Shock)',
    hookText: 'THE KNIGHT LANDS ON C7 WITH CHECKMATE!',
    tagline: '9 Moves · Unbelievable Fork Turns Mate',
    difficulty: 'Master',
    pliesCount: 17,
    pgn: `[Event "Viral Chess Traps"]
[Site "Tournament Blitz"]
[Date "1986.11.02"]
[Round "7"]
[White "H. Halosar"]
[Black "Defender"]
[WhiteElo "2180"]
[BlackElo "1940"]
[Result "1-0"]

1. d4 d5 2. e4 dxe4 3. Nc3 Nf6 4. f3 exf3 5. Qxf3 Qxd4 6. Be3 Qb4 7. O-O-O Bg4 8. Nb5 Bxf3 9. Nxc7# 1-0`,
  },
  {
    id: 'fishing_pole',
    title: 'Fishing Pole Trap (Ruy Lopez Slaughter)',
    hookText: 'NEVER TAKE THAT KNIGHT ON G4!!',
    tagline: '9 Moves · Open H-File King Demolition',
    difficulty: 'Club',
    pliesCount: 18,
    pgn: `[Event "Viral Chess Traps"]
[Site "Online Rapid"]
[Date "2024.07.14"]
[Round "8"]
[White "Spanish Victim"]
[Black "Fishing Pole Master"]
[WhiteElo "1620"]
[BlackElo "1790"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 4. O-O Ng4 5. h3 h5 6. hxg4 hxg4 7. Ne1 Qh4 8. f4 g3 9. Rf3 Qh1# 0-1`,
  },
  {
    id: 'lasker_underpromotion',
    title: 'Lasker Trap (Underpromotion to Knight!)',
    hookText: 'PROMOTING TO A KNIGHT ON MOVE 7?!',
    tagline: '8 Moves · Legendary Underpromotion Check',
    difficulty: 'Master',
    pliesCount: 16,
    pgn: `[Event "Viral Chess Traps"]
[Site "Albin Study"]
[Date "1899.04.22"]
[Round "9"]
[White "Queen Pawn Player"]
[Black "Emanuel Lasker"]
[WhiteElo "2100"]
[BlackElo "2720"]
[Result "0-1"]

1. d4 d5 2. c4 e5 3. dxe5 d4 4. e3 Bb4+ 5. Bd2 dxe3 6. Bxb4 exf2+ 7. Ke2 fxg1=N+ 8. Ke1 Qh4+ 0-1`,
  },
  {
    id: 'fried_liver',
    title: 'Fried Liver Attack — King Hunt',
    hookText: 'SACRIFICING THE KNIGHT ON F7!!',
    tagline: '8 Moves · King Dragged Into Center',
    difficulty: 'Club',
    pliesCount: 15,
    pgn: `[Event "Viral Chess Traps"]
[Site "Italian Showcase"]
[Date "2024.10.01"]
[Round "10"]
[White "Fried Liver Attacker"]
[Black "King Hunter Target"]
[WhiteElo "1850"]
[BlackElo "1740"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 1-0`,
  },
];

export function buildPlaylistFromTraps(trapIds: string[]): {
  primaryGame: ParsedGame;
  items: PlaylistGameItem[];
  hookText: string;
} {
  const chosen = VIRAL_TRAPS.filter((tr) => trapIds.includes(tr.id));
  const list = chosen.length > 0 ? chosen : VIRAL_TRAPS.slice(0, 3);
  const items: PlaylistGameItem[] = [];

  for (const tr of list) {
    const res = parsePgnOrFen(tr.pgn);
    if (res.game) {
      items.push({
        id: `${tr.id}_${Date.now()}_${items.length}`,
        title: tr.title,
        game: { ...res.game, title: tr.title },
        chapterNote: tr.tagline,
      });
    }
  }

  return {
    primaryGame: items[0].game,
    items,
    hookText: list[0].hookText,
  };
}
