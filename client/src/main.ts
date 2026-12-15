// Bootstrap: load assets, wire net <-> state <-> map <-> renderer <-> ui <-> input.
// The page shows one world at a time and moves between them in place: what doesn't belong to a world (the sprite
// sheet, the space view, the real weather) is made once; a world's session (its connection, state, map, renderer,
// UI, input) is made when the page gets there and let go when it leaves (session.ts). Flying to another world in
// space is going there (GlobeHost.arrived): the space view stays as it is, round what is now this world, and the
// address follows (?world=..., pushed: Back goes back).
import type { BodyId, ChunkFrame, ServerMsg, WorldId } from '@globalcity/shared';
import { arrivesAt, chunkKey, flightStage, configureWorld, isWorldId, BODY, CHUNK, FLIGHT_MS, HOME_MS, WORLD_W, WORLD_H } from '@globalcity/shared';
import type { FlightInfo } from '@globalcity/shared';
import { setMissionLaunches } from './rockets.ts';
import { setGlobeClouds } from './spacetex.ts';
import { Actions } from './actions.ts';
import { handleServerMsg } from './dispatch.ts';
import { loadSpriteSheet, proceduralMinimap, type SpriteSheet } from './assets.ts';
import { TileSkins } from './skins.ts';
import { ON_EARTH, ON_MOON, PAGE_WORLD, setPageWorld, setWorldGoer, worldOf, type WorldSpot } from './pageworld.ts';
import { endSession, sessionShortcuts } from './session.ts';
import { baseCentre, fmtDuration } from './moonui.ts';
import { Updater } from './updater.ts';
import { Input, PAINT_TOOLS, ZONE_TOOLS } from './input.ts';
import { TileMap } from './map.ts';
import { Net } from './net.ts';
import { ViewReporter } from './presence.ts';
import { Renderer } from './renderer.ts';
import { AppState } from './state.ts';
import { UI } from './ui.ts';
import { installLongPressTooltips } from './longpress.ts';
import { loadSprites, SpriteEngine, type SpriteAssets } from './sprites.ts';
import { WeatherLayer, WeatherOverlay } from './weather.ts';
import { GlobeView } from './globe.ts';
import { setSeenSender } from './bodiesseen.ts';
import { PERF, perfEnd, perfNow, startPerfOverlay } from './perf.ts';
import { Scenic } from './scenic.ts';
import { Journey } from './journey.ts';
import { addShortcuts } from './keys.ts';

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
          home: !!home,
          launchAt,
          arriveAt: launchAt + (home ? HOME_MS : FLIGHT_MS),
          leaveAt: null,
          endAt: null,
          cx: 10,
          cy: 10,
        };
      })
    : [];

/** Where the view is, in the address's hash: the flat map's camera (#x=4207&y=855&z=1: tile coords of the view's
 *  middle and the zoom), or the space view's (#globe&x=..&y=..&z=..: this world's tile below the camera and the flat
 *  map's zoom of the same scale; #globe=jupiter: turning round another body). */
type HashView = { kind: 'flat' | 'globe'; x: number; y: number; z: number } | { kind: 'body'; id: BodyId };
function readHash(): HashView | null {
  const q = new URLSearchParams(location.hash.replace(/^#/, ''));
  const body = q.get('globe');
  if (body && body in BODY) return { kind: 'body', id: body as BodyId };
  const x = Number(q.get('x')),
    y = Number(q.get('y')),
    z = Number(q.get('z'));
  if (!q.has('x') || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || z <= 0) return null;
  return { kind: q.has('globe') ? 'globe' : 'flat', x, y, z };
}

/** The address's hash for the view now ('' for none: the whole flat map). */
function hashFor(globe: GlobeView, renderer: Renderer): string | null {
  if (globe.isShown) {
    const f = globe.focusBody();
    if (f === PAGE_WORLD) {
      const v = globe.viewReport();
      return `#globe&x=${Math.round(v.x)}&y=${Math.round(v.y)}&z=${+v.zoom.toPrecision(3)}`;
    }
    // (following a lander, flying, or at another world the page is about to move to: as it was)
    if (!f || isWorldId(f)) return null;
    return `#globe=${f}`;
  }
  const cam = renderer.cam;
  if (cam.zoom < 0.125) return '';
  return `#x=${Math.round(cam.x)}&y=${Math.round(cam.y)}&z=${+cam.zoom.toFixed(4)}`;
}

/** The address of world `w`'s page with this hash: its ?world=... (none for the Earth), the rest of the query as it
 *  was (?perf...). */
function addressOf(w: WorldId, hash: string): string {
  const q = new URLSearchParams(location.search);
  if (w === 'earth') q.delete('world');
  else q.set('world', w);
  const search = q.toString();
  return `${location.pathname}${search ? `?${search.replace(/=(?=&|$)/g, '')}` : ''}${hash}`;
}

/** A line of text in the middle of the page while the game waits for the server (before any UI exists). */
function bootNotice(): HTMLElement {
  const d = document.createElement('div');
  d.id = 'bootnotice';
  d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;color:#9fb3c8;font-family:system-ui,sans-serif;pointer-events:none';
  d.textContent = 'Connecting…';
  document.body.append(d);
  return d;
}

/** A world on show: everything made for it, let go when the page moves on (endWorld). */
interface WorldSession {
  world: WorldId;
  net: Net;
  state: AppState;
  map: TileMap;
  renderer: Renderer;
  actions: Actions;
  ui: UI;
  scenic: Scenic;
  /** The Moon's surface before my lander gets there: the globe only */
  flatLocked(): boolean;
  lockHint(): void;
  /** the globe opened or closed: the UI and the address follow */
  globeShown(on: boolean): void;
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

  // ---- what every world shares, made once ----
  const assets: Promise<[SpriteSheet, SpriteAssets]> = Promise.all([loadSpriteSheet(), loadSprites()]);
  /** the real weather (the Earth's): the Earth's flat map and, in space, the Earth's clouds and snow */
  const weather = new WeatherLayer();
  let cur: WorldSession | null = null;
  installLongPressTooltips();
  const updater = new Updater(__BUILD_VERSION__, (reload) => cur?.ui.showUpdateBanner(reload));
  startPerfOverlay(() => cur?.renderer.perfGauges() ?? {});

  let spaceHintAt = -Infinity;
  /** Is space beyond this world closed to us (no observatory yet)? `tell`: we tried to go there (say why). */
  const spaceLocked = (tell: boolean): boolean => {
    // (another world: open, its plot is no city with or without an observatory)
    if (!ON_EARTH || (cur?.state.stats?.built?.observatory ?? 0) > 0) return false;
    if (tell && performance.now() - spaceHintAt > 4000) {
      spaceHintAt = performance.now();
      cur?.ui.toast('🔭 Build an observatory to see beyond the Earth', 'info');
    }
    return true;
  };
  // the globe: opened from the zoomed-out map; zooming in on it (or double-clicking a spot) comes back to the flat map
  const globe: GlobeView = new GlobeView(
    canvas,
    {
      flatLocked: () => {
        const s = cur;
        if (!s || s.world !== PAGE_WORLD) return true; // (on the way to another world: not there yet)
        if (!s.flatLocked()) return false;
        s.lockHint();
        return true;
      },
      showFlat: (tx, ty, zoom, glideTo) => {
        const s = cur;
        if (!s) return;
        globe.hide();
        s.renderer.setCamera(tx, ty, zoom);
        s.globeShown(false);
        // (zooming on in: on to the flat map's next level, as its own zoom steps go)
        if (glideTo) s.renderer.zoomStep(1);
      },
      spaceLocked,
      cssSize: () => ({ w: innerWidth, h: innerHeight }),
      discovered: (name) => cur?.ui.toast(`🔭 You discovered ${name}!`, 'success'),
      flights: () => flightsNow(),
      followed: (key) => journey.followed(key),
      landed: (key) => journey.landed(key),
      arrived: (id) => {
        if (!isWorldId(id)) return; // (Jupiter, the sun...: only to look at)
        if (id === PAGE_WORLD) {
          cancelPending(); // (back before the page got there)
          noPushFor = null;
          return;
        }
        if (id !== 'earth' && !cur?.state.worlds.includes(id)) return; // (a world this server doesn't have)
        const push = noPushFor !== id;
        noPushFor = null;
        void openWorld(id, { push });
      },
    },
    weather,
  );

  /** every flight, the server's clock less ours, and the capsules at sea */
  const flightsNow = (): { list: readonly FlightInfo[]; offset: number; splashdowns: AppState['splashdowns'] } => {
    const list = cur?.state.flights ?? [];
    return {
      list: DEMO_LANDERS.length ? [...list, ...DEMO_LANDERS] : list,
      offset: cur?.state.serverOffset ?? 0,
      splashdowns: cur?.state.splashdowns ?? [],
    };
  };
  // a flight followed, over every view and world it goes through
  const journey = new Journey(globe, {
    session: () => cur,
    flights: flightsNow,
    spaceLocked,
    openWorld: (w, gate) => openWorld(w, { push: true, gate }),
    cancelOpen: () => cancelPending(),
  });
  addShortcuts({ key: 'escape', run: () => journey.escape() });

  // ---- the address: where the view is, kept up to date as it settles ----
  let hashTimer: ReturnType<typeof setTimeout> | null = null;
  const writeHash = (): void => {
    hashTimer = null;
    const s = cur;
    if (!s || s.world !== PAGE_WORLD) return;
    const h = hashFor(globe, s.renderer);
    if (h === null || pendingNet) return; // (on the way somewhere: once there)
    // (and the world: the address may still say the one a flight back was going to, before it turned round)
    const to = addressOf(PAGE_WORLD, h);
    if (to !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, '', to);
  };
  /** (a moment after the view stops moving: not every frame of a drag or a turn) */
  const scheduleHash = (): void => {
    if (hashTimer) clearTimeout(hashTimer);
    hashTimer = setTimeout(writeHash, 400);
  };

  // ---- moving between worlds ----
  /** the session on its way (connected, waiting for its welcome), superseded by the next */
  let gen = 0;
  let pendingNet: Net | null = null;
  /** going back (popstate): the arrival there pushes no new address */
  let noPushFor: WorldId | null = null;
  const cancelPending = (): void => {
    if (!pendingNet) return;
    gen++;
    pendingNet.close();
    pendingNet = null;
  };
  /** Go to world `w` (a link, Back): in space, flying there; the page moves there as the camera arrives. */
  const goTo = (w: WorldId, push: boolean, home = false, at?: WorldSpot): void => {
    const s = cur;
    journey.letGo();
    if (!push) noPushFor = w;
    if ((home || at) && w !== PAGE_WORLD) {
      // the world switch: straight there, to my own place on it (startWorld: arriveHome), or to the place asked for
      if (globe.isShown) globe.hide();
      void openWorld(w, { push, home: !at, at });
      return;
    }
    if (at && s) {
      // (already there: the flat map, at that place)
      if (globe.isShown) globe.hide();
      s.globeShown(false);
      s.renderer.flyTo(at.x, at.y, at.zoom, 700);
      return;
    }
    if (w === PAGE_WORLD) {
      cancelPending();
      if (!globe.isShown || globe.focusBody() === w) return;
    }
    if (!s || !globe.supported) {
      void openWorld(w, { push });
      return;
    }
    if (!globe.isShown) {
      globe.show(s.renderer.cam.x, s.renderer.cam.y, s.renderer.cam.zoom);
      s.globeShown(true);
    }
    globe.flyTo(w);
  };
  setWorldGoer((w, home, at) => goTo(w, true, home, at));
  window.addEventListener('popstate', () => {
    const w = worldOf(location.search);
    if (w !== PAGE_WORLD || pendingNet) goTo(w, false);
  });

  // ---- the page's own listeners, for whichever world is on show ----
  document.addEventListener('visibilitychange', () => cur?.renderer.invalidate()); // sprites pause while hidden, resume on return
  window.addEventListener('resize', () => cur?.renderer.resizeToWindow());
  window.visualViewport?.addEventListener('resize', () => cur?.renderer.resizeToWindow());
  // fires after layout, with the size the canvas really has (resize events can come before it settles)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => cur?.renderer.syncSize()).observe(canvas);
  // (a few times a second: a sped-up test flight moves visibly between frames)
  setInterval(() => {
    if (globe.isShown && cur?.state.flights.length) globe.invalidate();
  }, 150);
  // a link pasted into a tab that is already open (#x=..&y=..&z=.., #globe...) goes there too; the view keeping the
  // address up to date (replaceState) doesn't fire this
  window.addEventListener('hashchange', () => {
    const s = cur;
    const v = readHash();
    if (!s || !v) return;
    journey.letGo();
    showHashView(s, v);
  });
  /** Show a view from the address. */
  const showHashView = (s: WorldSession, v: HashView): void => {
    if (v.kind === 'flat' && !s.flatLocked()) {
      s.renderer.setCamera(v.x, v.y, v.z);
      if (globe.isShown) {
        globe.hide();
        s.globeShown(false);
      }
      return;
    }
    if (!globe.supported) return;
    if (v.kind === 'body' && v.id !== PAGE_WORLD && !isWorldId(v.id) && !spaceLocked(false)) globe.showBody(v.id);
    else if (v.kind === 'globe') globe.show(v.x, v.y, v.z);
    else if (v.kind === 'flat') globe.show(v.x, v.y); // (the Moon's surface not open to us yet)
    else globe.show(s.renderer.cam.x, s.renderer.cam.y);
    s.globeShown(true);
  };

  /** Connect to world `w` and, once it has welcomed us, move the page there (first: the page's first world). */
  const openWorld = async (w: WorldId, opts: { first?: boolean; push?: boolean; home?: boolean; at?: WorldSpot; gate?: Promise<void> } = {}): Promise<void> => {
    cancelPending();
    const my = ++gen;
    // Connect first, while the assets load: the world's size comes with the welcome, and nothing that depends on it
    // (the map, the camera, the zoomed-out map) can be built before it is known. What the server sends meanwhile is
    // kept and handled once everything is built. (The demos play offline on the default size.)
    const net = new Net(undefined, w);
    const early: ({ msg: ServerMsg } | { chunk: ChunkFrame })[] = [];
    const offEarly = [net.on('msg', (msg) => early.push({ msg })), net.on('chunk', (chunk) => early.push({ chunk }))];
    let size: Promise<{ w: number; h: number } | null> = Promise.resolve(null);
    let waiting: HTMLElement | null = null;
    if (!demo || !opts.first) {
      // (on the first world, the page has nothing else to show; later, the world we are leaving stays till then)
      if (opts.first) waiting = bootNotice();
      size = new Promise((resolve) => {
        const offStatus = net.on('status', (t) => waiting && (waiting.textContent = t));
        const off = net.on('msg', (msg) => {
          if (msg.t !== 'welcome') return;
          off();
          offStatus();
          resolve(msg.world);
        });
      });
      net.connect();
      pendingNet = net;
    }
    const [[sheet, spriteAssets], sized] = await Promise.all([assets, size]);
    // (connected ahead of time, following a flight there: till it is time, and its flights are heard of)
    if (opts.gate) {
      await opts.gate;
      for (let i = 0; i < 40 && my === gen && !early.some((e) => 'msg' in e && e.msg.t === 'moonBases'); i++) await new Promise((r) => setTimeout(r, 50));
    }
    if (my !== gen) {
      net.close(); // (superseded: another world was asked for meanwhile, or back to this one)
      return;
    }
    pendingNet = null;
    waiting?.remove();
    // ---- over to it: the world we were on goes ----
    if (cur) {
      cur.scenic.stop();
      cur.net.close();
      cur.renderer.dispose();
      endSession();
      cur.ui.root.replaceChildren();
      cur.ui.root.className = '';
      cur = null;
    }
    const arriving = PAGE_WORLD !== w;
    setPageWorld(w);
    // (a throw here reaches boot().catch on the first world; later, the console)
    if (sized) configureWorld(sized.w, sized.h);
    if (arriving && opts.push !== false) history.pushState(null, '', addressOf(w, ''));
    globe.pageChanged();
    for (const off of offEarly) off();
    cur = startWorld(w, net, sheet, spriteAssets, early, !!opts.first);
    cur.ui.setGlobeFocus(globe.focusBody());
    if (opts.at) arriveAt(cur, opts.at);
    else if (opts.home) arriveHome(cur);
  };

  /** Just switched to this world at a place (from another world's page): the flat map there. */
  const arriveAt = (s: WorldSession, at: WorldSpot): void => {
    s.renderer.setCamera(at.x, at.y, at.zoom);
    if (globe.isShown) globe.hide();
    s.globeShown(false);
  };

  /** Just switched to this world (the world switch): the flat map, at my base on the Moon or my city on the Earth, as
   *  soon as the server has said where that is. */
  const arriveHome = (s: WorldSession): void => {
    const there = (): boolean => {
      if (ON_MOON) {
        const at = baseCentre(s.state.myMoonBase ?? null);
        if (!at) return false;
        s.renderer.setCamera(at.x, at.y, 2);
      } else {
        const c = s.state.myCentroid();
        if (!c) return false;
        s.renderer.setCamera(c.cx * CHUNK, c.cy * CHUNK, 1);
      }
      if (globe.isShown) globe.hide();
      s.globeShown(false);
      return true;
    };
    if (there()) return;
    const offs = [s.state.on('moon', () => there() && offs.forEach((f) => f())), s.state.on('claims', () => there() && offs.forEach((f) => f()))];
  };

  /** Build world `w`'s session on its connection, with what came before (the welcome and what followed it). */
  const startWorld = (
    w: WorldId,
    net: Net,
    sheet: SpriteSheet,
    spriteAssets: SpriteAssets,
    early: ({ msg: ServerMsg } | { chunk: ChunkFrame })[],
    first: boolean,
  ): WorldSession => {
    setSeenSender((ids) => net.send({ t: 'bodiesSeen', ids }));
    // the corner minimap starts plain and becomes the server's whole-world map image once that loads
    const minimap = proceduralMinimap();
    const state = new AppState();
    const map = new TileMap();
    // (the real weather is the Earth's: elsewhere one that never starts)
    const renderer = new Renderer(canvas, sheet, minimap, map, state, { weather: w === 'earth' ? weather : undefined });
    renderer.skins = sheet.procedural ? null : new TileSkins(sheet);
    if (renderer.skins) renderer.skins.onSheet = (look) => renderer.skinArrived(look);
    renderer.sprites = new SpriteEngine(map, spriteAssets);
    renderer.resizeToWindow();
    const sky = new WeatherOverlay(canvas, renderer, renderer.weather);
    const actions = new Actions(state, net, renderer);
    const ui = new UI(state, net, renderer, actions, sheet, minimap);
    // The Moon's surface (its flat map) opens to a mayor once their city's lander reaches the Moon: till then its page
    // is the globe only, with the landers on their way
    const flatLocked = (): boolean => ON_MOON && !state.moonReached();
    let lockHintAt = 0;
    const lockHint = (): void => {
      if (performance.now() - lockHintAt < 4000) return;
      lockHintAt = performance.now();
      const m = state.myMoonBase?.inFlight[0];
      ui.toast(
        m
          ? `🚀 You can see the Moon’s surface once your lander arrives, in ${fmtDuration(arrivesAt(m) - (Date.now() + state.serverOffset))}`
          : '🌙 You can see the Moon’s surface once your city’s lander arrives. Launch one from a spaceport on Earth.',
        'info',
      );
    };
    const globeShown = (on: boolean): void => {
      ui.setGlobeShown(on);
      scheduleHash();
    };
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
    // the view to start on: the address's (a link), else as the page was (another world: the globe, where the
    // camera arrived), else decided below
    const linked = first ? readHash() : null;
    if (linked?.kind === 'flat') renderer.setCamera(linked.x, linked.y, linked.z);
    else if (globe.isShown) {
      const v = globe.viewReport(); // (the flat map under it, as zooming in would find it)
      renderer.setCamera(v.x, v.y, v.zoom);
    } else renderer.showWorld();
    if (globe.supported) {
      ui.onGlobeToggle = () => {
        journey.letGo();
        if (globe.isShown && flatLocked()) {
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
        follow: (id) => journey.follow(id),
      };
      renderer.onUserZoom = (zoom, glide) => {
        if (globe.isShown || !lastViewGlobe() || !ui.globeUnlocked || zoom >= globe.handoverZoom()) return;
        // over to the globe at the flat map's scale (it starts out as the flat map's own picture), gliding on from there
        renderer.stopZoomGlide();
        globe.show(renderer.cam.x, renderer.cam.y, zoom);
        if (glide) globe.glideToZoom(glide.to);
        globeShown(true);
      };
      ui.setGlobeShown(globe.isShown);
      // anything that flies the flat map into a city (Go to my city, a link) closes the globe
      renderer.on('camera', () => {
        if (globe.isShown && renderer.isTileMode() && !flatLocked() && !journey.quiet) {
          journey.letGo();
          globe.hide();
          globeShown(false);
        }
      });
    }
    // scenic mode (a hidden shortcut, Shift+Alt+S): no UI, the camera drifting over the cities; on the flat map only
    const scenic = new Scenic(renderer, state, () => {
      if (flatLocked()) return false;
      journey.letGo();
      if (globe.isShown) {
        globe.hide();
        globeShown(false);
      }
      return true;
    });
    sessionShortcuts({ code: 'KeyS', shift: true, alt: true, run: () => scenic.toggle() });
    const s: WorldSession = { world: w, net, state, map, renderer, actions, ui, scenic, flatLocked, lockHint, globeShown };
    // the landers on their way to the Moon (lunar.ts): their dots on the globe move (a redraw a second while any fly),
    // and the rocket on the launching city's spaceport lifts off when the mission does
    // (looked up as the pad is drawn: the pads and claims may come after the missions)
    // the clouds on the globe come with a weather satellite at work (the flat map's weather is everyone's)
    setGlobeClouds(() => {
      const me = state.me?.id,
        now = Date.now() + state.serverOffset;
      return state.flights.some((f) => f.ownerId === me && f.kind === 'weather' && flightStage(f, now) === 'there');
    });
    setMissionLaunches((bx, by) => {
      if (!state.flights.length) return [];
      const owner = state.claims.get(chunkKey(Math.floor((bx + 1) / CHUNK), Math.floor((by + 1) / CHUNK)))?.ownerId;
      // (the landers, and the other missions: each lifted off from its city's pad once)
      const at = new Set(state.flights.filter((m) => !m.home && m.ownerId === owner).map((m) => m.launchAt));
      return [...at].map((t) => t - state.serverOffset);
    });
    state.on('moon', () => {
      // (the capsules coming down and at sea are on the Earth's map)
      if (ON_EARTH) renderer.splashLayer.set(state.splashdowns, state.flights, state.serverOffset);
      if (ON_MOON) renderer.landingLayer.set(state.flights, state.serverOffset);
      renderer.wakeForDescents();
      renderer.invalidate();
      globe.invalidate();
      ui.setFlatLocked(flatLocked());
    });
    // on the Moon, locked: the globe (from the start facing the near side, whatever the link said)
    if (globe.supported && flatLocked()) {
      if (!globe.isShown) globe.show(WORLD_W / 2, WORLD_H / 2);
      ui.setGlobeShown(true);
      ui.setFlatLocked(true);
    }
    // a visitor without a city starts on the globe, turning slowly, facing their own part of the world (by their
    // timezone); a link to a place opens there instead, and a page that came here from another world stays as it is
    let globeDecided = !first || !!linked || !globe.supported;
    state.on('me', (me) => {
      if (globeDecided || !me) return;
      globeDecided = true;
      queueMicrotask(() => {
        if (state.ownedChunkCount() > 0 || renderer.isTileMode()) return; // (the claims come right after 'me')
        // facing the visitor's part of the Earth (by their timezone); elsewhere longitude 0 (the Moon's near side)
        const lon = ON_EARTH ? (-new Date().getTimezoneOffset() / 60) * 15 : 0;
        globe.show(((lon + 180) / 360) * WORLD_W, WORLD_H / 2); // (on the equator: no hemisphere first)
        globe.spin();
        globeShown(true);
        chooseView('globe');
      });
    });
    const input = new Input(renderer, state, actions, {
      onQueryClick: (x, y) => ui.queryPendingAt(x, y),
      onVehicleClick: (v, x, y) => ui.showVehicle(v, x, y),
      onClearOverlay: () => ui.clearOverlay(),
      onInteract: () => ui.hideQuery(),
      onCraft: (x, y, follow) => journey.pick(x, y, follow),
      onTouchTarget: (t) => ui.setTouchTarget(t),
      onTouchPlan: (p) => ui.setTouchPlan(p),
    });
    renderer.mapTiles.onUpdate = () => renderer.invalidate();
    renderer.mapTiles.onWorldImage = (img) => {
      Object.assign(minimap, { image: img, width: img.width, height: img.height, procedural: false });
      ui.refreshMinimap();
    };
    renderer.mapTiles.maybeRefresh();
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
      ui.toast('Draw with one finger · move the map with two', 'info');
    });

    // ---- subscriptions follow the camera ----
    let lastSubKey = '';
    const updateSubscription = (): void => {
      const chunks = renderer.desiredSubscription();
      const key = chunks.map(([x, y]) => `${x},${y}`).join(';');
      if (key === lastSubKey) return;
      lastSubKey = key;
      renderer.subscribed = new Set(chunks.map(([x, y]) => chunkKey(x, y)));
      net.setSubscription(chunks);
      renderer.invalidate();
    };
    renderer.on('settle', updateSubscription);
    renderer.on('settle', scheduleHash);

    // ---- presence: tell the server where we look / point (max 4/s) ----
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
    state.on('presence', () => globe.invalidate());
    renderer.on('camera', () => view.poke());
    renderer.on('camera', () => sky.poke());
    renderer.on('hover', () => view.poke());
    renderer.on('touchCursor', () => view.poke());
    state.on('me', (me) => {
      if (me) {
        view.reset();
        view.sendNow();
      }
    });

    // ---- network ----
    // Net re-sends hello + the stored subscription itself on (re)connect; just refresh the desired set.
    net.on('open', () => {
      actions.predictor.clear();
      state.setConnected(true);
      updateSubscription();
    });
    net.on('close', () => state.setConnected(false));
    net.on('chunk', ({ cx, cy, tiles, terrain }) => {
      const t0 = perfNow();
      map.setChunk(cx, cy, tiles, terrain);
      perfEnd('chunk.in', t0);
    });
    const targets = { state, map, renderer, ui, updater, predictor: actions.predictor };
    net.on('msg', (msg: ServerMsg) => {
      const t0 = perfNow();
      handleServerMsg(msg, targets);
      if (PERF) perfEnd(`msg.${msg.t}`, t0);
    });
    // what came before everything was built (the welcome and what followed it), in order
    if (net.connected) {
      actions.predictor.clear();
      state.setConnected(true);
      updateSubscription();
    }
    for (const e of early.splice(0)) {
      if ('msg' in e) handleServerMsg(e.msg, targets);
      else map.setChunk(e.chunk.cx, e.chunk.cy, e.chunk.tiles, e.chunk.terrain);
    }
    // a link to the globe (or, on the Moon before my lander gets there, to its surface: the globe there)
    if (linked && linked.kind !== 'flat') showHashView(s, linked);
    else if (linked && flatLocked()) showHashView(s, linked);
    if (demo && first) {
      // offline demo with synthetic data (for screenshots / eyeballing the leaderboard / social UI)
      void import('./selftest.ts').then(({ demoLeaderboard, demoSocial, demoAmbient }) => {
        if (location.hash === '#demo-ambient') demoAmbient(targets);
        else if (location.hash.startsWith('#demo-social')) demoSocial(targets, location.hash.endsWith('-overview'));
        else demoLeaderboard(targets);
      });
    }
    // the world on show, for debugging in the console
    (window as unknown as { gc: unknown }).gc = { state, map, net, renderer, actions, ui, globe, input, world: w };
    scheduleHash();
    return s;
  };

  await openWorld(PAGE_WORLD, { first: true });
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
  d.textContent = `GlobalCity failed to start: ${(err as Error).message}`;
  document.body.append(d);
});
