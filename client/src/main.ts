// Bootstrap: load assets, wire net <-> state <-> map <-> renderer <-> ui <-> input.
import type { ChunkFrame, ServerMsg } from '@globalcity/shared';
import { arrivesAt, chunkKey, configureWorld, CHUNK, FLIGHT_MS, WORLD_W, WORLD_H } from '@globalcity/shared';
import type { MissionInfo } from '@globalcity/shared';
import { setMissionLaunches } from './rockets.ts';
import { Actions } from './actions.ts';
import { handleServerMsg } from './dispatch.ts';
import { loadSpriteSheet, proceduralMinimap } from './assets.ts';
import { TileSkins } from './skins.ts';
import { ON_EARTH, ON_MOON } from './pageworld.ts';
import { fmtDuration } from './moonui.ts';
import { Updater } from './updater.ts';
import { Input, PAINT_TOOLS, ZONE_TOOLS } from './input.ts';
import { TileMap } from './map.ts';
import { Net } from './net.ts';
import { ViewReporter } from './presence.ts';
import { Renderer } from './renderer.ts';
import { AppState } from './state.ts';
import { UI } from './ui.ts';
import { installLongPressTooltips } from './longpress.ts';
import { loadSprites, SpriteEngine } from './sprites.ts';
import { WeatherOverlay } from './weather.ts';
import { GlobeView } from './globe.ts';
import { setSeenSender } from './bodiesseen.ts';
import { PERF, perfEnd, perfNow, startPerfOverlay } from './perf.ts';
import { Scenic } from './scenic.ts';
import { addShortcuts } from './keys.ts';

/** Dev only (?demoLanders): a few made-up landers along the way to the Moon in space, to see how they look without
 *  launching any (one just launched, in its parking orbit, on its way out, nearing the Moon, round it). */
const DEMO_LANDERS: MissionInfo[] =
  import.meta.env.DEV && new URLSearchParams(location.search).has('demoLanders')
    ? [
        ['Cape Demo', 0.15],
        ['Parkington', 1.6],
        ['Midway Falls', 24],
        ['Lunaville', 66],
        ['Tranquil Bay', 88],
      ].map(([name, h], i) => {
        const launchAt = Date.now() - (h as number) * 3_600_000;
        return { cityName: name as string, mayor: 'Demo', ownerId: `demo-${i}`, n: 1, launchAt, landAt: launchAt + FLIGHT_MS, cx: 10, cy: 10 };
      })
    : [];

/** Shareable view links: #x=4207&y=855&z=1 (tile coords of the view centre + zoom). */
function applyHashCamera(renderer: Renderer): boolean {
  const m = /^#?(.*)$/.exec(location.hash);
  if (!m) return false;
  const q = new URLSearchParams(m[1]);
  const x = Number(q.get('x')),
    y = Number(q.get('y')),
    z = Number(q.get('z'));
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || z <= 0) return false;
  renderer.setCamera(x, y, z);
  return true;
}

function writeHashCamera(cam: { x: number; y: number; zoom: number }): void {
  if (cam.zoom < 0.125) {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  const h = `#x=${Math.round(cam.x)}&y=${Math.round(cam.y)}&z=${+cam.zoom.toFixed(4)}`;
  if (h !== location.hash) history.replaceState(null, '', h);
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

async function boot(): Promise<void> {
  if (location.hash === '#selftest') {
    const { runSelfTest } = await import('./selftest.ts');
    await runSelfTest();
    return;
  }
  const demo = location.hash === '#demo-leaderboard' || location.hash.startsWith('#demo-social') || location.hash === '#demo-ambient';
  const canvas = document.getElementById('map') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('#map canvas missing');

  // Connect first, while the assets load: the world's size comes with the welcome, and nothing that depends on it
  // (the map, the camera, the zoomed-out map) can be built before it is known. What the server sends meanwhile is
  // kept and handled once everything is built. (The demos play offline on the default size.)
  const net = new Net();
  setSeenSender((ids) => net.send({ t: 'bodiesSeen', ids }));
  const early: ({ msg: ServerMsg } | { chunk: ChunkFrame })[] = [];
  const offEarly = [net.on('msg', (msg) => early.push({ msg })), net.on('chunk', (chunk) => early.push({ chunk }))];
  let sized: Promise<void> = Promise.resolve();
  if (!demo) {
    const waiting = bootNotice();
    const offStatus = net.on('status', (s) => (waiting.textContent = s));
    // (a throw inside the listener would be swallowed by the emitter and leave the page on the notice: reject instead,
    // so it reaches boot().catch)
    sized = new Promise((resolve, reject) => {
      const off = net.on('msg', (msg) => {
        if (msg.t !== 'welcome') return;
        off();
        offStatus();
        try {
          configureWorld(msg.world.w, msg.world.h);
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        waiting.remove();
        resolve();
      });
    });
    net.connect();
  }

  const [[sheet, spriteAssets]] = await Promise.all([Promise.all([loadSpriteSheet(), loadSprites()]), sized]);
  // the corner minimap starts plain and becomes the server's whole-world map image once that loads
  const minimap = proceduralMinimap();

  const state = new AppState();
  const map = new TileMap();
  const renderer = new Renderer(canvas, sheet, minimap, map, state);
  renderer.skins = sheet.procedural ? null : new TileSkins(sheet);
  if (renderer.skins) renderer.skins.onSheet = (look) => renderer.skinArrived(look);
  renderer.sprites = new SpriteEngine(map, spriteAssets);
  document.addEventListener('visibilitychange', () => renderer.invalidate()); // sprites pause while hidden, resume on return
  renderer.resizeToWindow();
  const sky = new WeatherOverlay(canvas, renderer, renderer.weather);
  const linked = applyHashCamera(renderer);
  if (!linked) renderer.showWorld();
  const actions = new Actions(state, net, renderer);
  const ui = new UI(state, net, renderer, actions, sheet, minimap);
  // The Moon's surface (its flat map) opens to a mayor once their city's lander reaches the Moon: till then its page
  // is the globe only, with the landers on their way
  const flatLocked = (): boolean => ON_MOON && !state.moonReached();
  let lockHintAt = 0;
  let spaceHintAt = -Infinity;
  const lockHint = (): void => {
    if (performance.now() - lockHintAt < 4000) return;
    lockHintAt = performance.now();
    const m = state.myMoonBase?.inFlight;
    ui.toast(
      m
        ? `🚀 The Moon’s surface opens when your lander gets here, in ${fmtDuration(arrivesAt(m) - (Date.now() + state.serverOffset))}`
        : '🌙 The Moon’s surface opens once your city’s lander gets here: launch one from a spaceport on the Earth',
      'info',
    );
  };
  // the globe: opened from the zoomed-out map; zooming in on it (or double-clicking a spot) comes back to the flat map
  const globe: GlobeView = new GlobeView(
    canvas,
    {
      flatLocked: () => {
        if (!flatLocked()) return false;
        lockHint();
        return true;
      },
      showFlat: (tx, ty, zoom, glideTo) => {
        globe.hide();
        ui.setGlobeShown(false);
        renderer.setCamera(tx, ty, zoom);
        // (zooming on in: on to the flat map's next level, as its own zoom steps go)
        if (glideTo) renderer.zoomStep(1);
      },
      spaceLocked: (tell) => {
        // (another world's page: open, its plot is no city with or without an observatory)
        if (!ON_EARTH || (state.stats?.built?.observatory ?? 0) > 0) return false;
        if (tell && performance.now() - spaceHintAt > 4000) {
          spaceHintAt = performance.now();
          ui.toast('🔭 Build an observatory to see beyond the Earth', 'info');
        }
        return true;
      },
      cssSize: () => ({ w: innerWidth, h: innerHeight }),
      worlds: () => state.worlds,
      discovered: (name) => ui.toast(`🔭 You discovered ${name}!`, 'success'),
      missions: () => ({ list: DEMO_LANDERS.length ? [...state.missions, ...DEMO_LANDERS] : state.missions, offset: state.serverOffset }),
    },
    renderer.weather,
  );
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
    ui.onGlobeToggle = () => {
      if (globe.isShown && flatLocked()) {
        lockHint();
        return true;
      }
      if (globe.isShown) {
        globe.hide();
        chooseView('flat');
        return false;
      }
      globe.show(renderer.cam.x, renderer.cam.y);
      chooseView('globe');
      return true;
    };
    renderer.onUserZoom = (zoom, glide) => {
      if (globe.isShown || !lastViewGlobe() || !ui.globeUnlocked || zoom >= globe.handoverZoom()) return;
      // over to the globe at the flat map's scale (it starts out as the flat map's own picture), gliding on from there
      renderer.stopZoomGlide();
      globe.show(renderer.cam.x, renderer.cam.y, zoom);
      if (glide) globe.glideToZoom(glide.to);
      ui.setGlobeShown(true);
    };
    ui.setGlobeShown(false);
    // anything that flies the flat map into a city (Go to my city, a link) closes the globe
    renderer.on('camera', () => {
      if (globe.isShown && renderer.isTileMode() && !flatLocked()) {
        globe.hide();
        ui.setGlobeShown(false);
      }
    });
  }
  // scenic mode (a hidden shortcut, Shift+Alt+S): no UI, the camera drifting over the cities; on the flat map only
  const scenic = new Scenic(renderer, state, () => {
    if (flatLocked()) return false;
    if (globe.isShown) {
      globe.hide();
      ui.setGlobeShown(false);
    }
    return true;
  });
  addShortcuts({ code: 'KeyS', shift: true, alt: true, run: () => scenic.toggle() });
  // the landers on their way to the Moon (lunar.ts) and the satellites launched (missions.ts): the landers' dots on the globe move (a redraw a second while any fly),
  // and the rocket on the launching city's spaceport lifts off when the mission does
  // (looked up as the pad is drawn: the pads and claims may come after the missions)
  setMissionLaunches((bx, by) => {
    if (!state.missions.length && !state.satellites.length) return [];
    const owner = state.claims.get(chunkKey(Math.floor((bx + 1) / CHUNK), Math.floor((by + 1) / CHUNK)))?.ownerId;
    // (the landers, and the satellites: in place or on their way, each lifted off from its city's pad once)
    return [...state.missions, ...state.satellites].filter((m) => m.ownerId === owner).map((m) => m.launchAt - state.serverOffset);
  });
  state.on('moon', () => {
    renderer.invalidate();
    globe.invalidate();
    ui.setFlatLocked(flatLocked());
  });
  // on the Moon, locked: the globe from the start (facing the near side), whatever the link said
  if (globe.supported && flatLocked()) {
    globe.show(WORLD_W / 2, WORLD_H / 2);
    ui.setGlobeShown(true);
    ui.setFlatLocked(true);
  }
  // (a few times a second: a sped-up test flight moves visibly between frames)
  setInterval(() => {
    if (globe.isShown && state.missions.length) globe.invalidate();
  }, 150);
  // a visitor without a city starts on the globe, turning slowly, facing their own part of the world (by their
  // timezone); a link to a place opens the flat map there instead
  let globeDecided = linked || !globe.supported;
  state.on('me', (me) => {
    if (globeDecided || !me) return;
    globeDecided = true;
    queueMicrotask(() => {
      if (state.ownedChunkCount() > 0 || renderer.isTileMode()) return; // (the claims come right after 'me')
      // facing the visitor's part of the Earth (by their timezone); elsewhere longitude 0 (the Moon's near side)
      const lon = ON_EARTH ? (-new Date().getTimezoneOffset() / 60) * 15 : 0;
      globe.show(((lon + 180) / 360) * WORLD_W, WORLD_H / 2); // (on the equator: no hemisphere first)
      globe.spin();
      ui.setGlobeShown(true);
      chooseView('globe');
    });
  });
  installLongPressTooltips();
  const input = new Input(renderer, state, actions, {
    onQueryClick: (x, y) => ui.queryPendingAt(x, y),
    onVehicleClick: (v, x, y) => ui.showVehicle(v, x, y),
    onClearOverlay: () => ui.clearOverlay(),
    onInteract: () => ui.hideQuery(),
    onTouchTarget: (t) => ui.setTouchTarget(t),
    onTouchPlan: (p) => ui.setTouchPlan(p),
  });

  window.addEventListener('resize', () => renderer.resizeToWindow());
  renderer.mapTiles.onUpdate = () => renderer.invalidate();
  renderer.mapTiles.onWorldImage = (img) => {
    Object.assign(minimap, { image: img, width: img.width, height: img.height, procedural: false });
    ui.refreshMinimap();
  };
  renderer.mapTiles.maybeRefresh();
  window.visualViewport?.addEventListener('resize', () => renderer.resizeToWindow());
  // fires after layout, with the size the canvas really has (resize events can come before it settles)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => renderer.syncSize()).observe(canvas);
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
  renderer.on('settle', (cam) => writeHashCamera(cam));
  // a link pasted into a tab that is already open (#x=..&y=..&z=..) flies there too; the camera keeping the address up
  // to date (writeHashCamera, replaceState) doesn't fire this
  window.addEventListener('hashchange', () => {
    if (!applyHashCamera(renderer)) return;
    if (globe.isShown && !flatLocked()) {
      globe.hide();
      ui.setGlobeShown(false);
    }
  });

  // ---- presence: tell the server where we look / point (max 4/s) ----
  const view = new ViewReporter(net, renderer);
  // the globe: other players on it, and while it is open it is what we report as our view
  view.globe = globe;
  globe.presence = renderer.presence;
  globe.onView = () => view.poke();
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
  const updater = new Updater(__BUILD_VERSION__, (reload) => ui.showUpdateBanner(reload));
  const targets = { state, map, renderer, ui, updater, predictor: actions.predictor };
  startPerfOverlay(() => renderer.perfGauges());
  net.on('msg', (msg: ServerMsg) => {
    const t0 = perfNow();
    handleServerMsg(msg, targets);
    if (PERF) perfEnd(`msg.${msg.t}`, t0);
  });
  // what came before everything was built (the welcome and what followed it), in order
  for (const off of offEarly) off();
  if (net.connected) {
    actions.predictor.clear();
    state.setConnected(true);
    updateSubscription();
  }
  for (const e of early.splice(0)) {
    if ('msg' in e) handleServerMsg(e.msg, targets);
    else map.setChunk(e.chunk.cx, e.chunk.cy, e.chunk.tiles, e.chunk.terrain);
  }
  if (demo) {
    // offline demo with synthetic data (for screenshots / eyeballing the leaderboard / social UI)
    const { demoLeaderboard, demoSocial, demoAmbient } = await import('./selftest.ts');
    if (location.hash === '#demo-ambient') demoAmbient(targets);
    else if (location.hash.startsWith('#demo-social')) demoSocial(targets, location.hash.endsWith('-overview'));
    else demoLeaderboard(targets);
  }

  // expose for debugging in the console
  (window as unknown as { gc: unknown }).gc = { state, map, net, renderer, actions, ui, globe };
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
