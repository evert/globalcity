// One more plot for my Mars base (server marsbase.ts claimPlot): the top bar's button while there is one to claim, then a
// click on a plot beside the base.
import { CHUNK, MARS_H, MARS_W, copy, hasPlot, offMap, plotAt, plotOwner, plotsBeside, plotsOf, type PlotAt } from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { el } from './dom.ts';
import { addShortcuts } from './keys.ts';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';

export class PlotPicker {
  readonly btn: HTMLButtonElement;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
  ) {
    this.btn = el('button', { class: 'btn primary hidden', type: 'button' }, copy.marsBase.plots.claim);
    this.btn.onclick = () => (this.picking ? this.stop() : this.start());
    addShortcuts({ key: 'escape', priority: 2, run: () => (this.picking ? this.stop() : false) });
    for (const e of ['world', 'mars'] as const) state.on(e, () => this.refresh());
    // (a tool taken: building instead)
    state.on('tool', () => this.picking && this.state.tool !== 'query' && this.stop());
  }

  private get picking(): boolean {
    return this.renderer.plotPick !== null;
  }
  private start(): void {
    const b = this.state.myBase;
    if (!b || b.cx === null || b.cy === null) return;
    this.state.setTool('query');
    this.renderer.plotPick = this.offers();
    // (the base's first plot and those round it in view)
    const v = this.renderer.viewRect(),
      side = Math.min(v.x1 - v.x0, v.y1 - v.y0) * this.renderer.cam.zoom;
    this.actions.flyToTile((b.cx + 0.5) * CHUNK, (b.cy + 0.5) * CHUNK, Math.min(1, side / (3.4 * CHUNK)));
    this.refresh();
  }
  private stop(): void {
    this.renderer.plotPick = null;
    this.refresh();
  }
  /** The plots beside mine that are free. */
  private offers(): PlotAt[] {
    const b = this.state.myBase;
    if (!b) return [];
    return plotsBeside(plotsOf(b), MARS_W, MARS_H).filter(
      ([cx, cy]) => !plotOwner(this.state.marsSites, cx, cy) && !(offMap(cy * CHUNK) && offMap((cy + 1) * CHUNK - 1)),
    );
  }

  refresh(): void {
    const left = this.state.here.world === 'mars' && !!this.state.myBase?.plotsLeft;
    if (this.picking) this.renderer.plotPick = left ? this.offers() : null;
    this.btn.classList.toggle('hidden', !left);
    this.btn.setAttribute('aria-pressed', String(this.picking));
    this.btn.textContent = this.picking ? copy.marsBase.plots.pick : copy.marsBase.plots.claim;
    this.renderer.invalidate();
  }

  /** The map was clicked at (x, y): while picking, that plot is asked for. Whether it took it. */
  pick(x: number, y: number): boolean {
    const b = this.state.myBase;
    if (!this.picking || !b) return false;
    const [cx, cy] = plotAt(x, y);
    if (!hasPlot(plotsOf(b), cx, cy)) this.actions.net.send({ t: 'marsPlot', cx, cy });
    return true;
  }
}
