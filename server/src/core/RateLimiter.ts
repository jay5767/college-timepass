export class RateLimiter {
  private readonly timestamps = new Map<string, number[]>();
  private readonly lastAction = new Map<string, number>();

  /** Sliding window check: allows at most `maxCount` events per `windowMs` for `key`. */
  allowWindow(key: string, maxCount: number, windowMs: number, now = Date.now()): boolean {
    const list = this.timestamps.get(key) ?? [];
    const cutoff = now - windowMs;
    const recent = list.filter((ts) => ts > cutoff);
    if (recent.length >= maxCount) {
      this.timestamps.set(key, recent);
      return false;
    }
    recent.push(now);
    this.timestamps.set(key, recent);
    return true;
  }

  /** Cooldown check: requires at least `cooldownMs` between events for `key`. */
  allowCooldown(key: string, cooldownMs: number, now = Date.now()): boolean {
    const prev = this.lastAction.get(key) ?? 0;
    if (now - prev < cooldownMs) {
      return false;
    }
    this.lastAction.set(key, now);
    return true;
  }

  clearKey(prefix: string): void {
    for (const k of this.timestamps.keys()) {
      if (k.startsWith(prefix)) this.timestamps.delete(k);
    }
    for (const k of this.lastAction.keys()) {
      if (k.startsWith(prefix)) this.lastAction.delete(k);
    }
  }
}
