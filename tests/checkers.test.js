// Run with: npm test, or node tests/checkers.test.js   (FUZZ=n for more random games)
"use strict";
const C = require("../checkers.js");
const { seeded } = require("playset/utils").random;

const { check, eq, section, done } = require("./check.js").suite();

/** A board from pieces: { "5,0": "b", ... } by row and column. */
function board(pieces) {
  const b = ".".repeat(64).split("");
  for (const [rc, p] of Object.entries(pieces)) {
    const [r, c] = rc.split(",").map(Number);
    b[r * 8 + c] = p;
  }
  return b.join("");
}
const sq = (r, c) => r * 8 + c;
const names = (moves) => moves.map((m) => m.join("-")).sort();

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const rules = {
  getMoves: ({ state, player }) => C.getMoves(state, player),
  getNextState: ({ state, player, move }) => C.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => C.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => C.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
};
const search = (state, player, movesAhead) =>
  new MinnieMax({ ...rules, maxMovesAhead: movesAhead, efforts: { medium: Infinity } }).getScoredMoves(state, player);

/** Plain search with no pruning: can the player to move force a win within `depth` moves? 1 yes, -1 they lose, 0 neither. */
function forced(state, player, depth) {
  if (state.w) return state.w === C.symbolOf(player) ? 1 : -1;
  if (state.d || depth === 0) return 0;
  let best = -1;
  for (const m of C.getMoves(state, player)) {
    const nx = C.getNextState(state, player, m);
    const v = -forced(nx.state, nx.player, depth - 1);
    if (v > best) best = v;
    if (best === 1) break;
  }
  return best;
}

(async () => {
  section("The board", () => {
    const s = C.initialState();
    eq("12 pieces each", [C.count(s.b, "b"), C.count(s.b, "r")], [12, 12]);
    check("only on dark squares", s.b.split("").every((p, i) => p === "." || C.dark(i)));
    eq("black's opening moves: 7, all one step up", C.getMoves(s, 1).length, 7);
    check("each up the board", C.getMoves(s, 1).every(([a, z]) => (z >> 3) === (a >> 3) - 1));
    eq("red moves down", C.getMoves(s, 2).every(([a, z]) => (z >> 3) === (a >> 3) + 1), true);
  });

  section("Moves and jumps", () => {
    const one = { b: board({ "5,2": "b" }), q: 0, w: "", d: false };
    eq("a man steps diagonally forward", names(C.getMoves(one, 1)), names([[sq(5, 2), sq(4, 1)], [sq(5, 2), sq(4, 3)]]));
    const king = { b: board({ "4,3": "B" }), q: 0, w: "", d: false };
    eq("a king steps any diagonal way", C.getMoves(king, 1).length, 4);
    const edge = { b: board({ "4,0": "b" }), q: 0, w: "", d: false };
    eq("at the edge, one way only", C.getMoves(edge, 1).length, 1);
    const jump = { b: board({ "5,2": "b", "4,3": "r", "6,7": "b" }), q: 0, w: "", d: false };
    eq("jumping is compulsory: the only move is the jump", names(C.getMoves(jump, 1)), [[sq(5, 2), sq(3, 4)].join("-")]);
    eq("and it takes the piece jumped", C.getNextState(jump, 1, [sq(5, 2), sq(3, 4)]).state.b[sq(4, 3)], ".");
    const back = { b: board({ "3,2": "b", "4,3": "r" }), q: 0, w: "", d: false };
    check("a man can't jump backward", C.getMoves(back, 1).every((m) => C.captured(m).length === 0));
    const blocked = { b: board({ "5,2": "b", "4,3": "r", "3,4": "r" }), q: 0, w: "", d: false };
    check("nor onto a piece", C.getMoves(blocked, 1).every((m) => C.captured(m).length === 0));
    const chain = { b: board({ "7,0": "b", "6,1": "r", "4,3": "r", "2,5": "r" }), q: 0, w: "", d: false };
    eq("a chain of jumps must go on to the end", names(C.getMoves(chain, 1)), [[sq(7, 0), sq(5, 2), sq(3, 4), sq(1, 6)].join("-")]);
    const after = C.getNextState(chain, 1, [sq(7, 0), sq(5, 2), sq(3, 4), sq(1, 6)]).state;
    eq("taking all three", C.count(after.b, "r"), 0);
    eq("and then red can't move, so black has won", after.w, "b");
    const fork = { b: board({ "5,2": "b", "4,1": "r", "4,3": "r", "2,5": "r" }), q: 0, w: "", d: false };
    eq("with two ways to jump, either may be chosen (not only the longest)", names(C.getMoves(fork, 1)), names([[sq(5, 2), sq(3, 0)], [sq(5, 2), sq(3, 4), sq(1, 6)]]));
    const crown = { b: board({ "2,1": "b", "1,2": "r", "1,4": "r" }), q: 0, w: "", d: false };
    const crowned = C.getMoves(crown, 1);
    eq("a man crowned by a jump stops there, though a king could jump on", names(crowned), [[sq(2, 1), sq(0, 3)].join("-")]);
    eq("and is a king now", C.getNextState(crown, 1, crowned[0]).state.b[sq(0, 3)], "B");
    const step = C.getNextState({ b: board({ "1,2": "b", "7,0": "r" }), q: 0, w: "", d: false }, 1, [sq(1, 2), sq(0, 1)]).state;
    eq("a man stepping onto the far row is crowned too", step.b[sq(0, 1)], "B");
    const kingJump = { b: board({ "3,3": "B", "4,4": "r", "2,2": "r" }), q: 0, w: "", d: false };
    eq("kings jump both ways", C.getMoves(kingJump, 1).length, 2);
    const loop = { b: board({ "4,1": "B", "3,2": "r", "3,4": "r", "5,2": "r", "5,4": "r" }), q: 0, w: "", d: false };
    check("a king can jump a ring of pieces, each only once", C.getMoves(loop, 1).every((m) => new Set(C.captured(m)).size === C.captured(m).length) && Math.max(...C.getMoves(loop, 1).map((m) => C.captured(m).length)) === 4);
  });

  section("Winning, losing and drawing", () => {
    const stuck = C.stateFor(board({ "0,1": "r", "1,0": "b", "1,2": "b", "2,3": "b" }), 2);
    eq("a side with no move has lost, pieces or not", stuck.w, "b");
    let s = { b: board({ "4,3": "B", "0,1": "R" }), q: C.DRAW_PLIES - 1, w: "", d: false };
    s = C.getNextState(s, 1, [sq(4, 3), sq(3, 2)]).state;
    eq("40 moves each with no capture and no man moving is a draw", [s.d, C.isOver(s)], [true, true]);
    const reset = C.getNextState({ b: board({ "5,2": "b", "0,1": "R" }), q: 50, w: "", d: false }, 1, [sq(5, 2), sq(4, 1)]).state;
    eq("a man's move starts the count again", reset.q, 0);
  });

  section("Saved games", () => {
    eq("nothing saved: a new game", C.normalize(null), C.initialState());
    eq("a broken board: a new game", C.normalize({ b: "zz" }), C.initialState());
    const odd = ".".repeat(64).split("");
    odd[0] = "b"; odd[sq(5, 2)] = "b"; odd[sq(2, 1)] = "r";
    const n = C.normalize({ b: odd.join(""), q: 5 });
    eq("pieces on light squares are dropped", n.b[0], ".");
    eq("the count is kept", n.q, 5);
    eq("a man on the far row is a king", C.normalize({ b: board({ "0,1": "b", "7,0": "r" }) }).b[1], "B");
  });

  section("Scoring", () => {
    const s = C.initialState();
    eq("an even start", C.promise(s.b, "b"), C.promise(s.b, "r"));
    check("a king beats a man", C.promise(board({ "4,3": "B" }), "b") > C.promise(board({ "4,3": "b" }), "b"));
    const won = C.stateFor(board({ "0,1": "r", "1,0": "b", "1,2": "b", "2,3": "b" }), 2);
    eq("a win scores WIN plus the moves left", C.getStateScore(won, 1, 4), C.WIN + 4);
    eq("a loss nothing", C.getStateScore(won, 2, 4), 0);
  });

  await section("MinnieMax against a plain search", async () => {
    const rnd = seeded(5);
    let tried = 0, agree = 0;
    for (let k = 0; k < 400 && tried < 30; k++) {
      // A few random pieces: endings where something can be forced quickly.
      const pieces = {};
      const add = (p) => { for (;;) { const i = Math.floor(rnd() * 64); if (C.dark(i) && !pieces[`${i >> 3},${i & 7}`]) { pieces[`${i >> 3},${i & 7}`] = p; return; } } };
      ["b", "B", "r", "R"].forEach((p) => { if (rnd() < 0.6) add(p); });
      add("b"); add("r");
      const state = C.stateFor(board(pieces), 1);
      if (C.isOver(state)) continue;
      const truth = forced(state, 1, 5);
      if (truth === 0) continue;
      tried++;
      const best = (await search(state, 1, 5))[0];
      if ((C.outcome(best.score) === "win") === (truth === 1) && (C.outcome(best.score) === "lose") === (truth === -1)) agree++;
    }
    check(`endings with a forced result within 5 moves: MinnieMax finds the same (${tried} positions)`, tried >= 20 && agree === tried, [agree, tried]);
    const take = { b: board({ "5,2": "b", "4,3": "r", "0,7": "r", "7,0": "b" }), q: 0, w: "", d: false };
    eq("it takes what it must", (await search(take, 1, 4))[0].move, [sq(5, 2), sq(3, 4)]);
  });

  section("Random games", () => {
    const fuzz = Number(process.env.FUZZ) || 200;
    const rnd = seeded(9);
    let ok = 0;
    for (let g = 0; g < fuzz; g++) {
      let state = C.initialState(), player = 1, plies = 0, fine = true;
      while (!C.isOver(state) && plies < 400) {
        const moves = C.getMoves(state, player);
        if (!moves.length) { fine = false; break; }
        const m = moves[Math.floor(rnd() * moves.length)];
        const before = C.count(state.b, "b") + C.count(state.b, "r");
        const nx = C.getNextState(state, player, m);
        const after = C.count(nx.state.b, "b") + C.count(nx.state.b, "r");
        if (before - after !== C.captured(m).length) fine = false;
        if (nx.state.b.split("").some((p, i) => p !== "." && !C.dark(i))) fine = false;
        ({ state, player } = nx);
        plies++;
      }
      if (fine && C.isOver(state)) ok++;
    }
    check(`games end in a win or a draw, pieces only on dark squares, captures as counted (${fuzz} games)`, ok === fuzz, ok);
  });

  {
    /* ---------- the last move, marked on the board ---------- */
    const G = require("../checkers.js");
    let wrong = 0, found = 0, all = 0;
    for (let g = 0; g < 30; g++) {
      const history = [{ state: G.initialState(), player: 1 }];
      for (let k = 0; k < 60; k++) {
        const { state, player } = history[history.length - 1], moves = G.isOver(state) ? [] : G.getMoves(state, player);
        if (!moves.length) break;
        const m = moves[Math.floor(Math.random() * moves.length)], next = G.getNextState(state, player, m);
        history.push(next);
        const last = G.lastMove(history);
        all++;
        if (last === null || !(last[0] === m[0] && last[last.length - 1] === m[m.length - 1])) wrong++;
        else found++;
      }
    }
    eq("the last move is found in random games", wrong, 0);
    check("every time", found === all, { found, all });
    const start = { state: G.initialState(), player: 1 };
    eq("no last move in a new game", G.lastMove([start]), null);
    eq("or when nothing changed", G.lastMove([start, start]), null);
  }

  done();
})();
