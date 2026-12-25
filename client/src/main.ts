// Bootstrap: load the assets, connect, and wire net <-> state <-> map <-> renderer <-> ui <-> input. There is one of
// each for as long as the page is open. The game is one simulation; which of its worlds is on the screen is a matter of
// where we look: `travel` asks the server for another world's map (net.ts watch), and when that comes the map, the
// renderer, the UI and the input start afresh on it (AppState's 'world' event) while the game's state goes on. Flying to
// another world in space is going there (GlobeHost.arrived); the address follows (?world=..., pushed: Back goes back).
import type { ChunkFrame, FlightInfo, ServerMsg, WorldId } from '@globalcity/shared';
import {
  withDrops,
  groundLegAt,
  arrivesAt,
  chunkKey,
  flightStage,
  configureWorld,
  isWorldId,
  CHUNK,
  FLIGHT_MS,
  HOME_MS,
  WORLD_W,
  WORLD_H,
  copy,
} from '@globalcity/shared';
import { setPadWaits } from './rockets.ts';
import { setGlobeClouds } from './spacetex.ts';
import { Actions } from './actions.ts';
import { BoxWindow, readBare, startBare } from './boxwindow.ts';
import { addressOf, hashFor, readHash, setWorldGoer, worldOf, type HashView, type WorldSpot } from './address.ts';
import { handleServerMsg } from './dispatch.ts';
import { loadSpriteSheet, proceduralMinimap } from './assets.ts';
import { TileSkins } from './skins.ts';
import { baseCentre, fmtDuration, watchesSun } from './moonui.ts';
import { Updater } from './updater.ts';
import { FarmUi } from './farmui.ts';
import { Input, PAINT_TOOLS, ZONE_TOOLS } from './input.ts';
import { TileMap } from './map.ts';
import { Net } from './net.ts';
import { ViewReporter } from './presence.ts';
import { Renderer } from './renderer.ts';
import { AppState } from './state.ts';
import { UI } from './ui.ts';
import { installLongPressTooltips } from './longpress.ts';
import { loadSprites, SpriteEngine } from './sprites.ts';
import { WeatherLayer, WeatherOverlay } from './weather.ts';
import { GlobeView } from './globe.ts';
import { setSeenSender } from './bodiesseen.ts';
import { PERF, perfEnd, perfNow, startPerfOverlay } from './perf.ts';
import { Scenic } from './scenic.ts';
import { Journey } from './journey.ts';
import { ShipFollow } from './followship.ts';
import { addShortcuts } from './keys.ts';

/** Dev only (?flare=earth|mars|none|any, with &ago=minutes back, &half=degrees each side): fire a solar flare once
 *  connected (a DEV_HOOKS server), and take the asking out of the address so a reload doesn't fire another. */
let devFlare: Record<string, unknown> | null = (() => {
  if (!import.meta.env.DEV) return null;
  const q = new URLSearchParams(location.search);
  const aim = q.get('flare');
  if (aim === null) return null;
  const num = (k: string) => (q.get(k) !== null && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : undefined);
  const ask = { t: 'devFlare', ...(aim === 'any' || aim === '' ? {} : { aim }), ago: num('ago'), half: num('half') };
  for (const k of ['flare', 'ago', 'half']) q.delete(k);
  history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
  return ask;
})();

/** Dev only (?asteroid=minutes, with &need=rockets): one on its way to my city, there in so long (a DEV_HOOKS server). */
let devAsteroid: Record<string, unknown> | null = (() => {
  if (!import.meta.env.DEV) return null;
  const q = new URLSearchParams(location.search),
    minutes = Number(q.get('asteroid')),
    need = Number(q.get('need'));
  if (!(minutes > 0)) return null;
  for (const k of ['asteroid', 'need']) q.delete(k);
  history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
  return { t: 'devAsteroid', minutes, ...(need > 0 ? { need } : {}) };
})();

/** Dev only (?demoLanders): a few made-up landers along the way to the Moon in space, to see how they look without
 *  launching any (one just launched, in its parking orbit, on its way out, nearing the Moon, round it), and crews on
 *  their way home (in the burn out of the Moon's orbit, coasting, nearing the Earth). */
const DEMO_LANDERS: FlightInfo[] =
  import.meta.env.DEV && new URLSearchParams(location.search).has('demoLanders')
    ? [
        ['Cape Demo', 0.15],
        ['Parkington', 1.6],
        ['Midway Falls', 24],
        ['Lunaville', 66],
        ['Tranquil Bay', 88],
        ['Homer Falls', 4.17, true],
        ['Return City', 30, true],
        ['Splash Harbour', 72, true],
      ].map(([name, h, home], i) => {
        const launchAt = Date.now() - (h as number) * 3_600_000;
        return {
          id: `demo-${i}`,
          kind: 'lander' as const,
          cityName: name as string,
          mayor: 'Demo',
          color: '#ffffff',
          ownerId: `demo-${i}`,
          n: 1,
          crew: home ? 3 : 0,
          bare: false,
          ...(home ? { from: { on: 'moon' as const }, to: { on: 'earth' as const } } : { from: { on: 'earth' as const }, to: { on: 'moon' as const } }),
          launchAt,
          arriveAt: launchAt + (home ? HOME_MS : FLIGHT_MS),
          leaveAt: null,
          endAt: null,
          cx: 10,
          cy: 10,
        };
      })
    : [];

/** A line of text in the middle of the page while the game waits for the server (before any UI exists). */
function bootNotice(): HTMLElement {
  const d = document.createElement('div');
  d.id = 'bootnotice';
  d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;color:#9fb3c8;font-family:system-ui,sans-serif;pointer-events:none';
  d.textContent = copy.app.bootNotice.connecting;
  document.body.append(d);
  return d;
}

/** Going to another world: whether Back comes back from it, and where on it to arrive (`home`: my city or base there;
 *  neither: where the camera in space is). */
interface Trip {
  world: WorldId;
  push: boolean;
  home?: boolean;
  at?: WorldSpot;
}

/** Say hello, and hold what the server sends until everything is built: what depends on the world's size (the map, the
 *  camera, the zoomed-out map) waits for the welcome, which brings it. */
async function connect(net: Net, held: ({ msg: ServerMsg } | { chunk: ChunkFrame })[]): Promise<{ world: WorldId; w: number; h: number; release(): void }> {
  const notice = bootNotice();
  const offs = [
    net.on('msg', (msg) => held.push({ msg })),
    net.on('chunk', (chunk) => held.push({ chunk })),
    net.on('status', (t) => (notice.textContent = t)),
  ];
  const { id, w, h } = await new Promise<Extract<ServerMsg, { t: 'welcome' }>['world']>((resolve) => {
    net.on('msg', (msg) => msg.t === 'welcome' && resolve(msg.world));
    net.connect();
  });
  return {
    world: id ?? 'earth',
    w,
    h,
    release: () => {
      for (const off of offs) off();
      notice.remove();
    },
  };
}

async function boot(): Promise<void> {
  if (location.hash === '#selftest') {
    const { runSelfTest } = await import('./selftest.ts');
    await runSelfTest();
    return;
  }
  const demo = location.hash === '#demo-leaderboard' || location.hash.startsWith('#demo-social') || location.hash === '#demo-ambient';
  const canvas = document.getElementById('map') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('#map canvas missing');
  installLongPressTooltips();

  // (connect first, while the assets load; the demos play offline on the default size)
  const assets = Promise.all([loadSpriteSheet(), loadSprites()]);
  const net = new Net(undefined, worldOf(location.search));
  const held: ({ msg: ServerMsg } | { chunk: ChunkFrame })[] = [];
  const welcome = demo ? null : await connect(net, held);
  const [sheet, spriteAssets] = await assets;
  welcome?.release();
  if (welcome) configureWorld(welcome.w, welcome.h);

  // ---- one of everything ----
  const state = new AppState(welcome?.world);
  const map = new TileMap();
  const minimap = proceduralMinimap();
  const weather = new WeatherLayer();
  const renderer = new Renderer(canvas, sheet, minimap, map, state, { weather });
  renderer.skins = sheet.procedural ? null : new TileSkins(sheet);
  if (renderer.skins) renderer.skins.onSheet = (look) => renderer.skinArrived(look);
  renderer.sprites = new SpriteEngine(map, spriteAssets);
  renderer.sprites.trains = () => state.here.world === 'earth';
  renderer.sprites.buildings = renderer.customs;
  renderer.resizeToWindow();
  const sky = new WeatherOverlay(canvas, renderer, weather);
  const actions = new Actions(state, net, renderer);
  const ui = new UI(state, net, renderer, actions, sheet, minimap);
  renderer.onMinimap = () => ui.refreshMinimap();
  const updater = new Updater(__BUILD_VERSION__, (reload) => ui.showUpdateBanner(reload));
  setSeenSender((ids) => net.send({ t: 'bodiesSeen', ids }));

  // ---- what is open to us ----
  let spaceHintAt = -Infinity;
  /** Is space beyond this world closed to us (no observatory yet)? `tell`: we tried to go there (say why). */
  const spaceLocked = (tell: boolean): boolean => {
    if (state.farming) return true; // (a farmer sees their land and what lies round it)
    if (state.spaceOpen) return false;
    if (tell && performance.now() - spaceHintAt > 4000) {
      spaceHintAt = performance.now();
      ui.toast(copy.app.boot.buildObservatorySeeBeyondEarth, 'info');
    }
    return true;
  };
  let lockHintAt = -Infinity;
  /** This world's flat map isn't open to us yet: the Moon's says why, the others don't zoom in further, and that's it. */
  const lockHint = (): void => {
    if (state.here.def.home !== 'base') return;
    if (performance.now() - lockHintAt < 4000) return;
    lockHintAt = performance.now();
    const m = state.myMoonBase?.inFlight[0];
    ui.toast(
      m ? copy.app.boot.moonSurfaceWhenLanderArrives(fmtDuration(arrivesAt(m) - (Date.now() + state.serverOffset))) : copy.app.boot.moonSurfaceNeedsLander,
      'info',
    );
  };

  // ---- the space view: opened from the zoomed-out map; zooming in on it (or double-clicking a spot) comes back ----
  /** every flight, the server's clock less ours, and the capsules at sea */
  const flightsNow = (): { list: readonly FlightInfo[]; offset: number; splashdowns: AppState['splashdowns']; bursts: AppState['bursts'] } => ({
    list: withDrops(DEMO_LANDERS.length ? [...state.flights, ...DEMO_LANDERS] : state.flights, Date.now() + state.serverOffset),
    offset: state.serverOffset,
    splashdowns: state.splashdowns,
    bursts: state.bursts,
  });
  renderer.flights = flightsNow; // (a click on a craft on the map: hits.ts)
  const globe: GlobeView = new GlobeView(
    canvas,
    {
      here: () => state.here.world,
      flatLocked: () => {
        if (state.canLookAt()) return false;
        lockHint();
        return true;
      },
      showFlat: (tx, ty, zoom, glideTo) => {
        showFlat({ x: tx, y: ty, zoom });
        // (zooming on in: on to the flat map's next level, as its own zoom steps go)
        if (glideTo) renderer.zoomStep(1);
      },
      spaceLocked,
      noCity: () => !state.hasCity,
      cssSize: () => ({ w: innerWidth, h: innerHeight }),
      discovered: (name) => ui.toast(copy.app.boot.youDiscovered(name), 'success'),
      view: () => (state.canLookAt() ? renderer.overlay.mode : null),
      flights: flightsNow,
      traffic: () => ({
        planes: renderer.flightLayer.interCity ? renderer.flightLayer.flights() : [],
        ships: renderer.shipLayer.voyages(),
        cargo: renderer.tradeLayer.shipsAt(),
      }),
      flares: () => ({ list: state.flares, offset: state.flaresOffset }),
      asteroid: () => ({ a: state.asteroid, leaving: state.asteroidsLeaving, offset: state.asteroidOffset }),
      sunWatch: () => watchesSun(state),
      followed: (key) => journey.followed(key),
      // (my lander in Mars orbit: its panel, on Mars' map)
      picked: (key) => ui.mars.showLander(key, true),
      landed: (key) => journey.landed(key),
      arrived: (id) => {
        if (!isWorldId(id)) return; // (Jupiter, the sun...: only to look at)
        const push = noPushFor !== id;
        noPushFor = null;
        if (id === state.here.world) stayHere(); // (back before the page got there)
        else if (id === 'earth' || state.worlds.includes(id)) travel({ world: id, push }); // (else one this server doesn't have)
      },
    },
    weather,
    renderer.aurora,
  );
  weather.start();
  /** the globe opened or closed: the UI and the address follow */
  const globeShown = (on: boolean): void => {
    ui.setGlobeShown(on);
    scheduleHash();
  };
  /** The flat map, at a place on this world. */
  const showFlat = (at: WorldSpot): void => {
    if (globe.isShown) globe.hide();
    renderer.setCamera(at.x, at.y, at.zoom);
    globeShown(false);
  };
  // a flight followed, over every view and world it goes through
  const journey = new Journey(globe, {
    state,
    renderer,
    globeShown,
    flights: flightsNow,
    spaceLocked,
    watch: (world) => travel({ world, push: true }),
    stay: () => stayHere(),
  });
  // goods on their way, followed (the Market's In transit list, their news)
  const ships = new ShipFollow({
    state,
    renderer,
    flat: () => {
      if (state.here.world !== 'earth' || !state.canLookAt()) return false;
      journey.letGo();
      if (globe.isShown) {
        globe.hide();
        globeShown(false);
      }
      return true;
    },
  });
  ui.shipFollower = ships;
  addShortcuts({ key: 'escape', run: () => journey.escape() || ships.escape() });
  // my Venus lander on its way down: followed from the ship as soon as it's heard of, as well on a page opened meanwhile
  const myDrop = (): FlightInfo | undefined => flightsNow().list.find((f) => f.drop && f.ownerId === state.me?.id);
  let followedDrop = '';
  const followDrop = (): void => {
    const f = looked && !whenHeard && state.here.world === 'venus' ? myDrop() : undefined;
    if (!f || f.id === followedDrop) return;
    followedDrop = f.id;
    if (!spaceLocked(false) || groundLegAt(f, Date.now() + state.serverOffset)) journey.follow(f.id);
  };
  ui.venus.inSpace = () => globe.supported && !spaceLocked(false);
  ui.mars.follow = (id) => {
    const f = flightsNow().list.find((x) => x.marsLand && x.ownerId === state.me?.id && (id ? x.id === id : x.kind === 'marsrover'));
    if (!f || !globe.supported || spaceLocked(false)) return false;
    journey.follow(f.id);
    return true;
  };
  let warming = 0;
  ui.venus.warm = () => {
    clearInterval(warming);
    let tries = 50;
    warming = window.setInterval(() => (globe.warm(renderer.cam) || !tries--) && clearInterval(warming), 100);
  };
  ui.venus.follow = () => {
    const f = myDrop();
    if (f) journey.follow(f.id);
    return !!f;
  };

  // ---- my farm: the same map, kept to its land (farmui.ts) ----
  const farmUi = new FarmUi({
    state,
    renderer,
    actions,
    panels: ui.panels,
    root: ui.root,
    icons: ui.icons,
    measure: () => ui.measureOverlay(),
    toast: (msg) => void ui.toast(msg, 'info'),
    refresh: () => ui.refreshFarming(),
    viewsOpen: () => ui.viewsOpen(),
    keepViewsOpen: (open) => ui.keepViewsOpen(open),
    leaveSky: () => {
      journey.letGo();
      scenic.stop();
      if (globe.isShown) globe.hide();
      globeShown(false);
      ui.clearOverlay();
    },
    goCity: () => goTo('earth', true, true),
    goWorld: () => renderer.showWorld(),
  });
  ui.farmUi = farmUi;
  ui.refreshFarming();

  // ---- the address: where the view is, kept up to date as it settles ----
  let hashTimer: ReturnType<typeof setTimeout> | null = null;
  const writeHash = (): void => {
    hashTimer = null;
    const h = hashFor(state.here.world, renderer.cam, globe.isShown ? globe : null);
    if (h === null || net.asked) return; // (on the way somewhere: once there)
    // (and the world: the address may still say the one a flight back was going to, before it turned round)
    const to = addressOf(state.here.world, h);
    if (to !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, '', to);
  };
  /** (a moment after the view stops moving: not every frame of a drag or a turn) */
  const scheduleHash = (): void => {
    if (hashTimer) clearTimeout(hashTimer);
    hashTimer = setTimeout(writeHash, 400);
  };
  /** Show a view from the address. */
  const showHashView = (v: HashView): void => {
    if (state.farming) return;
    if (v.kind === 'flat' && state.canLookAt()) return showFlat({ x: v.x, y: v.y, zoom: v.z });
    if (!globe.supported) return;
    if (v.kind === 'body' && v.id !== state.here.world && !isWorldId(v.id) && !spaceLocked(false)) globe.showBody(v.id);
    else if (v.kind === 'globe') globe.show(v.x, v.y, v.z);
    else if (v.kind === 'flat') globe.show(v.x, v.y); // (its surface not open to us yet)
    else globe.show(renderer.cam.x, renderer.cam.y);
    globeShown(true);
  };
  // a link pasted into a tab that is already open (#x=..&y=..&z=.., #globe...) goes there too; the view keeping the
  // address up to date (replaceState) doesn't fire this
  window.addEventListener('hashchange', () => {
    const v = readHash();
    if (!v) return;
    journey.letGo();
    showHashView(v);
  });

  // ---- moving between worlds ----
  /** under way to another world, till the server sends its map */
  let trip: Trip | null = null;
  /** going back (popstate): the arrival there pushes no new address */
  let noPushFor: WorldId | null = null;
  const travel = (t: Trip): void => {
    if (state.farming) return;
    trip = t;
    net.watch(t.world);
  };
  /** Stay on (or come back to) the world on the screen. */
  const stayHere = (): void => {
    trip = null;
    if (net.asked) net.watch(state.here.world);
  };
  net.on('stayed', () => (trip = null));
  /** Go to world `w` (a link, Back): in space, flying there; the page moves there as the camera arrives. `home`, `at`
   *  (the world switch, a place in the news): straight there, to that place. */
  const goTo = (w: WorldId, push: boolean, home = false, at?: WorldSpot): void => {
    if (state.farming) return;
    journey.letGo();
    if (!push) noPushFor = w;
    if (home || at) {
      if (w !== state.here.world) {
        if (globe.isShown) {
          globe.hide();
          globeShown(false);
        }
        return travel({ world: w, push, home, at });
      }
      stayHere();
      const spot = at ?? homeHere();
      if (!spot || !state.canLookAt()) return;
      if (globe.isShown) globe.hide();
      globeShown(false);
      renderer.flyTo(spot.x, spot.y, at ? at.zoom : Math.max(renderer.cam.zoom, spot.zoom), 700);
      flashAt(at);
      return;
    }
    if (w === state.here.world) {
      stayHere();
      if (!globe.isShown || globe.focusBody() === w) return;
    }
    if (!globe.supported) return travel({ world: w, push });
    if (!globe.isShown) {
      globe.show(renderer.cam.x, renderer.cam.y, renderer.cam.zoom);
      globeShown(true);
    }
    globe.flyTo(w);
  };
  setWorldGoer((w, home, at) => goTo(w, true, home, at));
  // a solar storm's line in Needs you: the Sun from the world it hits
  if (globe.supported)
    ui.stormLook = (from) => {
      if (spaceLocked(true)) return;
      journey.letGo();
      stayHere();
      if (!globe.isShown) {
        globe.show(renderer.cam.x, renderer.cam.y, renderer.cam.zoom);
        globeShown(true);
      }
      globe.flyToStorm(from);
    };
  window.addEventListener('popstate', () => {
    const w = worldOf(location.search);
    if (w !== state.here.world || net.asked || noPushFor) goTo(w, false); // (or on the way back to another, in space)
  });

  /** waiting to hear about my base before the view of the Moon can be decided */
  let whenHeard: (() => void) | null = null;
  let looked = false; // (the first view is there)
  /** Look at the world now on the screen from where the trip there was going; without one, from where the space view
   *  is, else all of it. */
  const lookRound = (t: Trip | null): void => {
    whenHeard = null;
    if (state.homeUnheard) {
      whenHeard = () => lookRound(t);
      return;
    }
    const mine = t?.home ? homeHere() : null;
    ui.setFlatLocked(!state.canLookAt());
    if (!state.canLookAt()) {
      if (globe.supported && !globe.isShown) {
        globe.show(((state.here.def.facing() + 180) / 360) * WORLD_W, WORLD_H / 2); // (the Moon: its near side)
        globeShown(true);
      }
    } else if (t?.at ?? mine) {
      showFlat((t?.at ?? mine)!);
      flashAt(t?.at);
    } else if (globe.isShown) {
      const v = globe.viewReport(); // (the flat map under it, as zooming in would find it)
      renderer.setCamera(v.x, v.y, v.zoom);
    }
  };
  /** Show which tile we came for, zoomed in on it. */
  const flashAt = (at?: WorldSpot): void => {
    if (at && at.zoom >= 2) renderer.flashTile(Math.floor(at.x), Math.floor(at.y));
  };
  /** My own place on this world: my base on the Moon, my city on the Earth. */
  const homeHere = (): WorldSpot | null => {
    const base = baseCentre(state.baseHere),
      c = state.here.myCentroid();
    if (base) return { ...base, zoom: 2 };
    return c && { x: c.cx * CHUNK, y: c.cy * CHUNK, zoom: 1 };
  };
  state.on('world', ({ world }) => {
    const t = trip?.world === world ? trip : null;
    if (t?.push) history.pushState(null, '', addressOf(world, ''));
    scenic.stop();
    globe.pageChanged();
    ui.setGlobeFocus(globe.focusBody());
    showDescents();
    lookRound(t);
    scheduleHash();
  });

  // ---- the page's own listeners ----
  document.addEventListener('visibilitychange', () => renderer.invalidate()); // sprites pause while hidden, resume on return
  window.addEventListener('resize', () => renderer.resizeToWindow());
  window.visualViewport?.addEventListener('resize', () => renderer.resizeToWindow());
  // fires after layout, with the size the canvas really has (resize events can come before it settles)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => renderer.syncSize()).observe(canvas);
  // (a few times a second: a sped-up test flight moves visibly between frames)
  setInterval(() => {
    if (globe.isShown && state.flights.length) globe.invalidate();
  }, 150);
  startPerfOverlay(() => renderer.perfGauges());

  // ---- the flat map and the globe ----
  // the view last chosen: the globe (opened, or zoomed into the flat map from) or the flat map (its button); while
  // it is the globe, zooming the flat map out past the hand-over point goes back to the globe
  const VIEW_KEY = 'globalcity.view';
  const chooseView = (v: 'globe' | 'flat'): void => {
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* (private mode) */
    }
  };
  const lastViewGlobe = (): boolean => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'globe';
    } catch {
      return false;
    }
  };
  if (globe.supported) {
    ui.onView = () => globe.invalidate();
    ui.onGlobeToggle = () => {
      journey.letGo();
      if (globe.isShown && !state.canLookAt()) {
        lockHint();
        return true;
      }
      if (globe.isShown) {
        globe.hide();
        chooseView('flat');
        scheduleHash();
        return false;
      }
      globe.show(renderer.cam.x, renderer.cam.y);
      chooseView('globe');
      scheduleHash();
      return true;
    };
    // the Missions dialog's Active tab: a flight followed in space, the globe opened for it (with an observatory)
    ui.flightFollower = {
      locked: () => spaceLocked(false),
      follow: (id, tell) => journey.follow(id, tell),
    };
    renderer.onUserZoom = (zoom, glide) => {
      if (globe.isShown || !lastViewGlobe() || !ui.globeUnlocked || zoom >= globe.handoverZoom()) return;
      // over to the globe at the flat map's scale (it starts out as the flat map's own picture), gliding on from there
      renderer.stopZoomGlide();
      globe.show(renderer.cam.x, renderer.cam.y, zoom);
      if (glide) globe.glideToZoom(glide.to);
      globeShown(true);
    };
    // anything that flies the flat map into a city (My city, a link) closes the globe
    renderer.on('camera', () => {
      if (globe.isShown && renderer.isTileMode() && state.canLookAt() && !journey.quiet) {
        journey.letGo();
        globe.hide();
        globeShown(false);
      }
    });
  }
  // scenic mode (a hidden shortcut, Shift+Alt+S): no UI, the camera drifting over the cities; on the flat map only
  const scenic = new Scenic(renderer, state, () => {
    if (!state.canLookAt()) return false;
    journey.letGo();
    if (globe.isShown) {
      globe.hide();
      globeShown(false);
    }
    return true;
  });
  addShortcuts({ code: 'KeyS', shift: true, alt: true, run: () => scenic.toggle() });
  // an Alt+drag on the map: a popup over the box, showing those tiles alone (boxwindow.ts)
  const bare = readBare(location.search);
  if (!bare) BoxWindow.attach(renderer, () => state.canLookAt() && !state.farming && !globe.isShown && !scenic.active);

  // ---- flights: their dots on the globe move, and the rocket on the launching city's spaceport lifts off ----
  // the clouds on the globe come with a weather satellite at work (the flat map's weather is everyone's)
  setGlobeClouds(() => {
    const me = state.me?.id,
      now = Date.now() + state.serverOffset;
    return state.flights.some((f) => f.ownerId === me && f.kind === 'weather' && flightStage(f, now) === 'there');
  });
  // (looked up as the pad is drawn: the pads and claims may come after the missions)
  setPadWaits((bx, by) => {
    if (!state.pads.size) return null;
    const owner = state.here.claims.get(chunkKey(Math.floor((bx + 1) / CHUNK), Math.floor((by + 1) / CHUNK)))?.ownerId;
    const p = owner ? state.pads.get(owner) : undefined;
    if (!p) return null;
    const off = state.serverOffset;
    // (what it launched, for its own rocket: as the server says, else from its flight, for a wait from before it did)
    const kind = p.kind ?? state.flights.find((f) => f.ownerId === owner && f.launchAt === p.launchAt)?.kind;
    return {
      launchAt: p.launchAt - off,
      readyAt: p.readyAt - off,
      ...(p.orderAt !== undefined ? { orderAt: p.orderAt - off } : {}),
      ...(kind ? { kind } : {}),
    };
  });
  /** Those coming down on the world on the screen: capsules to the Earth's sea, landers to the Moon or to
   *  Venus. */
  const showDescents = (): void => {
    const { arrivals } = state.here.def;
    if (arrivals === 'splashdowns') renderer.splashLayer.set(state.splashdowns, state.flights, state.serverOffset);
    if (arrivals === 'landings') renderer.landingLayer.set(state.flights, state.serverOffset);
    if (arrivals === 'venus')
      renderer.venusLayer.set(state.venusLanders, state.venusOlder, state.venusSmoke, state.serverOffset, state.myVenusJob(), state.me?.id);
    // (over the ground the space view has it over)
    renderer.bursts =
      state.here.world === 'earth' ? state.bursts.map((b) => ({ key: b.f.id, at: b.at - state.serverOffset, spot: globe.craftTile(b.f.id) })) : [];
    renderer.wakeForDescents();
    renderer.invalidate();
  };
  state.on('moon', () => {
    showDescents();
    globe.invalidate();
    ui.setFlatLocked(!state.canLookAt());
    if (!state.homeUnheard) whenHeard?.();
    followDrop();
  });
  state.on('flares', () => {
    if (devFlare && net.send(devFlare as unknown as Parameters<typeof net.send>[0])) devFlare = null;
    renderer.setFlares(state.flares, state.flaresOffset);
    globe.invalidate();
  });
  state.on('stats', () => {
    if (devAsteroid && state.hasCity && net.send(devAsteroid as unknown as Parameters<typeof net.send>[0])) devAsteroid = null;
  });
  state.on('asteroid', () => {
    renderer.setAsteroid(state.asteroid, state.asteroidOffset);
    globe.invalidate();
  });
  state.on('mars', () => {
    ui.setFlatLocked(!state.canLookAt());
    if (!state.homeUnheard) whenHeard?.();
    renderer.invalidate();
  });
  state.on('venus', () => {
    if (state.here.world === 'venus') showDescents();
    ui.setFlatLocked(!state.canLookAt());
    if (!state.homeUnheard) whenHeard?.();
  });
  // (a landing opens it, with nothing more to hear of it)
  setInterval(() => ui.setFlatLocked(!state.canLookAt()), 1000);

  // ---- input ----
  const input = new Input(renderer, state, actions, {
    onQueryClick: (x, y) => ui.queryPendingAt(x, y),
    // (what was drawn over the tiles: hits.ts)
    onHit: (hit, x, y) => {
      if (hit.kind === 'flight') {
        // (my lander coming down: its panel)
        if (!(state.here.world === 'mars' && ui.mars.showLander(hit.ref))) ui.showFlight(hit.ref, x, y);
      } else if (hit.kind === 'trade') ui.showShipment(hit.ref, x, y);
      else if (hit.kind === 'passenger') ui.showPassengerTrain(hit.ref, x, y);
      else if (hit.kind === 'marsRover') ui.mars.showRover(hit.ref, x, y);
      else if (hit.kind === 'marsSite') ui.mars.showSite(hit.ref, x, y);
      else if (hit.kind === 'marsGoal') ui.mars.showGoal(hit.ref, x, y);
      else if (hit.kind === 'disaster') ui.showDisaster(hit.ref, x, y);
      else if (hit.kind === 'thing') {
        // (a cow or a tractor on my farm: its field's or pasture's panel, as the ground's)
        if (!farmUi.click(hit.tx, hit.ty)) ui.showThing(hit.ref, hit.tx, hit.ty, x, y);
      } else if (hit.kind === 'plane' || hit.kind === 'ship') ui.showVehicle(hit, x, y);
    },
    onFollow: (id) => journey.follow(id),
    onFollowShipment: (id) => ships.follow(id),
    onClearOverlay: () => ui.clearOverlay(),
    onHome: () => ui.goHome(),
    onInteract: () => ui.hideQuery(),
    onPickTile: (x, y) => {
      if (farmUi.click(x, y)) {
        ui.hideQuery();
        return true;
      }
      if (state.here.world === 'mars') {
        if (!ui.plotPicker.pick(x, y) && !ui.mars.pick(x, y)) return false;
        ui.hideQuery();
        return true;
      }
      if (state.here.world !== 'venus' || !ui.venus.pick(x, y)) return false;
      ui.hideQuery();
      return true;
    },
    onTouchTarget: (t) => ui.setTouchTarget(t),
    onTouchPlan: (p) => ui.setTouchPlan(p),
  });
  ui.onTouchBuild = () => input.confirmTouch();
  ui.onTouchCancel = () => input.clearTouchTarget();
  state.on('tool', () => {
    input.clearTouchTarget();
    // once, on a touch screen: how drawing and moving the map work with a drawing tool
    const tool = state.tool;
    if (!(PAINT_TOOLS.has(tool) || ZONE_TOOLS.has(tool)) || !window.matchMedia('(pointer: coarse)').matches) return;
    try {
      if (localStorage.getItem('globalcity.drawHint')) return;
      localStorage.setItem('globalcity.drawHint', '1');
    } catch {
      /* no storage: show it anyway */
    }
    ui.toast(copy.app.boot.drawWithOneFingerMove, 'info');
  });

  // ---- what we tell the server of where we look: the chunks on the screen, and our view for the others (max 4/s) ----
  let lastSubKey = '';
  const updateSubscription = (): void => {
    const chunks = renderer.desiredSubscription();
    const key = chunks.map(([x, y]) => `${x},${y}`).join(';');
    if (key === lastSubKey || !net.send({ t: 'sub', chunks })) return;
    lastSubKey = key;
    renderer.subscribed = new Set(chunks.map(([x, y]) => chunkKey(x, y)));
    renderer.invalidate();
  };
  renderer.on('settle', updateSubscription);
  renderer.on('settle', scheduleHash);
  const view = new ViewReporter(net, renderer);
  // the globe: other players on it, and while it is open it is what we report as our view (and what the address says)
  view.globe = globe;
  globe.presence = renderer.presence;
  globe.onView = () => {
    view.poke();
    scheduleHash();
  };
  // the corner's switches follow what the globe looks at (Globe: a world with a flat map; Weather: the Earth)
  globe.onFocus = (body) => ui.setGlobeFocus(body);
  globe.onCockpit = (on) => ui.setCockpit(on);
  state.on('presence', () => globe.invalidate());
  renderer.on('camera', () => view.poke());
  renderer.on('camera', () => sky.poke());
  renderer.on('hover', () => view.poke());
  renderer.on('touchCursor', () => view.poke());

  // ---- network ----
  const targets = { state, map, renderer, ui, updater, predictor: actions.predictor };
  const onMsg = (msg: ServerMsg): void => {
    handleServerMsg(msg, targets);
    if (msg.t !== 'welcome' && msg.t !== 'watching') return;
    if (!net.asked) trip = null; // (there, or not let in: a new connection)
    // (the server has nothing of where we look on this map yet)
    lastSubKey = '';
    updateSubscription();
    view.reset();
    view.sendNow();
  };
  net.on('open', () => state.setConnected(true));
  net.on('close', () => state.setConnected(false));
  net.on('chunk', ({ cx, cy, tiles, terrain }) => {
    const t0 = perfNow();
    map.setChunk(cx, cy, tiles, terrain);
    perfEnd('chunk.in', t0);
  });
  net.on('msg', (msg: ServerMsg) => {
    const t0 = perfNow();
    onMsg(msg);
    if (PERF) perfEnd(`msg.${msg.t}`, t0);
  });

  // ---- the first view: the address's (a link), else the whole world, or the globe ----
  const linked = readHash();
  renderer.showWorld();
  if (linked?.kind === 'flat') renderer.setCamera(linked.x, linked.y, linked.z);
  if (bare) startBare(renderer, bare, linked?.kind === 'flat' ? linked : null);
  // what came before everything was built (the welcome and what followed it), in order
  state.setConnected(net.connected);
  for (const e of held.splice(0)) {
    if ('msg' in e) onMsg(e.msg);
    else map.setChunk(e.chunk.cx, e.chunk.cy, e.chunk.tiles, e.chunk.terrain);
  }
  const firstLook = (): void => {
    whenHeard = null;
    looked = true;
    if (state.farming) return;
    if (linked) showHashView(linked);
    else if (state.here.world === 'venus' && state.canLookAt() && state.myVenus?.ship) chooseView('flat'); // (its map, where my landers go down)
    else if (globe.supported && state.canLookAt() && !state.here.myChunks().length && !renderer.isTileMode()) {
      // with nothing of mine here: the globe, turning slowly
      globe.show(((state.here.def.facing() + 180) / 360) * WORLD_W, WORLD_H / 2); // (on the equator: no hemisphere first)
      globe.spin();
      globeShown(true);
      chooseView('globe');
    } else if (!bare && globe.supported && state.canLookAt() && lastViewGlobe() && ui.globeUnlocked && !renderer.isTileMode()) {
      // the globe was the view last chosen (the app opens without an address's view): there again, over my own place
      const mine = homeHere();
      globe.show(mine?.x ?? renderer.cam.x, mine?.y ?? renderer.cam.y);
      globeShown(true);
    }
    lookRound(null);
    looked = true;
    followDrop();
  };
  if (demo) {
    // offline demo with synthetic data (for screenshots / eyeballing the leaderboard / social UI)
    void import('./selftest.ts').then(({ demoLeaderboard, demoSocial, demoAmbient }) => {
      if (location.hash === '#demo-ambient') demoAmbient(targets);
      else if (location.hash.startsWith('#demo-social')) demoSocial(targets, location.hash.endsWith('-overview'));
      else demoLeaderboard(targets);
    });
  } else if (state.homeUnheard) whenHeard = firstLook;
  else firstLook();
  ui.resume.fromLink();
  // for debugging in the console
  (window as unknown as { gc: unknown }).gc = { state, map, net, renderer, actions, ui, globe, input, journey };
  scheduleHash();
}

// Offline fallback page (and what makes the game installable as an Android app); not during self-tests.
if ('serviceWorker' in navigator && !location.hash.startsWith('#selftest')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* not fatal */
    });
  });
}

boot().catch((err) => {
  console.error(err);
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;color:#ff5f5f;font-family:monospace;background:#0b0f17';
  d.textContent = copy.app.misc.globalcityFailedStart((err as Error).message);
  document.body.append(d);
});
