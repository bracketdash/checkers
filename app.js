const C = window.Checkers;
const STORAGE_KEY = "checkershelper", FLIP_KEY = "checkershelper-flipped";
const NEXT_PIECE = { ".": "b", b: "B", B: "r", r: "R", R: "." };
const COLOR_CLASS = { b: "black", r: "ps-dot--red" }; // the plain .ps-dot is already the dark piece color
const PIECE_NAME = { b: "black", B: "black king", r: "red", R: "red king" };
const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.5 8.5l4.6 3.6L12 5.5l3.9 6.6 4.6-3.6-1.7 9.5H5.2z"/></svg>';

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const flipEl = document.getElementById("flip");
const undoEl = document.getElementById("undo");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let scores = null;   // every move with its score, best first, for the position shown
let picked = null;   // the squares of the move being made so far: [from, landing, ...]
let cells = [];
let flipped = false; // is the board turned around, for someone sitting on the other side?

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  const p = player === 2 ? 2 : 1;
  return { state: C.normalize(state, p), player: p };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (minnie.editing ? { state: C.stateFor(minnie.editing.state.b, minnie.editing.player), player: minnie.editing.player } : current(minnie));

const sameStart = (move, path) => path.every((sq, k) => move[k] === sq);

/* ---------- which way up ---------- */

/** The squares in the order they're on the screen. */
const inOrder = () => (flipped ? cells.slice().reverse() : cells);

/** Show the board from Black's side (false) or Red's (true). */
function turnAround(way) {
  flipped = way;
  boardEl.append(...inOrder());
}

/* ---------- the keyboard ---------- */

// Arrow keys go to the next place that can be used, and the keyboard keeps its place when one turns off.
const keys = Playset.grid.keys(boardEl, { cells: () => inOrder(), cols: 8 });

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

function render(minnie) {
  const { state, player } = shown(minnie);
  const s = C.symbolOf(player);
  const drawn = !minnie.editing && minnie.isDrawByRepetition(); // the same position came up a third time
  const over = C.isOver(state) || drawn;
  const aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move
  const moves = minnie.editing || over || aiTurn ? [] : C.getMoves(state, player);
  const live = !minnie.editing && !over && !picked && scores;
  const best = live ? scores[0].move : null;
  const bestSteps = new Set(best ? best.slice(1, -1) : []);

  // Picking a move: where it can go next, and what it has jumped so far.
  const options = picked ? moves.filter((m) => sameStart(m, picked)) : [];
  const targets = new Set(options.map((m) => m[picked.length]).filter((x) => x !== undefined));
  const jumpedSoFar = new Set(picked ? C.captured(picked) : []);
  const movable = new Set(moves.map((m) => m[0]));
  const at = picked ? picked[picked.length - 1] : -1;

  // The last move, until the next one is being picked.
  const last = minnie.editing || picked ? null : C.lastMove(minnie.history);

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
    if (!!dot.firstChild !== C.isKing(piece)) dot.innerHTML = C.isKing(piece) ? CROWN : ""; // left alone if it's right, as it may be moving
    el.classList.toggle("empty", piece === ".");
    el.classList.toggle("is-picked", i === at);
    el.classList.toggle("target", targets.has(i));
    el.classList.toggle("step", bestSteps.has(i));
    el.classList.toggle("jumped", jumpedSoFar.has(i));
    const cameFrom = !!last && i === last[0], wentTo = !!last && i === last[last.length - 1];
    el.classList.toggle("last", cameFrom || wentTo);
    const tappable = minnie.editing ? C.dark(i) : targets.has(i) || movable.has(i);
    el.disabled = !tappable;
    el.tabIndex = tappable ? 0 : -1;
    const r = 8 - (i >> 3), c = "abcdefgh"[i & 7];
    let label = `${c}${r}: ` + (piece === "." ? (C.dark(i) ? "empty" : "light square") : PIECE_NAME[piece]);
    if (minnie.editing && C.dark(i)) label += ", tap to change";
    else if (targets.has(i)) label += ", move here";
    else if (best && i === best[0]) label += ", best move: this piece";
    else if (best && i === best[best.length - 1]) label += ", best move: to here";
    if (wentTo) label += ", last move: to here";
    else if (cameFrom) label += ", last move: from here";
    el.setAttribute("aria-label", label);
  });

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!minnie.editing);

  statusEl.classList.toggle("is-over", over);
  if (state.w) statusEl.textContent = `${C.NAMES[state.w]} wins!`;
  else if (drawn) statusEl.textContent = "A draw: the same position came up three times.";
  else if (state.d) statusEl.textContent = "A draw: 40 moves each with no jump and no man moving.";
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${C.NAMES[s]} to move`;

  hintEl.textContent = hintText(minnie, state, player, over, !minnie.shouldShowBestMove(), aiTurn, moves);
  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = C.NAMES[C.symbolOf(C.other(player))] + "'s turn instead";
  turnEl.disabled = aiTurn;
  editEl.textContent = minnie.editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!minnie.editing);
  clearEl.hidden = !minnie.editing;
  keys.keep();
}

function hintText(minnie, state, player, over, playing, aiTurn, moves) {
  if (minnie.editing) return "Tap a dark square to change it: black, black king, red, red king, empty. Tap Done when the board matches yours.";
  if (over) return "Undo a move, edit the board or start a new game.";
  if (aiTurn) return `MinnieMax is choosing ${C.NAMES[C.symbolOf(player)]}'s move…`;
  const mustJump = moves.length && C.captured(moves[0]).length > 0;
  if (picked) return picked.length > 1 ? "Keep jumping: tap where to land next." : "Tap where to move it, or another piece.";
  if (playing) return mustJump ? "Your move: you must jump." : "Your move: tap a piece, then where to move it.";
  if (!scores) return "Thinking…";
  const me = C.NAMES[C.symbolOf(player)];
  const them = C.NAMES[C.symbolOf(C.other(player))];
  const { outcome, moves: away } = MinnieMax.readScore(scores[0], C.WIN);
  const mine = Math.ceil(away / 2);
  const what = C.captured(scores[0].move).length > 1 ? "the ringed piece, jumping along the marks" : "the ringed piece to the faint one";
  if (outcome === "win") return mine === 1 ? `${me} wins by moving ${what}.` : `Best move: ${what}. ${me} can force a win in ${mine} moves.`;
  if (outcome === "lose") return `${them} can force a win from here. Best try: ${what}.`;
  return `Best move, looking ${scores[0].depth === 1 ? "1 move" : `${scores[0].depth} moves`} ahead: ${what}.`;
}

/* ---------- showing a move happen ---------- */

/** How many times normal speed to play: the switch in the header (speed.js, shared by all the apps). */
const rate = () => window.AnimationSpeed?.rate() ?? 1;
let played = null; // the move just tapped in, and how much of it the board showed already, for animate()
let seen = null;   // the last step drawn, so only a new move is animated
let moving = [];   // the animations running now

function run(el, frames, options) {
  const a = el.animate(frames, { fill: "backwards", ...options });
  a.playbackRate = rate();
  moving.push(a);
  return a;
}

/** Stop what's playing: the board is up to date already, so it's just drawn as it is. */
function stopMoving() {
  moving.forEach((a) => a.cancel());
  moving = [];
}

const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Slide the piece on the last square of `path` there from the first, one stop at a time. Returns when it lands on each. */
function slide(path) {
  const to = cells[path[path.length - 1]];
  const at = (a, b = a, grow = "") =>
    `translate(${(cells[a].offsetLeft + cells[b].offsetLeft) / 2 - to.offsetLeft}px, ${(cells[a].offsetTop + cells[b].offsetTop) / 2 - to.offsetTop}px)${grow}`;
  const hops = path.length - 1, jumps = C.captured(path).length > 0, each = jumps ? 340 : 240;
  const frames = [];
  for (let k = 0; k < hops; k++) {
    frames.push({ transform: at(path[k]), zIndex: 2, offset: k / hops, easing: jumps ? "ease-in" : "ease-in-out" });
    // Halfway over the piece it takes, it's a little bigger: lifted off the board.
    if (jumps) frames.push({ transform: at(path[k], path[k + 1], " scale(1.18)"), zIndex: 2, offset: (k + 0.5) / hops, easing: "ease-out" });
  }
  frames.push({ transform: "none", zIndex: 2, offset: 1 });
  run(to.firstChild, frames, { duration: each * hops });
  return path.slice(1).map((_, k) => each * (k + 1));
}

/**
 * Show the last move happening: the piece slides to where it stops, one jump at a time, and each
 * piece it takes goes as it's jumped. The board underneath is already up to date.
 * Only for a new move, not for Undo, editing or a reload.
 */
function animate(minnie) {
  const { history } = minnie;
  const now = history[history.length - 1], before = history[history.length - 2];
  if (now === seen) return; // only a setting changed
  const isNew = !!before && before === seen, mine = played;
  seen = now;
  played = null;
  stopMoving();
  if (!isNew || isCalm()) return;
  const move = mine ? mine.move : C.lastMove(history);
  if (!move) return; // the board was edited, or the turn handed over
  const already = mine ? mine.already : 0; // jumps made with earlier taps have been shown
  const landings = slide(move.slice(already));
  const end = landings[landings.length - 1];

  C.captured(move).forEach((i, k) => {
    const piece = before.state.b[i], ghost = document.createElement("div");
    ghost.className = "square ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.innerHTML = `<span class="ps-dot ${COLOR_CLASS[C.sideOf(piece)]}">${C.isKing(piece) ? CROWN : ""}</span>`;
    ghost.style.left = cells[i].offsetLeft + "px";
    ghost.style.top = cells[i].offsetTop + "px";
    boardEl.append(ghost);
    const shownBefore = k < already;
    const gone = run(ghost, [{ opacity: shownBefore ? 0.35 : 1, transform: "none" }, { opacity: 0, transform: "scale(0.6)" }],
      { delay: shownBefore ? 0 : landings[k - already] - 170, duration: 260, easing: "ease-in", fill: "both" });
    gone.onfinish = gone.oncancel = () => ghost.remove();
  });

  // A man that's just been crowned gets its crown once it's there.
  const to = move[move.length - 1], crown = cells[to].querySelector("svg");
  if (crown && !C.isKing(before.state.b[move[0]])) run(crown, [{ opacity: 0, transform: "scale(2)" }, { transform: "none" }], { delay: end, duration: 220 });

  minnie.minMoveTime = (end + 450) / rate(); // MinnieMax's next move waits for this one to play out
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  picked = null;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the board has changed since
    scores = moves;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

/** Play a whole move. `already` is how many of its jumps the board shows by now, from earlier taps. */
function play(minnie, move, already = 0) {
  if (minnie.editing || minnie.isAiTurn() || minnie.isDrawByRepetition()) return false;
  const { state, player } = current(minnie);
  if (C.isOver(state) || !C.isLegal(state, player, move)) return false;
  played = { move, already };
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
      if (done) return play(minnie, done, picked.length - 1);
      picked = next;
      render(minnie);
      stopMoving();
      if (!isCalm()) slide(picked.slice(-2));
      return;
    }
    if (picked.length > 1) return; // partway through a chain of jumps: it has to go on
  }
  picked = moves.some((m) => m[0] === i) && !(picked && picked[0] === i) ? [i] : null;
  render(minnie);
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  if (minnie.editing) return minnie.switchTurn();
  const { state, player } = current(minnie);
  minnie.switchTurn(C.stateFor(state.b, C.other(player)));
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { state, player } = minnie.editing;
  minnie.stopEditing(C.stateFor(state.b, player));
}

buildBoard();
turnAround(Playset.store.read(FLIP_KEY, false) === true);

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: C.initialState(),
  getMoves: ({ state, player }) => C.getMoves(state, player),
  getNextState: ({ state, player, move }) => C.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => C.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => C.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state, player }) => {
    const ok = C.normalize(state, player);
    return !!state && ok.b === state.b && ok.q === state.q && ok.w === state.w && ok.d === state.d;
  },
  onChange: ({ minnie }) => {
    think(minnie);
    animate(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const sq = e.target.closest(".square");
      if (!sq) return;
      const i = Number(sq.dataset.i);
      if (minnie.editing) {
        if (!C.dark(i)) return;
        const b = minnie.editing.state.b.slice(0, i) + NEXT_PIECE[minnie.editing.state.b[i]] + minnie.editing.state.b.slice(i + 1);
        minnie.editing.state.b = C.stateFor(b, minnie.editing.player).b; // a man put on its crowning row is a king at once
        return render(minnie);
      }
      tap(minnie, i);
    });
    flipEl.addEventListener("click", () => {
      stopMoving();
      turnAround(!flipped);
      Playset.store.write(FLIP_KEY, flipped);
      render(minnie);
    });
    undoEl.addEventListener("click", () => minnie.undo());
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", stopMoving);
    editEl.addEventListener("click", () => (minnie.editing ? stopEditing(minnie) : minnie.startEditing()));
    clearEl.addEventListener("click", () => {
      if (!minnie.editing) return;
      minnie.editing.state.b = ".".repeat(C.SIZE);
      render(minnie);
    });
    window.CheckersApp = {
      minnie, play, tap,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
      get picked() { return picked; },
    };
  },
});
