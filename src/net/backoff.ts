/** Peş peşe i. başarısızlıktan sonra beklenecek süre, ms: her seferinde iki katına çıkar. Payı rastgeledir, herkes aynı anda yüklenmesin. */
export const delay = (i: number, first: number, most: number): number => Math.min(first * 2 ** i, most) * (0.75 + Math.random() * 0.5);

/** Sunucu yanıt vermedikçe seyrekleşen istek */
export class Backoff {
  private fails = 0;
  private until = -Infinity;

  constructor(private readonly first: number, private readonly most: number) {}

  /** Yeniden denenebilir mi */
  get ready(): boolean {
    return performance.now() >= this.until;
  }
  fail(): void {
    this.until = performance.now() + delay(this.fails++, this.first, this.most);
  }
  done(): void {
    this.fails = 0;
    this.until = -Infinity;
  }
}
