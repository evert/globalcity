// Routes server messages into state / map / renderer / ui. Shared by main.ts and the self test
// so synthetic messages take exactly the same path as real ones.
import { syncSeen } from './bodiesseen.ts';
import { CHUNK, WORLD_W, WORLD_H, configureWorld, type ServerMsg } from '@globalcity/shared';
import { FarmModel } from './farm.ts';
import type { TileMap } from './map.ts';
import type { Renderer } from './renderer.ts';
import { setReleaseIdleCities, type AppState } from './state.ts';
import type { UI } from './ui.ts';

/** how long news to notice (a disaster, `big` toasts) stays up */
const BIG_TOAST_MS = 60_000;

export interface DispatchTargets {
  state: AppState;
  map: TileMap;
  renderer: Renderer;
  ui: UI;
  updater?: { onVersion(v: string): void };
  /** build predictions, settled by 'built' */
  predictor?: { ack(seq: number, ok: boolean): void; clear(): void };
}

/** What comes of a map from here on is `world`'s. Another world than the one on the screen, or that one after we were
 *  elsewhere: nothing of the map we had stays. (The same world again, as a connection comes back: its map stays up
 *  while it comes afresh.) */
function watching({ world, claims }: Extract<ServerMsg, { t: 'welcome' | 'watching' }>, again: boolean, t: DispatchTargets): void {
  if (world.chunk !== CHUNK) console.warn('[main] the server uses another chunk size', world);
  const { state, map, renderer } = t;
  const id = world.id ?? 'earth';
  t.predictor?.clear();
  renderer.setDisasters([]); // (told only when there are any)
  if (again && id === state.here.world) {
    state.replaceClaims(claims);
    if (world.w === WORLD_W && world.h === WORLD_H) return;
    // the server now plays on another world than the one this page was built for: start over on it
    console.warn('[main] the server world changed size, reloading', world);
    location.reload();
    return;
  }
  configureWorld(world.w, world.h);
  map.clear();
  state.lookAt(id, claims); // (and the renderer, the UI and main.ts with it: the 'world' event)
}

export function handleServerMsg(msg: ServerMsg, t: DispatchTargets): void {
  const { state, map, renderer, ui, updater, predictor } = t;
  switch (msg.t) {
    case 'welcome': {
      const { token: _token, ...me } = msg.player;
      setReleaseIdleCities(msg.releaseIdleCities ?? true);
      state.setWorlds(msg.worlds ?? ['earth']);
      state.setMe(msg.visitor && me.id === 'visitor' ? null : me); // (an onlooker is nobody)
      watching(msg, true, t);
      state.setStats(msg.stats);
      state.setTime(msg.time, msg.online);
      if (msg.testDisasters) ui.enableTestDisasters();
      ui.enableRoutesView(msg.routeCheck === true);
      syncSeen(msg.bodiesSeen);
      break;
    }
    case 'watching':
      watching(msg, false, t);
      break;
    case 'tiles':
      map.applyTiles(msg.u);
      break;
    case 'built':
      predictor?.ack(msg.seq, msg.ok);
      break;
    case 'disasters':
      renderer.setDisasters(msg.list);
      break;
    case 'flares':
      state.setFlares(msg.list, msg.now);
      renderer.invalidate();
      break;
    case 'asteroid':
      state.setAsteroid(msg.asteroid, msg.now, msg.leaving);
      break;
    case 'moonBases':
      state.setMoonBases(msg.bases, msg.flights ?? [], msg.now, msg.splashdowns ?? [], msg.pads ?? [], msg.bursts ?? []);
      break;
    case 'myMoonBase':
      state.setMyMoonBase(msg.base, msg.cantLaunch, msg.cantRescue ?? null, msg.space ?? null, msg.now);
      break;
    case 'venus':
      state.setVenus(msg.landers, msg.older, msg.cities, msg.smoke, msg.now);
      break;
    case 'venusLanders':
      state.changeVenus(msg.landers, msg.gone, msg.older, msg.cities, msg.now);
      break;
    case 'myVenus':
      state.setMyVenus(msg.mine);
      break;
    case 'roverYard':
      state.setRoverYard(msg.yard);
      break;
    case 'roverBoard':
      state.setRoverBoard(msg.level, msg.board ?? null);
      break;
    case 'roverRanks':
      state.setRoverRanks(msg.ranks);
      break;
    case 'roverPrograms':
      state.setRoverPrograms(msg.programs);
      break;
    case 'marsRover':
      state.setMyMars(msg.mine, msg.now, msg.v);
      break;
    case 'marsRoverDelta':
      if (!state.changeMyMars(msg, msg.now)) ui.actions.askMarsAgain('mine');
      break;
    case 'marsSites':
      state.setMarsSites(msg.sites);
      break;
    case 'marsBases':
      state.setMarsBases(msg.bases, msg.now, msg.cleared);
      break;
    case 'marsBase':
      state.setMyBase(msg.base, msg.now);
      break;
    case 'marsMachine':
      state.setMarsMachine(msg.id, msg.mine, msg.now);
      break;
    case 'marsStats':
      state.setMarsCities(msg.cities);
      break;
    case 'marsRovers':
      state.setMarsRovers(msg.rovers, msg.wrecks, msg.now, msg.shields, msg.v);
      break;
    case 'marsRoversDelta':
      if (!state.changeMarsRovers(msg, msg.now)) ui.actions.askMarsAgain('map');
      break;
    case 'venusRecord':
      state.setVenusRecord(msg.record);
      break;
    case 'venusSpot':
      ui.venus.setSpot(msg);
      break;
    case 'onlineMayors':
      ui.onlineMayors.show(msg.mayors);
      break;
    case 'worldStats':
      ui.showWorldStats(msg.stats);
      break;
    case 'cityHistory':
      ui.showCityHistory(msg);
      break;
    case 'emissions':
      ui.showEmissions(msg);
      break;
    case 'claim': {
      const prev = state.here.claimAt(msg.claim.cx, msg.claim.cy);
      state.setClaim(msg.claim);
      if (!prev || prev.ownerId !== msg.claim.ownerId) renderer.rebuildChunk(msg.claim.cx, msg.claim.cy);
      ui.onClaimChanged(msg.claim);
      break;
    }
    case 'claims':
      state.mergeClaims(msg.claims);
      break;
    case 'stats':
      state.setStats(msg.stats);
      break;
    case 'time':
      state.setTime(msg.time, msg.online);
      break;
    case 'freeSpot':
      ui.onFreeSpot(msg.cx, msg.cy);
      break;
    case 'query':
      ui.showQuery(msg.info);
      break;
    case 'toast':
      {
        const t = ui.toast(msg.msg, msg.kind, msg.big ? BIG_TOAST_MS : undefined, msg.place, msg.big);
        if (msg.open) ui.toastOpens(t, msg.open, msg.place);
      }
      break;
    case 'leaderboard':
      state.setLeaderboard(msg.entries, msg.me, msg.monuments);
      break;
    case 'presence':
      state.setPresence(Array.isArray(msg.players) ? msg.players : []);
      break;
    case 'crews':
      renderer.crews.set(msg.legs, msg.now, msg.all);
      renderer.invalidate();
      break;
    case 'fireHelis':
      renderer.fireHelis.set(msg.legs, msg.now, msg.all);
      renderer.invalidate();
      break;
    case 'airports':
      renderer.flightLayer.set(msg.airports, msg.now);
      renderer.invalidate();
      break;
    case 'santa':
      renderer.santaLayer.set(msg.trees, msg.now);
      renderer.invalidate();
      break;
    case 'newYear':
      renderer.fireworks.set(msg.cities, msg.now);
      renderer.invalidate();
      break;
    case 'shipping':
      renderer.shipLayer.set(msg.ports, msg.routes, msg.now);
      renderer.invalidate();
      break;
    case 'passengers':
      renderer.passengerLayer.set(msg.lines, msg.now);
      renderer.invalidate();
      break;
    case 'shipments':
      renderer.tradeLayer.set(msg.list, msg.now);
      renderer.invalidate();
      break;
    case 'market':
      ui.market.set(msg.market);
      break;
    case 'buildings':
      renderer.customs.set(msg.list);
      break;
    case 'building':
      renderer.customs.apply(msg.op, msg.b);
      break;
    case 'unclaim': {
      const prev = state.removeClaim(msg.cx, msg.cy);
      if (prev) {
        renderer.rebuildChunk(msg.cx, msg.cy);
        ui.onUnclaim(prev);
      }
      break;
    }
    case 'version':
      updater?.onVersion(msg.version);
      break;
    case 'science': {
      const { t: _t, ...info } = msg;
      state.setScience(info);
      break;
    }
    case 'inbox':
      ui.inbox.set(msg.items, msg.seen, msg.now);
      break;
    case 'inboxItem':
      ui.inbox.add(msg.item);
      break;
    case 'inboxSeen':
      ui.inbox.setSeen(msg.seen);
      break;
    case 'announce':
      ui.showAnnouncement(msg.id, msg.msg, msg.level, msg.until);
      break;
    case 'announceClear':
      ui.clearAnnouncement();
      break;
    case 'settings':
      setReleaseIdleCities(msg.releaseIdleCities);
      state.replaceClaims([...state.here.claims.values()]); // redraw the claims
      break;
    case 'myFarm':
      if (msg.name) ui.actions.named(msg.name);
      state.setFarm(msg.farm ? new FarmModel(msg.farm, map, state.farm) : null);
      break;
    case 'farmDay':
      state.farm?.day(msg.day);
      state.emit('farm', undefined);
      break;
    case 'farmShow':
      renderer.farmLayer.heard(msg.list);
      renderer.invalidate();
      break;
    case 'farmOffers':
      state.setFarmOffers(msg.list);
      break;
    case 'pong':
      break;
    default:
      console.warn('[main] unknown message', msg);
  }
}
