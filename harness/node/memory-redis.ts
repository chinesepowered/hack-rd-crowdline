// An in-memory stand-in for Devvit's Redis client. It implements only the
// commands Crowd Line uses, with the same return shapes as @devvit/redis
// (missing hash fields are undefined, hSetNX returns 1 or 0, and so on).

type Entry =
  | { kind: 'string'; value: string }
  | { kind: 'hash'; value: Map<string, string> }
  | { kind: 'zset'; value: Map<string, number> };

type ZRangeOptions = {
  by: 'score' | 'lex' | 'rank';
  reverse?: boolean;
  limit?: { offset: number; count: number };
};

export class MemoryRedis {
  private data = new Map<string, Entry>();
  private expiresAt = new Map<string, number>();
  /** Every command name called, for tests that check the command surface. */
  readonly calls = new Map<string, number>();

  private count(command: string): void {
    this.calls.set(command, (this.calls.get(command) ?? 0) + 1);
  }

  private live(key: string): Entry | undefined {
    const expiry = this.expiresAt.get(key);
    if (expiry !== undefined && Date.now() >= expiry) {
      this.data.delete(key);
      this.expiresAt.delete(key);
    }
    return this.data.get(key);
  }

  private hash(key: string, create: boolean): Map<string, string> | undefined {
    const entry = this.live(key);
    if (entry?.kind === 'hash') return entry.value;
    if (entry) throw new Error(`WRONGTYPE ${key} is not a hash`);
    if (!create) return undefined;
    const value = new Map<string, string>();
    this.data.set(key, { kind: 'hash', value });
    return value;
  }

  private zset(key: string, create: boolean): Map<string, number> | undefined {
    const entry = this.live(key);
    if (entry?.kind === 'zset') return entry.value;
    if (entry) throw new Error(`WRONGTYPE ${key} is not a sorted set`);
    if (!create) return undefined;
    const value = new Map<string, number>();
    this.data.set(key, { kind: 'zset', value });
    return value;
  }

  private dropIfEmpty(key: string): void {
    const entry = this.data.get(key);
    if (entry && entry.kind !== 'string' && entry.value.size === 0) {
      this.data.delete(key);
      this.expiresAt.delete(key);
    }
  }

  // Keys

  async del(...keys: string[]): Promise<void> {
    this.count('del');
    for (const key of keys) {
      this.data.delete(key);
      this.expiresAt.delete(key);
    }
  }

  async expire(key: string, seconds: number): Promise<void> {
    this.count('expire');
    if (this.live(key)) this.expiresAt.set(key, Date.now() + seconds * 1000);
  }

  async incrBy(key: string, value: number): Promise<number> {
    this.count('incrBy');
    const entry = this.live(key);
    if (entry && entry.kind !== 'string') throw new Error(`WRONGTYPE ${key}`);
    const next = (entry ? Number.parseInt(entry.value, 10) : 0) + value;
    this.data.set(key, { kind: 'string', value: String(next) });
    return next;
  }

  // Hashes

  async hGet(key: string, field: string): Promise<string | undefined> {
    this.count('hGet');
    return this.hash(key, false)?.get(field);
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    this.count('hGetAll');
    return Object.fromEntries(this.hash(key, false) ?? []);
  }

  async hSet(key: string, fieldValues: Record<string, string>): Promise<number> {
    this.count('hSet');
    const hash = this.hash(key, true);
    let added = 0;
    for (const [field, value] of Object.entries(fieldValues)) {
      if (!hash?.has(field)) added++;
      hash?.set(field, String(value));
    }
    return added;
  }

  async hSetNX(key: string, field: string, value: string): Promise<number> {
    this.count('hSetNX');
    const hash = this.hash(key, true);
    if (!hash || hash.has(field)) return 0;
    hash.set(field, value);
    return 1;
  }

  async hDel(key: string, fields: string[]): Promise<number> {
    this.count('hDel');
    const hash = this.hash(key, false);
    if (!hash) return 0;
    let removed = 0;
    for (const field of fields) if (hash.delete(field)) removed++;
    this.dropIfEmpty(key);
    return removed;
  }

  async hIncrBy(key: string, field: string, value: number): Promise<number> {
    this.count('hIncrBy');
    const hash = this.hash(key, true);
    const next = Number.parseInt(hash?.get(field) ?? '0', 10) + value;
    hash?.set(field, String(next));
    return next;
  }

  // Sorted sets

  async zAdd(key: string, ...members: { member: string; score: number }[]): Promise<number> {
    this.count('zAdd');
    const zset = this.zset(key, true);
    let added = 0;
    for (const { member, score } of members) {
      if (!zset?.has(member)) added++;
      zset?.set(member, score);
    }
    return added;
  }

  async zRem(key: string, members: string[]): Promise<number> {
    this.count('zRem');
    const zset = this.zset(key, false);
    if (!zset) return 0;
    let removed = 0;
    for (const member of members) if (zset.delete(member)) removed++;
    this.dropIfEmpty(key);
    return removed;
  }

  async zCard(key: string): Promise<number> {
    this.count('zCard');
    return this.zset(key, false)?.size ?? 0;
  }

  async zScore(key: string, member: string): Promise<number | undefined> {
    this.count('zScore');
    return this.zset(key, false)?.get(member);
  }

  private sorted(key: string): { member: string; score: number }[] {
    const zset = this.zset(key, false);
    if (!zset) return [];
    return [...zset.entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0));
  }

  async zRank(key: string, member: string): Promise<number | undefined> {
    this.count('zRank');
    const index = this.sorted(key).findIndex((row) => row.member === member);
    return index === -1 ? undefined : index;
  }

  async zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: ZRangeOptions
  ): Promise<{ member: string; score: number }[]> {
    this.count('zRange');
    if (options && options.by !== 'rank') {
      throw new Error('MemoryRedis only implements zRange by rank (all Crowd Line needs)');
    }
    const rows = this.sorted(key);
    if (options?.reverse) rows.reverse();
    const length = rows.length;
    const from = Number(start) < 0 ? Math.max(0, length + Number(start)) : Number(start);
    const to = Number(stop) < 0 ? length + Number(stop) : Math.min(Number(stop), length - 1);
    return to < from ? [] : rows.slice(from, to + 1);
  }

  // Harness helpers (not Redis commands)

  reset(): void {
    this.data.clear();
    this.expiresAt.clear();
    this.calls.clear();
  }

  keys(): string[] {
    return [...this.data.keys()].filter((key) => this.live(key) !== undefined).sort();
  }

  ttlOf(key: string): number | null {
    const expiry = this.expiresAt.get(key);
    return expiry === undefined ? null : Math.round((expiry - Date.now()) / 1000);
  }
}
