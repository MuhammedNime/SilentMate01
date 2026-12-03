import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { BOARD_THEMES } from '../data/themesAndTemplates';
import { triggerHaptic } from '../services/androidNativeService';
import type { ArrowColor, BoardArrow, BoardThemeId, PieceThemeId } from '../types/chess';
import { PieceSvg } from './PieceSvg';

const ARROW_PALETTE: Record<ArrowColor, string> = {
  green: 'rgba(34, 197, 94, 0.90)',
  red: 'rgba(239, 68, 68, 0.90)',
  yellow: 'rgba(234, 179, 8, 0.90)',
  blue: 'rgba(59, 130, 246, 0.90)',
  cyan: 'rgba(6, 182, 212, 0.92)',
  orange: 'rgba(249, 115, 22, 0.90)',
};

interface InteractiveChessboardProps {
  fen: string;
  boardTheme: BoardThemeId;
  pieceTheme: PieceThemeId;
  flipped?: boolean;
  interactive?: boolean;
  lastMove?: { from: string; to: string } | null;
  bestMoveUci?: string;
  arrows?: BoardArrow[];
  showArrowLabels?: boolean;
  showCoordinates?: boolean;
  onMove?: (move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => void;
  promotionTitle?: string;
}

interface DragState {
  from: string;
  piece: { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' };
  x: number;
  y: number;
  startX: number;
  startY: number;
  active: boolean;
}

function squareToPercent(sq: string, flipped: boolean): { cx: number; cy: number } {
  const file = sq.charCodeAt(0) - 97;
  const rank = 8 - parseInt(sq[1], 10);
  const col = flipped ? 7 - file : file;
  const row = flipped ? 7 - rank : rank;
  return { cx: col * 12.5 + 6.25, cy: row * 12.5 + 6.25 };
}

export const InteractiveChessboard: React.FC<InteractiveChessboardProps> = ({
  fen,
  boardTheme,
  pieceTheme,
  flipped = false,
  interactive = true,
  lastMove = null,
  bestMoveUci,
  arrows,
  showArrowLabels = true,
  showCoordinates = true,
  onMove,
  promotionTitle = 'Choose Promotion Piece',
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
    color: 'w' | 'b';
  } | null>(null);

  const theme = BOARD_THEMES[boardTheme] || BOARD_THEMES.obsidian_gold;

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Clear selection when position changes
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!interactive || !selectedSquare) return new Map<string, boolean>();
    const moves = chess.moves({ square: selectedSquare as Square, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, interactive, selectedSquare]);

  const checkedKingSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const b = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = b[r][c];
        if (cell && cell.type === 'k' && cell.color === turn) {
          return `${String.fromCharCode(97 + c)}${8 - r}`;
        }
      }
    }
    return null;
  }, [chess]);

  const attemptMove = (from: string, to: string) => {
    if (!interactive || !onMove) return false;
    const legal = chess.moves({ square: from as Square, verbose: true });
    const matching = legal.filter((m) => m.to === to);
    if (matching.length === 0) return false;

    const needsPromotion = matching.some((m) => Boolean(m.promotion));
    if (needsPromotion) {
      triggerHaptic('tap').catch(() => {});
      setPendingPromotion({ from, to, color: chess.turn() });
      return true;
    }

    const played = matching[0];
    triggerHaptic(played?.san.includes('+') || played?.san.includes('#') ? 'check' : played?.captured ? 'capture' : 'move').catch(() => {});
    onMove({ from, to });
    setSelectedSquare(null);
    return true;
  };

  const getSquareFromClientPoint = (clientX: number, clientY: number): string | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }
    const col = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
    const row = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
    const fileIdx = flipped ? 7 - col : col;
    const rankNum = flipped ? row + 1 : 8 - row;
    return `${String.fromCharCode(97 + fileIdx)}${rankNum}`;
  };

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const movedEnough = dragState.active || Math.hypot(dx, dy) > 5;
      setDragState((prev) =>
        prev ? { ...prev, x: e.clientX, y: e.clientY, active: movedEnough } : null
      );
    };

    const handlePointerUp = (e: PointerEvent) => {
      const targetSq = getSquareFromClientPoint(e.clientX, e.clientY);
      if (dragState.active && targetSq && targetSq !== dragState.from) {
        attemptMove(dragState.from, targetSq);
      }
      setDragState(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  });

  const handleSquareClick = (sq: string) => {
    if (!interactive) return;
    if (selectedSquare && selectedSquare !== sq) {
      if (attemptMove(selectedSquare, sq)) {
        return;
      }
    }
    const piece = chess.get(sq as Square);
    if (piece && piece.color === chess.turn()) {
      setSelectedSquare(selectedSquare === sq ? null : sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const boardMatrix = chess.board();
  const rows = Array.from({ length: 8 }, (_, i) => (flipped ? 7 - i : i));
  const cols = Array.from({ length: 8 }, (_, i) => (flipped ? 7 - i : i));

  const computedArrows = useMemo(() => {
    const rawList: BoardArrow[] = arrows && arrows.length > 0
      ? arrows
      : bestMoveUci && bestMoveUci.length >= 4
      ? [{ from: bestMoveUci.slice(0, 2), to: bestMoveUci.slice(2, 4), color: 'green' }]
      : [];

    // Offset duplicate from->to segments slightly so overlapping arrows stay distinct
    const pairCounts = new Map<string, number>();
    return rawList
      .filter((a) => /^[a-h][1-8]$/.test(a.from) && /^[a-h][1-8]$/.test(a.to) && a.from !== a.to)
      .map((arrow) => {
        const key = `${arrow.from}-${arrow.to}`;
        const seen = pairCounts.get(key) || 0;
        pairCounts.set(key, seen + 1);

        const p1 = squareToPercent(arrow.from, flipped);
        const p2 = squareToPercent(arrow.to, flipped);
        const dx = p2.cx - p1.cx;
        const dy = p2.cy - p1.cy;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        // Perpendicular offset for duplicate paths
        const perp = seen === 0 ? 0 : seen % 2 === 1 ? 1.5 : -1.5;
        const ox = -uy * perp;
        const oy = ux * perp;

        const startX = p1.cx + ux * 2.2 + ox;
        const startY = p1.cy + uy * 2.2 + oy;
        const endX = p2.cx - ux * 2.6 + ox;
        const endY = p2.cy - uy * 2.6 + oy;
        const midX = startX + (endX - startX) * 0.56;
        const midY = startY + (endY - startY) * 0.56;

        return {
          ...arrow,
          startX,
          startY,
          endX,
          endY,
          midX,
          midY,
          strokeColor: ARROW_PALETTE[arrow.color],
        };
      });
  }, [arrows, bestMoveUci, flipped]);

  return (
    <div className="relative select-none w-full aspect-square" dir="ltr">
      <div
        ref={boardRef}
        className="relative w-full h-full grid grid-cols-8 grid-rows-8 rounded-lg overflow-hidden border border-white/12 shadow-2xl"
        style={{ backgroundColor: theme.frameColor, touchAction: 'none' }}
      >
        {rows.map((r, visualRow) =>
          cols.map((c, visualCol) => {
            const sq = `${String.fromCharCode(97 + c)}${8 - r}`;
            const isLight = (r + c) % 2 === 0;
            const piece = boardMatrix[r][c];
            const isLastFrom = lastMove?.from === sq;
            const isLastTo = lastMove?.to === sq;
            const isSelected = selectedSquare === sq;
            const isLegalTarget = legalTargets.has(sq);
            const isLegalCapture = legalTargets.get(sq) === true;
            const isCheckedKing = checkedKingSquare === sq;
            const isBeingDragged = dragState?.active && dragState.from === sq;

            return (
              <button
                key={sq}
                type="button"
                aria-label={sq}
                onClick={() => handleSquareClick(sq)}
                onPointerDown={(e) => {
                  if (!interactive || !piece || piece.color !== chess.turn()) return;
                  setSelectedSquare(sq);
                  setDragState({
                    from: sq,
                    piece: { type: piece.type, color: piece.color },
                    x: e.clientX,
                    y: e.clientY,
                    startX: e.clientX,
                    startY: e.clientY,
                    active: false,
                  });
                }}
                className="relative w-full h-full flex items-center justify-center p-[6%] focus:outline-none"
                style={{
                  backgroundColor: isLight ? theme.lightSquare : theme.darkSquare,
                }}
              >
                {(isLastFrom || isLastTo || isSelected) && (
                  <span
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundColor: isSelected
                        ? 'rgba(212, 168, 83, 0.52)'
                        : isLastTo
                        ? theme.highlightTo
                        : theme.highlightFrom,
                    }}
                  />
                )}

                {isCheckedKing && (
                  <span
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(239,68,68,0.88) 0%, rgba(239,68,68,0.35) 55%, rgba(239,68,68,0) 75%)',
                    }}
                  />
                )}

                {/* Coordinates */}
                {showCoordinates && visualRow === 7 && (
                  <span
                    className="absolute bottom-0.5 right-1 text-[10px] font-mono font-semibold leading-none pointer-events-none"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {String.fromCharCode(97 + c)}
                  </span>
                )}
                {showCoordinates && visualCol === 0 && (
                  <span
                    className="absolute top-0.5 left-1 text-[10px] font-mono font-semibold leading-none pointer-events-none"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {8 - r}
                  </span>
                )}

                {/* Legal Move Indicators */}
                {isLegalTarget && !isLegalCapture && (
                  <span className="absolute w-[28%] h-[28%] rounded-full bg-black/28 pointer-events-none z-10" />
                )}
                {isLegalTarget && isLegalCapture && (
                  <span className="absolute inset-[8%] rounded-full border-[3.5px] border-black/32 pointer-events-none z-10" />
                )}

                {/* Chess Piece */}
                {piece && !isBeingDragged && (
                  <div className="relative z-[5] w-full h-full transition-transform duration-150">
                    <PieceSvg type={piece.type} color={piece.color} themeId={pieceTheme} />
                  </div>
                )}
              </button>
            );
          })
        )}

        {/* Multi-Color Visual Arrows Overlay */}
        {computedArrows.length > 0 && (
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full pointer-events-none z-20"
          >
            <defs>
              {(Object.keys(ARROW_PALETTE) as ArrowColor[]).map((colorKey) => (
                <marker
                  key={colorKey}
                  id={`zigrax-arrow-${colorKey}`}
                  markerWidth="3.6"
                  markerHeight="3.6"
                  refX="2.3"
                  refY="1.8"
                  orient="auto"
                >
                  <polygon points="0 0, 3.6 1.8, 0 3.6" fill={ARROW_PALETTE[colorKey]} />
                </marker>
              ))}
            </defs>
            {computedArrows.map((arr, idx) => (
              <g key={`${arr.from}-${arr.to}-${arr.color}-${idx}`}>
                <line
                  x1={arr.startX}
                  y1={arr.startY}
                  x2={arr.endX}
                  y2={arr.endY}
                  stroke={arr.strokeColor}
                  strokeWidth={arr.color === 'cyan' || arr.color === 'green' ? '2.15' : '1.85'}
                  strokeDasharray={arr.dashed ? '2.4 1.6' : undefined}
                  strokeLinecap="round"
                  markerEnd={`url(#zigrax-arrow-${arr.color})`}
                />
                {showArrowLabels && arr.label && (
                  <g>
                    <circle
                      cx={arr.midX}
                      cy={arr.midY}
                      r="2.45"
                      fill="#0B0D11"
                      stroke={arr.strokeColor}
                      strokeWidth="0.65"
                    />
                    <text
                      x={arr.midX}
                      y={arr.midY + 0.95}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="2.65"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {arr.label}
                    </text>
                  </g>
                )}
              </g>
            ))}
          </svg>
        )}
      </div>

      {/* Floating Dragged Piece */}
      {dragState?.active && boardRef.current && (
        <div
          className="fixed pointer-events-none z-50"
          style={{
            width: boardRef.current.clientWidth / 8,
            height: boardRef.current.clientHeight / 8,
            left: dragState.x - boardRef.current.clientWidth / 16,
            top: dragState.y - boardRef.current.clientHeight / 16,
            transform: 'scale(1.12)',
          }}
        >
          <PieceSvg type={dragState.piece.type} color={dragState.piece.color} themeId={pieceTheme} />
        </div>
      )}

      {/* Pawn Promotion Overlay */}
      {pendingPromotion && (
        <div className="absolute inset-0 z-30 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 rounded-lg">
          <div className="bg-[#151922] border border-white/14 rounded-xl p-4 shadow-2xl max-w-xs w-full text-center">
            <p className="text-sm font-semibold text-gray-100 mb-3">{promotionTitle}</p>
            <div className="grid grid-cols-4 gap-2">
              {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                <button
                  key={promo}
                  type="button"
                  onClick={() => {
                    triggerHaptic('capture').catch(() => {});
                    onMove?.({
                      from: pendingPromotion.from,
                      to: pendingPromotion.to,
                      promotion: promo,
                    });
                    setPendingPromotion(null);
                    setSelectedSquare(null);
                  }}
                  className="aspect-square p-2 rounded-lg bg-[#1F2533] hover:bg-[#D4A853]/25 border border-white/10 hover:border-[#D4A853] transition-colors"
                >
                  <PieceSvg type={promo} color={pendingPromotion.color} themeId={pieceTheme} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
