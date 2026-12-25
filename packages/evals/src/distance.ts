/** Levenshtein alignment with edit operations, used for WER (tokens) and CER (graphemes). */

export type EditOp = "equal" | "sub" | "del" | "ins";

export interface AlignmentResult {
  distance: number;
  /** One op per aligned position (equal/sub/del/ins). */
  ops: EditOp[];
  substitutions: number;
  deletions: number;
  insertions: number;
  hits: number;
  refLen: number;
  hypLen: number;
}

/** Unit-cost Levenshtein distance with backtrace. O(n*m) time and memory. */
export function alignSequences(ref: string[], hyp: string[]): AlignmentResult {
  const n = ref.length;
  const m = hyp.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) dp[i]![0] = i;
  for (let j = 0; j <= m; j++) dp[0]![j] = j;

  for (let i = 1; i <= n; i++) {
    const ri = ref[i - 1]!;
    const row = dp[i]!;
    const prevRow = dp[i - 1]!;
    for (let j = 1; j <= m; j++) {
      const cost = ri === hyp[j - 1] ? 0 : 1;
      const sub = prevRow[j - 1]! + cost;
      const del = prevRow[j]! + 1;
      const ins = row[j - 1]! + 1;
      row[j] = Math.min(sub, del, ins);
    }
  }

  const ops: EditOp[] = [];
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;
  let hits = 0;

  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      if (dp[i]![j] === dp[i - 1]![j - 1]! + cost) {
        if (cost === 0) {
          ops.push("equal");
          hits++;
        } else {
          ops.push("sub");
          substitutions++;
        }
        i--;
        j--;
        continue;
      }
    }
    if (i > 0 && (j === 0 || dp[i]![j] === dp[i - 1]![j]! + 1)) {
      ops.push("del");
      deletions++;
      i--;
      continue;
    }
    if (j > 0 && (i === 0 || dp[i]![j] === dp[i]![j - 1]! + 1)) {
      ops.push("ins");
      insertions++;
      j--;
      continue;
    }
    // unreachable for unit costs
    break;
  }

  ops.reverse();
  return { distance: dp[n]![m]!, ops, substitutions, deletions, insertions, hits, refLen: n, hypLen: m };
}

/** Word error rate in [0, 1] when ref is non-empty; 0 (both empty) or 1 (hyp only) edge cases. */
export function wordErrorRate(refTokens: string[], hypTokens: string[]): {
  wer: number;
  alignment: AlignmentResult;
} {
  const alignment = alignSequences(refTokens, hypTokens);
  let wer: number;
  if (refTokens.length === 0) {
    wer = hypTokens.length === 0 ? 0 : 1;
  } else {
    wer = Math.min(1, alignment.distance / refTokens.length);
  }
  return { wer, alignment };
}

/** Character error rate on grapheme clusters. Same edge-case rules as WER. */
export function characterErrorRate(refGraphemes: string[], hypGraphemes: string[]): {
  cer: number;
  alignment: AlignmentResult;
} {
  const alignment = alignSequences(refGraphemes, hypGraphemes);
  let cer: number;
  if (refGraphemes.length === 0) {
    cer = hypGraphemes.length === 0 ? 0 : 1;
  } else {
    cer = Math.min(1, alignment.distance / refGraphemes.length);
  }
  return { cer, alignment };
}
