/**
 * Krippendorff's alpha for inter-rater agreement (nominal for pairwise votes,
 * ordinal for 1–5 MOS). Rows = units, columns = coders, null/undefined = missing.
 */
export type AlphaLevel = "nominal" | "ordinal";

type Value = string | number;

export function krippendorffAlpha(matrix: (Value | null | undefined)[][], level: AlphaLevel): number {
  // Collect the distinct values across all coders, sorted (ordinal order matters).
  const all = new Set<Value>();
  for (const row of matrix) for (const v of row) if (v !== null && v !== undefined) all.add(v);
  const values = [...all].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const indexOf = new Map<Value, number>();
  values.forEach((v, i) => indexOf.set(v, i));
  const K = values.length;
  if (K < 2) return 1;

  // Coincidence matrix o[c][k] = sum over units of n_uc*n_uk/(m_u-1) (diagonal: n_uc(n_uc-1)).
  const o: number[][] = Array.from({ length: K }, () => new Array<number>(K).fill(0));
  let pairableUnits = 0;
  for (const row of matrix) {
    const counts = new Array<number>(K).fill(0);
    let m = 0;
    for (const v of row) {
      if (v === null || v === undefined) continue;
      const idx = indexOf.get(v);
      if (idx === undefined) continue;
      counts[idx] = counts[idx]! + 1;
      m += 1;
    }
    if (m < 2) continue;
    pairableUnits++;
    for (let c = 0; c < K; c++) {
      const rowO = o[c]!;
      for (let k = 0; k < K; k++) {
        if (c === k) rowO[c] = rowO[c]! + (counts[c]! * (counts[c]! - 1)) / (m - 1);
        else rowO[k] = rowO[k]! + (counts[c]! * counts[k]!) / (m - 1);
      }
    }
  }
  if (pairableUnits === 0) return NaN;

  const marginals = new Array<number>(K).fill(0);
  for (let c = 0; c < K; c++) {
    const rowO = o[c]!;
    for (let k = 0; k < K; k++) marginals[c] = marginals[c]! + rowO[k]!;
  }
  const n = marginals.reduce((a, b) => a + b, 0);
  if (n <= 1) return NaN;

  // Difference function δ².
  const delta2 = (c: number, k: number): number => {
    if (level === "nominal") return c === k ? 0 : 1;
    const lo = Math.min(c, k);
    const hi = Math.max(c, k);
    let sum = 0;
    for (let g = lo; g <= hi; g++) sum += marginals[g]!;
    const d = sum - (marginals[c]! + marginals[k]!) / 2;
    return d * d;
  };

  let Do = 0;
  for (let c = 0; c < K; c++) {
    const rowO = o[c]!;
    for (let k = 0; k < K; k++) Do += rowO[k]! * delta2(c, k);
  }
  Do /= n;

  let De = 0;
  for (let c = 0; c < K; c++) for (let k = 0; k < K; k++) De += marginals[c]! * marginals[k]! * delta2(c, k);
  De /= n * (n - 1);

  if (De === 0) return Do === 0 ? 1 : NaN;
  return 1 - Do / De;
}

/** Convenience: alpha over units where each coder answered per key. */
export function alphaFromCoderMaps(
  units: { unitId: string; coderId: string; value: Value }[],
  level: AlphaLevel,
): number {
  const unitMap = new Map<string, Map<string, Value>>();
  const coders = new Set<string>();
  for (const u of units) {
    coders.add(u.coderId);
    let m = unitMap.get(u.unitId);
    if (!m) {
      m = new Map();
      unitMap.set(u.unitId, m);
    }
    m.set(u.coderId, u.value);
  }
  const coderList = [...coders].sort();
  const matrix = [...unitMap.values()].map((m) => coderList.map((c) => m.get(c) ?? null));
  return krippendorffAlpha(matrix, level);
}
