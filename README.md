# Checkers Helper

1. Go here: https://bracketdash.github.io/checkers/
2. Play the game as normal, by American rules: tap a piece, then where to move it. For a chain of jumps, tap each landing in turn. Black goes first, from the bottom of the board. The piece slides there, one jump at a time, and the ones it takes go as they're jumped. The last move is marked in yellow, where the piece was and where it went. The arrow at the top right switches between normal and fast animations. (If your device is set to reduce motion, the pieces just change places.) Sitting on Red's side? Tap the arrows above the board to turn it around.
3. Only pieces that can move can be tapped, and when a jump is there to be made, only the pieces that can jump: jumping is compulsory.
4. See the best next move: the ringed piece goes to the faint one, stopping on the small marks along the way for a chain of jumps. The hint says how the game will go: a forced win (and how soon), or the best try when it's lost.
5. To match a game already in progress, tap Edit board, tap dark squares to change them (black, black king, red, red king, empty), then tap Done. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
6. Or play against MinnieMax: the control bar has a row for each player: P1 for Black (who moves first) and P2 for Red. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. *Highlight best move*, under the rows, shows you the best move on your turns; untick it to play on your own. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

The rules are American checkers (English draughts): men move one square diagonally forward and kings both ways; a jump must be taken when there is one, and a chain of jumps must go on to the end, though with several jumps any may be chosen; a man reaching the far row is crowned, and that ends its move. A player who can't move loses. The game is a draw when the same position comes up three times, or after 40 moves each with no jump and no man moving.

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds. Checkers has few moves to choose from each turn, so it looks around 10 moves ahead, and sees jumps, traps and forced wins that far. Beyond that it judges a board by material (a king is worth 1.7 men), how far the men have come, the back row still guarding against kings, and men in the middle.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the pieces, the help window and the light / dark / system switch. Playset's utils plugin moves between squares with the arrow keys. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `checkers.js` (the rules and scoring) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/checkers.test.js` checks that the last move is found in random games. It also checks moves, compulsory jumps, chains of jumps, crowning (which ends a jump), kings, losing with no move, the draw rule and old saves, checks MinnieMax against a plain search on endings with a forced result, and plays random games. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
