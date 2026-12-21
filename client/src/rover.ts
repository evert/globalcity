// The rover levels' own page (/rover, rover.html): the rover test yard's levels and its sandbox, played without the game
// (no map, no server, no account). The yard's own panel (roveryard.ts) over the whole window, kept in the browser
// (roverlocal.ts); a link to the game in its head.
import { copy } from '@globalcity/shared';
import { Panels } from './panels.ts';
import { LOCAL_KEY, LocalYard } from './roverlocal.ts';
import { RoverYardPanel } from './roveryard.ts';

let store: Storage | null = null;
try {
  store = localStorage;
} catch {
  /* (none: it plays, keeping nothing) */
}
const yard = new LocalYard(store);
// (another tab solved a level, saved a program)
addEventListener('storage', (e) => {
  if (e.key === null || e.key === LOCAL_KEY) yard.reload();
});
const panel = new RoverYardPanel(yard, new Panels(), true);
const game = document.createElement('a');
game.className = 'ry-game';
game.href = '/';
game.textContent = copy.roverYard.page.game;
panel.head.append(game);
document.title = copy.roverYard.panel.title;
document.getElementById('app')!.append(panel.root);
panel.open();
