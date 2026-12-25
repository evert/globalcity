// Playing the same city on another device: the "Other devices" part of the Mayor dialog. It shows this mayor's resume
// code (shared/src/resume.ts) with a QR code of its link, makes a new one (which signs every other device out), and
// takes a code: this browser is that mayor's from then on. A scanned link comes in here too.
import { copy, readResumeCode, resumeLink, showResumeCode, type ServerMsg } from '@globalcity/shared';
import { button, el } from './dom.ts';
import { takeResumeHash } from './identity.ts';
import type { Net } from './net.ts';

export interface ResumeHost {
  /** what I would leave behind on this device by going on as another mayor (null: nothing yet); `farm`: I have one */
  leaving(farm: boolean): string | null;
  /** show the part of the dialog this is in */
  open(): void;
  toast(msg: string, kind: 'info' | 'error' | 'success'): void;
}

/** quiet zone round a QR code, in its modules */
const QUIET = 4;
const QR_SCALE = 4;

/** `text` as a QR code, dark on white. */
async function qrCanvas(text: string): Promise<HTMLCanvasElement> {
  const { default: qrcode } = await import('qrcode-generator');
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const c = el('canvas', { class: 'rs-qr' });
  c.width = c.height = (n + 2 * QUIET) * QR_SCALE;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + QUIET) * QR_SCALE, (y + QUIET) * QR_SCALE, QR_SCALE, QR_SCALE);
  return c;
}

const T = copy.mayorPanel.devices;

export class ResumePart {
  readonly input = el('input', { type: 'text', maxlength: '200', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  private readonly codeText = el('code', { class: 'rs-code' });
  private readonly qr = el('div', { class: 'rs-qrbox' });
  private readonly shown: HTMLElement;
  private readonly renew: HTMLElement;
  private readonly leave: HTMLElement;
  private readonly leaveText = el('p');
  private readonly showBtn: HTMLButtonElement;
  private readonly form: HTMLFormElement;
  /** the mayor to go on as, once that is confirmed */
  private next: { id: string; token: string; name: string } | null = null;
  readonly root: HTMLElement;

  constructor(
    private readonly net: Net,
    private readonly host: ResumeHost,
  ) {
    this.showBtn = button('btn', T.show, () => this.send({ t: 'resumeCode' }));
    this.renew = el(
      'div',
      { class: 'mp-confirm hidden' },
      el('p', { text: T.renewWarning }),
      el(
        'div',
        { class: 'row' },
        button('btn danger', T.renewYes, () => this.send({ t: 'resumeCode', fresh: true })),
        button('btn', T.cancel, () => this.renew.classList.add('hidden')),
      ),
    );
    this.shown = el(
      'div',
      { class: 'hidden' },
      this.codeText,
      this.qr,
      el('p', { class: 'muted', text: T.keepSecret }),
      el(
        'div',
        { class: 'row' },
        button('btn', T.renew, () => this.renew.classList.remove('hidden')),
        button('btn', T.hide, () => this.hide()),
      ),
      this.renew,
    );
    this.form = el(
      'form',
      { class: 'mp-form' },
      el('label', { class: 'mp-field' }, el('span', { text: T.enter }), this.input),
      el('div', { class: 'row' }, el('button', { class: 'btn', type: 'submit' }, T.go)),
    );
    this.form.onsubmit = (e) => {
      e.preventDefault();
      this.tryCode(this.input.value);
    };
    this.leave = el(
      'div',
      { class: 'mp-confirm hidden' },
      this.leaveText,
      el(
        'div',
        { class: 'row' },
        button('btn danger', T.leaveYes, () => this.goOn()),
        button('btn', T.cancel, () => this.stay()),
      ),
    );
    this.root = el('div', { class: 'mp-devices' }, el('h3', { text: T.title }), el('div', { class: 'row' }, this.showBtn), this.shown, this.form, this.leave);
    net.on('msg', (m) => this.heard(m));
    window.addEventListener('hashchange', () => this.fromLink());
  }

  /** As the dialog opens or closes: nothing secret on the screen, nothing half done. */
  reset(): void {
    this.hide();
    this.stay();
    this.input.value = '';
  }

  /** A code that came with the page's address (a scanned QR code), once the server has said who we are here. */
  fromLink(): void {
    const code = this.net.resumeWith ?? takeResumeHash();
    this.net.resumeWith = null;
    if (code !== null) this.tryCode(code);
  }

  private send(m: Parameters<Net['send']>[0]): void {
    if (!this.net.send(m)) this.host.toast(copy.mayorPanel.mayor.notConnectedTryAgainIn, 'error');
  }

  private tryCode(text: string): void {
    this.stay();
    const code = readResumeCode(text);
    if (code) this.send({ t: 'resume', code });
    else this.host.toast(T.wrong, 'error');
  }

  private hide(): void {
    this.codeText.textContent = '';
    this.qr.replaceChildren();
    this.shown.classList.add('hidden');
    this.renew.classList.add('hidden');
    this.showBtn.classList.remove('hidden');
  }

  private stay(): void {
    this.next = null;
    this.leave.classList.add('hidden');
  }

  private goOn(): void {
    if (this.next) this.net.becomes(this.next);
  }

  private heard(m: ServerMsg): void {
    if (m.t === 'resumeCode') this.show(m.code, !!m.token);
    else if (m.t === 'signedOut') this.host.toast(T.signedOut, 'error');
    else if (m.t === 'resumed') {
      if (!m.player) return this.host.toast(T.wrong, 'error');
      if (m.player.id === this.net.identity.id) return this.host.toast(T.already, 'info');
      this.next = m.player;
      const left = this.host.leaving(!!m.farm);
      if (left === null) return this.goOn();
      this.host.open(); // (closes and clears what was there)
      this.next = m.player;
      this.leaveText.textContent = T.leave(left, m.player.cityName || m.player.name);
      this.leave.classList.remove('hidden');
      this.leave.scrollIntoView({ block: 'nearest' });
    }
  }

  private show(code: string, renewed: boolean): void {
    this.codeText.textContent = showResumeCode(code);
    this.shown.classList.remove('hidden');
    this.showBtn.classList.add('hidden');
    this.renew.classList.add('hidden');
    if (renewed) this.host.toast(T.renewed, 'success');
    void qrCanvas(resumeLink(location.origin, code)).then(
      (c) => {
        if (this.codeText.textContent === showResumeCode(code)) this.qr.replaceChildren(c);
      },
      () => this.qr.replaceChildren(), // (the code itself will do)
    );
  }
}
