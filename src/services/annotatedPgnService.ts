import { saveAndShareBlob } from './androidNativeService';
import type {
  ArrowColor,
  GameMove,
  Language,
  MoveClassification,
  ParsedGame,
  VideoMoveAnnotation,
} from '../types/chess';

export interface AnnotatedPgnOptions {
  lang?: Language;
  annotations?: Record<number, VideoMoveAnnotation>;
  includeEval?: boolean;
  includeArrows?: boolean;
  includeComments?: boolean;
  includeVariations?: boolean;
}

function classificationToNag(cls?: MoveClassification, isNovelty?: boolean): string {
  const nags: string[] = [];
  if (isNovelty) nags.push('$146');
  switch (cls) {
    case 'brilliant':
      nags.push('$3');
      break;
    case 'great':
    case 'strong_tactical':
      nags.push('$1');
      break;
    case 'inaccuracy':
      nags.push('$6');
      break;
    case 'mistake':
      nags.push('$2');
      break;
    case 'blunder':
    case 'missed_win':
      nags.push('$4');
      break;
    case 'only_move':
      nags.push('$7');
      break;
    default:
      break;
  }
  return nags.join(' ');
}

function arrowColorCode(color: ArrowColor): 'G' | 'R' | 'Y' | 'B' {
  switch (color) {
    case 'green':
      return 'G';
    case 'red':
    case 'orange':
      return 'R';
    case 'yellow':
      return 'Y';
    case 'blue':
    case 'cyan':
      return 'B';
    default:
      return 'G';
  }
}

function formatPgnEvalTag(move: GameMove): string | null {
  if (move.evalMate !== undefined) {
    return `[%eval #${move.evalMate}]`;
  }
  if (move.evalCp !== undefined) {
    return `[%eval ${(move.evalCp / 100).toFixed(2)}]`;
  }
  return null;
}

function sanitizeCommentText(raw: string): string {
  return raw.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

export function buildAnnotatedPgn(
  game: ParsedGame,
  options: AnnotatedPgnOptions = {}
): string {
  const lang = options.lang ?? 'en';
  const includeEval = options.includeEval !== false;
  const includeArrows = options.includeArrows !== false;
  const includeComments = options.includeComments !== false;
  const includeVariations = options.includeVariations !== false;
  const annotations = options.annotations || {};

  const h = game.headers;
  const headerLines: string[] = [
    `[Event "${(h.Event || 'SilentMate Study').replace(/"/g, "'")}"]`,
    `[Site "${(h.Site || 'SilentMate Studio').replace(/"/g, "'")}"]`,
    `[Date "${h.Date || '????.??.??'}"]`,
    `[Round "${h.Round || '?'}"]`,
    `[White "${(h.White || 'White').replace(/"/g, "'")}"]`,
    `[Black "${(h.Black || 'Black').replace(/"/g, "'")}"]`,
    `[Result "${game.result || h.Result || '*'}"]`,
  ];

  if (h.WhiteElo) headerLines.push(`[WhiteElo "${h.WhiteElo}"]`);
  if (h.BlackElo) headerLines.push(`[BlackElo "${h.BlackElo}"]`);
  if (game.eco || h.ECO) headerLines.push(`[ECO "${game.eco || h.ECO}"]`);
  if (game.openingName || h.Opening) {
    headerLines.push(`[Opening "${(game.openingName || h.Opening || '').replace(/"/g, "'")}"]`);
  }
  const standardStart = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  if (game.initialFen && game.initialFen !== standardStart) {
    headerLines.push('[SetUp "1"]');
    headerLines.push(`[FEN "${game.initialFen}"]`);
  }
  headerLines.push('[Annotator "SilentMate Studio (Stockfish 19)"]');

  const tokens: string[] = [];
  let forceMoveNumberPrefix = false;

  for (let i = 0; i < game.moves.length; i++) {
    const move = game.moves[i];
    const ann = annotations[move.ply];
    const isNovelty = game.noveltyPly === move.ply;

    if (move.color === 'w') {
      tokens.push(`${move.moveNumber}.`);
    } else if (i === 0 || forceMoveNumberPrefix) {
      tokens.push(`${move.moveNumber}...`);
    }
    forceMoveNumberPrefix = false;

    const nag = classificationToNag(move.classification, isNovelty);
    tokens.push(nag ? `${move.san} ${nag}` : move.san);

    const commentParts: string[] = [];

    if (includeEval) {
      const evalTag = formatPgnEvalTag(move);
      if (evalTag) commentParts.push(evalTag);
    }

    if (move.clockText) {
      commentParts.push(`[%clk ${move.clockText}]`);
    }

    if (includeArrows) {
      const calItems = new Set<string>();
      const cslItems = new Set<string>();

      if (move.analysis?.bestMoveUci && move.analysis.bestMoveUci.length >= 4 && move.analysis.bestMoveUci !== move.uci) {
        calItems.add(`G${move.analysis.bestMoveUci.slice(0, 4)}`);
      }
      if (move.analysis?.opponentReplyUci?.[0] && move.analysis.opponentReplyUci[0].length >= 4) {
        calItems.add(`R${move.analysis.opponentReplyUci[0].slice(0, 4)}`);
      }
      if (ann?.arrows) {
        for (const arr of ann.arrows) {
          calItems.add(`${arrowColorCode(arr.color)}${arr.from}${arr.to}`);
        }
      }
      if (ann?.highlights) {
        for (const hl of ann.highlights) {
          const code = hl.color === 'red' ? 'R' : hl.color === 'green' ? 'G' : hl.color === 'blue' || hl.color === 'cyan' ? 'B' : 'Y';
          cslItems.add(`${code}${hl.square}`);
        }
      }
      if (move.isCheckmate) {
        cslItems.add(`R${move.to}`);
      } else if (isNovelty) {
        cslItems.add(`Y${move.to}`);
      }

      if (calItems.size > 0) {
        commentParts.push(`[%cal ${Array.from(calItems).join(',')}]`);
      }
      if (cslItems.size > 0) {
        commentParts.push(`[%csl ${Array.from(cslItems).join(',')}]`);
      }
    }

    if (includeComments) {
      const customCaption = ann?.caption ? sanitizeCommentText(ann.caption) : '';
      const rawExpl =
        lang === 'ar' ? move.analysis?.explanationAr : move.analysis?.explanationEn;
      const explText = rawExpl ? sanitizeCommentText(rawExpl) : '';
      const noveltyPrefix = isNovelty
        ? lang === 'ar'
          ? '[نقلة نظرية جديدة!] '
          : '[Opening Novelty!] '
        : '';

      if (customCaption) {
        commentParts.push(`${noveltyPrefix}${customCaption}`);
      } else if (explText) {
        commentParts.push(`${noveltyPrefix}${explText}`);
      } else if (noveltyPrefix) {
        commentParts.push(noveltyPrefix.trim());
      }
    }

    if (commentParts.length > 0) {
      tokens.push(`{ ${commentParts.join(' ')} }`);
      if (move.color === 'w') forceMoveNumberPrefix = true;
    }

    if (
      includeVariations &&
      (move.classification === 'blunder' ||
        move.classification === 'mistake' ||
        move.classification === 'missed_win') &&
      move.analysis?.bestContinuationSan &&
      move.analysis.bestContinuationSan.length > 0
    ) {
      const varTokens: string[] = [];
      let vMoveNum = move.moveNumber;
      let vColor = move.color;
      for (let k = 0; k < Math.min(5, move.analysis.bestContinuationSan.length); k++) {
        const san = move.analysis.bestContinuationSan[k];
        if (vColor === 'w') {
          varTokens.push(`${vMoveNum}. ${san}`);
          vColor = 'b';
        } else {
          if (k === 0) varTokens.push(`${vMoveNum}... ${san}`);
          else varTokens.push(san);
          vColor = 'w';
          vMoveNum++;
        }
      }
      if (varTokens.length > 0) {
        tokens.push(`( ${varTokens.join(' ')} )`);
        if (move.color === 'w') forceMoveNumberPrefix = true;
      }
    }
  }

  // Format move text cleanly with ~80 char line wrapping
  const lines: string[] = [];
  let currentLine = '';
  for (const tok of tokens) {
    if (!currentLine) {
      currentLine = tok;
    } else if (currentLine.length + 1 + tok.length <= 84) {
      currentLine += ` ${tok}`;
    } else {
      lines.push(currentLine);
      currentLine = tok;
    }
  }
  const resultTok = game.result || h.Result || '*';
  if (currentLine) {
    lines.push(`${currentLine} ${resultTok}`);
  } else {
    lines.push(resultTok);
  }

  return `${headerLines.join('\n')}\n\n${lines.join('\n')}\n`;
}

export async function downloadAnnotatedPgn(
  game: ParsedGame,
  options: AnnotatedPgnOptions = {}
): Promise<void> {
  const pgnContent = buildAnnotatedPgn(game, options);
  const blob = new Blob([pgnContent], { type: 'application/x-chess-pgn;charset=utf-8' });
  const safeBase = (game.title || 'silentmate_annotated')
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
    .slice(0, 64);
  await saveAndShareBlob({
    blob,
    filename: `${safeBase}_annotated.pgn`,
    mimeType: 'application/x-chess-pgn',
    title: `${game.title} (Annotated PGN)`,
    shareImmediately: false,
  });
}
