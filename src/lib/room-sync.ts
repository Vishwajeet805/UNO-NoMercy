import type { RoomView, StateResponse } from './api-types';

export const FULL_REFRESH_MS = 8_000;
export const pollDelay = (hidden: boolean, failures: number) =>
  Math.min(12_000, (hidden ? 4_000 : 1_000) * 2 ** Math.min(failures, 4));

type Timer = ReturnType<typeof setTimeout>;
type SyncOptions = {
  read: (rev: number | null, force: boolean, signal: AbortSignal) => Promise<StateResponse>;
  onView: (view: RoomView) => void;
  onHealthy: () => void;
  onFailure: (error: unknown) => boolean; // false stops (session expired)
  hidden: () => boolean;
  now?: () => number;
  schedule?: (job: () => void, delay: number) => Timer;
  cancel?: (timer: Timer) => void;
};

/** Single-flight polling, revision ordering, and cancellation across mutations.
 * Only server-confirmed views are published. Never retry a POST automatically.
 */
export class RoomSync {
  private rev: number | null = null;
  private fullAt: number | null = null;
  private generation = 0;
  private controller?: AbortController;
  private timer?: Timer;
  private stopped = false;
  private paused = false;
  private failures = 0;
  private readonly now: () => number;
  private readonly schedule: NonNullable<SyncOptions['schedule']>;
  private readonly cancel: NonNullable<SyncOptions['cancel']>;
  constructor(private options: SyncOptions) {
    this.now = options.now ?? Date.now;
    this.schedule = options.schedule ?? setTimeout;
    this.cancel = options.cancel ?? clearTimeout;
  }

  accept(view: RoomView): boolean {
    if (this.stopped || (this.rev !== null && view.rev < this.rev)) return false;
    // Presence and idleMs are time-dependent even at the same revision.
    this.rev = view.rev;
    this.fullAt = this.now();
    this.options.onView(view);
    return true;
  }

  private invalidate() {
    ++this.generation;
    if (this.timer !== undefined) this.cancel(this.timer);
    this.timer = undefined;
    this.controller?.abort();
    this.controller = undefined;
  }

  pause() {
    this.paused = true;
    this.invalidate();
  }

  resume(force = false) {
    if (force) this.fullAt = null;
    this.paused = false;
    this.wake(force);
  }

  wake(force = true) {
    if (this.stopped) return;
    if (force) this.fullAt = null;
    if (this.paused) return;
    this.invalidate();
    void this.tick();
  }

  stop() {
    this.stopped = true;
    this.invalidate();
  }

  private async tick() {
    if (this.stopped || this.paused) return;
    const generation = this.generation;
    const controller = this.controller = new AbortController();
    const current = () => !this.stopped && !this.paused && generation === this.generation;
    try {
      const force = this.fullAt === null || this.now() - this.fullAt >= FULL_REFRESH_MS;
      const result = await this.options.read(this.rev, force, controller.signal);
      if (!current()) return;
      if (result && 'view' in result && result.view && Number.isSafeInteger(result.view.rev)) this.accept(result.view);
      else if (!result || !('unchanged' in result) || result.unchanged !== true) throw new Error('Invalid room state response');
      // An unchanged response still proves the connection is healthy.
      this.failures = 0;
      this.options.onHealthy();
    } catch (error) {
      if (!current()) return;
      this.fullAt = null;
      this.failures++;
      if (!this.options.onFailure(error)) this.stop();
    } finally {
      if (current()) {
        this.controller = undefined;
        this.timer = this.schedule(() => { this.timer = undefined; void this.tick(); }, pollDelay(this.options.hidden(), this.failures));
      }
    }
  }
}
