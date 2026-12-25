/**
 * Bradley–Terry (Elo) ranking from blind pairwise votes, with seeded
 * bootstrap confidence intervals. See docs/EVALS.md §3.2.
 */

export type VoteWinner = "a" | "b" | "tie";

export interface PairOutcome {
  modelA: string;
  modelB: string;
  winner: VoteWinner;
}

export interface BtRow {
  model: string;
  elo: number;
  wins: number;
  losses: number;
  ties: number;
  games: number;
  winRate: number;
}

export interface BtLeaderboardRow extends BtRow {
  ciLow: number;
  ciHigh: number;
}

interface Tally {
  wins: Map<string, number>;
  games: Map<string, number>;
  pairs: Map<string, Map<string, number>>;
  models: string[];
}

function tallyOutcomes(outcomes: PairOutcome[]): Tally {
  const wins = new Map<string, number>();
  const games = new Map<string, number>();
  const pairs = new Map<string, Map<string, number>>();
  const modelSet = new Set<string>();

  const ensure = (m: string) => {
    modelSet.add(m);
    if (!wins.has(m)) wins.set(m, 0);
    if (!games.has(m)) games.set(m, 0);
    if (!pairs.has(m)) pairs.set(m, new Map());
  };

  for (const o of outcomes) {
    if (o.modelA === o.modelB) continue;
    ensure(o.modelA);
    ensure(o.modelB);
    games.set(o.modelA, games.get(o.modelA)! + 1);
    games.set(o.modelB, games.get(o.modelB)! + 1);
    const pa = pairs.get(o.modelA)!;
    const pb = pairs.get(o.modelB)!;
    pa.set(o.modelB, (pa.get(o.modelB) ?? 0) + 1);
    pb.set(o.modelA, (pb.get(o.modelA) ?? 0) + 1);
    if (o.winner === "a") {
      wins.set(o.modelA, wins.get(o.modelA)! + 1);
    } else if (o.winner === "b") {
      wins.set(o.modelB, wins.get(o.modelB)! + 1);
    } else {
      wins.set(o.modelA, wins.get(o.modelA)! + 0.5);
      wins.set(o.modelB, wins.get(o.modelB)! + 0.5);
    }
  }

  return { wins, games, pairs, models: [...modelSet].sort() };
}

/**
 * Zermelo / Minorization–Maximization fit of Bradley–Terry strengths.
 * Returns Elo-like ratings anchored at geometric mean 1 -> 1000
 * (elo = 1000 + 400 * log10(strength)).
 */
function fitStrengths(t: Tally, iterations = 300): Map<string, number> {
  const p = new Map<string, number>();
  for (const m of t.models) p.set(m, 1);
  if (t.models.length < 2) return p;

  for (let iter = 0; iter < iterations; iter++) {
    let maxDelta = 0;
    for (const m of t.models) {
      const pm = p.get(m)!;
      const opponents = t.pairs.get(m)!;
      let denom = 0;
      for (const [opp, n] of opponents) {
        denom += n / (pm + p.get(opp)!);
      }
      if (denom <= 0) continue;
      // small pseudo-win keeps a winless model finite and comparable
      const next = (t.wins.get(m)! + 1e-3) / denom;
      if (next > 0 && Number.isFinite(next)) {
        maxDelta = Math.max(maxDelta, Math.abs(Math.log(next / pm)));
        p.set(m, next);
      }
    }
    // renormalise to geometric mean 1 to stop scale drift
    let logSum = 0;
    for (const m of t.models) logSum += Math.log(p.get(m)!);
    const scale = Math.exp(logSum / t.models.length);
    for (const m of t.models) p.set(m, p.get(m)! / scale);
    if (maxDelta < 1e-10) break;
  }
  return p;
}

const toElo = (strength: number) => 1000 + 400 * Math.log10(Math.max(strength, 1e-12));

/** Fit the Bradley–Terry model and return a ranked leaderboard without CIs. */
export function fitBradleyTerry(outcomes: PairOutcome[]): BtRow[] {
  const t = tallyOutcomes(outcomes);
  const strengths = fitStrengths(t);
  return t.models
    .map((model): BtRow => {
      const games = t.games.get(model)!;
      const wins = t.wins.get(model)!;
      const ties = countTies(outcomes, model);
      return {
        model,
        elo: toElo(strengths.get(model)!),
        wins: wins - ties * 0.5,
        losses: games - wins - ties * 0.5,
        ties,
        games,
        winRate: games > 0 ? wins / games : 0,
      };
    })
    .sort((a, b) => b.elo - a.elo || a.model.localeCompare(b.model));
}

function countTies(outcomes: PairOutcome[], model: string): number {
  let ties = 0;
  for (const o of outcomes) if (o.winner === "tie" && (o.modelA === model || o.modelB === model)) ties++;
  return ties;
}

/** Deterministic 32-bit PRNG (mulberry32) so bootstrap CIs are reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BootstrapOptions {
  resamples?: number;
  seed?: number;
  confidence?: number;
}

/**
 * Leaderboard with bootstrap percentile CIs over resampled votes.
 * Deterministic for a fixed seed.
 */
export function bootstrapLeaderboard(
  outcomes: PairOutcome[],
  opts: BootstrapOptions = {},
): BtLeaderboardRow[] {
  const resamples = opts.resamples ?? 2000;
  const seed = opts.seed ?? 42;
  const confidence = opts.confidence ?? 0.95;
  const point = fitBradleyTerry(outcomes);
  if (outcomes.length === 0 || point.length === 0) return point.map((r) => ({ ...r, ciLow: r.elo, ciHigh: r.elo }));

  const rand = mulberry32(seed);
  const samples = new Map<string, number[]>();
  for (const r of point) samples.set(r.model, []);

  for (let b = 0; b < resamples; b++) {
    const drawn: PairOutcome[] = new Array<PairOutcome>(outcomes.length);
    for (let i = 0; i < outcomes.length; i++) {
      drawn[i] = outcomes[Math.floor(rand() * outcomes.length)]!;
    }
    const rows = fitBradleyTerry(drawn);
    for (const row of rows) samples.get(row.model)?.push(row.elo);
  }

  const alpha = (1 - confidence) / 2;
  const quantile = (arr: number[], q: number): number => {
    if (arr.length === 0) return NaN;
    const sorted = [...arr].sort((a, b) => a - b);
    const pos = q * (sorted.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo]!;
    const w = pos - lo;
    return sorted[lo]! * (1 - w) + sorted[hi]! * w;
  };

  return point.map((r) => {
    const s = samples.get(r.model) ?? [];
    return {
      ...r,
      ciLow: num(s.length > 0 ? quantile(s, alpha) : r.elo),
      ciHigh: num(s.length > 0 ? quantile(s, 1 - alpha) : r.elo),
    };
  });
}

const num = (x: number) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : 1000);
