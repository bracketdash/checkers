/* Checkers rules and scoring for MinnieMax, shared by the page and the tests.
 * American rules (English draughts): an 8 × 8 board, played on the dark squares.
 *
 * A state is { b, q, w, d }:
 *   b  the board, 64 squares row by row from the top: "." empty, "b" / "B" a black
 *      man / king, "r" / "R" a red man / king. Only dark squares ((row + column) odd) hold pieces.
 *   q  moves (by either player) since the last capture or man's move, for the draw rule
 *   w  the winner, "b" or "r", or "" while nobody has won: a player who can't move loses
 *   d  true once the game is drawn: 40 moves each with no capture and no man moving
 * Player 1 plays black, starts on the bottom three rows, moves up the board and goes
 * first; player 2 plays red, from the top. A move is the squares the piece stops on,
 * [from, to] or, for a chain of jumps, [from, landing, landing, ...].
 *
 * Men move one square diagonally forward; kings either way. A jump goes over an
 * enemy piece next to you to the empty square beyond, taking it, and must keep going
 * while it can. Jumping is compulsory, but with several jumps any may be chosen. A man
 * that reaches the far row is crowned, and that ends its move.
 *
 * A win scores WIN plus the moves left to look ahead, so a sooner win scores higher. A
 * position the search stops short of scores by material (a king is worth more than a man),
 * then by how far the men have come and whether the back row is still guarded.
 */
(function (root) {
  "use strict";

  const SIZE = 64;
  const WIN = 100000;
  const DRAW_PLIES = 80;
  const SYMBOLS = { 1: "b", 2: "r" };
  const NAMES = { b: "Black", r: "Red" };
  const MAN = 100, KING = 170;

  const symbolOf = (player) => SYMBOLS[player];
  const other = (player) => (player === 1 ? 2 : 1);
  const sideOf = (piece) => (piece === "." ? "" : piece.toLowerCase());
  const isKing = (piece) => piece === "B" || piece === "R";
  const dark = (i) => ((i >> 3) + (i & 7)) % 2 === 1;
  /** The row a man of this side is crowned on. */
  const crownRow = (s) => (s === "b" ? 0 : 7);

  /** For each square and each diagonal: the square one step that way and two steps, or -1. */
  const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const STEP = [], JUMP = [];
  for (let i = 0; i < SIZE; i++) {
    const r = i >> 3, c = i & 7;
    STEP[i] = DIRS.map(([dr, dc]) => (r + dr >= 0 && r + dr < 8 && c + dc >= 0 && c + dc < 8 ? i + dr * 8 + dc : -1));
    JUMP[i] = DIRS.map(([dr, dc]) => (r + 2 * dr >= 0 && r + 2 * dr < 8 && c + 2 * dc >= 0 && c + 2 * dc < 8 ? i + 2 * dr * 8 + 2 * dc : -1));
  }
  /** Which of the four diagonals a piece may use: black men go up (0, 1), red men down (2, 3). */
  function dirsFor(piece) {
    if (isKing(piece)) return [0, 1, 2, 3];
    return piece === "b" ? [0, 1] : [2, 3];
  }

  function initialState() {
    let b = "";
    for (let i = 0; i < SIZE; i++) {
      const r = i >> 3;
      b += !dark(i) ? "." : r < 3 ? "r" : r > 4 ? "b" : ".";
    }
    return { b, q: 0, w: "", d: false };
  }

  const isOver = (state) => !!state.w || !!state.d;

  /** Every chain of jumps the piece on `from` can make: each a list of the squares it stops on. */
  function jumpsFrom(b, from) {
    const piece = b[from];
    const s = sideOf(piece);
    const out = [];
    const taken = new Set();
    function go(at, path) {
      let more = false;
      for (const d of dirsFor(piece)) {
        const mid = STEP[at][d], land = JUMP[at][d];
        if (land < 0 || taken.has(mid)) continue;
        const m = b[mid];
        if (m === "." || sideOf(m) === s) continue;
        if (b[land] !== "." && land !== from) continue; // the piece itself has left its square
        more = true;
        path.push(land);
        if (!isKing(piece) && land >> 3 === crownRow(s)) out.push(path.slice()); // crowned: the move ends
        else { taken.add(mid); go(land, path); taken.delete(mid); }
        path.pop();
      }
      if (!more && path.length > 1) out.push(path.slice());
    }
    go(from, [from]);
    return out;
  }

  /** Every legal move for a side: the jumps if there are any, as jumping is compulsory. */
  function movesFor(b, s) {
    const jumps = [];
    for (let i = 0; i < SIZE; i++) if (sideOf(b[i]) === s) for (const m of jumpsFrom(b, i)) jumps.push(m);
    if (jumps.length) return jumps.sort((x, y) => y.length - x.length);
    const steps = [];
    for (let i = 0; i < SIZE; i++) {
      if (sideOf(b[i]) !== s) continue;
      for (const d of dirsFor(b[i])) {
        const to = STEP[i][d];
        if (to >= 0 && b[to] === ".") steps.push([i, to]);
      }
    }
    return steps;
  }

  function getMoves(state, player) {
    if (isOver(state)) return [];
    return movesFor(state.b, symbolOf(player));
  }

  /** The squares a move jumps over. */
  function captured(move) {
    const out = [];
    for (let k = 1; k < move.length; k++) {
      const a = move[k - 1], z = move[k];
      if (Math.abs((z >> 3) - (a >> 3)) === 2) out.push((a + z) / 2);
    }
    return out;
  }

  /** Is this move one of the player's legal moves? */
  function isLegal(state, player, move) {
    if (!Array.isArray(move)) return false;
    const key = move.join(",");
    return getMoves(state, player).some((m) => m.join(",") === key);
  }

  /** The board after a move, assumed legal. */
  function apply(b, move) {
    const arr = b.split("");
    const from = move[0], to = move[move.length - 1];
    let piece = arr[from];
    arr[from] = ".";
    for (const i of captured(move)) arr[i] = ".";
    if (!isKing(piece) && to >> 3 === crownRow(piece)) piece = piece.toUpperCase();
    arr[to] = piece;
    return arr.join("");
  }

  function getNextState(state, player, move) {
    // MinnieMax only plays moves getMoves gave it; the page checks a tap with isLegal first.
    if (isOver(state) || !Array.isArray(move) || move.length < 2) return { state, player };
    const s = symbolOf(player);
    const b = apply(state.b, move);
    const reset = captured(move).length > 0 || !isKing(state.b[move[0]]);
    const q = reset ? 0 : state.q + 1;
    const next = other(player);
    const stuck = movesFor(b, symbolOf(next)).length === 0;
    return { state: { b, q, w: stuck ? s : "", d: !stuck && q >= DRAW_PLIES }, player: next };
  }

  /** A state for a board set by hand, with `player` to move: a side that can't move has lost. */
  function stateFor(b, player) {
    const clean = b.split("").map((p, i) => (dark(i) ? p : ".")).join("")
      // A man can't stand on the row it would be crowned on.
      .split("").map((p, i) => (p === "b" && i >> 3 === 0 ? "B" : p === "r" && i >> 3 === 7 ? "R" : p)).join("");
    const stuck = movesFor(clean, symbolOf(player)).length === 0;
    return { b: clean, q: 0, w: stuck ? symbolOf(other(player)) : "", d: false };
  }

  /** A saved state from an older or broken copy: keep what makes sense, or start fresh. */
  function normalize(state, player = 1) {
    if (!state || typeof state !== "object") return initialState();
    const ok = typeof state.b === "string" && state.b.length === SIZE && /^[.bBrR]+$/.test(state.b);
    if (!ok) return initialState();
    const out = stateFor(state.b, player === 2 ? 2 : 1);
    const q = Number.isInteger(state.q) && state.q >= 0 ? Math.min(state.q, DRAW_PLIES) : 0;
    return { ...out, q, d: !out.w && (state.d === true || q >= DRAW_PLIES) };
  }

  /** How good the board looks for one side: material, then the men's progress and the back row. */
  function promise(b, s) {
    let score = 0;
    const back = s === "b" ? 7 : 0;
    for (let i = 0; i < SIZE; i++) {
      const p = b[i];
      if (sideOf(p) !== s) continue;
      if (isKing(p)) { score += KING; continue; }
      const r = i >> 3;
      const progress = s === "b" ? 7 - r : r;
      score += MAN + progress * 3;
      if (r === back) score += 6;
      const c = i & 7;
      if (c >= 2 && c <= 5 && r >= 2 && r <= 5) score += 2; // the middle of the board
    }
    return score;
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining) {
    const s = symbolOf(player);
    if (state.w) return state.w === s ? WIN + movesRemaining : 0;
    if (state.d) return 0;
    return promise(state.b, s);
  }

  /** What a score from MinnieMax means for the player it was asked for. */
  function outcome(score) {
    if (score >= WIN) return "win";
    if (score <= -WIN) return "lose";
    return "even";
  }

  const count = (b, s) => b.split("").filter((p) => sideOf(p) === s).length;

  /**
   * The move that led to the last step of a game, to mark it on the board. null when there isn't one
   * to show: a new game, or a board that was edited.
   */
  function lastMove(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before) return null;
    const state = normalize(before.state, before.player);
    const move = getMoves(state, before.player).find((m) => getNextState(state, before.player, m).state.b === now.state.b);
    return move || null;
  }

  const api = {
    SIZE, WIN, DRAW_PLIES, NAMES, initialState, isOver, dark, isKing, sideOf, jumpsFrom, movesFor, getMoves,
    captured, isLegal, apply, getNextState, stateFor, normalize, promise, getStateScore, outcome, symbolOf, other, count, lastMove,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Checkers = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
