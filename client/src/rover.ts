// The rover levels' own page (/rover, rover.html): the rover test yard's levels and its sandbox, played without the game
// (no map, no city, no account to begin with). The yard's own panel (roveryard.ts) over the whole window, kept in the
// browser (roverlocal.ts); once a level is solved, a button to join the leaderboards: the player becomes a GlobalCity
// mayor (without a city), and the yard is theirs on the server too (roveronline.ts). A browser that has a mayor
// already is theirs from the start. A link to the game in its head; once every level is solved, a word of
// congratulations, once, and the way to the game, as that mayor.
import { LEVELS, SANDBOX, copy, emptySandbox, sandboxTest } from '@globalcity/shared';
import { ID_KEY, onSwitched } from './identity.ts';
import { Panels } from './panels.ts';
import { LOCAL_KEY } from './roverlocal.ts';
import { OnlineYard, YardLink } from './roveronline.ts';
import { Painter, loadArt } from './roverpaint.ts';
import { RoverYardPanel } from './roveryard.ts';

/** where it is kept that the congratulations were shown */
const DONE_KEY = 'globalcity.roverLevels.done';
/** how long after the last level is solved they show (ms): its Solved first */
const DONE_WAIT_MS = 1500;

let store: Storage | null = null;
try {
  store = localStorage;
} catch {
  /* (none: it plays, keeping nothing) */
}
const yard = new OnlineYard(store, new YardLink());
// (another tab solved a level, saved a program, or joined)
addEventListener('storage', (e) => {
  if (e.key === null || e.key === LOCAL_KEY) yard.reload();
  if (e.key === null || e.key === ID_KEY) yard.identityChanged();
});
onSwitched(() => location.reload()); // (another mayor's browser now)
const panel = new RoverYardPanel(yard, new Panels(), true);
const join = document.createElement('button');
join.type = 'button';
join.className = 'btn small ry-join hidden';
join.textContent = copy.roverYard.page.join;
join.onclick = () => {
  join.disabled = true;
  void yard.join().then(() => {
    join.disabled = false;
    showJoin();
  });
};
/** The button to join: once a level is solved, till the page is a mayor's. */
function showJoin(): void {
  join.classList.toggle('hidden', yard.joined || !Object.keys(yard.yard().solved).length);
}
yard.on('yard', showJoin);

/** Every level solved: the congratulations, once (and not for a mayor whose city has no yard: nothing would come
 *  with them). */
function done(): void {
  const solved = yard.yard().solved;
  if (!yard.carries || !LEVELS.every((l) => Object.hasOwn(solved, l.id)) || document.querySelector('.ry-done')) return;
  try {
    if (localStorage.getItem(DONE_KEY)) return;
    localStorage.setItem(DONE_KEY, '1');
  } catch {
    return;
  }
  setTimeout(showDone, DONE_WAIT_MS);
}
yard.on('yard', done);
function showDone(): void {
  const T = copy.roverYard.page.done;
  const button = (cls: string, text: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    return b;
  };
  const card = document.createElement('div');
  card.className = 'panel card ry-done';
  card.setAttribute('role', 'dialog');
  const h = document.createElement('h2');
  h.textContent = T.title;
  const p = document.createElement('p');
  p.textContent = T.text;
  const status = document.createElement('div');
  status.className = 'wstatus bad';
  const play = button('btn primary', T.play),
    close = button('btn', T.close);
  const row = document.createElement('div');
  row.className = 'row';
  row.append(play, close);
  card.append(h, p, row, status);
  loadArt(() => {
    const c = new Painter(SANDBOX, sandboxTest(emptySandbox())).icon(0, 0, 'rover');
    c.className = 'ry-doneicon';
    card.prepend(c);
  });
  const shut = (): void => card.remove();
  close.onclick = shut;
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') shut();
  });
  // (to the game as this mayor: joined first, and all of it on the server)
  play.onclick = async () => {
    play.disabled = close.disabled = true;
    status.textContent = '';
    const ok = (await yard.join()) && (await yard.whenSynced());
    if (ok) return void location.assign('/');
    play.disabled = close.disabled = false;
    status.textContent = T.offline;
  };
  document.body.append(card);
  play.focus();
}
const game = document.createElement('a');
game.className = 'ry-game';
game.href = '/';
game.textContent = copy.roverYard.page.game;
panel.head.append(join, game);
document.title = copy.roverYard.page.title;
document.getElementById('app')!.append(panel.root);
showJoin();
done();
yard.start();
panel.open();
