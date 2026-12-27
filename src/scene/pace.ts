/** Kare süresi bu kadarın altındaysa cihaz rahat, üstündeyse yetişemiyor, ms */
const EASY = 17.6;
const HARD = 22;
/** Bir ayarın işe yarayıp yaramadığı bu kadar karede anlaşılır */
const TRIAL = 45;

/**
 * Cihazın hızına uyum. Çözünürlüğü yalnızca işe yarıyorsa düşürür: telefon pil tasarrufunda kareyi 30'a kilitlediyse
 * görüntüyü bozmak hız kazandırmaz, eski netlik geri gelir. Yük geçince birkaç saniyede yeniden netleşir.
 */
export class Pace {
  dpr: number;
  /** Kapatılan gölge sayısı */
  dim = 0;
  /** Her şey kısıldı ama cihaz hâlâ yetişemiyor */
  strained = false;
  readonly min: number;
  private avg = 16;
  private slow = 0;
  private fast = 0;
  /** Düşürmeden önceki kare süresi ve ayar; sonucu bekleniyor */
  private trial: { ms: number; dpr: number; dim: number; left: number } | null = null;
  /** Kısmanın hız kazandırmadığı kare süresi */
  private stuck = 0;
  /** Netleşmeden önce beklenen rahat kare; netleşince hemen takılırsa uzar */
  private wait = 180;
  private raised = 1e9;

  constructor(readonly max: number, private readonly lights: number) {
    this.dpr = max;
    this.min = Math.min(max, Math.max(1, max * 0.72));
  }

  /** ms: karenin süresi. Ayar değiştiyse true döner. */
  frame(ms: number): boolean {
    if (ms > 250) return false; // sekme değişimi
    // Tek tük takılma ortalamayı bozmasın
    this.avg += (Math.min(ms, 50) - this.avg) * 0.05;
    this.raised++;
    const t = this.trial;
    if (t) {
      if (--t.left > 0) return false;
      this.trial = null;
      if (this.avg < t.ms * 0.93) return false;
      // Ekran kareleri ikişer atlıyorsa küçük adım yetmez: vazgeçmeden önce sonuna kadar denenir
      if (this.dpr > this.min) {
        this.dpr = this.min;
        this.trial = { ...t, left: TRIAL };
        return true;
      }
      this.stuck = t.ms;
      this.dpr = t.dpr;
      this.dim = t.dim;
      this.strained = false;
      return true;
    }
    // Kilitli hızda da rahat sayılır
    const calm = Math.max(EASY, this.stuck * 1.06);
    this.slow = this.avg > Math.max(HARD, this.stuck * 1.3) ? this.slow + 1 : 0;
    this.fast = this.avg < calm ? this.fast + 1 : 0;
    if (this.avg < EASY) this.stuck = 0;
    if (this.slow > 60) return this.lower();
    if (this.fast > this.wait && (this.dim || this.dpr < this.max)) {
      if (this.dim) this.dim--;
      else this.dpr = Math.min(this.max, this.dpr * 1.18);
      this.strained = false;
      this.fast = 0;
      this.raised = 0;
      return true;
    }
    return false;
  }

  private lower(): boolean {
    this.slow = this.fast = 0;
    this.wait = this.raised < 400 ? Math.min(1800, this.wait * 2) : 180;
    const { dpr, dim, avg } = this;
    if (dpr > this.min) this.dpr = Math.max(this.min, dpr * 0.85);
    else if (dim < this.lights) this.dim++;
    else {
      this.strained = true;
      return false;
    }
    this.trial = { ms: avg, dpr, dim, left: TRIAL };
    return true;
  }
}
