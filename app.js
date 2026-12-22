const C = window.Checkers;
const STORAGE_KEY = "checkershelper";
const NEXT_PIECE = { ".": "b", b: "B", B: "r", r: "R", R: "." };
const COLOR_CLASS = { b: "black", r: "ps-dot--red" }; // the plain .ps-dot is already the dark piece color
const PIECE_NAME = { b: "black", B: "black king", r: "red", R: "red king" };
const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.5 8.5l4.6 3.6L12 5.5l3.9 6.6 4.6-3.6-1.7 9.5H5.2z"/></svg>';

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let scores = null;   // every move with its score, best first, for the position shown
let editing = null;  // { b, player, top, length } while the board is being edited
let picked = null;   // the squares of the move being made so far: [from, landing, ...]
let cells = [];

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  const p = player === 2 ? 2 : 1;
  return { state: C.normalize(state, p), player: p };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (editing ? { state: C.stateFor(editing.b, editing.player), player: editing.player } : current(minnie));

const sameStart = (move, path) => path.every((sq, k) => move[k] === sq);

/* ---------- the keyboard's place ---------- */

// A square can't hold the keyboard's focus while it's disabled (once played, or on MinnieMax's
// turn), so the last one used with the keyboard is remembered, and gets the focus back.
let keyboardAt = null;
boardEl.addEventListener("keydown", (e) => { keyboardAt = e.target; });
document.addEventListener("focusin", (e) => { if (keyboardAt) keyboardAt = boardEl.contains(e.target) ? e.target : null; });
document.addEventListener("pointerdown", () => { keyboardAt = null; });

/** If the focus was lost from the board, give it to the nearest square that can take it. */
function keepKeyboardPlace(els, cols) {
  const at = els.indexOf(keyboardAt);
  const now = document.activeElement;
  if (at < 0 || (now && now !== document.body && !now.disabled)) return;
  const far = (i) => Math.hypot(Math.floor(i / cols) - Math.floor(at / cols), (i % cols) - (at % cols));
  let to = -1;
  els.forEach((el, i) => { if (!el.disabled && el.tabIndex >= 0 && (to < 0 || far(i) < far(to))) to = i; });
  if (to >= 0) els[to].focus({ preventScroll: true });
}

/* ---------- drawing ---------- */

function buildBoard() {
  cells = Array.from({ length: C.SIZE }, (_, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ps-plain square" + (C.dark(i) ? " dark" : " light");
    el.dataset.i = i;
    el.innerHTML = '<span class="ps-dot"></span>';
    boardEl.appendChild(el);
    return el;
  });
}

/** What the best move's score means for the player making it, and how soon. */
function verdict(entry) {
  const kind = C.outcome(entry.score);
  const plies = kind === "even" ? 0 : entry.depth - (Math.abs(entry.score) - C.WIN);
  return { kind, plies };
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const s = C.symbolOf(player);
  const drawn = !editing && minnie.isDrawByRepetition(); // the same position came up a third time
  const over = C.isOver(state) || drawn;
  const aiTurn = !editing && minnie.isAiTurn(); // MinnieMax is choosing its own move
  const moves = editing || over || aiTurn ? [] : C.getMoves(state, player);
  const live = !editing && !over && !picked && scores && scores.length;
  const best = live ? scores[0].move : null;
  const bestSteps = new Set(best ? best.slice(1, -1) : []);

  // Picking a move: where it can go next, and what it has jumped so far.
  const options = picked ? moves.filter((m) => sameStart(m, picked)) : [];
  const targets = new Set(options.map((m) => m[picked.length]).filter((x) => x !== undefined));
  const jumpedSoFar = new Set(picked ? C.captured(picked) : []);
  const movable = new Set(moves.map((m) => m[0]));
  const at = picked ? picked[picked.length - 1] : -1;

  cells.forEach((el, i) => {
    let piece = state.b[i];
    if (picked && i === picked[0] && i !== at) piece = ".";
    if (picked && i === at && i !== picked[0]) piece = state.b[picked[0]];
    const dot = el.firstChild;
    let cls = "ps-dot";
    if (piece !== ".") cls += " " + COLOR_CLASS[C.sideOf(piece)];
    else if (best && i === best[best.length - 1]) cls += " ps-dot--ghost is-suggested " + COLOR_CLASS[s];
    if (best && piece !== "." && i === best[0]) cls += " is-suggested";
    dot.className = cls;
    dot.innerHTML = C.isKing(piece) ? CROWN : "";
    el.classList.toggle("empty", piece === ".");
    el.classList.toggle("is-picked", i === at);
    el.classList.toggle("target", targets.has(i));
    el.classList.toggle("step", bestSteps.has(i));
    el.classList.toggle("jumped", jumpedSoFar.has(i));
    const tappable = editing ? C.dark(i) : targets.has(i) || movable.has(i);
    el.disabled = !tappable;
    el.tabIndex = tappable ? 0 : -1;
    const r = 8 - (i >> 3), c = "abcdefgh"[i & 7];
    let label = `${c}${r}: ` + (piece === "." ? (C.dark(i) ? "empty" : "light square") : PIECE_NAME[piece]);
    if (editing && C.dark(i)) label += ", tap to change";
    else if (targets.has(i)) label += ", move here";
    else if (best && i === best[0]) label += ", best move: this piece";
    else if (best && i === best[best.length - 1]) label += ", best move: to here";
    el.setAttribute("aria-label", label);
  });

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!editing);

  statusEl.classList.toggle("is-over", over);
  if (state.w) statusEl.textContent = `${C.NAMES[state.w]} wins!`;
  else if (drawn) statusEl.textContent = "A draw: the same position came up three times.";
  else if (state.d) statusEl.textContent = "A draw: 40 moves each with no jump and no man moving.";
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${C.NAMES[s]} to move`;

  hintEl.textContent = hintText(state, player, over, !minnie.shouldShowBestMove(), aiTurn, moves);
  turnEl.textContent = C.NAMES[C.symbolOf(C.other(player))] + "'s turn instead";
  turnEl.disabled = aiTurn;
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!editing);
  clearEl.hidden = !editing;
  keepKeyboardPlace(cells, 8);
}

function hintText(state, player, over, playing, aiTurn, moves) {
  if (editing) return "Tap a dark square to change it: black, black king, red, red king, empty. Tap Done when the board matches yours.";
  if (over) return "Undo a move, edit the board or start a new game.";
  if (aiTurn) return `MinnieMax is choosing ${C.NAMES[C.symbolOf(player)]}'s move…`;
  const mustJump = moves.length && C.captured(moves[0]).length > 0;
  if (picked) return picked.length > 1 ? "Keep jumping: tap where to land next." : "Tap where to move it, or another piece.";
  if (playing) return mustJump ? "Your move: you must jump." : "Your move: tap a piece, then where to move it.";
  if (!scores) return "Thinking…";
  if (!scores.length) return "";
  const me = C.NAMES[C.symbolOf(player)];
  const them = C.NAMES[C.symbolOf(C.other(player))];
  const { kind, plies } = verdict(scores[0]);
  const mine = Math.ceil(plies / 2);
  const what = C.captured(scores[0].move).length > 1 ? "the ringed piece, jumping along the marks" : "the ringed piece to the faint one";
  if (kind === "win") return mine === 1 ? `${me} wins by moving ${what}.` : `Best move: ${what}. ${me} can force a win in ${mine} moves.`;
  if (kind === "lose") return `${them} can force a win from here. Best try: ${what}.`;
  return `Best move, looking ${scores[0].depth === 1 ? "1 move" : `${scores[0].depth} moves`} ahead: ${what}.`;
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  picked = null;
  render(minnie);
  if (editing || !minnie.shouldShowBestMove() || minnie.isDrawByRepetition()) return;
  const { state, player } = current(minnie);
  if (C.isOver(state)) return;
  minnie.getScoredMoves(state, player).then((scored) => {
    if (!scored || editing || !minnie.shouldShowBestMove()) return; // the board changed while it was waiting to think
    scores = scored;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

/** Play a whole move. */
function play(minnie, move) {
  if (editing || minnie.isAiTurn() || minnie.isDrawByRepetition()) return false;
  const { state, player } = current(minnie);
  if (C.isOver(state) || !C.isLegal(state, player, move)) return false;
  const next = C.getNextState(state, player, move);
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
  return true;
}

/** A tap while playing: pick a piece, then where it goes, one landing at a time. */
function tap(minnie, i) {
  if (minnie.isAiTurn() || minnie.isDrawByRepetition()) return;
  const { state, player } = current(minnie);
  if (C.isOver(state)) return;
  const moves = C.getMoves(state, player);
  if (picked) {
    const next = picked.concat(i);
    const options = moves.filter((m) => sameStart(m, next));
    if (options.length) {
      const done = options.find((m) => m.length === next.length);
      if (done) return play(minnie, done);
      picked = next;
      return render(minnie);
    }
    if (picked.length > 1) return; // partway through a chain of jumps: it has to go on
  }
  picked = moves.some((m) => m[0] === i) && !(picked && picked[0] === i) ? [i] : null;
  render(minnie);
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  if (editing) {
    editing.player = C.other(editing.player);
    return render(minnie);
  }
  const { state, player } = current(minnie);
  minnie.replaceState(C.stateFor(state.b, C.other(player)), C.other(player));
}

function startEditing(minnie) {
  const { state, player } = current(minnie);
  editing = { b: state.b, player, top: minnie.getState(), length: minnie.history.length };
  think(minnie);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { b, player } = editing;
  const { state, player: was } = current(minnie);
  editing = null;
  const next = C.stateFor(b, player);
  if (next.b !== state.b) minnie.pushState(next, player);
  else if (player !== was) minnie.replaceState(next, player);
  else if (minnie.isAiTurn()) minnie.replaceState(state, player); // nothing changed, but MinnieMax was given this side meanwhile
  else think(minnie); // nothing changed: just show the advice again
}

/** Arrow keys move between the squares that can be tapped. */
function moveFocus(e) {
  const i = cells.indexOf(e.target);
  if (i < 0) return;
  const to = Playset.grid.arrow(i, e.key, 8, 8, { skip: (j) => cells[j].disabled });
  if (to < 0) return;
  e.preventDefault();
  if (to !== i) cells[to].focus();
}

buildBoard();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: C.initialState(),
  getMoves: ({ state, player }) => C.getMoves(state, player),
  getNextState: ({ state, player, move }) => C.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => C.getStateScore(state, player, movesRemaining),
  // While the board is being edited the game waits, so MinnieMax doesn't move and drop the edit.
  isGameOver: ({ state }) => !!editing || C.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state, player }) => {
    const ok = C.normalize(state, player);
    return !!state && ok.b === state.b && ok.q === state.q && ok.w === state.w && ok.d === state.d;
  },
  onChange: ({ minnie }) => {
    // Undo and New Game drop an unfinished edit; changing how far to think keeps it.
    if (editing && (minnie.history.length !== editing.length || minnie.getState() !== editing.top)) editing = null;
    think(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const sq = e.target.closest(".square");
      if (!sq) return;
      const i = Number(sq.dataset.i);
      if (editing) {
        if (!C.dark(i)) return;
        const b = editing.b.slice(0, i) + NEXT_PIECE[editing.b[i]] + editing.b.slice(i + 1);
        editing.b = C.stateFor(b, editing.player).b; // a man put on its crowning row is a king at once
        return render(minnie);
      }
      tap(minnie, i);
    });
    boardEl.addEventListener("keydown", moveFocus);
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", () => (editing ? stopEditing(minnie) : startEditing(minnie)));
    clearEl.addEventListener("click", () => {
      if (!editing) return;
      editing.b = ".".repeat(C.SIZE);
      render(minnie);
    });
    window.CheckersApp = {
      minnie, play, tap,
      get scores() { return scores; },
      get editing() { return !!editing; },
      get picked() { return picked; },
    };
  },
});
