import type { Game, Mode } from '../core/game';
import { MAX_SHOTS, packShot } from '../core/judge';
import type { Saved } from '../core/storage';
import { OnlineError, type Duel, type DuelEntry, type DuelTicket, type Online, type Period, type Row } from '../net/online';
import type { Hud } from './hud';
import { int, trouble } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const reason = (e: unknown): string => {
  if (!(e instanceof OnlineError)) console.error(e);
  return trouble(e instanceof OnlineError ? e.code : '');
};

export interface OnlineHooks {
  /** Düelloyu başlatır; rival: geçilecek puan */
  play: (t: DuelTicket, rival: Row | null) => void;
  open: (d: HTMLDialogElement) => void;
  save: () => void;
  share: (text: string, url: string) => void;
}

function tag(name: string, text = '', cls = ''): HTMLElement {
  const e = document.createElement(name);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

/** Sunucu en çok bu kadar atışı doğrular; daha uzun oyunun başı sayılır */
const shotsOf = (game: Game) => game.results.slice(0, MAX_SHOTS).map((r) => packShot(r.flight));

/** Lider tablosu, takma ad ve düello pencereleri */
export class OnlineUi {
  readonly boxes = ['boardBox', 'duelBox', 'nameBox'].map((id) => $<HTMLDialogElement>(id));
  private readonly boardBox = this.boxes[0]!;
  private readonly duelBox = this.boxes[1]!;
  private readonly nameBox = this.boxes[2]!;
  private mode: Mode = 'sonsuz';
  private period: Period = 'hafta';
  /** Ekrandaki düello; null: yeni düello penceresi */
  private duel: Duel | null = null;
  /** Oynanan düellonun kodu */
  private playing = '';
  /** Takma ad kaydedilince sürdürülecek iş */
  private after: (() => void) | null = null;
  /** Geç gelen yanıt, o sırada açılmış başka ekranı bozmasın diye */
  private turn = 0;
  private busy = false;

  constructor(private readonly online: Online, private readonly saved: Saved, private readonly hud: Hud, private readonly on: OnlineHooks) {
    for (const e of document.querySelectorAll<HTMLElement>('[data-online]')) e.hidden = !online.enabled;
    this.press('board', () => this.openBoard());
    this.press('boardClose', () => this.boardBox.close());
    this.press('account', () => this.askName(() => void this.fillBoard()));
    for (const b of $('boardModes').querySelectorAll<HTMLElement>('button'))
      b.addEventListener('click', () => {
        this.mode = b.dataset.mode as Mode;
        void this.fillBoard();
      });
    for (const b of $('boardPeriods').querySelectorAll<HTMLElement>('button'))
      b.addEventListener('click', () => {
        this.period = b.dataset.period as Period;
        void this.fillBoard();
      });
    this.press('duel', () => this.openDuels());
    this.press('duelClose', () => this.duelBox.close());
    this.press('duelGo', () => void this.enterDuel());
    this.press('duelSend', () => this.duel && this.send(this.duel));
    this.press('overName', () => this.askName(() => this.overDone?.()));
    this.press('nameClose', () => this.nameBox.close());
    this.nameBox.addEventListener('close', () => (this.after = null));
    $('nameForm').addEventListener('submit', (e) => {
      e.preventDefault();
      void this.saveName();
    });
    this.press('forget', () => void this.forget());
  }

  private press(id: string, f: () => void): void {
    $(id).addEventListener('click', f);
  }

  /** Aynı düğmeye iki kez basılınca iş bir kez yapılır. */
  private async once(button: string, f: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    $<HTMLButtonElement>(button).disabled = true;
    try {
      await f();
    } finally {
      this.busy = false;
      $<HTMLButtonElement>(button).disabled = false;
    }
  }

  private fill(list: HTMLElement, rows: Row[]): void {
    let last = 0;
    list.replaceChildren(
      ...rows.map((r, i) => {
        const li = tag('li', '', r.me ? 'me' : '');
        // İlk elliye giremeyen oyuncunun satırı arada boşluk bırakılarak gelir
        if (i && r.rank > last + 1 && i === rows.length - 1 && r.me) li.classList.add('far');
        last = r.rank;
        li.append(tag('i', String(r.rank)), tag('span', r.name), tag('b', int(r.total)));
        return li;
      }),
    );
  }

  // Lider tablosu ------------------------------------------------------------------------------------

  private openBoard(): void {
    this.on.open(this.boardBox);
    void this.fillBoard();
  }

  private async fillBoard(): Promise<void> {
    const turn = ++this.turn;
    for (const b of $('boardModes').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.mode === this.mode));
    for (const b of $('boardPeriods').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.period === this.period));
    $('boardPeriods').hidden = this.mode === 'gunluk';
    $('account').textContent = this.saved.name ? `${this.saved.name} · Adını değiştir` : 'Adını yaz, tabloya gir';
    $('boardTable').replaceChildren();
    $('boardNote').textContent = 'Yükleniyor';
    try {
      const b = await this.online.leaders(this.mode, this.period);
      if (turn !== this.turn) return;
      this.fill($('boardTable'), b.rows);
      const list = $('boardTable');
      const me = list.querySelector<HTMLElement>('.me');
      // Kendi satırı ekranda görünsün
      list.scrollTop = me ? me.offsetTop - list.offsetTop - list.clientHeight / 2 : 0;
      $('boardNote').textContent = b.rows.length ? '' : 'Tablo boş. İlk sırayı kapmak için güzel bir an.';
    } catch (e) {
      if (turn === this.turn) $('boardNote').textContent = reason(e);
    }
  }

  // Takma ad -----------------------------------------------------------------------------------------

  /** Adı sorar; kaydedilince then çalışır. */
  private askName(then: (() => void) | null = null): void {
    $<HTMLInputElement>('nameField').value = this.saved.name;
    $('nameBad').textContent = '';
    $('forget').hidden = !this.saved.name && !this.saved.duelSeen;
    $('forget').textContent = 'Hesabımı ve puanlarımı sil';
    this.on.open(this.nameBox);
    this.after = then;
    $('nameField').focus();
  }

  private async saveName(): Promise<void> {
    let next: (() => void) | null = null;
    await this.once('nameSave', async () => {
      try {
        this.saved.name = await this.online.setName($<HTMLInputElement>('nameField').value);
        this.on.save();
        next = this.after;
        this.nameBox.close();
      } catch (e) {
        $('nameBad').textContent = reason(e);
      }
    });
    (next as (() => void) | null)?.();
  }

  private async forget(): Promise<void> {
    // Geri alınamaz: ikinci dokunuş onaydır
    const sure = 'Emin misin? Geri alınamaz, silmek için yine dokun';
    if ($('forget').textContent !== sure) {
      $('forget').textContent = sure;
      return;
    }
    await this.once('forget', async () => {
      try {
        await this.online.deleteAccount();
        this.saved.name = this.saved.duelSeen = '';
        this.on.save();
        const f = this.after;
        this.nameBox.close();
        this.news();
        this.hud.toast('Hesabın silindi', 'Ad, puan ve düelloların kaldırıldı');
        if (this.boardBox.open) f?.();
      } catch (e) {
        $('nameBad').textContent = reason(e);
      }
    });
  }

  // Düello -------------------------------------------------------------------------------------------

  /** Menüdeki düğmede bekleyen sonuç sayısını gösterir. */
  news(): void {
    const n = $('duelNews');
    n.textContent = 'Arkadaşınla 5 frikik';
    n.classList.remove('hot');
    if (!this.online.enabled || !this.saved.duelSeen) return;
    this.online.myDuels().then((list) => {
      const c = list.filter((d) => this.unseen(d)).length;
      if (!c) return;
      n.textContent = c === 1 ? 'Yeni sonuç var' : `${c} yeni sonuç var`;
      n.classList.add('hot');
    }, () => {});
  }

  private unseen(d: DuelEntry): boolean {
    return !!d.fresh && Date.parse(d.fresh) > Date.parse(this.saved.duelSeen);
  }

  private openDuels(): void {
    const turn = ++this.turn;
    this.duel = null;
    $('duelTitle').textContent = 'Meydan oku';
    $('duelText').textContent = 'Beş frikik at, linki arkadaşına gönder. O da aynı beş frikiği atar, çok puan alan kazanır. Linki gruba atarsan herkes yarışır.';
    $('duelTable').replaceChildren();
    this.go('Yeni düello başlat');
    $('duelSend').hidden = true;
    $('duelMine').hidden = true;
    this.on.open(this.duelBox);
    if (!this.saved.duelSeen) return;
    this.online.myDuels().then((list) => {
      if (turn !== this.turn || !list.length) return;
      $('duelList').replaceChildren(...list.map((d) => this.entry(d)));
      $('duelMine').hidden = false;
      const newest = list.map((d) => d.fresh ?? '').reduce((a, b) => (Date.parse(b) > Date.parse(a) || !a ? b : a), '');
      if (newest && Date.parse(newest) > Date.parse(this.saved.duelSeen)) {
        this.saved.duelSeen = newest;
        this.on.save();
      }
      this.news();
    }, () => {});
  }

  private entry(d: DuelEntry): HTMLElement {
    const text = d.total === null ? 'Daha oynamadın' : !d.rival ? 'Rakip bekleniyor' : d.rank > 1 ? `${d.rival.name} önde, ${int(d.rival.total)}` : d.rival.total === d.total ? `${d.rival.name} ile berabere` : `Öndesin, ${d.rival.name} ${int(d.rival.total)}`;
    const b = tag('button', '', this.unseen(d) ? 'new' : '');
    b.append(tag('b', d.total === null ? '-' : int(d.total)), tag('span', text));
    b.addEventListener('click', () => void this.showDuel(d.code));
    const li = tag('li');
    li.append(b);
    return li;
  }

  private go(text: string): void {
    $('duelGo').hidden = !text;
    $('duelGo').firstElementChild!.textContent = text;
  }

  /** Linkle ya da listeden gelinen düello */
  async showDuel(code: string): Promise<void> {
    const turn = ++this.turn;
    this.duel = null;
    $('duelTitle').textContent = 'Düello';
    $('duelText').textContent = 'Yükleniyor';
    $('duelTable').replaceChildren();
    $('duelSend').hidden = $('duelMine').hidden = true;
    this.go('');
    if (!this.duelBox.open) this.on.open(this.duelBox);
    try {
      const d = await this.online.viewDuel(code);
      if (turn !== this.turn) return;
      this.duel = d;
      this.fill($('duelTable'), d.rows);
      const me = d.rows.find((r) => r.me);
      const top = d.rows.find((r) => !r.me);
      if (me) {
        $('duelTitle').textContent = !top ? 'Rakip bekleniyor' : this.verdict(me, top);
        $('duelText').textContent = top ? '' : 'Linki gönder, bakalım seni geçebilecekler mi.';
        this.go('Yeni düello başlat');
        $('duelSend').hidden = false;
        return;
      }
      $('duelTitle').textContent = d.mine || !d.owner ? 'Düello' : `${d.owner} sana meydan okuyor`;
      $('duelText').textContent = d.left <= 0 ? trouble('hak_bitti') : `Beş frikik, herkese aynı atışlar.${top ? ` Geçmen gereken puan ${int(top.total)}.` : ''}${d.left < 3 ? ` ${d.left} başlama hakkın kaldı.` : ''}`;
      this.go(d.left > 0 ? 'Oyna' : 'Yeni düello başlat');
      $('duelGo').focus();
    } catch (e) {
      if (turn === this.turn) $('duelText').textContent = reason(e);
    }
  }

  private verdict(me: Row, top: Row): string {
    return me.total > top.total ? 'Kazanıyorsun!' : me.total === top.total ? 'Berabere!' : `${top.name} önde`;
  }

  /** Düellonun düğmesi: davet edildiyse katılır, yoksa yenisini kurar. */
  private enterDuel(): Promise<void> {
    if (!this.saved.name) {
      this.askName(() => void this.enterDuel());
      return Promise.resolve();
    }
    const d = this.duel;
    const join = d && !d.rows.some((r) => r.me) && d.left > 0;
    return this.once('duelGo', async () => {
      try {
        const t = join ? await this.online.joinDuel(d.code) : await this.online.createDuel();
        this.saved.duelSeen ||= new Date().toISOString();
        this.on.save();
        this.playing = t.code;
        this.duelBox.close();
        this.on.play(t, (join && d.rows[0]) || null);
      } catch (e) {
        // Ad başka cihazda silinmiş olabilir
        if (e instanceof OnlineError && e.code === 'ad_gerek') {
          this.saved.name = '';
          return this.askName(() => void this.enterDuel());
        }
        $('duelText').textContent = reason(e);
      }
    });
  }

  private send(d: Duel): void {
    const me = d.rows.find((r) => r.me);
    this.on.share(`9.15'te sana meydan okuyorum! 5 frikikte ${int(me?.total ?? 0)} puan yaptım, geçebilir misin?`, `${location.origin}${location.pathname}?d=${d.code}`);
  }

  /** Oyun sonu ekranındaki düello düğmeleri; true dönerse iş burada görüldü */
  again(game: Game): boolean {
    if (game.mode !== 'duello') return false;
    if (this.duel) this.send(this.duel);
    else this.openDuels();
    return true;
  }

  // Oyun ---------------------------------------------------------------------------------------------

  /** Ad kaydedilince oyun sonu ekranını yeniler */
  private overDone: (() => void) | null = null;

  begin(game: Game, day: string): void {
    this.turn++;
    if (this.online.enabled && game.mode !== 'duello') this.online.begin(game.mode, game.seed, day);
  }

  /** Oyuncu yarıda bitirdi: o ana kadarki puan sayılır. Günün maçı ve düello eksik atışla sayılmaz. */
  quit(game: Game): void {
    if (this.online.enabled && game.total && (game.mode === 'sonsuz' || game.mode === 'sure')) void this.online.finish(shotsOf(game)).catch(() => {});
  }

  /** Oyun bitti: atışlar gönderilir, sıra ya da düello sonucu gelince yazılır. */
  async over(game: Game): Promise<void> {
    const turn = ++this.turn;
    const box = $('overOnline');
    const duel = game.mode === 'duello';
    const code = this.playing;
    $('again').firstElementChild!.textContent = duel ? 'Linki gönder' : 'Yeniden oyna';
    $('share').firstElementChild!.textContent = duel ? 'Yeni düello' : 'Paylaş';
    $('overTable').replaceChildren();
    $('overName').hidden = true;
    this.overDone = null;
    this.duel = null;
    box.hidden = !this.online.enabled || !game.results.length || (!duel && !game.total);
    if (!this.online.enabled || !game.results.length) return;
    const line = $('overRank');
    line.textContent = duel ? 'Sonuç yükleniyor' : 'Sıran hesaplanıyor';
    try {
      const f = await this.online.finish(shotsOf(game));
      if (duel) {
        const d = await this.online.viewDuel(code);
        if (turn !== this.turn) return;
        this.duel = d;
        const me = d.rows.find((r) => r.me);
        const top = d.rows.find((r) => !r.me);
        line.textContent = me && top ? this.verdict(me, top) : 'Şimdi linki gönder, bakalım geçebilecekler mi.';
        // Oyun sonu ekranı dar: ilk üç ile oyuncunun kendisi yeter
        this.fill($('overTable'), d.rows.filter((r, i) => i < 3 || r.me));
        return;
      }
      if (turn !== this.turn || !f.rank) return;
      const where = game.mode === 'gunluk' ? 'Bugünün maçında' : 'Bu hafta';
      const tell = () => {
        line.textContent = this.saved.name ? `${where} ${f.rank}. sıradasın` : `${where} ${f.rank}. sıraya girdin, adın eksik`;
        $('overName').hidden = !!this.saved.name;
      };
      this.overDone = tell;
      tell();
    } catch (e) {
      if (turn === this.turn) line.textContent = e instanceof OnlineError && e.code === 'surum' ? trouble('surum') : 'Puanın sunucuya gönderilemedi, tabloya yazılmadı.';
    }
  }
}
