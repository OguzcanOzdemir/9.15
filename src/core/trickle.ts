/** Bir karede bu işlere ayrılan süre, ms */
const BUDGET = 5;

const jobs: (() => void)[] = [];
let busy = false;

function run(): void {
  const from = performance.now();
  do {
    try {
      jobs.shift()!();
    } catch (e) {
      console.error(e);
    }
  } while (jobs.length && performance.now() - from < BUDGET);
  busy = jobs.length > 0;
  if (busy) requestAnimationFrame(run);
}

/** Beklemesi sorun olmayan küçük işleri karelere böler; ekran donmaz, sonuçlar sırayla belirir. */
export function trickle(job: () => void): void {
  jobs.push(job);
  if (busy) return;
  busy = true;
  requestAnimationFrame(run);
}
