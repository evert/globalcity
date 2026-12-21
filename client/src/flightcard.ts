// A mission's craft clicked on a flat map (hits.ts): whose it is and when it is down, in the space view's words for it
// (globe.ts), as the Query tool's card. And another city's rover on Mars' map: whose, and whether it is down yet.
import { copy, fmtHe3, groundLegAt, missionLower, shownHe3, type FlightInfo, type MarsRoverInfo, type MarsSite } from '@globalcity/shared';
import { fmtDuration } from './moonui.ts';

export interface FlightCard {
  title: string;
  color: string;
  rows: { text: string; muted?: boolean }[];
}

/** Flight `f`'s card at `now` (the server's clock); null when no flat map shows it then. */
export function flightCard(f: FlightInfo, now: number): FlightCard | null {
  const leg = groundLegAt(f, now);
  // (a Mars rover coming down: the Mars map's own card has it, as a rover)
  if (!leg || leg.world === 'mars') return null;
  const C = copy.space.card,
    n = (k: number | undefined): string => ((k ?? 1) > 1 ? ` ${k}` : ''),
    left = (t: number): string => fmtDuration(t - now),
    rows: FlightCard['rows'] = [];
  const crew = (): void => {
    if (f.crew) rows.push({ text: C.crewAboard(f.crew) });
  };
  let title: string;
  if (leg.world === 'venus') {
    title = C.sLander(f.cityName, n(f.drop?.n), false);
    rows.push({ text: C.touchdownIn(left(leg.to)) });
  } else if (leg.world === 'moon' && leg.way === 'down') {
    title = C.sLander(f.cityName, n(f.n), false);
    rows.push({ text: C.touchdownIn(left(leg.to)) });
  } else if (leg.world === 'moon') {
    title = C.sLander(f.cityName, n(f.n), true);
    crew();
    const he3 = shownHe3(f.goods?.he3);
    if (he3) rows.push({ text: C.he3Aboard(fmtHe3(he3)) });
    else if (!f.crew) rows.push({ text: C.noOneAboard });
    rows.push({ text: C.landerSplashdownIn(left(f.arriveAt)) });
  } else if (leg.way === 'down') {
    title = copy.space.drawSplashdowns.sCapsule(f.cityName);
    crew();
    if (now < leg.to) rows.push({ text: C.splashdownIn(left(leg.to)) });
  } else {
    // (off its pad)
    title = f.kind === 'lander' ? C.sLander(f.cityName, n(f.n), false) : `${f.cityName}’s ${missionLower(f.kind)}`;
    const pct = Math.max(0, Math.min(100, ((now - f.launchAt) / Math.max(1, f.arriveAt - f.launchAt)) * 100));
    rows.push({ text: C.onItsWayUp(C.way(pct < 10 ? pct.toFixed(1) : Math.floor(pct))) });
    crew();
  }
  rows.push({ text: C.mayor(f.mayor), muted: true }, { text: C.doubleClickFollowIt, muted: true });
  return { title, color: f.color, rows };
}

/** Rover `r`'s card at `now` (the server's clock): whose, landing or landed (what the map's news of it says). */
export function roverCard(r: MarsRoverInfo, now: number): FlightCard {
  const C = copy.marsRover.card;
  const text = r.parked !== undefined ? C.parked : r.landed !== undefined && now < r.landed ? C.landing : C.landed;
  return { title: C.title(r.cityName), color: r.color, rows: [{ text }] };
}
/** A city's claimed base site on Mars: whose, and where. */
export function siteCard(s: MarsSite): FlightCard {
  return { title: copy.marsRover.siteCard.title(s.cityName), color: s.color, rows: [{ text: copy.marsRover.panel.tile(s.x, s.y), muted: true }] };
}
